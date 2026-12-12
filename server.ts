import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, type WebSocket } from 'ws';
import { Modality, type LiveServerMessage } from '@google/genai';
import {
  AGENT_TOOLS,
  buildSystemInstruction,
  executeAgentTool,
  getLiveAi,
  isVertexAiEnabled,
} from './server/geminiAgent.ts';
import {
  getAdkOverview,
  recordLiveVoiceToolTrace,
  runAdkEvaluation,
  runAdkHospitalTurn,
  runAdkOrchestratedTurn,
  runDirectAdkTool,
} from './server/adkOrchestrator.ts';
import {
  INITIAL_OTHER_ER_PATIENTS,
  INITIAL_PRE_ALERT,
  INITIAL_TRANSCRIPT,
  INITIAL_TRIP_RECORD,
  SAMPLE_HOSPITALS,
  findBestHospital,
} from './src/lib/triageEngine.ts';
import {
  buildBoundingBox,
  buildHospitalMapEmbedUrl,
  buildOverpassQuery,
  parseOverpassHospitals,
  parsePhotonHospitals,
  type OverpassElement,
  type PhotonFeature,
} from './src/lib/nearbyHospitals.ts';
import {
  filterIndiaCities,
  parsePhotonIndiaCities,
  type IndiaCity,
  type PhotonCityFeature,
} from './src/lib/indiaCities.ts';
import type {
  ERPatientCard,
  PreAlertState,
  ProposedUpdate,
  TranscriptMessage,
  TriageRecord,
} from './src/lib/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

interface SharedAppState {
  record: TriageRecord;
  preAlert: PreAlertState;
  pendingUpdate: ProposedUpdate | null;
  otherPatients: ERPatientCard[];
  transcript: TranscriptMessage[];
}

let sharedState: SharedAppState = {
  record: INITIAL_TRIP_RECORD,
  preAlert: INITIAL_PRE_ALERT,
  pendingUpdate: null,
  otherPatients: INITIAL_OTHER_ER_PATIENTS,
  transcript: INITIAL_TRANSCRIPT,
};

const sseClients = new Set<express.Response>();

function broadcastState() {
  const payload = `data: ${JSON.stringify({
    record: sharedState.record,
    preAlert: sharedState.preAlert,
    pendingUpdate: sharedState.pendingUpdate,
    otherPatients: sharedState.otherPatients,
    transcript: sharedState.transcript,
  })}\n\n`;
  for (const res of sseClients) {
    res.write(payload);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY) || isVertexAiEnabled(),
      vertexAiEnabled: isVertexAiEnabled(),
    });
  });

  app.get('/api/state', (_req, res) => {
    res.json({
      ...sharedState,
      hospitals: SAMPLE_HOSPITALS,
      hospitalMatches: findBestHospital(sharedState.record, SAMPLE_HOSPITALS),
    });
  });

  app.get('/api/hospitals/nearby', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      res.status(400).json({ error: 'Valid lat aur lng coordinates chahiye.' });
      return;
    }

    const fetchJsonWithTimeout = async (
      url: string,
      init: RequestInit,
      timeoutMs: number
    ): Promise<unknown> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(url, { ...init, signal: controller.signal });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return await response.json();
      } finally {
        clearTimeout(timer);
      }
    };

    const searchViaOverpass = async () => {
      const runQuery = async (radiusMeters: number) => {
        const ql = buildOverpassQuery(lat, lng, radiusMeters);
        const body = new URLSearchParams({ data: ql }).toString();
        const data = (await fetchJsonWithTimeout(
          'https://overpass-api.de/api/interpreter',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
              Accept: 'application/json',
              'User-Agent': 'GoldenHour-Ambulance-CoPilot/1.0',
            },
            body,
          },
          5000
        )) as { elements?: OverpassElement[] };
        return parseOverpassHospitals(data.elements ?? [], lat, lng);
      };

      let radiusKm = 5;
      let hospitals = await runQuery(5000);
      if (hospitals.length === 0) {
        radiusKm = 15;
        hospitals = await runQuery(15000);
      }
      if (hospitals.length === 0) {
        throw new Error('No hospitals found via Overpass');
      }
      return { hospitals, radiusKm, source: 'overpass' as const };
    };

    const searchViaOsmPhoton = async () => {
      const runQuery = async (radiusKm: number) => {
        const bbox = buildBoundingBox(lat, lng, radiusKm);
        const url = `https://photon.komoot.io/api/?q=hospital&osm_tag=amenity:hospital&lat=${lat}&lon=${lng}&bbox=${bbox.minLng},${bbox.minLat},${bbox.maxLng},${bbox.maxLat}&limit=20`;
        const data = (await fetchJsonWithTimeout(
          url,
          {
            headers: {
              Accept: 'application/json',
              'User-Agent': 'GoldenHour-Ambulance-CoPilot/1.0',
            },
          },
          8000
        )) as { features?: PhotonFeature[] };
        return parsePhotonHospitals(data.features ?? [], lat, lng, radiusKm);
      };

      let radiusKm = 5;
      let hospitals = await runQuery(5);
      if (hospitals.length === 0) {
        radiusKm = 15;
        hospitals = await runQuery(15);
      }
      if (hospitals.length === 0) {
        throw new Error('No hospitals found via OSM Photon');
      }
      return { hospitals, radiusKm, source: 'osm-photon' as const };
    };

    try {
      const winner = await Promise.any([searchViaOverpass(), searchViaOsmPhoton()]);
      res.json({
        hospitals: winner.hospitals,
        radiusKm: winner.radiusKm,
        source: winner.source,
        embedUrl: buildHospitalMapEmbedUrl(lat, lng),
      });
    } catch {
      res.status(502).json({
        error: 'Hospital nahi mil paaye, dobara try karo',
      });
    }
  });

  // Zero-key All-India city / town search (instant curated match + live OSM Photon/Nominatim for any Indian town)
  app.get('/api/cities/search', async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    if (!q) {
      res.json({ cities: filterIndiaCities('') });
      return;
    }

    const localMatches = filterIndiaCities(q, 12);
    if (q.length < 2) {
      res.json({ cities: localMatches });
      return;
    }

    const mergeCities = (remote: IndiaCity[]) => {
      const seen = new Set(
        localMatches.map((c) => `${c.name.toLowerCase()}|${c.state.toLowerCase()}`)
      );
      const merged = [...localMatches];
      for (const item of remote) {
        const key = `${item.name.toLowerCase()}|${item.state.toLowerCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(item);
        }
      }
      return merged.slice(0, 18);
    };

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(
          `${q}, India`
        )}&limit=10&osm_tag=place&bbox=68.0,6.5,97.5,37.5`;
        const response = await fetch(photonUrl, {
          headers: {
            Accept: 'application/json',
            'User-Agent': 'GoldenHour-Ambulance-CoPilot/1.0',
          },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = (await response.json()) as { features?: PhotonCityFeature[] };
        const remoteCities = parsePhotonIndiaCities(data.features ?? []);
        res.json({ cities: mergeCities(remoteCities) });
      } finally {
        clearTimeout(timer);
      }
    } catch {
      res.json({ cities: localMatches });
    }
  });

  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    sseClients.add(res);

    res.write(
      `data: ${JSON.stringify({
        record: sharedState.record,
        preAlert: sharedState.preAlert,
        pendingUpdate: sharedState.pendingUpdate,
        otherPatients: sharedState.otherPatients,
        transcript: sharedState.transcript,
      })}\n\n`
    );

    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  app.post('/api/state/sync', (req, res) => {
    const body = req.body as Partial<SharedAppState>;
    if (body.record) sharedState.record = body.record;
    if (body.preAlert) sharedState.preAlert = body.preAlert;
    if ('pendingUpdate' in body) sharedState.pendingUpdate = body.pendingUpdate ?? null;
    if (body.otherPatients) sharedState.otherPatients = body.otherPatients;
    if (body.transcript) sharedState.transcript = body.transcript;
    broadcastState();
    res.json({ ok: true });
  });

  app.post('/api/agent/turn', async (req, res) => {
    try {
      const { utterance, history, record, preAlert, pendingUpdate } = req.body as {
        utterance?: string;
        history?: Array<{ role: 'paramedic' | 'agent'; text: string }>;
        record?: TriageRecord;
        preAlert?: PreAlertState;
        pendingUpdate?: ProposedUpdate | null;
      };

      if (!utterance || typeof utterance !== 'string' || !utterance.trim()) {
        res.status(400).json({ error: 'Utterance text is required.' });
        return;
      }

      const activeRecord = record ?? sharedState.record;
      const activePreAlert = preAlert ?? sharedState.preAlert;
      const activePending = pendingUpdate !== undefined ? pendingUpdate : sharedState.pendingUpdate;

      const result = await runAdkOrchestratedTurn({
        utterance: utterance.trim(),
        history: history ?? [],
        record: activeRecord,
        preAlert: activePreAlert,
        pendingUpdate: activePending,
        source: 'paramedic_text',
      });

      sharedState.record = result.record;
      sharedState.preAlert = result.preAlert;
      sharedState.pendingUpdate = result.pendingUpdate;
      broadcastState();

      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gemini agent request failed.';
      console.error('[GoldenHour /api/agent/turn]', err);
      res.status(502).json({ error: message });
    }
  });

  // Vertex AI + ADK Orchestration, Tool Calling Sandbox & Evaluation endpoints
  app.get('/api/adk/overview', (_req, res) => {
    res.json(getAdkOverview());
  });

  app.post('/api/adk/playground', async (req, res) => {
    try {
      const { utterance, applyToLiveTrip } = req.body as {
        utterance?: string;
        applyToLiveTrip?: boolean;
      };
      if (!utterance || typeof utterance !== 'string' || !utterance.trim()) {
        res.status(400).json({ error: 'Utterance text is required.' });
        return;
      }

      const result = await runAdkOrchestratedTurn({
        utterance: utterance.trim(),
        history: [],
        record: structuredClone(sharedState.record),
        preAlert: structuredClone(sharedState.preAlert),
        pendingUpdate: sharedState.pendingUpdate
          ? structuredClone(sharedState.pendingUpdate)
          : null,
        source: 'adk_playground',
      });

      if (applyToLiveTrip) {
        sharedState.record = result.record;
        sharedState.preAlert = result.preAlert;
        sharedState.pendingUpdate = result.pendingUpdate;
        broadcastState();
      }

      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'ADK orchestration failed.';
      console.error('[GoldenHour /api/adk/playground]', err);
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/adk/tool-exec', (req, res) => {
    try {
      const { toolName, args, applyToLiveTrip } = req.body as {
        toolName?: string;
        args?: Record<string, unknown>;
        applyToLiveTrip?: boolean;
      };
      if (!toolName || typeof toolName !== 'string') {
        res.status(400).json({ error: 'toolName is required.' });
        return;
      }

      const outcome = runDirectAdkTool(toolName, args, {
        record: structuredClone(sharedState.record),
        preAlert: structuredClone(sharedState.preAlert),
        pendingUpdate: sharedState.pendingUpdate
          ? structuredClone(sharedState.pendingUpdate)
          : null,
      });

      if (applyToLiveTrip) {
        sharedState.record = outcome.nextRecord;
        sharedState.preAlert = outcome.nextPreAlert;
        sharedState.pendingUpdate = outcome.nextPendingUpdate;
        broadcastState();
      }

      res.json({
        toolResponse: outcome.toolResponse,
        trace: outcome.trace,
        record: outcome.nextRecord,
        preAlert: outcome.nextPreAlert,
        pendingUpdate: outcome.nextPendingUpdate,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Tool execution failed.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/adk/hospital/turn', async (req, res) => {
    try {
      const { command, record, preAlert } = req.body as {
        command?: string;
        record?: TriageRecord;
        preAlert?: PreAlertState;
      };
      if (!command || typeof command !== 'string' || !command.trim()) {
        res.status(400).json({ error: 'ER command text is required.' });
        return;
      }

      const result = await runAdkHospitalTurn({
        command: command.trim(),
        record: record ?? sharedState.record,
        preAlert: preAlert ?? sharedState.preAlert,
      });

      sharedState.record = result.record;
      sharedState.preAlert = result.preAlert;
      broadcastState();

      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Hospital ER ADK call failed.';
      console.error('[GoldenHour /api/adk/hospital/turn]', err);
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/adk/evaluate', async (req, res) => {
    try {
      const { caseId, runAll } = (req.body ?? {}) as {
        caseId?: string;
        runAll?: boolean;
      };
      const summary = await runAdkEvaluation({ caseId, runAll: Boolean(runAll) });
      res.json(summary);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'ADK evaluation failed.';
      console.error('[GoldenHour /api/adk/evaluate]', err);
      res.status(502).json({ error: message });
    }
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const urlPath = (request.url ?? '').split('?')[0];
    if (urlPath === '/ws/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', async (clientWs: WebSocket) => {
    if (!isVertexAiEnabled() && !process.env.GEMINI_API_KEY) {
      clientWs.send(
        JSON.stringify({
          type: 'error',
          message:
            'GEMINI_API_KEY is not configured. Please check Settings > Secrets to connect Gemini Live API.',
        })
      );
      clientWs.close();
      return;
    }

    let liveSession: Awaited<ReturnType<ReturnType<typeof getLiveAi>['live']['connect']>> | null =
      null;
    let isClosing = false;

    const sendSafe = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === 1) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    try {
      const systemInstruction = buildSystemInstruction(
        sharedState.record,
        sharedState.preAlert,
        sharedState.pendingUpdate
      );

      liveSession = await getLiveAi().live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
          tools: [{ functionDeclarations: AGENT_TOOLS }],
          systemInstruction,
        },
        callbacks: {
          onopen: () => {
            sendSafe({ type: 'ready' });
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;

            if (content?.inputTranscription?.text) {
              sendSafe({
                type: 'inputTranscript',
                text: content.inputTranscription.text,
              });
            }

            if (content?.outputTranscription?.text) {
              sendSafe({
                type: 'outputTranscript',
                text: content.outputTranscription.text,
              });
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendSafe({ type: 'audio', audio: part.inlineData.data });
              }
            }

            if (content?.interrupted) {
              sendSafe({ type: 'interrupted' });
            }

            if (content?.turnComplete) {
              sendSafe({ type: 'turnComplete' });
            }

            const calls = message.toolCall?.functionCalls ?? [];
            if (calls.length > 0 && liveSession) {
              const responses = calls.map((call) => {
                const fnName = call.name ?? 'unknown';
                const hadPendingBefore = Boolean(sharedState.pendingUpdate);
                const outcome = executeAgentTool(
                  fnName,
                  call.args as Record<string, unknown> | undefined,
                  {
                    record: sharedState.record,
                    preAlert: sharedState.preAlert,
                    pendingUpdate: sharedState.pendingUpdate,
                  }
                );

                sharedState.record = outcome.nextRecord;
                sharedState.preAlert = outcome.nextPreAlert;
                sharedState.pendingUpdate = outcome.nextPendingUpdate;
                broadcastState();

                recordLiveVoiceToolTrace({
                  toolName: fnName,
                  args: call.args as Record<string, unknown> | undefined,
                  toolResponse: outcome.toolResponse,
                  hadPendingBefore,
                  hasPendingAfter: Boolean(sharedState.pendingUpdate),
                });

                sendSafe({
                  type: 'toolEvent',
                  toolName: `${fnName}()`,
                  record: sharedState.record,
                  preAlert: sharedState.preAlert,
                  pendingUpdate: sharedState.pendingUpdate,
                  hospitalMatches:
                    outcome.hospitalMatches ?? findBestHospital(sharedState.record, SAMPLE_HOSPITALS),
                  handoverReport: outcome.handoverReport,
                  triggerPdfDownload: outcome.triggerPdfDownload,
                });

                return {
                  id: call.id,
                  name: fnName,
                  response: outcome.toolResponse,
                };
              });

              liveSession.sendToolResponse({ functionResponses: responses });
            }
          },
          onerror: (err: unknown) => {
            const msg = err instanceof Error ? err.message : 'Gemini Live API stream error.';
            console.error('[GoldenHour Live API error]', err);
            sendSafe({ type: 'error', message: msg });
          },
          onclose: () => {
            if (!isClosing) {
              sendSafe({ type: 'closed' });
            }
          },
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not connect to Gemini Live API.';
      console.error('[GoldenHour Live connect failed]', err);
      sendSafe({ type: 'error', message: msg });
      clientWs.close();
      return;
    }

    clientWs.on('message', (raw) => {
      if (!liveSession) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          audio?: string;
          text?: string;
          syncState?: {
            record?: TriageRecord;
            preAlert?: PreAlertState;
            pendingUpdate?: ProposedUpdate | null;
          };
        };

        if (msg.syncState) {
          if (msg.syncState.record) sharedState.record = msg.syncState.record;
          if (msg.syncState.preAlert) sharedState.preAlert = msg.syncState.preAlert;
          if ('pendingUpdate' in msg.syncState) {
            sharedState.pendingUpdate = msg.syncState.pendingUpdate ?? null;
          }
          return;
        }

        if (msg.audio) {
          liveSession.sendRealtimeInput({
            audio: {
              data: msg.audio,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } else if (msg.text) {
          liveSession.sendRealtimeInput({ text: msg.text });
        }
      } catch (e) {
        console.error('[GoldenHour WS message error]', e);
      }
    });

    clientWs.on('close', () => {
      isClosing = true;
      try {
        liveSession?.close();
      } catch {
        // ignore close error
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`GoldenHour server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start GoldenHour server:', err);
  process.exit(1);
});
