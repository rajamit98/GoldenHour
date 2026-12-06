import type {
  AuditEntry,
  ERPatientCard,
  HandoverReport,
  HospitalCapability,
  HospitalMatch,
  HospitalProfile,
  PreAlertState,
  ProposedUpdate,
  SeverityAssessment,
  TranscriptMessage,
  TriageLevel,
  TriageRecord,
  VitalEntry,
} from './types.ts';

export const SAMPLE_HOSPITALS: HospitalProfile[] = [
  {
    id: 'city-trauma',
    name: 'City Trauma Centre',
    shortName: 'City Trauma',
    area: 'Ring Road, Central Sector',
    etaMinutes: 11,
    distanceKm: 5.4,
    lat: 28.5672,
    lng: 77.21,
    capabilities: ['trauma', 'neuro', 'general'],
    resources: ['Level-1 Trauma Bay', '24x7 CT Scan', 'O-neg Blood Bank', 'Neurosurgery'],
    erStatus: 'Ready',
  },
  {
    id: 'heartline-cardiac',
    name: 'Heartline Cardiac Institute',
    shortName: 'Heartline Cardiac',
    area: 'Civil Lines',
    etaMinutes: 9,
    distanceKm: 4.1,
    lat: 28.6814,
    lng: 77.2226,
    capabilities: ['cardiac', 'general'],
    resources: ['24x7 Cath Lab', 'CCU', 'Thrombolysis Bay', 'ECG Telemetry'],
    erStatus: 'Ready',
  },
  {
    id: 'metro-burns',
    name: 'Metro Burns & Plastic Centre',
    shortName: 'Metro Burns',
    area: 'Safdarjung Enclave',
    etaMinutes: 14,
    distanceKm: 7.2,
    lat: 28.5647,
    lng: 77.1948,
    capabilities: ['burns', 'trauma', 'general'],
    resources: ['Dedicated Burns ICU', 'Airway Unit', 'Skin Bank', 'Fluid Resus Bay'],
    erStatus: 'Ready',
  },
  {
    id: 'apollo-neuro-er',
    name: 'Apex Neuro & Multi-Specialty ER',
    shortName: 'Apex Neuro ER',
    area: 'South Extension',
    etaMinutes: 13,
    distanceKm: 6.3,
    lat: 28.5733,
    lng: 77.2234,
    capabilities: ['neuro', 'cardiac', 'trauma', 'general'],
    resources: ['Stroke Unit', 'CT/MRI 24x7', 'Trauma Bay', 'Cath Lab'],
    erStatus: 'Busy',
  },
];

export function formatTimeHHMM(date: Date = new Date()): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function buildGoogleMapsDirectionsUrl(hospital: HospitalProfile): string {
  const dest = encodeURIComponent(`${hospital.name}, ${hospital.area}`);
  return `https://www.google.com/maps/dir/?api=1&destination=${hospital.lat},${hospital.lng}&destination_place_id=&query=${dest}&travelmode=driving`;
}

export function getLatestVitals(timeline: VitalEntry[]): {
  bpSystolic?: number;
  bpDiastolic?: number;
  pulse?: number;
  spo2?: number;
  lastBpTime?: string;
  lastPulseTime?: string;
  lastSpo2Time?: string;
  latestTime: string;
} {
  let bpSystolic: number | undefined;
  let bpDiastolic: number | undefined;
  let pulse: number | undefined;
  let spo2: number | undefined;
  let lastBpTime: string | undefined;
  let lastPulseTime: string | undefined;
  let lastSpo2Time: string | undefined;
  let latestTime = '--:--';

  for (const entry of timeline) {
    latestTime = entry.time;
    if (entry.bpSystolic !== undefined && entry.bpDiastolic !== undefined) {
      bpSystolic = entry.bpSystolic;
      bpDiastolic = entry.bpDiastolic;
      lastBpTime = entry.time;
    }
    if (entry.pulse !== undefined) {
      pulse = entry.pulse;
      lastPulseTime = entry.time;
    }
    if (entry.spo2 !== undefined) {
      spo2 = entry.spo2;
      lastSpo2Time = entry.time;
    }
  }

  return {
    bpSystolic,
    bpDiastolic,
    pulse,
    spo2,
    lastBpTime,
    lastPulseTime,
    lastSpo2Time,
    latestTime,
  };
}

export function scoreSeverity(
  input: Pick<TriageRecord, 'vitalsTimeline' | 'injuries' | 'consciousness' | 'gcs' | 'incident'>
): SeverityAssessment {
  const latest = getLatestVitals(input.vitalsTimeline);
  const textCorpus = [
    ...input.injuries,
    input.consciousness ?? '',
    input.incident ?? '',
  ]
    .join(' ')
    .toLowerCase();

  const flags: string[] = [];
  const prepareSet = new Set<string>();
  let level: TriageLevel = 'GREEN';
  let recommendedCapability: HospitalCapability = 'general';

  const shockIndex =
    latest.bpSystolic && latest.pulse && latest.bpSystolic > 0
      ? Number((latest.pulse / latest.bpSystolic).toFixed(2))
      : null;

  const isHypotensive = latest.bpSystolic !== undefined && latest.bpSystolic <= 90;
  const isTachycardic = latest.pulse !== undefined && latest.pulse >= 115;
  const isPossibleShock =
    (isHypotensive && isTachycardic) ||
    (latest.bpSystolic !== undefined && latest.bpSystolic < 85) ||
    (shockIndex !== null && shockIndex >= 1.1);

  const hasHeadInjury = /\b(head|skull|tbi|sir|brain)\b/.test(textCorpus);
  const isAltered =
    (input.gcs !== null && input.gcs <= 13) ||
    /\b(confused|unconscious|behosh|drowsy|unresponsive|seizure)\b/.test(textCorpus);
  const isSevereHypoxia = latest.spo2 !== undefined && latest.spo2 < 90;
  const isModerateHypoxia =
    latest.spo2 !== undefined && latest.spo2 >= 90 && latest.spo2 <= 93;

  const isBurns = /\b(burn|burns|jal|jalna|fire|acid|scald)\b/.test(textCorpus);
  const isCardiac = /\b(chest pain|heart|cardiac|mi|stemi|angina|sweating|palpitation|seene)\b/.test(
    textCorpus
  );
  const isStroke = /\b(stroke|slurred|facial droop|weakness one side|paralysis|hemiplegia)\b/.test(
    textCorpus
  );
  const isFractureOrModTrauma = /\b(fracture|haddi|dislocat\w*|laceration|deep cut|bleeding)\b/.test(
    textCorpus
  );

  // Critical RED conditions
  if (isPossibleShock) {
    level = 'RED';
    flags.push(
      `Possible hypovolaemic shock (BP ${latest.bpSystolic}/${latest.bpDiastolic}, Pulse ${latest.pulse}${shockIndex ? `, SI ${shockIndex}` : ''})`
    );
    prepareSet.add('Trauma bay');
    prepareSet.add('CT');
    prepareSet.add('O-neg blood');
    recommendedCapability = 'trauma';
  }

  if (hasHeadInjury) {
    if (isAltered) {
      level = 'RED';
      flags.push(`Head injury with confusion${input.gcs ? ` (GCS ~${input.gcs})` : ''}`);
    } else if (level !== 'RED') {
      level = 'YELLOW';
      flags.push('Head injury — close neuro monitoring advised');
    }
    prepareSet.add('Trauma bay');
    prepareSet.add('CT');
    if (recommendedCapability === 'general') {
      recommendedCapability = 'trauma';
    }
  }

  if (isStroke) {
    level = 'RED';
    flags.push('Possible acute stroke — urgent CT head & thrombolysis window check');
    prepareSet.add('CT');
    prepareSet.add('Stroke team');
    recommendedCapability = 'neuro';
  }

  if (isCardiac) {
    level = 'RED';
    flags.push('Possible acute cardiac event — 12-lead ECG & cath lab readiness');
    prepareSet.add('Cath lab');
    prepareSet.add('12-lead ECG');
    prepareSet.add('Cardiac monitor');
    recommendedCapability = 'cardiac';
  }

  if (isBurns) {
    level = 'RED';
    flags.push('Significant burns — airway & fluid resuscitation priority');
    prepareSet.add('Burns ICU');
    prepareSet.add('Airway kit');
    prepareSet.add('IV fluids');
    recommendedCapability = 'burns';
  }

  if (isSevereHypoxia) {
    level = 'RED';
    flags.push(`Severe hypoxia (SpO2 ${latest.spo2}%) — high-flow O2 / airway prep`);
    prepareSet.add('Airway / Intubation tray');
  } else if (isModerateHypoxia) {
    if (level === 'GREEN') level = 'YELLOW';
    flags.push(`Borderline SpO2 (${latest.spo2}%) — monitor oxygenation`);
    prepareSet.add('Oxygen supply');
  }

  if (input.gcs !== null && input.gcs <= 8) {
    level = 'RED';
    flags.push(`Critical GCS ${input.gcs} — airway protection needed`);
    prepareSet.add('Airway / Intubation tray');
    prepareSet.add('CT');
  }

  if (level === 'GREEN') {
    if (isFractureOrModTrauma || (latest.pulse !== undefined && latest.pulse >= 105)) {
      level = 'YELLOW';
      flags.push('Moderate trauma / urgent ER evaluation advised');
      prepareSet.add('ER bay');
      prepareSet.add('X-ray');
      if (recommendedCapability === 'general') {
        recommendedCapability = 'trauma';
      }
    } else {
      flags.push('Vitals stable — standard ER assessment');
      prepareSet.add('Fast-track bay');
      prepareSet.add('Dressing kit');
    }
  }

  // Build crisp headline + short wireframe AI flag
  let headline = 'GREEN: Vitals stable. Standard ER care.';
  let shortFlag = 'Stable — standard ER care';
  if (level === 'RED') {
    if (isPossibleShock) {
      headline = 'RED FLAG: Possible shock. Trauma centre recommended.';
      shortFlag = 'Possible hypovolaemic shock';
    } else if (isCardiac) {
      headline = 'RED FLAG: Possible cardiac event. Cardiac centre recommended.';
      shortFlag = 'Possible acute cardiac event';
    } else if (isBurns) {
      headline = 'RED FLAG: Major burns alert. Burns centre recommended.';
      shortFlag = 'Major thermal burns — airway & fluid priority';
    } else if (isStroke) {
      headline = 'RED FLAG: Possible stroke. Neuro / CT centre recommended.';
      shortFlag = 'Possible acute stroke';
    } else if (hasHeadInjury && isAltered) {
      headline = 'RED FLAG: Severe head injury. Trauma & CT centre recommended.';
      shortFlag = 'Head injury with altered consciousness';
    } else {
      headline = 'RED FLAG: Critical patient. Immediate resuscitation bay needed.';
      shortFlag = 'Critical vitals — immediate resuscitation';
    }
  } else if (level === 'YELLOW') {
    headline = 'YELLOW: Urgent evaluation needed. Stable for transport.';
    shortFlag = 'Urgent trauma — stable for transport';
  }

  const prepareItems = Array.from(prepareSet);
  const reasoning =
    flags.join(' • ') + ' (Advisory only — final decision paramedic aur ER doctor ka.)';

  return {
    level,
    headline,
    shortFlag,
    flags,
    recommendedCapability,
    prepareItems,
    reasoning,
  };
}

export function findBestHospital(
  record: Pick<TriageRecord, 'severity' | 'injuries' | 'incident'>,
  hospitals: HospitalProfile[] = SAMPLE_HOSPITALS
): HospitalMatch[] {
  const needed = record.severity.recommendedCapability;
  const isCritical = record.severity.level === 'RED';

  const matches = hospitals.map((hospital) => {
    let score = 50;
    const reasons: string[] = [];

    if (hospital.capabilities.includes(needed)) {
      score += 40;
      reasons.push(`${needed.toUpperCase()} capability`);
    } else if (hospital.capabilities.includes('trauma') && needed === 'neuro') {
      score += 20;
      reasons.push('Trauma + CT backup');
    }

    if (hospital.erStatus === 'Ready') {
      score += 12;
      reasons.push('ER Ready');
    } else {
      score -= 8;
      reasons.push('ER Busy');
    }

    const etaWeight = isCritical ? 1.8 : 1.0;
    score -= Math.round(hospital.etaMinutes * etaWeight);
    reasons.push(`ETA ${hospital.etaMinutes} min`);

    return {
      hospital,
      score,
      reason: reasons.join(' · '),
      mapsUrl: buildGoogleMapsDirectionsUrl(hospital),
      recommended: false,
    };
  });

  matches.sort((a, b) => b.score - a.score);
  if (matches.length > 0) {
    matches[0].recommended = true;
  }
  return matches;
}

export function getMissingFields(record: TriageRecord): string[] {
  const missing: string[] = [];
  const latest = getLatestVitals(record.vitalsTimeline);

  if (record.age === null) missing.push('Age');
  if (!record.incident) missing.push('Incident');
  if (latest.bpSystolic === undefined) missing.push('BP');
  if (latest.pulse === undefined) missing.push('Pulse');
  if (latest.spo2 === undefined) missing.push('SpO2');
  if (record.gcs === null) missing.push('GCS');
  if (record.injuries.length === 0) missing.push('Injuries');
  if (record.allergies.length === 0) missing.push('Allergies');
  if (record.given.length === 0) missing.push('Treatment Given');

  return missing;
}

export function buildReadbackPrompt(
  update: Omit<ProposedUpdate, 'id' | 'createdAt' | 'readbackText'>
): string {
  const parts: string[] = [];
  if (update.bpSystolic !== undefined && update.bpDiastolic !== undefined) {
    parts.push(`BP ${update.bpSystolic}/${update.bpDiastolic}`);
  }
  if (update.pulse !== undefined) {
    parts.push(`Pulse ${update.pulse}`);
  }
  if (update.spo2 !== undefined) {
    parts.push(`SpO2 ${update.spo2}%`);
  }
  if (update.gcs !== undefined) {
    parts.push(`GCS ${update.gcs}`);
  }
  if (update.age !== undefined) {
    parts.push(`Age ${update.age}`);
  }
  if (update.consciousness) {
    parts.push(update.consciousness);
  }
  if (update.injuries && update.injuries.length > 0) {
    parts.push(update.injuries.join(', '));
  }
  if (update.allergies && update.allergies.length > 0) {
    parts.push(`Allergy: ${update.allergies.join(', ')}`);
  }
  if (update.treatments && update.treatments.length > 0) {
    const meds = update.treatments.map((t) => (t.dose ? `${t.name} ${t.dose}` : t.name));
    parts.push(`Given: ${meds.join(', ')}`);
  }

  if (parts.length === 0) {
    return 'Update confirm karein – sahi hai?';
  }
  return `${parts.join(', ')} – sahi hai?`;
}

export function applyConfirmedUpdate(
  record: TriageRecord,
  update: ProposedUpdate,
  timestamp: string = formatTimeHHMM()
): TriageRecord {
  const nextVitals = [...record.vitalsTimeline];
  const hasVitals =
    (update.bpSystolic !== undefined && update.bpDiastolic !== undefined) ||
    update.pulse !== undefined ||
    update.spo2 !== undefined;

  if (hasVitals) {
    nextVitals.push({
      id: `v-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      time: timestamp,
      bpSystolic: update.bpSystolic,
      bpDiastolic: update.bpDiastolic,
      pulse: update.pulse,
      spo2: update.spo2,
    });
  }

  const injurySet = new Set(record.injuries.map((i) => i.trim()));
  for (const inj of update.injuries ?? []) {
    const trimmed = inj.trim();
    if (trimmed) injurySet.add(trimmed);
  }

  const allergySet = new Set(record.allergies.map((a) => a.trim()));
  for (const al of update.allergies ?? []) {
    const trimmed = al.trim();
    if (trimmed) allergySet.add(trimmed);
  }

  const nextGiven = [...record.given];
  for (const tr of update.treatments ?? []) {
    const exists = nextGiven.some(
      (g) =>
        g.name.toLowerCase() === tr.name.toLowerCase() &&
        (g.dose ?? '').toLowerCase() === (tr.dose ?? '').toLowerCase()
    );
    if (!exists && tr.name.trim()) {
      nextGiven.push({
        id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        time: timestamp,
        name: tr.name.trim(),
        dose: tr.dose?.trim() || undefined,
      });
    }
  }

  const updatedBase: TriageRecord = {
    ...record,
    updatedAt: timestamp,
    age: update.age !== undefined ? update.age : record.age,
    gender: update.gender !== undefined ? update.gender : record.gender,
    incident: update.incident !== undefined ? update.incident : record.incident,
    consciousness: update.consciousness !== undefined ? update.consciousness : record.consciousness,
    gcs: update.gcs !== undefined ? update.gcs : record.gcs,
    vitalsTimeline: nextVitals,
    injuries: Array.from(injurySet),
    allergies: Array.from(allergySet),
    given: nextGiven,
  };

  return {
    ...updatedBase,
    severity: scoreSeverity(updatedBase),
  };
}

export function answerTimelineQuestion(question: string, record: TriageRecord): string | null {
  const q = question.toLowerCase();
  const latest = getLatestVitals(record.vitalsTimeline);

  if (/\bbp\b|blood pressure/.test(q) && /kab|last|when|time|kitna|what/.test(q)) {
    if (latest.bpSystolic !== undefined && latest.bpDiastolic !== undefined) {
      return `Last BP ${latest.bpSystolic}/${latest.bpDiastolic} tha, ${latest.lastBpTime} baje liya gaya tha.`;
    }
    return 'Abhi tak BP record nahi hua hai.';
  }

  if (/pulse|heart rate|hr/.test(q) && /kab|last|when|time|kitna|what/.test(q)) {
    if (latest.pulse !== undefined) {
      return `Last Pulse ${latest.pulse} bpm tha, ${latest.lastPulseTime} baje record hua.`;
    }
    return 'Abhi tak Pulse record nahi hua hai.';
  }

  if (/spo2|oxygen|saturation/.test(q) && /kab|last|when|time|kitna|what/.test(q)) {
    if (latest.spo2 !== undefined) {
      return `Last SpO2 ${latest.spo2}% tha, ${latest.lastSpo2Time} baje liya gaya.`;
    }
    return 'Abhi tak SpO2 record nahi hua hai.';
  }

  if (/allerg/.test(q)) {
    if (record.allergies.length === 0) {
      return 'Abhi tak koi allergy confirm nahi hui hai.';
    }
    return `Recorded allergies: ${record.allergies.join(', ')}.`;
  }

  if (/dawa|medicine|given|treatment|iv|diya/.test(q) && /kya|what|kab|when|list/.test(q)) {
    if (record.given.length === 0) {
      return 'Abhi tak koi treatment record nahi hua hai.';
    }
    const list = record.given
      .map((g) => `${g.name}${g.dose ? ` (${g.dose})` : ''} @ ${g.time}`)
      .join(', ');
    return `Given treatments: ${list}.`;
  }

  return null;
}

export function createHandoverSummary(
  record: TriageRecord,
  preAlert: PreAlertState
): HandoverReport {
  const patientParts = [
    record.gender ?? 'Unknown gender',
    record.age !== null ? `~${record.age} yrs` : 'Age unknown',
  ];

  return {
    generatedAt: formatTimeHHMM(),
    tripId: record.tripId,
    ambulanceUnit: record.ambulanceUnit,
    destinationHospital: preAlert.hospitalName,
    etaMinutes: preAlert.etaMinutes,
    severity: record.severity.level,
    patientLine: patientParts.join(', '),
    incident: record.incident ?? 'Not specified',
    vitalsTimeline: record.vitalsTimeline,
    injuries: record.injuries,
    allergies: record.allergies,
    gcs:
      record.gcs !== null
        ? `GCS ~${record.gcs} (${record.consciousness ?? 'Assessed'})`
        : (record.consciousness ?? 'Not recorded'),
    given: record.given,
    aiFlags: record.severity.flags,
    prepareItems: record.severity.prepareItems,
    advisoryNote:
      'GoldenHour AI Co-Pilot Suggestion Only — Final clinical assessment and decisions remain with the paramedic and ER physician.',
  };
}

export function buildLiveERCard(record: TriageRecord, preAlert: PreAlertState): ERPatientCard {
  const latest = getLatestVitals(record.vitalsTimeline);
  const demoParts: string[] = [];
  if (record.gender) demoParts.push(record.gender);
  if (record.age !== null) demoParts.push(`~${record.age}`);
  const demographics = demoParts.length > 0 ? demoParts.join(', ') : 'Age pending';

  const summaryParts = [
    record.injuries.slice(0, 2).join(', ') || record.incident || 'Incoming trauma',
    record.consciousness ? record.consciousness.toLowerCase() : null,
  ].filter(Boolean);

  return {
    id: `er-${record.tripId}`,
    tripId: record.tripId,
    isLiveTrip: true,
    severity: record.severity.level,
    etaMinutes: preAlert.etaMinutes,
    demographics,
    incident: record.incident ?? 'Emergency transport',
    summaryLine: summaryParts.join(', '),
    hospitalName: preAlert.hospitalName,
    latestVitals: {
      bp:
        latest.bpSystolic !== undefined && latest.bpDiastolic !== undefined
          ? `${latest.bpSystolic}/${latest.bpDiastolic}`
          : undefined,
      pulse: latest.pulse,
      spo2: latest.spo2,
      time: latest.latestTime,
    },
    vitalsTimeline: record.vitalsTimeline,
    gcs: record.gcs,
    consciousness: record.consciousness,
    injuries: record.injuries,
    allergies: record.allergies,
    given: record.given,
    aiFlag: record.severity.headline,
    aiFlagShort: record.severity.shortFlag,
    prepareItems: record.severity.prepareItems,
    updatedAt: record.updatedAt,
    erAcknowledged: preAlert.erAcknowledged,
    preparedChecklist: preAlert.preparedChecklist,
  };
}

// Seed state aligned directly with the GoldenHour wireframe (Trip #A-214)
const initialBaseRecord: Omit<TriageRecord, 'severity'> = {
  tripId: 'A-214',
  ambulanceUnit: 'ALS-07',
  updatedAt: '19:42',
  age: 50,
  gender: 'Male',
  incident: 'Road traffic accident',
  vitalsTimeline: [
    {
      id: 'v-init-1',
      time: '19:36',
      bpSystolic: 104,
      bpDiastolic: 68,
      pulse: 102,
      spo2: 96,
    },
    {
      id: 'v-init-2',
      time: '19:39',
      bpSystolic: 96,
      bpDiastolic: 64,
      pulse: 112,
      spo2: 95,
    },
    {
      id: 'v-init-3',
      time: '19:42',
      bpSystolic: 90,
      bpDiastolic: 60,
      pulse: 120,
      spo2: 94,
    },
  ],
  injuries: ['Head injury'],
  allergies: [],
  consciousness: 'Confused',
  gcs: 13,
  given: [
    { id: 't-init-1', time: '19:40', name: 'Oxygen', dose: '10L/min mask' },
    { id: 't-init-2', time: '19:41', name: 'IV line', dose: '18G RL 500ml' },
  ],
};

export const INITIAL_TRIP_RECORD: TriageRecord = {
  ...initialBaseRecord,
  severity: scoreSeverity(initialBaseRecord),
};

export const INITIAL_PRE_ALERT: PreAlertState = {
  sent: true,
  hospitalId: SAMPLE_HOSPITALS[0].id,
  hospitalName: SAMPLE_HOSPITALS[0].name,
  etaMinutes: SAMPLE_HOSPITALS[0].etaMinutes,
  sentAt: '19:42',
  mapsUrl: buildGoogleMapsDirectionsUrl(SAMPLE_HOSPITALS[0]),
  erAcknowledged: false,
  preparedChecklist: {
    'Trauma bay': true,
    CT: false,
    'O-neg blood': false,
  },
};

export const INITIAL_TRANSCRIPT: TranscriptMessage[] = [
  {
    id: 'm-1',
    role: 'paramedic',
    text: 'BP 90 by 60, pulse 120, head injury, confused...',
    time: '19:42',
  },
  {
    id: 'm-2',
    role: 'agent',
    text: 'BP 90/60, pulse 120 – sahi hai?',
    time: '19:42',
    toolUsed: 'update_record()',
  },
  {
    id: 'm-3',
    role: 'paramedic',
    text: 'Haan, sahi.',
    time: '19:42',
  },
  {
    id: 'm-4',
    role: 'agent',
    text: 'Saved. RED FLAG: Possible shock — City Trauma Centre (ETA 11 min) par pre-alert bhej diya hai. Koi known allergy hai?',
    time: '19:42',
    toolUsed: 'score_severity() · send_prealert()',
  },
];

export const INITIAL_AUDIT_LOG: AuditEntry[] = [
  {
    id: 'aud-1',
    time: '19:41',
    actor: 'Paramedic',
    action: 'Spoke initial vitals & treatments (Oxygen, IV line)',
  },
  {
    id: 'aud-2',
    time: '19:42',
    actor: 'GoldenHour Agent',
    action: 'Read-back gate confirmed: BP 90/60, Pulse 120, SpO2 94%',
  },
  {
    id: 'aud-3',
    time: '19:42',
    actor: 'GoldenHour Agent',
    action: 'Scored RED (Possible hypovolaemic shock) → Pre-alert sent to City Trauma Centre',
  },
];

export const INITIAL_OTHER_ER_PATIENTS: ERPatientCard[] = [
  {
    id: 'er-B-108',
    tripId: 'B-108',
    severity: 'YELLOW',
    etaMinutes: 18,
    demographics: 'Female, 34',
    incident: 'Two-wheeler slip',
    summaryLine: 'Fracture, stable',
    hospitalName: 'City Trauma Centre',
    latestVitals: {
      bp: '118/76',
      pulse: 94,
      spo2: 98,
      time: '19:38',
    },
    vitalsTimeline: [
      { id: 'ov-1', time: '19:32', bpSystolic: 120, bpDiastolic: 78, pulse: 96, spo2: 98 },
      { id: 'ov-2', time: '19:38', bpSystolic: 118, bpDiastolic: 76, pulse: 94, spo2: 98 },
    ],
    gcs: 15,
    consciousness: 'Alert',
    injuries: ['Closed right tibia fracture'],
    allergies: ['None known'],
    given: [
      { id: 'o-1', time: '19:35', name: 'Splint applied' },
      { id: 'o-2', time: '19:37', name: 'Tramadol', dose: '50mg IV' },
    ],
    aiFlag: 'YELLOW: Stable isolated limb fracture. Ortho & X-ray advised.',
    aiFlagShort: 'Isolated fracture, haemodynamically stable',
    prepareItems: ['Ortho bay', 'X-ray', 'Analgesia'],
    updatedAt: '19:38',
    erAcknowledged: true,
    preparedChecklist: {
      'Ortho bay': true,
      'X-ray': true,
      Analgesia: false,
    },
  },
  {
    id: 'er-C-302',
    tripId: 'C-302',
    severity: 'GREEN',
    etaMinutes: 25,
    demographics: 'Male, 22',
    incident: 'Minor glass laceration',
    summaryLine: 'Minor cut',
    hospitalName: 'City Trauma Centre',
    latestVitals: {
      bp: '122/78',
      pulse: 80,
      spo2: 99,
      time: '19:35',
    },
    vitalsTimeline: [
      { id: 'gv-1', time: '19:35', bpSystolic: 122, bpDiastolic: 78, pulse: 80, spo2: 99 },
    ],
    gcs: 15,
    consciousness: 'Alert',
    injuries: ['Superficial forearm cut (4 cm)'],
    allergies: ['None known'],
    given: [{ id: 'o-3', time: '19:34', name: 'Pressure dressing' }],
    aiFlag: 'GREEN: Vitals stable. Minor laceration repair.',
    aiFlagShort: 'Minor laceration, vitals normal',
    prepareItems: ['Fast-track bay', 'Suture tray', 'TT vaccine'],
    updatedAt: '19:35',
    erAcknowledged: true,
    preparedChecklist: {
      'Fast-track bay': true,
      'Suture tray': false,
      'TT vaccine': false,
    },
  },
];

export const EMPTY_TRIP_TEMPLATE = (tripId: string): TriageRecord => {
  const base: Omit<TriageRecord, 'severity'> = {
    tripId,
    ambulanceUnit: 'ALS-07',
    updatedAt: formatTimeHHMM(),
    age: null,
    gender: null,
    incident: null,
    vitalsTimeline: [],
    injuries: [],
    allergies: [],
    consciousness: null,
    gcs: null,
    given: [],
  };
  return {
    ...base,
    severity: scoreSeverity(base),
  };
};
