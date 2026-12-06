import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_PRE_ALERT,
  INITIAL_TRIP_RECORD,
  SAMPLE_HOSPITALS,
  answerTimelineQuestion,
  applyConfirmedUpdate,
  buildReadbackPrompt,
  createHandoverSummary,
  findBestHospital,
  getMissingFields,
  scoreSeverity,
} from './triageEngine';

test('scoreSeverity identifies RED hypovolaemic shock + trauma center recommendation', () => {
  const res = scoreSeverity({
    vitalsTimeline: [{ id: 'v1', time: '19:42', bpSystolic: 90, bpDiastolic: 60, pulse: 120, spo2: 94 }],
    injuries: ['Head injury'],
    consciousness: 'Confused',
    gcs: 13,
    incident: 'Road traffic accident',
  });

  assert.equal(res.level, 'RED');
  assert.match(res.headline, /RED FLAG: Possible shock/i);
  assert.equal(res.shortFlag, 'Possible hypovolaemic shock');
  assert.equal(res.recommendedCapability, 'trauma');
  assert.deepEqual(res.prepareItems, ['Trauma bay', 'CT', 'O-neg blood']);
});

test('scoreSeverity identifies YELLOW stable fracture and GREEN minor cut', () => {
  const yellow = scoreSeverity({
    vitalsTimeline: [{ id: 'v1', time: '19:38', bpSystolic: 118, bpDiastolic: 76, pulse: 94, spo2: 98 }],
    injuries: ['Right leg fracture'],
    consciousness: 'Alert',
    gcs: 15,
    incident: 'Fall',
  });
  assert.equal(yellow.level, 'YELLOW');

  const green = scoreSeverity({
    vitalsTimeline: [{ id: 'v2', time: '19:35', bpSystolic: 122, bpDiastolic: 78, pulse: 80, spo2: 99 }],
    injuries: ['Minor cut'],
    consciousness: 'Alert',
    gcs: 15,
    incident: 'Kitchen cut',
  });
  assert.equal(green.level, 'GREEN');
});

test('findBestHospital matches capability (trauma, cardiac, burns) and builds valid Google Maps URL', () => {
  const traumaMatches = findBestHospital(INITIAL_TRIP_RECORD, SAMPLE_HOSPITALS);
  assert.equal(traumaMatches[0].hospital.id, 'city-trauma');
  assert.equal(traumaMatches[0].recommended, true);
  assert.match(traumaMatches[0].mapsUrl, /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=/);

  const cardiacSeverity = scoreSeverity({
    vitalsTimeline: [{ id: 'c1', time: '19:45', bpSystolic: 100, bpDiastolic: 70, pulse: 110, spo2: 94 }],
    injuries: ['Severe chest pain and sweating'],
    consciousness: 'Alert',
    gcs: 15,
    incident: 'Cardiac event',
  });
  const cardiacMatches = findBestHospital(
    { severity: cardiacSeverity, injuries: ['Chest pain'], incident: 'Cardiac' },
    SAMPLE_HOSPITALS
  );
  assert.equal(cardiacMatches[0].hospital.id, 'heartline-cardiac');

  const burnsSeverity = scoreSeverity({
    vitalsTimeline: [{ id: 'b1', time: '19:45', bpSystolic: 105, bpDiastolic: 70, pulse: 112, spo2: 95 }],
    injuries: ['40% thermal burns'],
    consciousness: 'Alert',
    gcs: 15,
    incident: 'Fire burn',
  });
  const burnsMatches = findBestHospital(
    { severity: burnsSeverity, injuries: ['Thermal burns'], incident: 'Fire' },
    SAMPLE_HOSPITALS
  );
  assert.equal(burnsMatches[0].hospital.id, 'metro-burns');
});

test('getMissingFields returns only missing clinical fields (Allergies on initial trip)', () => {
  const missing = getMissingFields(INITIAL_TRIP_RECORD);
  assert.deepEqual(missing, ['Allergies']);
});

test('buildReadbackPrompt formats Hinglish read-back confirmation including vitals, doses, and allergies', () => {
  const text = buildReadbackPrompt({
    bpSystolic: 90,
    bpDiastolic: 60,
    pulse: 120,
    spo2: 94,
    allergies: ['Penicillin'],
    treatments: [{ name: 'Oxygen', dose: '10L mask' }],
  });
  assert.equal(
    text,
    'BP 90/60, Pulse 120, SpO2 94%, Allergy: Penicillin, Given: Oxygen 10L mask – sahi hai?'
  );
});

test('applyConfirmedUpdate appends timestamped vitals, stores allergies, and preserves pulse history', () => {
  const updated = applyConfirmedUpdate(
    INITIAL_TRIP_RECORD,
    {
      id: 'p1',
      createdAt: '19:45',
      bpSystolic: 84,
      bpDiastolic: 54,
      pulse: 132,
      spo2: 89,
      allergies: ['Penicillin'],
      treatments: [{ name: 'Tranexamic acid', dose: '1g IV' }],
      readbackText: 'BP 84/54, Pulse 132, SpO2 89%, Allergy: Penicillin – sahi hai?',
    },
    '19:45'
  );

  assert.equal(updated.vitalsTimeline.length, 4);
  assert.equal(updated.vitalsTimeline[3].time, '19:45');
  assert.equal(updated.vitalsTimeline[3].pulse, 132);
  assert.deepEqual(updated.allergies, ['Penicillin']);
  assert.equal(updated.given.length, 3);
  assert.equal(getMissingFields(updated).length, 0);
});

test('answerTimelineQuestion answers Last BP kab liya tha accurately', () => {
  const ans = answerTimelineQuestion('Last BP kab liya tha?', INITIAL_TRIP_RECORD);
  assert.ok(ans);
  assert.match(ans, /90\/60/);
  assert.match(ans, /19:42/);
});

test('createHandoverSummary includes advisory disclaimer, allergies, and full timeline', () => {
  const report = createHandoverSummary(INITIAL_TRIP_RECORD, INITIAL_PRE_ALERT);
  assert.equal(report.tripId, 'A-214');
  assert.equal(report.destinationHospital, 'City Trauma Centre');
  assert.match(report.advisoryNote, /Suggestion Only/i);
  assert.equal(report.vitalsTimeline.length, 3);
});
