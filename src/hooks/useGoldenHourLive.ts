import { useCallback, useEffect, useRef, useState } from 'react';
import {
  PcmAudioPlayer,
  computeRmsLevel,
  float32ToPcm16Base64,
} from '../lib/audioLive';
import type {
  HandoverReport,
  HospitalMatch,
  PreAlertState,
  ProposedUpdate,
  TriageRecord,
} from '../lib/types';

export type LiveConnectionState = 'idle' | 'connecting' | 'live' | 'error';

export interface LiveToolEvent {
  toolName: string;
  record: TriageRecord;
  preAlert: PreAlertState;
  pendingUpdate: ProposedUpdate | null;
  hospitalMatches?: HospitalMatch[];
  handoverReport?: HandoverReport;
  triggerPdfDownload?: boolean;
}

interface UseGoldenHourLiveOptions {
  record: TriageRecord;
  preAlert: PreAlertState;
  pendingUpdate: ProposedUpdate | null;
  onUserTranscriptChunk: (text: string) => void;
  onAgentTranscriptChunk: (text: string) => void;
  onTurnComplete: () => void;
  onToolEvent: (event: LiveToolEvent) => void;
}

export function useGoldenHourLive(options: UseGoldenHourLiveOptions) {
  const [status, setStatus] = useState<LiveConnectionState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const playerRef = useRef<PcmAudioPlayer | null>(null);
  const optionsRef = useRef(options);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  const stopSession = useCallback(() => {
    try {
      processorRef.current?.disconnect();
    } catch {
      // ignore
    }
    processorRef.current = null;

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }

    if (inputCtxRef.current) {
      void inputCtxRef.current.close();
      inputCtxRef.current = null;
    }

    if (playerRef.current) {
      playerRef.current.close();
      playerRef.current = null;
    }

    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    setAudioLevel(0);
    setStatus('idle');
  }, []);

  const startSession = useCallback(async () => {
    if (status === 'connecting' || status === 'live') {
      stopSession();
      return;
    }

    setError(null);
    setStatus('connecting');

    let stream: MediaStream;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone API is not available in this browser.');
      }
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? `Mic permission nahi mili (${err.message}). Neeche type ya quick voice button use karein.`
          : 'Microphone access denied. Use text input below.';
      setError(msg);
      setStatus('error');
      return;
    }

    streamRef.current = stream;
    const player = new PcmAudioPlayer();
    playerRef.current = player;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live`);
    wsRef.current = ws;

    ws.onopen = () => {
      // Sync latest state before streaming audio
      ws.send(
        JSON.stringify({
          syncState: {
            record: optionsRef.current.record,
            preAlert: optionsRef.current.preAlert,
            pendingUpdate: optionsRef.current.pendingUpdate,
          },
        })
      );

      // Setup 16kHz mic audio capture
      const inputCtx = new AudioContext({ sampleRate: 16000 });
      inputCtxRef.current = inputCtx;
      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (event) => {
        if (wsRef.current?.readyState !== WebSocket.OPEN) return;
        const channelData = event.inputBuffer.getChannelData(0);
        setAudioLevel(computeRmsLevel(channelData));
        const base64 = float32ToPcm16Base64(channelData);
        wsRef.current.send(JSON.stringify({ audio: base64 }));
      };

      source.connect(processor);
      processor.connect(inputCtx.destination);
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string) as {
          type?: string;
          audio?: string;
          text?: string;
          message?: string;
          toolName?: string;
          record?: TriageRecord;
          preAlert?: PreAlertState;
          pendingUpdate?: ProposedUpdate | null;
          hospitalMatches?: HospitalMatch[];
          handoverReport?: HandoverReport;
          triggerPdfDownload?: boolean;
        };

        if (msg.type === 'ready') {
          setStatus('live');
        } else if (msg.type === 'audio' && msg.audio) {
          player.enqueue(msg.audio);
        } else if (msg.type === 'interrupted') {
          player.interrupt();
        } else if (msg.type === 'inputTranscript' && msg.text) {
          optionsRef.current.onUserTranscriptChunk(msg.text);
        } else if (msg.type === 'outputTranscript' && msg.text) {
          optionsRef.current.onAgentTranscriptChunk(msg.text);
        } else if (msg.type === 'turnComplete') {
          optionsRef.current.onTurnComplete();
        } else if (msg.type === 'toolEvent' && msg.record && msg.preAlert && msg.toolName) {
          optionsRef.current.onToolEvent({
            toolName: msg.toolName,
            record: msg.record,
            preAlert: msg.preAlert,
            pendingUpdate: msg.pendingUpdate ?? null,
            hospitalMatches: msg.hospitalMatches,
            handoverReport: msg.handoverReport,
            triggerPdfDownload: msg.triggerPdfDownload,
          });
        } else if (msg.type === 'error') {
          setError(msg.message ?? 'Gemini Live API connection error.');
          setStatus('error');
        } else if (msg.type === 'closed') {
          stopSession();
        }
      } catch {
        // ignore malformed frame
      }
    };

    ws.onerror = () => {
      setError('Gemini Live WebSocket connection failed. Retry or use quick voice input.');
      setStatus('error');
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        stopSession();
      }
    };
  }, [status, stopSession]);

  useEffect(() => {
    return () => {
      stopSession();
    };
  }, [stopSession]);

  return {
    status,
    error,
    audioLevel,
    startSession,
    stopSession,
    clearError: () => setError(null),
  };
}
