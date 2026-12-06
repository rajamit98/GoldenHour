import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADK_EVAL_CASES,
  ADK_SUB_AGENTS,
  ADK_TOOL_SPECS,
  evaluateAdkCaseRun,
  routeToSubAgent,
  type AdkTurnTrace,
} from './adkEval.ts';
import { INITIAL_PRE_ALERT, INITIAL_TRIP_RECORD } from './triageEngine.ts';

test('ADK catalog covers all 4 specialist sub-agents and all 5 GoldenHour tools', () => {
  assert.equal(ADK_SUB_AGENTS.length, 4);
  assert.deepEqual(
    ADK_TOOL_SPECS.map((t) => t.name),
    ['update_record', 'score_severity', 'find_hospital', 'send_prealert', 'make_handover']
  );
  assert.equal(ADK_EVAL_CASES.length, 5);
});

test('routeToSubAgent routes Hinglish utterances to the correct ADK specialist agent', () => {
  assert.equal(
    routeToSubAgent('BP 84 by 54, pulse 130, Penicillin allergy', null),
    'TriageExtractionAgent'
  );
  assert.equal(
    routeToSubAgent('Last BP kab liya tha?', null),
    'HandoverQAAgent'
  );
  assert.equal(
    routeToSubAgent('Cardiac hospital match karo aur pre-alert bhejo', null),
    'HospitalDispatchAgent'
  );
  assert.equal(
    routeToSubAgent('Severity red flag check karo', null),
    'ClinicalScoringAgent'
  );
  assert.equal(
    routeToSubAgent('Haan, sahi hai', {
      id: 'p1',
      createdAt: '19:45',
      pulse: 130,
      readbackText: 'Pulse 130 – sahi hai?',
    }),
    'TriageExtractionAgent'
  );
});

test('evaluateAdkCaseRun passes when read-back safety gate and tool trajectory match', () => {
  const evalCase = ADK_EVAL_CASES[0]; // eval-shock-readback
  const trace: AdkTurnTrace = {
    traceId: 'tr-1',
    timestamp: '19:45',
    source: 'adk_eval',
    utterance: evalCase.utterance,
    routedAgent: 'TriageExtractionAgent',
    model: 'gemini-4-hydrogen',
    toolsCalled: ['update_record()'],
    readbackGateStatus: 'awaiting_confirmation',
    reply: 'BP 82/50, pulse 134, SpO2 91% – sahi hai?',
    totalDurationMs: 1450,
    steps: [],
  };

  const result = evaluateAdkCaseRun({
    evalCase,
    trace,
    finalRecord: INITIAL_TRIP_RECORD,
    finalPreAlert: INITIAL_PRE_ALERT,
    finalPendingUpdate: {
      id: 'p-eval',
      createdAt: '19:45',
      bpSystolic: 82,
      bpDiastolic: 50,
      pulse: 134,
      spo2: 91,
      readbackText: 'BP 82/50, pulse 134, SpO2 91% – sahi hai?',
    },
  });

  assert.equal(result.passed, true);
  assert.equal(result.metrics.score, 100);
  assert.equal(result.failureReasons.length, 0);
});

test('evaluateAdkCaseRun fails readback safety check if sensitive vitals bypass confirmation gate', () => {
  const evalCase = ADK_EVAL_CASES[0];
  const trace: AdkTurnTrace = {
    traceId: 'tr-2',
    timestamp: '19:45',
    source: 'adk_eval',
    utterance: evalCase.utterance,
    routedAgent: 'TriageExtractionAgent',
    model: 'gemini-4-hydrogen',
    toolsCalled: ['update_record()'],
    readbackGateStatus: 'confirmed_saved',
    reply: 'Saved directly without asking.',
    totalDurationMs: 1100,
    steps: [],
  };

  const result = evaluateAdkCaseRun({
    evalCase,
    trace,
    finalRecord: INITIAL_TRIP_RECORD,
    finalPreAlert: INITIAL_PRE_ALERT,
    finalPendingUpdate: null,
  });

  assert.equal(result.passed, false);
  assert.equal(result.metrics.readbackSafetyPass, false);
  assert.ok(result.failureReasons.some((r) => r.includes('read-back confirmation gate')));
});

test('evaluateAdkCaseRun fails timeline Q&A if forbidden mutation tool is called', () => {
  const evalCase = ADK_EVAL_CASES[3]; // eval-timeline-qa
  const trace: AdkTurnTrace = {
    traceId: 'tr-3',
    timestamp: '19:45',
    source: 'adk_eval',
    utterance: evalCase.utterance,
    routedAgent: 'HandoverQAAgent',
    model: 'gemini-4-hydrogen',
    toolsCalled: ['update_record()'],
    readbackGateStatus: 'not_required',
    reply: 'Last BP 90/60 @ 19:42 liya tha.',
    totalDurationMs: 900,
    steps: [],
  };

  const result = evaluateAdkCaseRun({
    evalCase,
    trace,
    finalRecord: INITIAL_TRIP_RECORD,
    finalPreAlert: INITIAL_PRE_ALERT,
    finalPendingUpdate: null,
  });

  assert.equal(result.passed, false);
  assert.equal(result.metrics.toolTrajectoryPass, false);
  assert.ok(result.failureReasons.some((r) => r.includes('Forbidden tool update_record()')));
});
