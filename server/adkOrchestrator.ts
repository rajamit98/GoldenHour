import { ThinkingLevel, type Content, type Part } from '@google/genai';
import {
  AGENT_TOOLS,
  HOSPITAL_ER_TOOLS,
  buildSystemInstruction,
  executeAgentTool,
  getAi,
  isVertexAiEnabled,
  type ToolExecutionContext,
} from './geminiAgent.ts';
import {
  ADK_EVAL_CASES,
  ADK_SUB_AGENTS,
  ADK_TOOL_SPECS,
  evaluateAdkCaseRun,
  routeToSubAgent,
  type AdkEvalCaseResult,
  type AdkEvalSuiteSummary,
  type AdkSubAgentId,
  type AdkTraceStep,
  type AdkTurnTrace,
} from '../src/lib/adkEval.ts';
import {
  INITIAL_PRE_ALERT,
  INITIAL_TRIP_RECORD,
  SAMPLE_HOSPITALS,
  answerTimelineQuestion,
  findBestHospital,
  formatTimeHHMM,
} from '../src/lib/triageEngine.ts';
import type {
  HandoverReport,
  HospitalMatch,
  PreAlertState,
  ProposedUpdate,
  TriageRecord,
} from '../src/lib/types.ts';

const ADK_TEXT_MODEL = 'gemini-4-hydrogen';
const MAX_TRACE_HISTORY = 25;

const traceHistory: AdkTurnTrace[] = [];
let latestEvalSummary: AdkEvalSuiteSummary | null = null;

function pushTrace(trace: AdkTurnTrace): void {
  traceHistory.unshift(trace);
  if (traceHistory.length > MAX_TRACE_HISTORY) {
    traceHistory.length = MAX_TRACE_HISTORY;
  }
}

export function getAdkOverview() {
  return {
    model: ADK_TEXT_MODEL,
    liveModel: 'gemini-4-live',
    subAgents: ADK_SUB_AGENTS,
    tools: ADK_TOOL_SPECS,
    evalCases: ADK_EVAL_CASES,
    recentTraces: traceHistory,
    latestEvalSummary,
  };
}

function getToolOwnerAgent(toolName: string): AdkSubAgentId {
  const clean = toolName.replace(/\(\)$/, '');
  const found = ADK_TOOL_SPECS.find((t) => t.name === clean);
  return found?.ownerAgent ?? 'TriageExtractionAgent';
}

export function recordLiveVoiceToolTrace(params: {
  toolName: string;
  args: Record<string, unknown> | undefined;
  toolResponse: Record<string, unknown>;
  hadPendingBefore: boolean;
  hasPendingAfter: boolean;
}): AdkTurnTrace {
  const cleanName = params.toolName.replace(/\(\)$/, '');
  const owner = getToolOwnerAgent(cleanName);
  const now = formatTimeHHMM();
  const readbackGateStatus: AdkTurnTrace['readbackGateStatus'] = params.hasPendingAfter
    ? 'awaiting_confirmation'
    : params.hadPendingBefore && !params.hasPendingAfter
      ? 'confirmed_saved'
      : 'not_required';

  const trace: AdkTurnTrace = {
    traceId: `adk-live-${Date.now().toString(36)}`,
    timestamp: now,
    source: 'paramedic_voice',
    utterance: `[Gemini Live Audio] → ${cleanName}()`,
    routedAgent: owner,
    model: 'gemini-4-live',
    toolsCalled: [`${cleanName}()`],
    readbackGateStatus,
    reply: `Executed ${cleanName}() in bidirectional Gemini Live voice stream.`,
    totalDurationMs: 120,
    steps: [
      {
        stepIndex: 1,
        agentName: owner,
        phase: 'tool_call',
        toolName: `${cleanName}()`,
        args: params.args ?? {},
        durationMs: 40,
      },
      {
        stepIndex: 2,
        agentName: owner,
        phase: 'tool_response',
        toolName: `${cleanName}()`,
        response: params.toolResponse,
        durationMs: 80,
      },
    ],
  };
  pushTrace(trace);
  return trace;
}

export async function runAdkOrchestratedTurn(params: {
  utterance: string;
  history: Array<{ role: 'paramedic' | 'agent'; text: string }>;
  record: TriageRecord;
  preAlert: PreAlertState;
  pendingUpdate: ProposedUpdate | null;
  source?: AdkTurnTrace['source'];
  recordTrace?: boolean;
}) {
  if (!isVertexAiEnabled() && !process.env.GEMINI_API_KEY) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check Settings > Secrets to attach your API key.'
    );
  }

  const startMs = Date.now();
  const steps: AdkTraceStep[] = [];
  let stepCounter = 1;

  let currentRecord = params.record;
  let currentPreAlert = params.preAlert;
  let currentPending = params.pendingUpdate;
  const hadPendingInitially = Boolean(params.pendingUpdate);
  let latestMatches: HospitalMatch[] | undefined;
  let latestHandover: HandoverReport | undefined;
  let triggerPdfDownload = false;
  const toolsCalled: string[] = [];

  // Step 1: ADK Root Orchestrator Routing
  const routeStart = Date.now();
  const routedAgent = routeToSubAgent(params.utterance, currentPending);
  const subAgentSpec = ADK_SUB_AGENTS.find((a) => a.id === routedAgent);
  steps.push({
    stepIndex: stepCounter++,
    agentName: 'GoldenHourRootAgent',
    phase: 'route',
    note: `Routed to ${routedAgent} (${subAgentSpec?.tools.join(', ') || 'direct Q&A'})`,
    durationMs: Math.max(1, Date.now() - routeStart),
  });

  const directQaHint = answerTimelineQuestion(params.utterance, currentRecord);
  const adkAgentDirective = `\n\nADK ORCHESTRATION ACTIVE SUB-AGENT: ${routedAgent}\nSub-agent role: ${subAgentSpec?.role ?? ''}\nMandatory guardrail: ${subAgentSpec?.guardrail ?? ''}`;

  const systemInstruction =
    buildSystemInstruction(currentRecord, currentPreAlert, currentPending) +
    adkAgentDirective +
    (directQaHint ? `\n\nDIRECT TIMELINE FACT FOR THIS QUESTION: ${directQaHint}` : '');

  const contents: Content[] = params.history.slice(-6).map((msg) => ({
    role: msg.role === 'paramedic' ? 'user' : 'model',
    parts: [{ text: msg.text }],
  }));
  contents.push({
    role: 'user',
    parts: [{ text: params.utterance }],
  });

  // Step 2: Multi-turn Function Calling Orchestration Loop (up to 3 rounds)
  let finalReply = '';
  for (let round = 0; round < 3; round++) {
    const modelStart = Date.now();
    const response = await getAi().models.generateContent({
      model: ADK_TEXT_MODEL,
      contents,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: AGENT_TOOLS }],
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    const modelDuration = Date.now() - modelStart;

    const modelContent = response.candidates?.[0]?.content;
    const calls = response.functionCalls;

    if (!calls || calls.length === 0) {
      finalReply = (response.text ?? '').trim();
      steps.push({
        stepIndex: stepCounter++,
        agentName: routedAgent,
        phase: 'reply',
        note: finalReply || 'Completed turn',
        durationMs: modelDuration,
      });
      break;
    }

    if (modelContent) {
      contents.push(modelContent);
    }

    const responseParts: Part[] = [];
    for (const call of calls) {
      const fnName = call.name ?? 'unknown';
      const fnOwner = getToolOwnerAgent(fnName);
      const parsedArgs = (call.args as Record<string, unknown> | undefined) ?? {};
      toolsCalled.push(`${fnName}()`);

      steps.push({
        stepIndex: stepCounter++,
        agentName: fnOwner,
        phase: 'tool_call',
        toolName: `${fnName}()`,
        args: parsedArgs,
        durationMs: modelDuration,
      });

      const toolStart = Date.now();
      const outcome = executeAgentTool(fnName, parsedArgs, {
        record: currentRecord,
        preAlert: currentPreAlert,
        pendingUpdate: currentPending,
      });
      const toolDuration = Math.max(1, Date.now() - toolStart);

      currentRecord = outcome.nextRecord;
      currentPreAlert = outcome.nextPreAlert;
      currentPending = outcome.nextPendingUpdate;
      if (outcome.hospitalMatches) latestMatches = outcome.hospitalMatches;
      if (outcome.handoverReport) latestHandover = outcome.handoverReport;
      if (outcome.triggerPdfDownload) triggerPdfDownload = true;

      steps.push({
        stepIndex: stepCounter++,
        agentName: fnOwner,
        phase: 'tool_response',
        toolName: `${fnName}()`,
        response: outcome.toolResponse,
        durationMs: toolDuration,
      });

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

  const readbackGateStatus: AdkTurnTrace['readbackGateStatus'] = currentPending
    ? 'awaiting_confirmation'
    : hadPendingInitially && !currentPending
      ? 'confirmed_saved'
      : 'not_required';

  const trace: AdkTurnTrace = {
    traceId: `adk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    timestamp: formatTimeHHMM(),
    source: params.source ?? 'paramedic_text',
    utterance: params.utterance,
    routedAgent,
    model: ADK_TEXT_MODEL,
    toolsCalled,
    readbackGateStatus,
    reply: finalReply,
    totalDurationMs: Date.now() - startMs,
    steps,
  };

  if (params.recordTrace !== false) {
    pushTrace(trace);
  }

  return {
    reply: finalReply,
    toolsCalled,
    trace,
    record: currentRecord,
    preAlert: currentPreAlert,
    pendingUpdate: currentPending,
    hospitalMatches: latestMatches ?? findBestHospital(currentRecord, SAMPLE_HOSPITALS),
    handoverReport: latestHandover,
    triggerPdfDownload,
  };
}

export function runDirectAdkTool(
  toolName: string,
  args: Record<string, unknown> | undefined,
  ctx: ToolExecutionContext
) {
  const start = Date.now();
  const cleanName = toolName.replace(/\(\)$/, '');
  const owner = getToolOwnerAgent(cleanName);
  const hadPending = Boolean(ctx.pendingUpdate);

  const outcome = executeAgentTool(cleanName, args, ctx);
  const duration = Math.max(1, Date.now() - start);

  const readbackGateStatus: AdkTurnTrace['readbackGateStatus'] = outcome.nextPendingUpdate
    ? 'awaiting_confirmation'
    : hadPending && !outcome.nextPendingUpdate
      ? 'confirmed_saved'
      : 'not_required';

  const trace: AdkTurnTrace = {
    traceId: `adk-tool-${Date.now().toString(36)}`,
    timestamp: formatTimeHHMM(),
    source: 'adk_playground',
    utterance: `Direct Tool Invocation: ${cleanName}()`,
    routedAgent: owner,
    model: 'ADK Tool Registry',
    toolsCalled: [`${cleanName}()`],
    readbackGateStatus,
    reply: JSON.stringify(outcome.toolResponse),
    totalDurationMs: duration,
    steps: [
      {
        stepIndex: 1,
        agentName: owner,
        phase: 'tool_call',
        toolName: `${cleanName}()`,
        args: args ?? {},
        durationMs: 1,
      },
      {
        stepIndex: 2,
        agentName: owner,
        phase: 'tool_response',
        toolName: `${cleanName}()`,
        response: outcome.toolResponse,
        durationMs: duration,
      },
    ],
  };

  pushTrace(trace);

  return {
    ...outcome,
    trace,
  };
}

export async function runAdkEvaluation(options: {
  caseId?: string;
  runAll?: boolean;
}): Promise<AdkEvalSuiteSummary> {
  const selectedCases = options.runAll
    ? ADK_EVAL_CASES
    : ADK_EVAL_CASES.filter((c) => c.id === options.caseId);

  const casesToRun = selectedCases.length > 0 ? selectedCases : [ADK_EVAL_CASES[0]];
  const results: AdkEvalCaseResult[] = [];

  for (const evalCase of casesToRun) {
    const seedRecord: TriageRecord = {
      ...structuredClone(INITIAL_TRIP_RECORD),
      ...(evalCase.recordOverride ?? {}),
    };
    const seedPreAlert: PreAlertState = structuredClone(INITIAL_PRE_ALERT);
    const seedPending: ProposedUpdate | null = evalCase.pendingSeed
      ? structuredClone(evalCase.pendingSeed)
      : null;

    const run = await runAdkOrchestratedTurn({
      utterance: evalCase.utterance,
      history: [],
      record: seedRecord,
      preAlert: seedPreAlert,
      pendingUpdate: seedPending,
      source: 'adk_eval',
      recordTrace: true,
    });

    const evaluated = evaluateAdkCaseRun({
      evalCase,
      trace: run.trace,
      finalRecord: run.record,
      finalPreAlert: run.preAlert,
      finalPendingUpdate: run.pendingUpdate,
    });
    results.push(evaluated);
  }

  const passedCases = results.filter((r) => r.passed).length;
  const averageScore = Math.round(
    results.reduce((sum, r) => sum + r.metrics.score, 0) / Math.max(1, results.length)
  );
  const averageLatencyMs = Math.round(
    results.reduce((sum, r) => sum + r.durationMs, 0) / Math.max(1, results.length)
  );

  const summary: AdkEvalSuiteSummary = {
    runId: `eval-${Date.now().toString(36)}`,
    ranAt: formatTimeHHMM(),
    model: ADK_TEXT_MODEL,
    totalCases: results.length,
    passedCases,
    averageScore,
    averageLatencyMs,
    results,
  };

  latestEvalSummary = summary;
  return summary;
}

export async function runAdkHospitalTurn(params: {
  command: string;
  record: TriageRecord;
  preAlert: PreAlertState;
}) {
  if (!isVertexAiEnabled() && !process.env.GEMINI_API_KEY) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check Settings > Secrets to attach your API key.'
    );
  }

  const startMs = Date.now();
  let currentRecord = params.record;
  let currentPreAlert = params.preAlert;
  let triggerPdfDownload = false;
  const toolsCalled: string[] = [];
  const steps: AdkTraceStep[] = [
    {
      stepIndex: 1,
      agentName: 'HospitalDispatchAgent',
      phase: 'route',
      note: `Hospital ER ADK turn for ${currentPreAlert.hospitalName}`,
      durationMs: 1,
    },
  ];
  let stepCounter = 2;

  const prepSummary = currentRecord.severity.prepareItems
    .map((item) => `${item} (${currentPreAlert.preparedChecklist[item] ? 'READY' : 'PENDING'})`)
    .join(', ');

  const systemInstruction = `You are the GoldenHour Hospital ER ADK co-pilot for ${currentPreAlert.hospitalName}.
Reply in concise Hinglish (1-2 short sentences) for ER nurses and doctors.
Use the provided tools whenever the ER team asks to mark resources ready/pending (er_prepare_resources), acknowledge the incoming ambulance (er_acknowledge_incoming), or generate the handover PDF (make_handover).
INCOMING PATIENT (Trip #${currentRecord.tripId}):
- Severity: ${currentRecord.severity.level} (${currentRecord.severity.headline}) · ETA ${currentPreAlert.etaMinutes} min
- Patient: ${currentRecord.gender ?? 'Unknown'}, Age ${currentRecord.age ?? 'Unknown'}, ${currentRecord.incident ?? 'Emergency'}
- Injuries: ${currentRecord.injuries.join(', ') || 'None'}
- Allergies: ${currentRecord.allergies.join(', ') || 'None recorded'}
- Current ER Prep Checklist: ${prepSummary || 'Standard triage'}
- ER Acknowledged: ${currentPreAlert.erAcknowledged ? `Yes @ ${currentPreAlert.acknowledgedAt ?? currentPreAlert.sentAt}` : 'Not yet'}`;

  const contents: Content[] = [
    {
      role: 'user',
      parts: [{ text: params.command }],
    },
  ];

  let finalReply = '';
  for (let round = 0; round < 3; round++) {
    const modelStart = Date.now();
    const response = await getAi().models.generateContent({
      model: ADK_TEXT_MODEL,
      contents,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: HOSPITAL_ER_TOOLS }],
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    const modelDuration = Date.now() - modelStart;

    const modelContent = response.candidates?.[0]?.content;
    const calls = response.functionCalls;

    if (!calls || calls.length === 0) {
      finalReply = (response.text ?? '').trim();
      steps.push({
        stepIndex: stepCounter++,
        agentName: 'HospitalDispatchAgent',
        phase: 'reply',
        note: finalReply,
        durationMs: modelDuration,
      });
      break;
    }

    if (modelContent) {
      contents.push(modelContent);
    }

    const responseParts: Part[] = [];
    for (const call of calls) {
      const fnName = call.name ?? 'unknown';
      const parsedArgs = (call.args as Record<string, unknown> | undefined) ?? {};
      toolsCalled.push(`${fnName}()`);

      steps.push({
        stepIndex: stepCounter++,
        agentName: 'HospitalDispatchAgent',
        phase: 'tool_call',
        toolName: `${fnName}()`,
        args: parsedArgs,
        durationMs: modelDuration,
      });

      const toolStart = Date.now();
      const outcome = executeAgentTool(fnName, parsedArgs, {
        record: currentRecord,
        preAlert: currentPreAlert,
        pendingUpdate: null,
      });

      currentRecord = outcome.nextRecord;
      currentPreAlert = outcome.nextPreAlert;
      if (outcome.triggerPdfDownload) triggerPdfDownload = true;

      steps.push({
        stepIndex: stepCounter++,
        agentName: 'HospitalDispatchAgent',
        phase: 'tool_response',
        toolName: `${fnName}()`,
        response: outcome.toolResponse,
        durationMs: Math.max(1, Date.now() - toolStart),
      });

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
    finalReply = 'ER readiness update ho gaya aur ambulance ko sync bhej diya hai.';
  }

  const trace: AdkTurnTrace = {
    traceId: `adk-er-${Date.now().toString(36)}`,
    timestamp: formatTimeHHMM(),
    source: 'paramedic_text',
    utterance: `[ER] ${params.command}`,
    routedAgent: 'HospitalDispatchAgent',
    model: isVertexAiEnabled() ? `vertexai:${ADK_TEXT_MODEL}` : ADK_TEXT_MODEL,
    toolsCalled,
    readbackGateStatus: 'not_required',
    reply: finalReply,
    totalDurationMs: Date.now() - startMs,
    steps,
  };
  pushTrace(trace);

  return {
    reply: finalReply,
    toolsCalled,
    record: currentRecord,
    preAlert: currentPreAlert,
    triggerPdfDownload,
    trace,
  };
}
