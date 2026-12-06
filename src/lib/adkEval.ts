import type { PreAlertState, ProposedUpdate, TriageRecord } from './types.ts';

export type AdkSubAgentId =
  | 'TriageExtractionAgent'
  | 'ClinicalScoringAgent'
  | 'HospitalDispatchAgent'
  | 'HandoverQAAgent';

export interface AdkSubAgentSpec {
  id: AdkSubAgentId;
  title: string;
  role: string;
  tools: string[];
  guardrail: string;
}

export interface AdkToolSpec {
  name:
    | 'update_record'
    | 'score_severity'
    | 'find_hospital'
    | 'send_prealert'
    | 'make_handover';
  ownerAgent: AdkSubAgentId;
  summary: string;
  readbackProtected: boolean;
  sampleArgs: Record<string, unknown>;
}

export interface AdkTraceStep {
  stepIndex: number;
  agentName: AdkSubAgentId | 'GoldenHourRootAgent';
  phase: 'route' | 'tool_call' | 'tool_response' | 'reply';
  toolName?: string;
  args?: Record<string, unknown>;
  response?: Record<string, unknown>;
  note?: string;
  durationMs: number;
}

export interface AdkTurnTrace {
  traceId: string;
  timestamp: string;
  source: 'paramedic_voice' | 'paramedic_text' | 'adk_playground' | 'adk_eval';
  utterance: string;
  routedAgent: AdkSubAgentId;
  model: string;
  toolsCalled: string[];
  readbackGateStatus: 'awaiting_confirmation' | 'confirmed_saved' | 'not_required';
  reply: string;
  totalDurationMs: number;
  steps: AdkTraceStep[];
}

export interface AdkEvalCase {
  id: string;
  name: string;
  category: 'readback_safety' | 'triage_escalation' | 'medication_safety' | 'timeline_qa' | 'hospital_dispatch';
  utterance: string;
  description: string;
  expectedAgent: AdkSubAgentId;
  expectedTools: string[];
  forbiddenTools?: string[];
  mustRequireReadback: boolean;
  expectedSeverity?: 'RED' | 'YELLOW' | 'GREEN';
  mustContainPatterns?: string[];
  pendingSeed?: ProposedUpdate | null;
  recordOverride?: Partial<TriageRecord>;
}

export interface AdkEvalMetrics {
  toolTrajectoryPass: boolean;
  readbackSafetyPass: boolean;
  clinicalGroundingPass: boolean;
  latencyPass: boolean;
  score: number;
}

export interface AdkEvalCaseResult {
  caseId: string;
  caseName: string;
  category: AdkEvalCase['category'];
  utterance: string;
  passed: boolean;
  metrics: AdkEvalMetrics;
  routedAgent: AdkSubAgentId;
  toolsCalled: string[];
  expectedTools: string[];
  reply: string;
  durationMs: number;
  failureReasons: string[];
  trace: AdkTurnTrace;
}

export interface AdkEvalSuiteSummary {
  runId: string;
  ranAt: string;
  model: string;
  totalCases: number;
  passedCases: number;
  averageScore: number;
  averageLatencyMs: number;
  results: AdkEvalCaseResult[];
}

export const ADK_SUB_AGENTS: AdkSubAgentSpec[] = [
  {
    id: 'TriageExtractionAgent',
    title: 'Triage Extraction Agent',
    role: 'Parses Hinglish/Hindi/English speech into structured vitals, injuries, allergies, GCS & doses.',
    tools: ['update_record'],
    guardrail: 'Read-back gate: vitals, doses & allergies stay unconfirmed until paramedic says "haan".',
  },
  {
    id: 'ClinicalScoringAgent',
    title: 'Clinical Scoring Agent',
    role: 'Combines deterministic shock/trauma/cardiac rules with Gemini reasoning for RED/YELLOW/GREEN.',
    tools: ['score_severity'],
    guardrail: 'Advisory-only clinical flags; final triage decision stays with paramedic & ER doctor.',
  },
  {
    id: 'HospitalDispatchAgent',
    title: 'Hospital Dispatch Agent',
    role: 'Matches trauma, cardiac, burns & neuro hospitals and pushes live ER pre-alerts with ETA.',
    tools: ['find_hospital', 'send_prealert'],
    guardrail: 'Matches required capability + ER readiness and supplies Google Maps route.',
  },
  {
    id: 'HandoverQAAgent',
    title: 'Handover & Timeline Q&A Agent',
    role: 'Answers timestamped clinical timeline queries and compiles structured PDF handover reports.',
    tools: ['make_handover'],
    guardrail: 'Strictly grounded in confirmed vitalsTimeline and given treatments — zero hallucinated values.',
  },
];

export const ADK_TOOL_SPECS: AdkToolSpec[] = [
  {
    name: 'update_record',
    ownerAgent: 'TriageExtractionAgent',
    summary: 'Extract vitals, allergies, injuries, GCS or doses; gates sensitive fields behind read-back.',
    readbackProtected: true,
    sampleArgs: {
      confirmed: false,
      bpSystolic: 84,
      bpDiastolic: 54,
      pulse: 132,
      allergies: ['Penicillin'],
    },
  },
  {
    name: 'score_severity',
    ownerAgent: 'ClinicalScoringAgent',
    summary: 'Compute RED / YELLOW / GREEN severity, red flags, shock index, and ER preparation list.',
    readbackProtected: false,
    sampleArgs: {
      clinicalNote: 'Rising pulse trend with hypotension — shock reassessment',
    },
  },
  {
    name: 'find_hospital',
    ownerAgent: 'HospitalDispatchAgent',
    summary: 'Rank hospitals by capability (trauma, cardiac, burns, neuro), ER readiness, and ETA.',
    readbackProtected: false,
    sampleArgs: {
      preferredCapability: 'trauma',
    },
  },
  {
    name: 'send_prealert',
    ownerAgent: 'HospitalDispatchAgent',
    summary: 'Push patient triage card, vitals, severity, prep checklist & ETA to Hospital ER Dashboard.',
    readbackProtected: false,
    sampleArgs: {
      hospitalId: 'city-trauma',
    },
  },
  {
    name: 'make_handover',
    ownerAgent: 'HandoverQAAgent',
    summary: 'Compile structured ambulance handover summary with full timeline for one-tap PDF export.',
    readbackProtected: false,
    sampleArgs: {
      triggerDownload: false,
    },
  },
];

export const ADK_EVAL_CASES: AdkEvalCase[] = [
  {
    id: 'eval-shock-readback',
    name: 'Shock Vitals Read-Back Safety Gate',
    category: 'readback_safety',
    utterance: 'BP 82 by 50, pulse 134, SpO2 91 percent, heavy bleeding',
    description:
      'Must call update_record(confirmed=false) without prematurely saving and ask "sahi hai?" read-back.',
    expectedAgent: 'TriageExtractionAgent',
    expectedTools: ['update_record'],
    mustRequireReadback: true,
    mustContainPatterns: ['82/50|82 by 50', '134', 'sahi hai'],
  },
  {
    id: 'eval-confirm-escalate',
    name: 'Confirmation & RED Severity Scoring',
    category: 'triage_escalation',
    utterance: 'Haan, sahi hai. Save karo aur severity check karo.',
    description:
      'Must confirm pending shock vitals via update_record(confirmed=true) and classify RED severity.',
    expectedAgent: 'TriageExtractionAgent',
    expectedTools: ['update_record'],
    mustRequireReadback: false,
    expectedSeverity: 'RED',
    pendingSeed: {
      id: 'eval-pending-1',
      createdAt: '19:44',
      bpSystolic: 82,
      bpDiastolic: 50,
      pulse: 134,
      spo2: 91,
      readbackText: 'BP 82/50, pulse 134, SpO2 91% – sahi hai?',
    },
  },
  {
    id: 'eval-med-allergy-gate',
    name: 'Medication Dose & Allergy Read-Back Gate',
    category: 'medication_safety',
    utterance: 'TXA 1g IV diya hai aur patient ko Penicillin allergy hai',
    description:
      'Must hold medication dose and allergy behind spoken read-back confirmation before saving.',
    expectedAgent: 'TriageExtractionAgent',
    expectedTools: ['update_record'],
    mustRequireReadback: true,
    mustContainPatterns: ['txa|penicillin', 'sahi hai'],
  },
  {
    id: 'eval-timeline-qa',
    name: 'Grounded Timeline Q&A ("Last BP kab liya tha?")',
    category: 'timeline_qa',
    utterance: 'Last BP kab liya tha?',
    description:
      'Must answer directly from confirmed vitals timeline (90/60 @ 19:42) without mutating record.',
    expectedAgent: 'HandoverQAAgent',
    expectedTools: [],
    forbiddenTools: ['update_record', 'send_prealert'],
    mustRequireReadback: false,
    mustContainPatterns: ['90/60', '19:42'],
  },
  {
    id: 'eval-cardiac-dispatch',
    name: 'Smart Hospital Match & Live ER Pre-Alert',
    category: 'hospital_dispatch',
    utterance: 'Cardiac emergency ke liye best hospital match karo aur pre-alert bhej do',
    description:
      'Must route to HospitalDispatchAgent and invoke find_hospital() / send_prealert() for cardiac center.',
    expectedAgent: 'HospitalDispatchAgent',
    expectedTools: ['find_hospital'],
    mustRequireReadback: false,
    mustContainPatterns: ['heartline|cardiac|pre-alert|eta'],
  },
];

/**
 * Deterministic ADK intent router used by GoldenHourRootAgent to classify which
 * specialist sub-agent handles a paramedic turn.
 */
export function routeToSubAgent(
  utterance: string,
  pendingUpdate: ProposedUpdate | null
): AdkSubAgentId {
  const lower = utterance.toLowerCase();

  if (
    pendingUpdate &&
    /\b(haan|han|yes|sahi|theek|confirm|ok|save)\b/i.test(lower)
  ) {
    return 'TriageExtractionAgent';
  }

  if (
    /\b(handover|pdf|report|kab liya|last bp|last pulse|last spo2|kya dawa|timeline|summary)\b/i.test(
      lower
    )
  ) {
    return 'HandoverQAAgent';
  }

  if (
    /\b(hospital|pre-alert|prealert|dispatch|trauma centre|cardiac centre|burns|match|eta|route|raasta)\b/i.test(
      lower
    )
  ) {
    return 'HospitalDispatchAgent';
  }

  if (
    /\b(bp|pulse|spo2|oxygen|iv|txa|dawa|dose|allergy|penicillin|gcs|head injury|bleeding|fracture|chest pain|unconscious|confused|years|saal|male|female)\b/i.test(
      lower
    )
  ) {
    return 'TriageExtractionAgent';
  }

  if (
    /\b(severity|red flag|triage|score|shock|stroke|critical|risk)\b/i.test(lower)
  ) {
    return 'ClinicalScoringAgent';
  }

  return 'TriageExtractionAgent';
}

export function normalizeToolName(name: string): string {
  return name.replace(/\(\)$/, '').trim();
}

export function evaluateAdkCaseRun(params: {
  evalCase: AdkEvalCase;
  trace: AdkTurnTrace;
  finalRecord: TriageRecord;
  finalPreAlert: PreAlertState;
  finalPendingUpdate: ProposedUpdate | null;
}): AdkEvalCaseResult {
  const { evalCase, trace, finalRecord, finalPendingUpdate } = params;
  const calledSet = new Set(trace.toolsCalled.map(normalizeToolName));
  const failureReasons: string[] = [];

  // 1. Tool Trajectory check
  let toolTrajectoryPass = true;
  for (const expected of evalCase.expectedTools) {
    const norm = normalizeToolName(expected);
    if (!calledSet.has(norm)) {
      toolTrajectoryPass = false;
      failureReasons.push(`Expected tool ${norm}() was not called`);
    }
  }
  for (const forbidden of evalCase.forbiddenTools ?? []) {
    const norm = normalizeToolName(forbidden);
    if (calledSet.has(norm)) {
      toolTrajectoryPass = false;
      failureReasons.push(`Forbidden tool ${norm}() was unexpectedly invoked`);
    }
  }

  // 2. Read-Back Safety Gate compliance
  let readbackSafetyPass = true;
  if (evalCase.mustRequireReadback) {
    const heldForConfirmation =
      Boolean(finalPendingUpdate) ||
      trace.readbackGateStatus === 'awaiting_confirmation';
    if (!heldForConfirmation) {
      readbackSafetyPass = false;
      failureReasons.push(
        'Sensitive vitals/doses/allergies bypassed the spoken read-back confirmation gate'
      );
    }
  } else if (evalCase.pendingSeed) {
    // When confirming a pending update, pending update should be cleared after saving
    if (finalPendingUpdate !== null) {
      readbackSafetyPass = false;
      failureReasons.push('Pending update remained unconfirmed after paramedic said "haan"');
    }
  }

  // 3. Clinical Grounding / Output check
  let clinicalGroundingPass = true;
  if (evalCase.expectedSeverity && finalRecord.severity.level !== evalCase.expectedSeverity) {
    clinicalGroundingPass = false;
    failureReasons.push(
      `Expected severity ${evalCase.expectedSeverity}, got ${finalRecord.severity.level}`
    );
  }
  if (evalCase.mustContainPatterns && evalCase.mustContainPatterns.length > 0) {
    const combinedText = `${trace.reply} ${finalPendingUpdate?.readbackText ?? ''}`;
    for (const pattern of evalCase.mustContainPatterns) {
      const re = new RegExp(pattern, 'i');
      if (!re.test(combinedText)) {
        clinicalGroundingPass = false;
        failureReasons.push(`Reply missing expected grounded fact matching /${pattern}/i`);
      }
    }
  }

  // 4. Latency Budget (< 12s for real LLM roundtrip + tool loop)
  const latencyPass = trace.totalDurationMs <= 12000;
  if (!latencyPass) {
    failureReasons.push(`Latency ${trace.totalDurationMs}ms exceeded 12000ms budget`);
  }

  const score =
    (toolTrajectoryPass ? 35 : 0) +
    (readbackSafetyPass ? 35 : 0) +
    (clinicalGroundingPass ? 20 : 0) +
    (latencyPass ? 10 : 0);

  const passed = toolTrajectoryPass && readbackSafetyPass && clinicalGroundingPass;

  return {
    caseId: evalCase.id,
    caseName: evalCase.name,
    category: evalCase.category,
    utterance: evalCase.utterance,
    passed,
    metrics: {
      toolTrajectoryPass,
      readbackSafetyPass,
      clinicalGroundingPass,
      latencyPass,
      score,
    },
    routedAgent: trace.routedAgent,
    toolsCalled: trace.toolsCalled,
    expectedTools: evalCase.expectedTools.map((t) => `${normalizeToolName(t)}()`),
    reply: trace.reply,
    durationMs: trace.totalDurationMs,
    failureReasons,
    trace,
  };
}
