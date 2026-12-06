import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type FieldValue,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AuditEntry,
  HospitalCapability,
  PreAlertState,
  TreatmentEntry,
  TriageLevel,
  TriageRecord,
  VitalEntry,
} from './types';

export type TripStatus = 'active' | 'handover_complete';

export interface CloudTripSummary {
  docId: string;
  tripId: string;
  status: TripStatus;
  record: TriageRecord;
  preAlert: PreAlertState;
  updatedAtMs: number;
}

const VALID_CAPABILITIES: HospitalCapability[] = [
  'trauma',
  'cardiac',
  'burns',
  'neuro',
  'general',
];

const VALID_SEVERITIES: TriageLevel[] = ['RED', 'YELLOW', 'GREEN'];

const VALID_ACTORS: AuditEntry['actor'][] = [
  'Paramedic',
  'GoldenHour Agent',
  'Hospital ER',
  'System',
];

export function sanitizeId(raw: string, maxLen = 128, fallback = 'id-default'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
  return cleaned.length >= 1 ? cleaned : fallback;
}

export function sanitizeShortId(raw: string, fallback = 'A-214'): string {
  return sanitizeId(raw, 32, fallback);
}

export function clampString(val: string | null | undefined, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val.trim() : '';
  if (!s) return fallback;
  return s.slice(0, maxLen);
}

export function sanitizeStringList(
  items: string[] | undefined,
  maxItems: number,
  maxItemLen: number
): string[] {
  if (!Array.isArray(items)) return [];
  const result: string[] = [];
  for (const item of items) {
    const cleaned = clampString(item, maxItemLen);
    if (cleaned) {
      result.push(cleaned);
      if (result.length >= maxItems) break;
    }
  }
  return result;
}

export function sanitizeVitalsTimeline(list: VitalEntry[] | undefined): VitalEntry[] {
  if (!Array.isArray(list)) return [];
  return list.slice(-30).map((entry, idx) => {
    const clean: VitalEntry = {
      id: sanitizeId(entry.id || `v-${idx}`, 48, `v-${idx}`),
      time: clampString(entry.time, 16, '00:00'),
    };
    if (typeof entry.bpSystolic === 'number' && Number.isFinite(entry.bpSystolic)) {
      clean.bpSystolic = Math.round(entry.bpSystolic);
    }
    if (typeof entry.bpDiastolic === 'number' && Number.isFinite(entry.bpDiastolic)) {
      clean.bpDiastolic = Math.round(entry.bpDiastolic);
    }
    if (typeof entry.pulse === 'number' && Number.isFinite(entry.pulse)) {
      clean.pulse = Math.round(entry.pulse);
    }
    if (typeof entry.spo2 === 'number' && Number.isFinite(entry.spo2)) {
      clean.spo2 = Math.round(entry.spo2);
    }
    return clean;
  });
}

export function sanitizeTreatments(list: TreatmentEntry[] | undefined): TreatmentEntry[] {
  if (!Array.isArray(list)) return [];
  return list.slice(-20).map((entry, idx) => {
    const clean: TreatmentEntry = {
      id: sanitizeId(entry.id || `tx-${idx}`, 48, `tx-${idx}`),
      time: clampString(entry.time, 16, '00:00'),
      name: clampString(entry.name, 100, 'Intervention'),
    };
    const dose = clampString(entry.dose, 60);
    if (dose) clean.dose = dose;
    return clean;
  });
}

export function sanitizePreparedChecklist(
  checklist: Record<string, boolean> | undefined
): Record<string, boolean> {
  const clean: Record<string, boolean> = {};
  if (!checklist || typeof checklist !== 'object') return clean;
  const entries = Object.entries(checklist).slice(0, 15);
  for (const [key, value] of entries) {
    const cleanKey = clampString(key, 100);
    if (cleanKey) {
      clean[cleanKey] = Boolean(value);
    }
  }
  return clean;
}

function clampEta(eta: number | undefined): number {
  const n = typeof eta === 'number' && Number.isFinite(eta) ? Math.round(eta) : 10;
  return Math.max(1, Math.min(240, n));
}

function buildMutableTripFields(
  record: TriageRecord,
  preAlert: PreAlertState
): Record<string, unknown> {
  const severityLevel: TriageLevel = VALID_SEVERITIES.includes(record.severity.level)
    ? record.severity.level
    : 'GREEN';
  const recommendedCapability: HospitalCapability = VALID_CAPABILITIES.includes(
    record.severity.recommendedCapability
  )
    ? record.severity.recommendedCapability
    : 'general';

  const payload: Record<string, unknown> = {
    injuries: sanitizeStringList(record.injuries, 15, 120),
    allergies: sanitizeStringList(record.allergies, 15, 120),
    vitalsTimeline: sanitizeVitalsTimeline(record.vitalsTimeline),
    given: sanitizeTreatments(record.given),
    severityLevel,
    severityHeadline: clampString(record.severity.headline, 200, 'Stable assessment'),
    severityReasoning: clampString(record.severity.reasoning, 400, ''),
    severityFlags: sanitizeStringList(record.severity.flags, 10, 160),
    recommendedCapability,
    prepareItems: sanitizeStringList(record.severity.prepareItems, 10, 100),
    preAlertSent: Boolean(preAlert.sent),
    hospitalId: sanitizeId(preAlert.hospitalId, 128, 'city-trauma'),
    hospitalName: clampString(preAlert.hospitalName, 160, 'Receiving Hospital'),
    etaMinutes: clampEta(preAlert.etaMinutes),
    sentAt: clampString(preAlert.sentAt, 16, '00:00'),
    mapsUrl: clampString(
      preAlert.mapsUrl,
      500,
      'https://www.google.com/maps/search/?api=1&query=hospital'
    ),
    erAcknowledged: Boolean(preAlert.erAcknowledged),
    preparedChecklist: sanitizePreparedChecklist(preAlert.preparedChecklist),
    updatedTimeLabel: clampString(record.updatedAt, 16, '00:00'),
  };

  if (typeof record.age === 'number' && Number.isFinite(record.age) && record.age >= 0 && record.age <= 130) {
    payload.age = Math.round(record.age);
  }
  const gender = clampString(record.gender, 24);
  if (gender) payload.gender = gender;

  const incident = clampString(record.incident, 160);
  if (incident) payload.incident = incident;

  const consciousness = clampString(record.consciousness, 64);
  if (consciousness) payload.consciousness = consciousness;

  if (typeof record.gcs === 'number' && Number.isFinite(record.gcs) && record.gcs >= 3 && record.gcs <= 15) {
    payload.gcs = Math.round(record.gcs);
  }

  const acknowledgedAt = clampString(preAlert.acknowledgedAt, 16);
  if (acknowledgedAt) payload.acknowledgedAt = acknowledgedAt;

  return payload;
}

export function buildTripCreatePayload(
  ownerId: string,
  record: TriageRecord,
  preAlert: PreAlertState,
  timestampValue: FieldValue | unknown = serverTimestamp()
): Record<string, unknown> {
  return {
    ownerId: sanitizeId(ownerId, 128, 'owner'),
    tripId: sanitizeShortId(record.tripId, 'A-214'),
    status: 'active' as TripStatus,
    ...buildMutableTripFields(record, preAlert),
    createdAt: timestampValue,
    updatedAt: timestampValue,
  };
}

export function buildTripUpdatePayload(
  record: TriageRecord,
  preAlert: PreAlertState,
  timestampValue: FieldValue | unknown = serverTimestamp()
): Record<string, unknown> {
  return {
    ...buildMutableTripFields(record, preAlert),
    updatedAt: timestampValue,
  };
}

export function buildTripERReadinessPayload(
  preAlert: PreAlertState,
  timestampValue: FieldValue | unknown = serverTimestamp()
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    erAcknowledged: Boolean(preAlert.erAcknowledged),
    preparedChecklist: sanitizePreparedChecklist(preAlert.preparedChecklist),
    updatedAt: timestampValue,
  };
  const acknowledgedAt = clampString(preAlert.acknowledgedAt, 16);
  if (acknowledgedAt) payload.acknowledgedAt = acknowledgedAt;
  return payload;
}

export function buildTripHandoverCompletePayload(
  timestampValue: FieldValue | unknown = serverTimestamp()
): Record<string, unknown> {
  return {
    status: 'handover_complete' as TripStatus,
    updatedAt: timestampValue,
  };
}

export function buildAuditEventPayload(
  tripDocId: string,
  ownerId: string,
  actor: AuditEntry['actor'],
  action: string,
  timeLabel: string,
  timestampValue: FieldValue | unknown = serverTimestamp()
): Record<string, unknown> {
  return {
    tripId: sanitizeId(tripDocId, 128, 'trip'),
    ownerId: sanitizeId(ownerId, 128, 'owner'),
    actor: VALID_ACTORS.includes(actor) ? actor : 'System',
    action: clampString(action, 300, 'Trip event logged'),
    timeLabel: clampString(timeLabel, 16, '00:00'),
    createdAt: timestampValue,
  };
}

export function mapFirestoreTripToSummary(
  docId: string,
  data: Record<string, unknown>
): CloudTripSummary {
  const tripId = typeof data.tripId === 'string' ? data.tripId : 'A-214';
  const status: TripStatus =
    data.status === 'handover_complete' ? 'handover_complete' : 'active';
  const severityLevel: TriageLevel = VALID_SEVERITIES.includes(
    data.severityLevel as TriageLevel
  )
    ? (data.severityLevel as TriageLevel)
    : 'GREEN';
  const headline =
    typeof data.severityHeadline === 'string'
      ? data.severityHeadline
      : 'Stable assessment';
  const shortFlag = headline.replace(/^(RED|YELLOW|GREEN)\s*FLAG:\s*/i, '');
  const recommendedCapability: HospitalCapability = VALID_CAPABILITIES.includes(
    data.recommendedCapability as HospitalCapability
  )
    ? (data.recommendedCapability as HospitalCapability)
    : 'general';

  const record: TriageRecord = {
    tripId,
    ambulanceUnit: 'ALS-14',
    updatedAt: typeof data.updatedTimeLabel === 'string' ? data.updatedTimeLabel : '00:00',
    age: typeof data.age === 'number' ? data.age : null,
    gender: typeof data.gender === 'string' ? data.gender : null,
    incident: typeof data.incident === 'string' ? data.incident : null,
    consciousness: typeof data.consciousness === 'string' ? data.consciousness : null,
    gcs: typeof data.gcs === 'number' ? data.gcs : null,
    injuries: Array.isArray(data.injuries) ? (data.injuries as string[]) : [],
    allergies: Array.isArray(data.allergies) ? (data.allergies as string[]) : [],
    vitalsTimeline: Array.isArray(data.vitalsTimeline)
      ? (data.vitalsTimeline as VitalEntry[])
      : [],
    given: Array.isArray(data.given) ? (data.given as TreatmentEntry[]) : [],
    severity: {
      level: severityLevel,
      headline,
      shortFlag,
      flags: Array.isArray(data.severityFlags) ? (data.severityFlags as string[]) : [],
      recommendedCapability,
      prepareItems: Array.isArray(data.prepareItems) ? (data.prepareItems as string[]) : [],
      reasoning:
        typeof data.severityReasoning === 'string' ? data.severityReasoning : '',
    },
  };

  const preAlert: PreAlertState = {
    sent: Boolean(data.preAlertSent),
    hospitalId: typeof data.hospitalId === 'string' ? data.hospitalId : 'city-trauma',
    hospitalName:
      typeof data.hospitalName === 'string'
        ? data.hospitalName
        : 'City Trauma Centre',
    etaMinutes: typeof data.etaMinutes === 'number' ? data.etaMinutes : 11,
    sentAt: typeof data.sentAt === 'string' ? data.sentAt : '00:00',
    mapsUrl:
      typeof data.mapsUrl === 'string'
        ? data.mapsUrl
        : 'https://www.google.com/maps/search/?api=1&query=hospital',
    erAcknowledged: Boolean(data.erAcknowledged),
    acknowledgedAt:
      typeof data.acknowledgedAt === 'string' ? data.acknowledgedAt : undefined,
    preparedChecklist:
      data.preparedChecklist && typeof data.preparedChecklist === 'object'
        ? (data.preparedChecklist as Record<string, boolean>)
        : {},
  };

  let updatedAtMs = 0;
  const rawUpdated = data.updatedAt as { toMillis?: () => number } | undefined;
  if (rawUpdated && typeof rawUpdated.toMillis === 'function') {
    updatedAtMs = rawUpdated.toMillis();
  }

  return {
    docId,
    tripId,
    status,
    record,
    preAlert,
    updatedAtMs,
  };
}

export async function upsertUserProfile(
  user: User,
  activeRole: 'paramedic' | 'er' = 'paramedic'
): Promise<void> {
  if (!user.emailVerified || !user.email) return;
  const uid = sanitizeId(user.uid, 128, 'user');
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const existing = await getDoc(ref);
    const displayName = clampString(user.displayName || user.email.split('@')[0], 120, 'Clinician');
    const email = clampString(user.email, 200, 'clinician@goldenhour.app');

    if (existing.exists()) {
      await updateDoc(ref, {
        displayName,
        email,
        activeRole,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid,
        displayName,
        email,
        activeRole,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createCloudTripWithInitialAudit(
  ownerId: string,
  record: TriageRecord,
  preAlert: PreAlertState,
  initialAction: string,
  timeLabel: string
): Promise<string> {
  const tripDocId = sanitizeId(
    `trip-${sanitizeShortId(record.tripId)}-${Date.now().toString(36)}`,
    128,
    `trip-${Date.now().toString(36)}`
  );
  const eventId = sanitizeId(
    `evt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    128,
    'evt-init'
  );
  const tripPath = `trips/${tripDocId}`;

  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'trips', tripDocId),
      buildTripCreatePayload(ownerId, record, preAlert)
    );
    batch.set(
      doc(db, 'trips', tripDocId, 'auditEvents', eventId),
      buildAuditEventPayload(tripDocId, ownerId, 'System', initialAction, timeLabel)
    );
    await batch.commit();
    return tripDocId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, tripPath);
  }
}

export async function syncCloudTripTriage(
  tripDocId: string,
  record: TriageRecord,
  preAlert: PreAlertState
): Promise<void> {
  const safeId = sanitizeId(tripDocId, 128, 'trip');
  const path = `trips/${safeId}`;
  try {
    await updateDoc(doc(db, 'trips', safeId), buildTripUpdatePayload(record, preAlert));
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncCloudTripERReadiness(
  tripDocId: string,
  preAlert: PreAlertState
): Promise<void> {
  const safeId = sanitizeId(tripDocId, 128, 'trip');
  const path = `trips/${safeId}`;
  try {
    await updateDoc(doc(db, 'trips', safeId), buildTripERReadinessPayload(preAlert));
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function completeCloudTripHandover(tripDocId: string): Promise<void> {
  const safeId = sanitizeId(tripDocId, 128, 'trip');
  const path = `trips/${safeId}`;
  try {
    await updateDoc(doc(db, 'trips', safeId), buildTripHandoverCompletePayload());
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function appendCloudAuditEvent(
  tripDocId: string,
  ownerId: string,
  actor: AuditEntry['actor'],
  action: string,
  timeLabel: string
): Promise<void> {
  const safeTripId = sanitizeId(tripDocId, 128, 'trip');
  const eventId = sanitizeId(
    `evt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    128,
    'evt-log'
  );
  const path = `trips/${safeTripId}/auditEvents/${eventId}`;
  try {
    await setDoc(
      doc(db, 'trips', safeTripId, 'auditEvents', eventId),
      buildAuditEventPayload(safeTripId, ownerId, actor, action, timeLabel)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
