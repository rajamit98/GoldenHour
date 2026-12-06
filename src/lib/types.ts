export type TriageLevel = 'RED' | 'YELLOW' | 'GREEN';

export type HospitalCapability = 'trauma' | 'cardiac' | 'burns' | 'neuro' | 'general';

export type PipelineStage =
  | 'speak'
  | 'understand'
  | 'extract'
  | 'confirm'
  | 'act'
  | 'handover';

export interface VitalEntry {
  id: string;
  time: string;
  bpSystolic?: number;
  bpDiastolic?: number;
  pulse?: number;
  spo2?: number;
}

export interface TreatmentEntry {
  id: string;
  time: string;
  name: string;
  dose?: string;
}

export interface AuditEntry {
  id: string;
  time: string;
  actor: 'Paramedic' | 'GoldenHour Agent' | 'Hospital ER' | 'System';
  action: string;
}

export interface ProposedUpdate {
  id: string;
  createdAt: string;
  age?: number;
  gender?: string;
  incident?: string;
  bpSystolic?: number;
  bpDiastolic?: number;
  pulse?: number;
  spo2?: number;
  gcs?: number;
  consciousness?: string;
  injuries?: string[];
  allergies?: string[];
  treatments?: Array<{ name: string; dose?: string }>;
  readbackText: string;
}

export interface SeverityAssessment {
  level: TriageLevel;
  headline: string;
  shortFlag: string;
  flags: string[];
  recommendedCapability: HospitalCapability;
  prepareItems: string[];
  reasoning: string;
}

export interface TriageRecord {
  tripId: string;
  ambulanceUnit: string;
  updatedAt: string;
  age: number | null;
  gender: string | null;
  incident: string | null;
  vitalsTimeline: VitalEntry[];
  injuries: string[];
  allergies: string[];
  consciousness: string | null;
  gcs: number | null;
  given: TreatmentEntry[];
  severity: SeverityAssessment;
}

export interface HospitalProfile {
  id: string;
  name: string;
  shortName: string;
  area: string;
  etaMinutes: number;
  distanceKm: number;
  lat: number;
  lng: number;
  capabilities: HospitalCapability[];
  resources: string[];
  erStatus: 'Ready' | 'Busy';
}

export interface HospitalMatch {
  hospital: HospitalProfile;
  score: number;
  reason: string;
  mapsUrl: string;
  recommended: boolean;
}

export interface PreAlertState {
  sent: boolean;
  hospitalId: string;
  hospitalName: string;
  etaMinutes: number;
  sentAt: string;
  mapsUrl: string;
  erAcknowledged: boolean;
  acknowledgedAt?: string;
  preparedChecklist: Record<string, boolean>;
}

export interface ERPatientCard {
  id: string;
  tripId: string;
  isLiveTrip?: boolean;
  severity: TriageLevel;
  etaMinutes: number;
  demographics: string;
  incident: string;
  summaryLine: string;
  hospitalName: string;
  latestVitals: {
    bp?: string;
    pulse?: number;
    spo2?: number;
    time: string;
  };
  vitalsTimeline: VitalEntry[];
  gcs: number | null;
  consciousness: string | null;
  injuries: string[];
  allergies: string[];
  given: TreatmentEntry[];
  aiFlag: string;
  aiFlagShort: string;
  prepareItems: string[];
  updatedAt: string;
  erAcknowledged: boolean;
  preparedChecklist: Record<string, boolean>;
}

export interface TranscriptMessage {
  id: string;
  role: 'paramedic' | 'agent' | 'system';
  text: string;
  time: string;
  toolUsed?: string;
}

export interface HandoverReport {
  generatedAt: string;
  tripId: string;
  ambulanceUnit: string;
  destinationHospital: string;
  etaMinutes: number;
  severity: TriageLevel;
  patientLine: string;
  incident: string;
  vitalsTimeline: VitalEntry[];
  injuries: string[];
  allergies: string[];
  gcs: string;
  given: TreatmentEntry[];
  aiFlags: string[];
  prepareItems: string[];
  advisoryNote: string;
}
