import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  ExternalLink,
  FileDown,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldAlert,
  Volume2,
  X,
} from 'lucide-react';
import { getLatestVitals, getMissingFields } from '../lib/triageEngine';
import type { LiveConnectionState } from '../hooks/useGoldenHourLive';
import type {
  PipelineStage,
  PreAlertState,
  ProposedUpdate,
  TranscriptMessage,
  TriageRecord,
} from '../lib/types';
import { WorkflowStrip } from './WorkflowStrip';

interface ParamedicViewProps {
  record: TriageRecord;
  preAlert: PreAlertState;
  pendingUpdate: ProposedUpdate | null;
  transcript: TranscriptMessage[];
  pipelineStage: PipelineStage;
  liveStatus: LiveConnectionState;
  liveAudioLevel: number;
  liveError: string | null;
  isSendingText: boolean;
  textError: string | null;
  handoverNotice: string | null;
  onToggleLiveMic: () => void;
  onClearLiveError: () => void;
  onSendUtterance: (text: string) => void;
  onConfirmPending: () => void;
  onDiscardPending: () => void;
  onOpenHospitalSheet: () => void;
  onDownloadHandover: () => void;
  onStartNewTrip: () => void;
}

const QUICK_PHRASES = [
  'Pulse 132, BP 84 by 54, Penicillin allergy',
  'Last BP kab liya tha?',
  'TXA 1g IV diya, GCS 11',
];

export function ParamedicView({
  record,
  preAlert,
  pendingUpdate,
  transcript,
  pipelineStage,
  liveStatus,
  liveAudioLevel,
  liveError,
  isSendingText,
  textError,
  handoverNotice,
  onToggleLiveMic,
  onClearLiveError,
  onSendUtterance,
  onConfirmPending,
  onDiscardPending,
  onOpenHospitalSheet,
  onDownloadHandover,
  onStartNewTrip,
}: ParamedicViewProps) {
  const [inputText, setInputText] = useState('');
  const transcriptListRef = useRef<HTMLDivElement | null>(null);
  const prevCountRef = useRef(transcript.length);

  const latest = getLatestVitals(record.vitalsTimeline);
  const missingFields = getMissingFields(record);

  useEffect(() => {
    if (transcript.length > prevCountRef.current && transcriptListRef.current) {
      transcriptListRef.current.scrollTop = transcriptListRef.current.scrollHeight;
    }
    prevCountRef.current = transcript.length;
  }, [transcript.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inputText.trim();
    if (!cleaned || isSendingText) return;
    setInputText('');
    onSendUtterance(cleaned);
  };

  const severityStyles =
    record.severity.level === 'RED'
      ? {
          box: 'bg-red-500/12 border-red-500/45 text-red-100',
          label: 'text-red-400',
          accent: 'text-red-300',
        }
      : record.severity.level === 'YELLOW'
        ? {
            box: 'bg-amber-500/12 border-amber-500/45 text-amber-100',
            label: 'text-amber-400',
            accent: 'text-amber-300',
          }
        : {
            box: 'bg-emerald-500/12 border-emerald-500/45 text-emerald-100',
            label: 'text-emerald-400',
            accent: 'text-emerald-300',
          };

  const isLive = liveStatus === 'live';
  const isConnecting = liveStatus === 'connecting';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-5 pb-24 lg:pb-8">
      {/* Continuous 6-Step Flow Strip matching wireframe flow */}
      <WorkflowStrip activeStage={pipelineStage} />

      {/* Mobile-only glanceable triage + vitals summary strip above the fold */}
      <div
        className={`lg:hidden mb-4 rounded-2xl border px-4 py-3 flex items-center justify-between gap-2 ${severityStyles.box}`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-mono tabular-nums font-bold">
            <span className={severityStyles.label}>{record.severity.level}</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span className="text-[#F3F6FA]">
              BP {latest.bpSystolic !== undefined ? `${latest.bpSystolic}/${latest.bpDiastolic}` : '—'}
            </span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span className="text-[#F3F6FA]">Pulse {latest.pulse ?? '—'}</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span className="text-[#F3F6FA]">SpO2 {latest.spo2 !== undefined ? `${latest.spo2}%` : '—'}</span>
          </div>
          <p className="text-[11px] text-slate-300 truncate mt-0.5">
            Pre-alert sent: {preAlert.hospitalName} • ETA {preAlert.etaMinutes} min
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        {/* LEFT COLUMN: Wireframe-matched Voice Co-Pilot (LIVE Mic + Read-back + Transcript) */}
        <section
          aria-label="Paramedic Voice Co-Pilot"
          className="lg:col-span-5 flex flex-col gap-4"
        >
          <div className="rounded-2xl bg-[#131A22] border border-white/[0.08] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <h1 className="text-base font-bold text-red-400">
                  GoldenHour • Trip #{record.tripId}
                </h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  Hindi · English · Hinglish — hands-free voice
                </p>
              </div>
              <button
                type="button"
                onClick={onStartNewTrip}
                className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Naya Trip
              </button>
            </div>

            {/* Wireframe-Matched Concentric Crimson LIVE Mic Button */}
            <div className="flex flex-col items-center py-2.5">
              <div className="relative flex items-center justify-center">
                {isLive && (
                  <span
                    aria-hidden="true"
                    className="absolute rounded-full bg-red-500/20 pointer-events-none transition-transform duration-100"
                    style={{
                      width: '124px',
                      height: '124px',
                      transform: `scale(${1 + liveAudioLevel * 0.35})`,
                    }}
                  />
                )}
                <div
                  className={`rounded-full p-2 border-2 transition-colors ${
                    isLive ? 'border-red-400' : 'border-red-500/65'
                  }`}
                >
                  <button
                    type="button"
                    onClick={onToggleLiveMic}
                    disabled={isConnecting}
                    aria-label={
                      isLive
                        ? 'Stop Gemini Live voice session'
                        : 'Start Gemini Live voice session'
                    }
                    aria-pressed={isLive}
                    className={`relative z-10 w-24 h-24 rounded-full flex flex-col items-center justify-center gap-1 font-extrabold transition-transform active:scale-95 shadow-lg ${
                      isLive
                        ? 'bg-red-500 text-white hover:bg-red-400'
                        : 'bg-[#C8232C] text-white hover:bg-red-600'
                    } disabled:opacity-60`}
                  >
                    {isConnecting ? (
                      <Loader2 className="w-7 h-7 animate-spin" />
                    ) : isLive ? (
                      <MicOff className="w-7 h-7" />
                    ) : (
                      <Mic className="w-7 h-7" />
                    )}
                    <span className="text-xs font-extrabold tracking-widest">
                      {isConnecting ? 'WAIT' : isLive ? 'STOP' : 'LIVE'}
                    </span>
                  </button>
                </div>
              </div>

              <p className="mt-3 text-sm font-medium text-slate-200 text-center">
                {isConnecting
                  ? 'Gemini Live connect ho raha hai...'
                  : isLive
                    ? 'Live sun raha hoon — vitals, allergy ya sawal boliye'
                    : 'LIVE dabao aur vitals, injuries ya dawa boliye'}
              </p>
            </div>

            {liveError && (
              <div
                role="alert"
                className="mt-3 rounded-xl bg-red-500/12 border border-red-500/35 px-3.5 py-2.5 flex items-start justify-between gap-2 text-xs text-red-200"
              >
                <span>{liveError}</span>
                <button
                  type="button"
                  onClick={onClearLiveError}
                  aria-label="Dismiss voice error"
                  className="shrink-0 text-red-300 hover:text-white p-1"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Step 4: Spoken Read-Back Confirmation Gate */}
          {pendingUpdate && (
            <div
              role="region"
              aria-label="Spoken Read-back Confirmation"
              className="rounded-2xl bg-amber-500/12 border border-amber-500/50 p-4"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                <Volume2 className="w-4 h-4 shrink-0" />
                <span>Read-back Gate · Vitals, doses &amp; allergies confirm karein</span>
              </div>
              <p className="mt-2 text-base font-bold text-[#F3F6FA]">
                “{pendingUpdate.readbackText}”
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onConfirmPending}
                  className="min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0B0F14] font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Check className="w-4 h-4" />
                  Haan, sahi hai
                </button>
                <button
                  type="button"
                  onClick={onDiscardPending}
                  className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#1A232E] hover:bg-white/10 text-slate-200 border border-white/15 font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <X className="w-4 h-4" />
                  Badlo / Cancel
                </button>
              </div>
            </div>
          )}

          {/* Chat-style Transcript + Quick Hinglish Input */}
          <div className="rounded-2xl bg-[#131A22] border border-white/[0.08] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#F3F6FA]">
                Live Transcript
              </h2>
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                {transcript.length} turns
              </span>
            </div>

            <div
              ref={transcriptListRef}
              className="p-4 space-y-3 max-h-[340px] overflow-y-auto"
              aria-live="polite"
            >
              {transcript.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'paramedic' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      msg.role === 'paramedic'
                        ? 'bg-[#1F2A37] text-[#F3F6FA] border border-white/[0.08]'
                        : 'bg-[#0F1B2B] text-slate-100 border border-sky-500/25'
                    }`}
                  >
                    <span
                      className={`font-bold mr-1.5 ${
                        msg.role === 'paramedic' ? 'text-slate-300' : 'text-sky-400'
                      }`}
                    >
                      {msg.role === 'paramedic' ? 'You:' : 'Agent:'}
                    </span>
                    <span>{msg.text}</span>
                  </div>
                  <div className="mt-1 px-1 flex items-center gap-2 text-[11px] text-slate-500 font-mono tabular-nums">
                    <span>{msg.time}</span>
                    {msg.toolUsed && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-400">{msg.toolUsed}</span>
                      </>
                    )}
                  </div>
                </div>
              ))}
              {isSendingText && (
                <div className="flex items-center gap-2 text-xs text-sky-300 px-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Agent samajh raha hai...</span>
                </div>
              )}
            </div>

            {/* Quick Voice-Phrase Buttons */}
            <div className="px-4 py-2.5 border-t border-white/[0.06] flex flex-wrap gap-2">
              {QUICK_PHRASES.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  disabled={isSendingText}
                  onClick={() => onSendUtterance(phrase)}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs text-slate-300 hover:text-white transition-colors text-left"
                >
                  “{phrase}”
                </button>
              ))}
            </div>

            {/* Text / Backup Command Form */}
            <form
              onSubmit={handleSubmit}
              className="p-3 border-t border-white/[0.08] flex items-center gap-2"
            >
              <label htmlFor="paramedic-utterance" className="sr-only">
                Speak or type vitals, treatments, allergies, or question in Hinglish
              </label>
              <input
                id="paramedic-utterance"
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Boliye ya type karein: BP, pulse, allergy, ya sawal..."
                className="flex-1 min-h-[44px] rounded-xl bg-[#0B0F14] border border-white/10 px-3.5 text-sm text-[#F3F6FA] placeholder:text-slate-500 focus:border-amber-500/70"
              />
              <button
                type="submit"
                disabled={isSendingText || !inputText.trim()}
                aria-label="Send message to GoldenHour agent"
                className="min-h-[44px] min-w-[44px] px-4 rounded-xl bg-[#F3F6FA] hover:bg-white disabled:opacity-40 text-[#0B0F14] font-semibold text-sm inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Bhejo</span>
              </button>
            </form>

            {textError && (
              <div
                role="alert"
                className="px-4 py-2.5 bg-red-500/12 border-t border-red-500/30 text-xs text-red-200"
              >
                {textError}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: AI Flag Box, Pre-Alert Sent Banner & Live Triage Record */}
        <section
          aria-label="Live Triage Record and Hospital Pre-Alert"
          className="lg:col-span-7 flex flex-col gap-4"
        >
          {/* AI Flag Box (Wireframe RED FLAG box) */}
          <div
            data-testid="ai-flag-box"
            className={`rounded-2xl border p-4 sm:p-5 ${severityStyles.box}`}
          >
            <div className="flex items-start gap-3">
              {record.severity.level === 'RED' ? (
                <ShieldAlert className={`w-6 h-6 shrink-0 mt-0.5 ${severityStyles.label}`} />
              ) : (
                <AlertTriangle className={`w-6 h-6 shrink-0 mt-0.5 ${severityStyles.label}`} />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`text-xs font-bold tracking-wider ${severityStyles.label}`}>
                    TRIAGE {record.severity.level}
                  </span>
                  <span className="text-xs text-slate-300/80">
                    Human in control · Faisla paramedic &amp; ER doctor ka
                  </span>
                </div>
                <p className="mt-1.5 text-base sm:text-lg font-bold text-[#F3F6FA] leading-snug">
                  {record.severity.headline}
                </p>
                {record.severity.flags.length > 0 && (
                  <p className={`mt-1.5 text-xs sm:text-sm ${severityStyles.accent}`}>
                    {record.severity.flags.join(' · ')}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Wireframe-Matched Green Pre-Alert Sent Card */}
          <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/35 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-emerald-300">
                  {preAlert.sent
                    ? `Pre-alert sent: ${preAlert.hospitalName} • ETA ${preAlert.etaMinutes} min`
                    : 'Pre-alert abhi bheja nahi gaya'}
                </div>
                <p className="mt-1 text-xs text-slate-300">
                  {preAlert.erAcknowledged
                    ? `ER Team acknowledged @ ${preAlert.acknowledgedAt ?? preAlert.sentAt}`
                    : `Prepare: ${record.severity.prepareItems.join(', ')}`}
                </p>
              </div>
              <span className="font-mono tabular-nums text-xs text-emerald-300/80">
                Sent {preAlert.sentAt}
              </span>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
              <a
                href={preAlert.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#F3F6FA] hover:bg-white text-[#0B0F14] font-bold text-sm inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-4 h-4" />
                Maps Directions
              </a>

              <button
                type="button"
                onClick={onOpenHospitalSheet}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#131A22] hover:bg-[#1A232E] text-[#F3F6FA] border border-white/15 font-semibold text-sm inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <Building2 className="w-4 h-4" />
                Paas ke Hospital
              </button>

              <button
                type="button"
                onClick={onDownloadHandover}
                className="lg:hidden min-h-[44px] px-4 py-2 rounded-xl bg-[#131A22] hover:bg-[#1A232E] text-[#F3F6FA] border border-white/15 font-semibold text-sm inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <FileDown className="w-4 h-4" />
                Handover PDF
              </button>
            </div>

            {handoverNotice && (
              <p className="mt-3 text-xs text-emerald-300 font-medium">
                {handoverNotice}
              </p>
            )}
          </div>

          {/* Live Triage Record Card */}
          <div
            data-testid="live-triage-card"
            className="rounded-2xl bg-[#131A22] border border-white/[0.08] p-5"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-white/[0.08]">
              <div>
                <h2 className="text-base font-bold text-[#F3F6FA]">
                  Live Triage Record
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                  <span>{record.gender ?? 'Gender pending'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {record.age !== null ? `~${record.age} yrs` : 'Age pending'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{record.incident ?? 'Incident pending'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">Updated {record.updatedAt}</span>
                </div>
              </div>

              {missingFields.length > 0 ? (
                <div className="text-xs text-amber-400 font-medium">
                  Missing: {missingFields.join(', ')}
                </div>
              ) : (
                <div className="text-xs text-emerald-400 font-medium">
                  All key fields captured
                </div>
              )}
            </div>

            {/* Big Glanceable Vitals Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-4 border-b border-white/[0.08]">
              <div className="rounded-xl bg-[#0B0F14] border border-white/[0.06] p-3.5">
                <div className="text-xs text-slate-400">BP (mmHg)</div>
                <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-[#F3F6FA]">
                  {latest.bpSystolic !== undefined && latest.bpDiastolic !== undefined
                    ? `${latest.bpSystolic}/${latest.bpDiastolic}`
                    : '—'}
                </div>
                <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500">
                  {latest.lastBpTime ? `@ ${latest.lastBpTime}` : 'Not recorded'}
                </div>
              </div>

              <div className="rounded-xl bg-[#0B0F14] border border-white/[0.06] p-3.5">
                <div className="text-xs text-slate-400">Pulse (bpm)</div>
                <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-[#F3F6FA]">
                  {latest.pulse !== undefined ? latest.pulse : '—'}
                </div>
                <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500">
                  {latest.lastPulseTime ? `@ ${latest.lastPulseTime}` : 'Not recorded'}
                </div>
              </div>

              <div className="rounded-xl bg-[#0B0F14] border border-white/[0.06] p-3.5">
                <div className="text-xs text-slate-400">SpO2 (%)</div>
                <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-[#F3F6FA]">
                  {latest.spo2 !== undefined ? `${latest.spo2}%` : '—'}
                </div>
                <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500">
                  {latest.lastSpo2Time ? `@ ${latest.lastSpo2Time}` : 'Not recorded'}
                </div>
              </div>

              <div className="rounded-xl bg-[#0B0F14] border border-white/[0.06] p-3.5">
                <div className="text-xs text-slate-400">GCS / Status</div>
                <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-[#F3F6FA]">
                  {record.gcs !== null ? `~${record.gcs}/15` : '—'}
                </div>
                <div className="mt-1 text-[11px] text-slate-400 truncate">
                  {record.consciousness ?? 'Not assessed'}
                </div>
              </div>
            </div>

            {/* Injuries, Allergies & Given */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-4 border-b border-white/[0.08]">
              <div>
                <h3 className="text-xs font-semibold text-slate-400 mb-2">
                  Injuries
                </h3>
                {record.injuries.length === 0 ? (
                  <p className="text-sm text-slate-500">Pending</p>
                ) : (
                  <ul className="space-y-1 text-sm text-[#F3F6FA]">
                    {record.injuries.map((inj) => (
                      <li key={inj} className="font-medium">
                        • {inj}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-400 mb-2">
                  Allergies
                </h3>
                {record.allergies.length === 0 ? (
                  <p className="text-sm text-amber-400/90">Not confirmed yet</p>
                ) : (
                  <ul className="space-y-1 text-sm text-red-300 font-medium">
                    {record.allergies.map((al) => (
                      <li key={al}>• {al}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-400 mb-2">
                  Given (Treatment / Dawa)
                </h3>
                {record.given.length === 0 ? (
                  <p className="text-sm text-slate-500">None yet</p>
                ) : (
                  <ul className="space-y-1.5 text-sm text-[#F3F6FA]">
                    {record.given.map((item) => (
                      <li key={item.id} className="flex items-baseline justify-between gap-2">
                        <span className="font-medium">
                          {item.name}
                          {item.dose ? (
                            <span className="text-slate-400 font-normal"> · {item.dose}</span>
                          ) : null}
                        </span>
                        <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                          {item.time}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Vitals Timeline */}
            <div className="pt-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-semibold text-slate-400">
                  Vitals Timeline
                </h3>
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  {record.vitalsTimeline.length}{' '}
                  {record.vitalsTimeline.length === 1 ? 'entry' : 'entries'}
                </span>
              </div>
              {record.vitalsTimeline.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Vitals bolne aur confirm karne par yahan time-stamp ke saath dikhenge.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="text-[11px] text-slate-500 border-b border-white/[0.06]">
                        <th className="py-1.5 pr-3 font-medium">Time</th>
                        <th className="py-1.5 pr-3 font-medium">BP</th>
                        <th className="py-1.5 pr-3 font-medium">Pulse</th>
                        <th className="py-1.5 font-medium">SpO2</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono tabular-nums text-sm divide-y divide-white/[0.05]">
                      {[...record.vitalsTimeline].reverse().map((v) => (
                        <tr key={v.id}>
                          <td className="py-2 pr-3 text-slate-400">{v.time}</td>
                          <td className="py-2 pr-3 text-[#F3F6FA] font-semibold">
                            {v.bpSystolic !== undefined && v.bpDiastolic !== undefined
                              ? `${v.bpSystolic}/${v.bpDiastolic}`
                              : '—'}
                          </td>
                          <td className="py-2 pr-3 text-[#F3F6FA]">
                            {v.pulse !== undefined ? `${v.pulse} bpm` : '—'}
                          </td>
                          <td className="py-2 text-[#F3F6FA]">
                            {v.spo2 !== undefined ? `${v.spo2}%` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
