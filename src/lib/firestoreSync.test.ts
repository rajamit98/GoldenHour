import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAuditEventPayload,
  buildTripCreatePayload,
  buildTripERReadinessPayload,
  buildTripHandoverCompletePayload,
  buildTripUpdatePayload,
  mapFirestoreTripToSummary,
  sanitizeId,
  sanitizePreparedChecklist,
  sanitizeVitalsTimeline,
} from './firestoreSync.ts';
import { INITIAL_PRE_ALERT, INITIAL_TRIP_RECORD } from './triageEngine.ts';

test('sanitizeId strips traversal and disallowed characters to match Firestore ID regex', () => {
  assert.equal(sanitizeId('../admin/hack?x=1'), 'admin-hack-x-1');
  assert.match(sanitizeId('osm-node:12345/6'), /^[a-zA-Z0-9_-]+$/);
  assert.equal(sanitizeId('   ', 32, 'fallback-id'), 'fallback-id');
});

test('buildTripCreatePayload matches firestore.rules required keys and omits null optionals', () => {
  const emptyOptionalsRecord = {
    ...INITIAL_TRIP_RECORD,
    age: null,
    gender: null,
    incident: null,
    consciousness: null,
    gcs: null,
  };
  const payload = buildTripCreatePayload(
    'uid_12345',
    emptyOptionalsRecord,
    { ...INITIAL_PRE_ALERT, acknowledgedAt: undefined },
    'SERVER_TS'
  );

  assert.equal(payload.ownerId, 'uid_12345');
  assert.equal(payload.tripId, 'A-214');
  assert.equal(payload.status, 'active');
  assert.equal('age' in payload, false);
  assert.equal('gender' in payload, false);
  assert.equal('acknowledgedAt' in payload, false);
  assert.equal(payload.createdAt, 'SERVER_TS');
  assert.equal(payload.updatedAt, 'SERVER_TS');

  // Verify no undefined anywhere in serialized payload
  for (const [k, v] of Object.entries(payload)) {
    assert.notEqual(v, undefined, `Field ${k} must not be undefined`);
  }
});

test('buildTripUpdatePayload contains only Action 1 allowed keys (no immutable fields)', () => {
  const payload = buildTripUpdatePayload(INITIAL_TRIP_RECORD, INITIAL_PRE_ALERT, 'SERVER_TS');
  assert.equal('ownerId' in payload, false);
  assert.equal('tripId' in payload, false);
  assert.equal('createdAt' in payload, false);
  assert.equal('status' in payload, false);
  assert.equal(payload.updatedAt, 'SERVER_TS');
  assert.equal(payload.severityLevel, 'RED');
});

test('buildTripERReadinessPayload and buildTripHandoverCompletePayload strictly match Action 2 and Action 3 allowlists', () => {
  const erPayload = buildTripERReadinessPayload(
    { ...INITIAL_PRE_ALERT, erAcknowledged: true, acknowledgedAt: '19:45' },
    'SERVER_TS'
  );
  assert.deepEqual(
    Object.keys(erPayload).sort(),
    ['acknowledgedAt', 'erAcknowledged', 'preparedChecklist', 'updatedAt']
  );

  const handoverPayload = buildTripHandoverCompletePayload('SERVER_TS');
  assert.deepEqual(handoverPayload, {
    status: 'handover_complete',
    updatedAt: 'SERVER_TS',
  });
});

test('buildAuditEventPayload and bounded array sanitizers enforce blueprint limits', () => {
  const evt = buildAuditEventPayload(
    'trip-A-214',
    'uid_12345',
    'Paramedic',
    'Confirmed BP 90/60',
    '19:42',
    'SERVER_TS'
  );
  assert.deepEqual(Object.keys(evt).sort(), [
    'action',
    'actor',
    'createdAt',
    'ownerId',
    'timeLabel',
    'tripId',
  ]);

  const manyVitals = Array.from({ length: 45 }, (_, i) => ({
    id: `v-${i}`,
    time: '19:40',
    pulse: 110 + i,
  }));
  assert.equal(sanitizeVitalsTimeline(manyVitals).length, 30);

  const manyChecklist = Object.fromEntries(
    Array.from({ length: 20 }, (_, i) => [`Item ${i}`, true])
  );
  assert.equal(Object.keys(sanitizePreparedChecklist(manyChecklist)).length, 15);
});

test('mapFirestoreTripToSummary round-trips create payload cleanly', () => {
  const payload = buildTripCreatePayload(
    'uid_12345',
    INITIAL_TRIP_RECORD,
    INITIAL_PRE_ALERT,
    { toMillis: () => 1700000000000 }
  );
  const summary = mapFirestoreTripToSummary('trip-A-214-xyz', payload);
  assert.equal(summary.docId, 'trip-A-214-xyz');
  assert.equal(summary.status, 'active');
  assert.equal(summary.record.tripId, 'A-214');
  assert.equal(summary.record.age, 50);
  assert.equal(summary.preAlert.hospitalName, INITIAL_PRE_ALERT.hospitalName);
  assert.equal(summary.updatedAtMs, 1700000000000);
});
