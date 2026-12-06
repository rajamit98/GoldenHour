import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type Content,
  type FunctionDeclaration,
  type Part,
} from '@google/genai';
import {
  SAMPLE_HOSPITALS,
  answerTimelineQuestion,
  applyConfirmedUpdate,
  buildGoogleMapsDirectionsUrl,
  buildReadbackPrompt,
  createHandoverSummary,
  findBestHospital,
  formatTimeHHMM,
  getMissingFields,
  scoreSeverity,
} from '../src/lib/triageEngine.ts';
import type {
  HandoverReport,
  HospitalMatch,
  PreAlertState,
  ProposedUpdate,
  TriageRecord,
} from '../src/lib/types.ts';

let cachedAi: GoogleGenAI | null = null;
let cachedLiveAi: GoogleGenAI | null = null;

export function isVertexAiEnabled(): boolean {
  return (
    process.env.GOOGLE_GENAI_USE_VERTEXAI === 'true' &&
    Boolean(process.env.GOOGLE_CLOUD_PROJECT)
  );
}

export function getAi(): GoogleGenAI {
  if (!cachedAi) {
    if (isVertexAiEnabled()) {
      cachedAi = new GoogleGenAI({
        vertexai: true,
        project: process.env.GOOGLE_CLOUD_PROJECT,
        location: process.env.GOOGLE_CLOUD_LOCATION || 'asia-south1',
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
    } else {
      cachedAi = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
    }
  }
  return cachedAi;
}

// Live API (BidiGenerateContent) requires v1beta on @google/genai >= 3.x
export function getLiveAi(): GoogleGenAI {
  if (!cachedLiveAi) {
    if (isVertexAiEnabled()) {
      cachedLiveAi = new GoogleGenAI({
        vertexai: true,
        project: process.env.GOOGLE_CLOUD_PROJECT,
        location: process.env.GOOGLE_CLOUD_LOCATION || 'us-central1',
        apiVersion: 'v1beta',
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
    } else {
      cachedLiveAi = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        apiVersion: 'v1beta',
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
    }
  }
  return cachedLiveAi;
}

export const AGENT_TOOLS: FunctionDeclaration[] = [
  {
    name: 'update_record',
    description:
      'Extract patient demographics, incident, vitals (BP, pulse, SpO2), injuries, allergies, GCS/consciousness, or treatments given. Set confirmed=false FIRST whenever reporting new vitals, medicine doses, or allergies so the paramedic hears a spoken read-back ("sahi hai?"). Set confirmed=true ONLY when the paramedic explicitly confirms ("haan", "yes", "sahi hai", "confirm") to save pending data.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        confirmed: {
          type: Type.BOOLEAN,
          description:
            'Must be false when proposing new vitals/meds/allergies for read-back. Set true ONLY when paramedic explicitly confirms saving.',
        },
        age: { type: Type.NUMBER, description: 'Patient age in years' },
        gender: { type: Type.STRING, description: 'Patient gender (Male/Female/Other)' },
        incident: { type: Type.STRING, description: 'Incident type, e.g. Road traffic accident, Fall, Burns' },
        bpSystolic: { type: Type.NUMBER, description: 'Systolic BP in mmHg, e.g. 90' },
        bpDiastolic: { type: Type.NUMBER, description: 'Diastolic BP in mmHg, e.g. 60' },
        pulse: { type: Type.NUMBER, description: 'Heart rate / pulse in bpm' },
        spo2: { type: Type.NUMBER, description: 'SpO2 oxygen saturation percentage' },
        gcs: { type: Type.NUMBER, description: 'Glasgow Coma Scale score (3-15)' },
        consciousness: {
          type: Type.STRING,
          description: 'Consciousness state, e.g. Alert, Confused, Drowsy, Unconscious',
        },
        injuries: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'List of injuries or primary symptoms',
        },
        allergies: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Known drug or clinical allergies, e.g. Penicillin, Sulfa, None known',
        },
        treatments: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING, description: 'Medicine or intervention name' },
              dose: { type: Type.STRING, description: 'Dose or route, e.g. 10L/min mask, 1g IV' },
            },
            required: ['name'],
          },
          description: 'Treatments or medicines administered',
        },
      },
      required: ['confirmed'],
    },
  },
  {
    name: 'score_severity',
    description:
      'Evaluate current triage record using clinical rules and reasoning to compute triage severity (RED, YELLOW, GREEN), red flags (shock, stroke, cardiac, burns, severe head injury), and ER preparation items.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        clinicalNote: {
          type: Type.STRING,
          description: 'Optional brief clinical reasoning observation to attach to the assessment.',
        },
      },
    },
  },
  {
    name: 'find_hospital',
    description:
      'Find and rank best matching hospitals based on patient condition, required capability (trauma, cardiac, burns, neuro), ER readiness, and ETA, including Google Maps directions links.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        preferredCapability: {
          type: Type.STRING,
          description: 'Optional capability override: trauma, cardiac, burns, neuro, or general',
        },
      },
    },
  },
  {
    name: 'send_prealert',
    description:
      'Send a live pre-alert with the patient card, vitals, severity, ER prep checklist, and ETA to the selected hospital ER Dashboard.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        hospitalId: {
          type: Type.STRING,
          description:
            'Hospital ID: city-trauma, heartline-cardiac, metro-burns, or apollo-neuro-er. Defaults to best match if omitted.',
        },
      },
    },
  },
  {
    name: 'make_handover',
    description:
      'Compile the structured ambulance handover report for one-tap PDF download and answer handover timeline questions.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        triggerDownload: {
          type: Type.BOOLEAN,
          description: 'Set true when paramedic asks to generate/download the handover report.',
        },
      },
    },
  },
];

export const HOSPITAL_ER_TOOLS: FunctionDeclaration[] = [
  {
    name: 'er_prepare_resources',
    description:
      'Mark one or more hospital ER preparation resources (such as Trauma bay, CT, O-neg blood, Cath lab, Neuro OT, Burn ICU) as ready or pending for the incoming ambulance patient.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        items: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description:
            'List of preparation items to update (e.g. ["Trauma bay", "CT", "O-neg blood"]).',
        },
        ready: {
          type: Type.BOOLEAN,
          description: 'Set true when the ER team has prepared the items, false to mark pending.',
        },
      },
      required: ['items', 'ready'],
    },
  },
  {
    name: 'er_acknowledge_incoming',
    description:
      'Acknowledge the incoming ambulance pre-alert on behalf of the Hospital ER team and notify the paramedic that the ER is ready.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        note: {
          type: Type.STRING,
          description: 'Optional brief readiness note for the ambulance paramedic.',
        },
      },
    },
  },
  {
    name: 'make_handover',
    description:
      'Generate the incoming patient structured handover summary PDF for the ER doctor.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        triggerDownload: {
          type: Type.BOOLEAN,
          description: 'Set true when ER doctor requests downloading the handover PDF.',
        },
      },
    },
  },
];

export function buildSystemInstruction(
  record: TriageRecord,
  preAlert: PreAlertState,
  pendingUpdate: ProposedUpdate | null
): string {
  const missing = getMissingFields(record);
  const vitalsSummary =
    record.vitalsTimeline.length > 0
      ? record.vitalsTimeline
          .map(
            (v) =>
              `${v.time}: BP ${v.bpSystolic ?? '-'}/${v.bpDiastolic ?? '-'}, Pulse ${v.pulse ?? '-'}, SpO2 ${v.spo2 ?? '-'}%`
          )
          .join(' | ')
      : 'None recorded yet';

  const givenSummary =
    record.given.length > 0
      ? record.given.map((g) => `${g.name}${g.dose ? ` (${g.dose})` : ''} @ ${g.time}`).join(', ')
      : 'None';

  const pendingSummary = pendingUpdate
    ? `PENDING UNCONFIRMED UPDATE waiting for paramedic "haan": ${pendingUpdate.readbackText}`
    : 'No pending confirmation.';

  return `You are GoldenHour, a fast, calm, voice-first AI co-pilot for Indian ambulance paramedics.
Speak in concise, natural Hinglish (mix of simple Hindi and English medical terms) matching the paramedic's language (Hindi, English, or Hinglish). Keep every reply under 2 short sentences — paramedics are in a moving ambulance.

CORE WORKFLOW (Speak -> Understand -> Extract -> Confirm -> Act -> Handover):
1. VOICE-TO-TRIAGE + SPOKEN READ-BACK SAFETY RULE:
   - Whenever the paramedic reports NEW vitals (BP, pulse, SpO2), medicines/doses, or allergies, you MUST call update_record(confirmed=false) first and read back the values clearly ending with "sahi hai?" (Example: "BP 90/60, pulse 120 – sahi hai?").
   - NEVER save new vitals/meds/allergies with confirmed=true until the paramedic explicitly says "haan", "yes", "sahi hai", "theek hai", or "confirm".
   - If there is a PENDING UNCONFIRMED UPDATE and the paramedic says "haan" / "yes" / "sahi hai", call update_record(confirmed=true) immediately, then call score_severity() if severity changed.
2. MISSING FIELDS ONLY:
   - Only ask about genuinely missing fields when appropriate. Never re-ask fields already recorded.
   - Currently missing fields: ${missing.length > 0 ? missing.join(', ') : 'None (record complete)'}.
3. ADVISORY ONLY:
   - You only suggest severity flags, hospital matches, and ER prep. Final clinical decision always belongs to the paramedic and ER doctor.
4. TIMELINE Q&A:
   - If the paramedic asks questions like "Last BP kab liya tha?" or "Kya dawa di hai?", answer directly and concisely from the live record below with exact time.

CURRENT LIVE TRIP CONTEXT (Trip #${record.tripId}):
- Patient: ${record.gender ?? 'Unknown'}, Age: ${record.age ?? 'Missing'}, Incident: ${record.incident ?? 'Missing'}
- Vitals Timeline: ${vitalsSummary}
- Injuries: ${record.injuries.join(', ') || 'None'}
- Allergies: ${record.allergies.join(', ') || 'Missing / Not confirmed'}
- Consciousness / GCS: ${record.consciousness ?? 'Missing'} / GCS ${record.gcs ?? 'Missing'}
- Given: ${givenSummary}
- Current Severity: ${record.severity.level} — ${record.severity.headline}
- Pre-alert: ${preAlert.sent ? `Sent to ${preAlert.hospitalName} (ETA ${preAlert.etaMinutes} min)` : 'Not sent yet'}
- ${pendingSummary}`;
}

export interface ToolExecutionContext {
  record: TriageRecord;
  preAlert: PreAlertState;
  pendingUpdate: ProposedUpdate | null;
}

export interface ToolExecutionOutcome {
  toolResponse: Record<string, unknown>;
  nextRecord: TriageRecord;
  nextPreAlert: PreAlertState;
  nextPendingUpdate: ProposedUpdate | null;
  hospitalMatches?: HospitalMatch[];
  handoverReport?: HandoverReport;
  triggerPdfDownload?: boolean;
}

export function executeAgentTool(
  name: string,
  args: Record<string, unknown> | undefined,
  ctx: ToolExecutionContext
): ToolExecutionOutcome {
  let nextRecord = ctx.record;
  let nextPreAlert = ctx.preAlert;
  let nextPendingUpdate = ctx.pendingUpdate;
  let hospitalMatches: HospitalMatch[] | undefined;
  let handoverReport: HandoverReport | undefined;
  let triggerPdfDownload = false;

  const safeArgs = args ?? {};
  const nowTime = formatTimeHHMM();

  if (name === 'update_record') {
    const confirmed = Boolean(safeArgs.confirmed);

    const parsedAge = typeof safeArgs.age === 'number' ? safeArgs.age : undefined;
    const parsedGender = typeof safeArgs.gender === 'string' ? safeArgs.gender : undefined;
    const parsedIncident = typeof safeArgs.incident === 'string' ? safeArgs.incident : undefined;
    const parsedSys = typeof safeArgs.bpSystolic === 'number' ? safeArgs.bpSystolic : undefined;
    const parsedDia = typeof safeArgs.bpDiastolic === 'number' ? safeArgs.bpDiastolic : undefined;
    const parsedPulse = typeof safeArgs.pulse === 'number' ? safeArgs.pulse : undefined;
    const parsedSpo2 = typeof safeArgs.spo2 === 'number' ? safeArgs.spo2 : undefined;
    const parsedGcs = typeof safeArgs.gcs === 'number' ? safeArgs.gcs : undefined;
    const parsedConsciousness =
      typeof safeArgs.consciousness === 'string' ? safeArgs.consciousness : undefined;
    const parsedInjuries = Array.isArray(safeArgs.injuries)
      ? safeArgs.injuries.filter((x): x is string => typeof x === 'string')
      : undefined;
    const parsedAllergies = Array.isArray(safeArgs.allergies)
      ? safeArgs.allergies.filter((x): x is string => typeof x === 'string')
      : undefined;
    const parsedTreatments = Array.isArray(safeArgs.treatments)
      ? safeArgs.treatments
          .filter(
            (x): x is { name: string; dose?: string } =>
              Boolean(x) && typeof (x as { name?: unknown }).name === 'string'
          )
          .map((t) => ({ name: t.name, dose: typeof t.dose === 'string' ? t.dose : undefined }))
      : undefined;

    const hasNewSensitiveFields =
      parsedSys !== undefined ||
      parsedDia !== undefined ||
      parsedPulse !== undefined ||
      parsedSpo2 !== undefined ||
      (parsedAllergies !== undefined && parsedAllergies.length > 0) ||
      (parsedTreatments !== undefined && parsedTreatments.length > 0);

    const hasAnyArgs =
      parsedAge !== undefined ||
      parsedGender !== undefined ||
      parsedIncident !== undefined ||
      parsedSys !== undefined ||
      parsedPulse !== undefined ||
      parsedSpo2 !== undefined ||
      parsedGcs !== undefined ||
      parsedConsciousness !== undefined ||
      (parsedInjuries !== undefined && parsedInjuries.length > 0) ||
      (parsedAllergies !== undefined && parsedAllergies.length > 0) ||
      (parsedTreatments !== undefined && parsedTreatments.length > 0);

    if (confirmed && ctx.pendingUpdate && !hasNewSensitiveFields) {
      nextRecord = applyConfirmedUpdate(ctx.record, ctx.pendingUpdate, nowTime);
      nextPendingUpdate = null;
      return {
        toolResponse: {
          status: 'SAVED',
          savedAt: nowTime,
          severity: nextRecord.severity.level,
          flagHeadline: nextRecord.severity.headline,
          missingFields: getMissingFields(nextRecord),
        },
        nextRecord,
        nextPreAlert,
        nextPendingUpdate,
      };
    }

    if (confirmed && hasAnyArgs && !hasNewSensitiveFields) {
      const directUpdate: ProposedUpdate = {
        id: `upd-${Date.now()}`,
        createdAt: nowTime,
        age: parsedAge,
        gender: parsedGender,
        incident: parsedIncident,
        gcs: parsedGcs,
        consciousness: parsedConsciousness,
        injuries: parsedInjuries,
        readbackText: '',
      };
      nextRecord = applyConfirmedUpdate(ctx.record, directUpdate, nowTime);
      nextPendingUpdate = null;
      return {
        toolResponse: {
          status: 'SAVED',
          savedAt: nowTime,
          severity: nextRecord.severity.level,
          missingFields: getMissingFields(nextRecord),
        },
        nextRecord,
        nextPreAlert,
        nextPendingUpdate,
      };
    }

    if (hasAnyArgs) {
      const baseProposal = {
        age: parsedAge,
        gender: parsedGender,
        incident: parsedIncident,
        bpSystolic: parsedSys,
        bpDiastolic: parsedDia,
        pulse: parsedPulse,
        spo2: parsedSpo2,
        gcs: parsedGcs,
        consciousness: parsedConsciousness,
        injuries: parsedInjuries,
        allergies: parsedAllergies,
        treatments: parsedTreatments,
      };
      const readbackText = buildReadbackPrompt(baseProposal);
      nextPendingUpdate = {
        id: `prop-${Date.now()}`,
        createdAt: nowTime,
        ...baseProposal,
        readbackText,
      };

      return {
        toolResponse: {
          status: 'AWAITING_CONFIRMATION',
          readbackText,
          instruction:
            'Read back these values clearly to the paramedic and ask "sahi hai?" before saving.',
        },
        nextRecord,
        nextPreAlert,
        nextPendingUpdate,
      };
    }

    return {
      toolResponse: { status: 'NO_FIELDS_EXTRACTED' },
      nextRecord,
      nextPreAlert,
      nextPendingUpdate,
    };
  }

  if (name === 'score_severity') {
    const assessment = scoreSeverity(nextRecord);
    const clinicalNote =
      typeof safeArgs.clinicalNote === 'string' && safeArgs.clinicalNote.trim()
        ? safeArgs.clinicalNote.trim()
        : null;
    nextRecord = {
      ...nextRecord,
      severity: clinicalNote
        ? {
            ...assessment,
            reasoning: `${clinicalNote} · ${assessment.reasoning}`,
          }
        : assessment,
    };

    return {
      toolResponse: {
        level: nextRecord.severity.level,
        headline: nextRecord.severity.headline,
        flags: nextRecord.severity.flags,
        recommendedCapability: nextRecord.severity.recommendedCapability,
        prepareItems: nextRecord.severity.prepareItems,
      },
      nextRecord,
      nextPreAlert,
      nextPendingUpdate,
    };
  }

  if (name === 'find_hospital') {
    const preferred =
      typeof safeArgs.preferredCapability === 'string'
        ? safeArgs.preferredCapability.toLowerCase()
        : undefined;
    const recordForMatch =
      preferred && ['trauma', 'cardiac', 'burns', 'neuro', 'general'].includes(preferred)
        ? {
            ...nextRecord,
            severity: {
              ...nextRecord.severity,
              recommendedCapability: preferred as TriageRecord['severity']['recommendedCapability'],
            },
          }
        : nextRecord;

    hospitalMatches = findBestHospital(recordForMatch, SAMPLE_HOSPITALS);
    const top = hospitalMatches[0];
    return {
      toolResponse: {
        recommendedHospital: top
          ? {
              id: top.hospital.id,
              name: top.hospital.name,
              etaMinutes: top.hospital.etaMinutes,
              reason: top.reason,
              mapsUrl: top.mapsUrl,
            }
          : null,
        allMatches: hospitalMatches.map((m) => ({
          id: m.hospital.id,
          name: m.hospital.name,
          etaMinutes: m.hospital.etaMinutes,
          capabilities: m.hospital.capabilities,
          erStatus: m.hospital.erStatus,
        })),
      },
      nextRecord,
      nextPreAlert,
      nextPendingUpdate,
      hospitalMatches,
    };
  }

  if (name === 'send_prealert') {
    const requestedId = typeof safeArgs.hospitalId === 'string' ? safeArgs.hospitalId : undefined;
    const matches = findBestHospital(nextRecord, SAMPLE_HOSPITALS);
    const targetHospital =
      SAMPLE_HOSPITALS.find((h) => h.id === requestedId) ?? matches[0].hospital;

    const checklist: Record<string, boolean> = {};
    for (const item of nextRecord.severity.prepareItems) {
      checklist[item] = nextPreAlert.preparedChecklist[item] ?? false;
    }

    nextPreAlert = {
      sent: true,
      hospitalId: targetHospital.id,
      hospitalName: targetHospital.name,
      etaMinutes: targetHospital.etaMinutes,
      sentAt: nowTime,
      mapsUrl: buildGoogleMapsDirectionsUrl(targetHospital),
      erAcknowledged: false,
      preparedChecklist: checklist,
    };

    return {
      toolResponse: {
        status: 'PREALERT_SENT',
        hospitalName: targetHospital.name,
        etaMinutes: targetHospital.etaMinutes,
        sentAt: nowTime,
        mapsUrl: nextPreAlert.mapsUrl,
        prepareItems: nextRecord.severity.prepareItems,
      },
      nextRecord,
      nextPreAlert,
      nextPendingUpdate,
      hospitalMatches: matches,
    };
  }

  if (name === 'make_handover') {
    handoverReport = createHandoverSummary(nextRecord, nextPreAlert);
    triggerPdfDownload = safeArgs.triggerDownload !== false;
    return {
      toolResponse: {
        status: 'HANDOVER_READY',
        report: handoverReport,
      },
      nextRecord,
      nextPreAlert,
      nextPendingUpdate,
      handoverReport,
      triggerPdfDownload,
    };
  }

  if (name === 'er_prepare_resources') {
    const rawItems = Array.isArray(safeArgs.items)
      ? safeArgs.items.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];
    const ready = safeArgs.ready !== false;
    const nextChecklist: Record<string, boolean> = { ...nextPreAlert.preparedChecklist };
    const matchedLabels: string[] = [];

    for (const requested of rawItems) {
      const lowerReq = requested.trim().toLowerCase();
      const existingMatch = nextRecord.severity.prepareItems.find(
        (item) =>
          item.toLowerCase() === lowerReq ||
          item.toLowerCase().includes(lowerReq) ||
          lowerReq.includes(item.toLowerCase())
      );
      const key = existingMatch ?? requested.trim();
      nextChecklist[key] = ready;
      matchedLabels.push(key);
    }

    nextPreAlert = {
      ...nextPreAlert,
      preparedChecklist: nextChecklist,
    };

    return {
      toolResponse: {
        status: 'ER_RESOURCES_UPDATED',
        updatedItems: matchedLabels,
        ready,
        preparedChecklist: nextChecklist,
      },
      nextRecord,
      nextPreAlert,
      nextPendingUpdate,
    };
  }

  if (name === 'er_acknowledge_incoming') {
    const note = typeof safeArgs.note === 'string' ? safeArgs.note.trim() : '';
    nextPreAlert = {
      ...nextPreAlert,
      erAcknowledged: true,
      acknowledgedAt: nowTime,
    };

    return {
      toolResponse: {
        status: 'ER_ACKNOWLEDGED',
        hospitalName: nextPreAlert.hospitalName,
        acknowledgedAt: nowTime,
        note: note || 'ER team ready for incoming ambulance',
      },
      nextRecord,
      nextPreAlert,
      nextPendingUpdate,
    };
  }

  return {
    toolResponse: { error: `Unknown tool: ${name}` },
    nextRecord,
    nextPreAlert,
    nextPendingUpdate,
  };
}

export async function runTextAgentTurn(params: {
  utterance: string;
  history: Array<{ role: 'paramedic' | 'agent'; text: string }>;
  record: TriageRecord;
  preAlert: PreAlertState;
  pendingUpdate: ProposedUpdate | null;
}) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check Settings > Secrets to attach your API key.'
    );
  }

  let currentRecord = params.record;
  let currentPreAlert = params.preAlert;
  let currentPending = params.pendingUpdate;
  let latestMatches: HospitalMatch[] | undefined;
  let latestHandover: HandoverReport | undefined;
  let triggerPdfDownload = false;
  const toolsCalled: string[] = [];

  // Fast check for direct timeline Q&A hint passed to model context
  const directQaHint = answerTimelineQuestion(params.utterance, currentRecord);

  const systemInstruction =
    buildSystemInstruction(currentRecord, currentPreAlert, currentPending) +
    (directQaHint ? `\n\nDIRECT TIMELINE FACT FOR THIS QUESTION: ${directQaHint}` : '');

  const contents: Content[] = params.history.slice(-6).map((msg) => ({
    role: msg.role === 'paramedic' ? 'user' : 'model',
    parts: [{ text: msg.text }],
  }));
  contents.push({
    role: 'user',
    parts: [{ text: params.utterance }],
  });

  // Up to 2 tool-calling rounds
  let finalReply = '';
  for (let step = 0; step < 3; step++) {
    const response = await getAi().models.generateContent({
      model: 'gemini-4-hydrogen',
      contents,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: AGENT_TOOLS }],
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const modelContent = response.candidates?.[0]?.content;
    const calls = response.functionCalls;

    if (!calls || calls.length === 0) {
      finalReply = (response.text ?? '').trim();
      break;
    }

    if (modelContent) {
      contents.push(modelContent);
    }

    const responseParts: Part[] = [];
    for (const call of calls) {
      const fnName = call.name ?? 'unknown';
      toolsCalled.push(`${fnName}()`);
      const outcome = executeAgentTool(
        fnName,
        call.args as Record<string, unknown> | undefined,
        {
          record: currentRecord,
          preAlert: currentPreAlert,
          pendingUpdate: currentPending,
        }
      );

      currentRecord = outcome.nextRecord;
      currentPreAlert = outcome.nextPreAlert;
      currentPending = outcome.nextPendingUpdate;
      if (outcome.hospitalMatches) latestMatches = outcome.hospitalMatches;
      if (outcome.handoverReport) latestHandover = outcome.handoverReport;
      if (outcome.triggerPdfDownload) triggerPdfDownload = true;

      responseParts.push({
        functionResponse: {
          id: call.id,
          name: fnName,
          response: outcome.toolResponse,
        },
      });
    }

    contents.push({
      role: 'user',
      parts: responseParts,
    });
  }

  if (!finalReply) {
    finalReply = currentPending
      ? currentPending.readbackText
      : 'Update process ho gaya hai. Koi aur vitals ya instruction batayein?';
  }

  return {
    reply: finalReply,
    toolsCalled,
    record: currentRecord,
    preAlert: currentPreAlert,
    pendingUpdate: currentPending,
    hospitalMatches: latestMatches ?? findBestHospital(currentRecord, SAMPLE_HOSPITALS),
    handoverReport: latestHandover,
    triggerPdfDownload,
  };
}
