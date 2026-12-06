import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  FileDown,
  Loader2,
  Send,
} from 'lucide-react';
import type { AuditEntry, ERPatientCard, TriageLevel } from '../lib/types';
import { LiveRouteCard } from './LiveRouteCard';
import { PulseTrendChart } from './PulseTrendChart';

interface ERDashboardViewProps {
  hospitalName: string;
  mapsUrl: string;
  patients: ERPatientCard[];
  auditLog: AuditEntry[];
  isSendingERCommand: boolean;
  erAgentReply: string | null;
  erAgentError: string | null;
  onSendERCommand: (command: string) => void;
  onTogglePrepItem: (patientId: string, item: string) => void;
  onAcknowledgePatient: (patientId: string) => void;
  onDownloadLiveHandover: () => void;
}

const SEVERITY_ORDER: Record<TriageLevel, number> = {
  RED: 0,
  YELLOW: 1,
  GREEN: 2,
};

function getSeverityClasses(level: TriageLevel) {
  if (level === 'RED') {
    return {
      text: 'text-red-400',
      border: 'border-red-500/55',
      surface: 'bg-red-500/10',
      strip: 'bg-red-500/10 border-red-500/35 hover:border-red-400/70',
    };
  }
  if (level === 'YELLOW') {
    return {
      text: 'text-amber-400',
      border: 'border-amber-500/55',
      surface: 'bg-amber-500/10',
      strip: 'bg-amber-500/10 border-amber-500/35 hover:border-amber-400/70',
    };
  }
  return {
    text: 'text-emerald-400',
    border: 'border-emerald-500/55',
    surface: 'bg-emerald-500/10',
    strip: 'bg-emerald-500/10 border-emerald-500/35 hover:border-emerald-400/70',
  };
}

export function ERDashboardView({
  hospitalName,
  mapsUrl,
  patients,
  auditLog,
  isSendingERCommand,
  erAgentReply,
  erAgentError,
  onSendERCommand,
  onTogglePrepItem,
  onAcknowledgePatient,
  onDownloadLiveHandover,
}: ERDashboardViewProps) {
  const [filter, setFilter] = useState<'ALL' | TriageLevel>('ALL');
  const [selectedId, setSelectedId] = useState<string>(patients[0]?.id ?? '');
  const [erInput, setErInput] = useState('');

  const sortedPatients = useMemo(() => {
    const filtered =
      filter === 'ALL' ? patients : patients.filter((p) => p.severity === filter);
    return [...filtered].sort((a, b) => {
      const diff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
      return diff !== 0 ? diff : a.etaMinutes - b.etaMinutes;
    });
  }, [patients, filter]);

  const counts = useMemo(
    () => ({
      ALL: patients.length,
      RED: patients.filter((p) => p.severity === 'RED').length,
      YELLOW: patients.filter((p) => p.severity === 'YELLOW').length,
      GREEN: patients.filter((p) => p.severity === 'GREEN').length,
    }),
    [patients]
  );

  const selectedPatient =
    sortedPatients.find((p) => p.id === selectedId) ?? sortedPatients[0] ?? null;

  const secondaryPatients = sortedPatients.filter((p) => p.id !== selectedPatient?.id);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-24 lg:pb-8">
      {/* Wireframe Top Header Bar: ER Pre-alert Dashboard – City Trauma Centre */}
      <div className="rounded-t-2xl bg-[#1A232E] border border-white/[0.1] px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-base sm:text-lg font-bold text-[#F3F6FA]">
            ER Pre-alert Dashboard – {hospitalName}
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Live sync · Har paramedic update turant refresh hota hai
          </p>
        </div>

        <div
          role="group"
          aria-label="Filter incoming patients by triage colour"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0B0F14] border border-white/[0.08] self-start sm:self-auto"
        >
          {(['ALL', 'RED', 'YELLOW', 'GREEN'] as const).map((tab) => {
            const active = filter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`min-h-[38px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 font-mono tabular-nums ${
                  active
                    ? 'bg-amber-500 text-[#0B0F14]'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                {tab} ({counts[tab]})
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Dashboard Surface matching wireframe */}
      <div className="rounded-b-2xl bg-[#0F151D] border-x border-b border-white/[0.1] p-4 sm:p-5 flex flex-col gap-5">
        {selectedPatient ? (
          (() => {
            const sev = getSeverityClasses(selectedPatient.severity);
            const givenSummary =
              selectedPatient.given.length > 0
                ? selectedPatient.given.map((g) => g.name).join(', ')
                : 'None yet';

            return (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                {/* LEFT: Wireframe INCOMING • RED • ETA 11 min Hero Card */}
                <section
                  data-testid="er-patient-detail"
                  aria-label="Primary Incoming Patient Card"
                  className={`lg:col-span-8 rounded-2xl bg-[#131A22] border-2 ${sev.border} p-5 flex flex-col justify-between gap-4`}
                >
                  <div>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h2
                        className={`font-mono tabular-nums text-lg sm:text-xl font-extrabold tracking-tight ${sev.text}`}
                      >
                        INCOMING • {selectedPatient.severity} • ETA {selectedPatient.etaMinutes}{' '}
                        min
                      </h2>
                      <span className="font-mono tabular-nums text-xs text-slate-400">
                        Trip #{selectedPatient.tripId} · Synced {selectedPatient.updatedAt}
                      </span>
                    </div>

                    <p className="mt-2 text-sm sm:text-base font-medium text-slate-200">
                      {selectedPatient.demographics} • {selectedPatient.incident}
                    </p>

                    {/* Wireframe Structured Clinical Lines */}
                    <dl className="mt-4 space-y-2.5 text-sm sm:text-[15px] leading-relaxed">
                      <div className="flex flex-wrap gap-x-2">
                        <dt className="font-bold text-[#F3F6FA]">
                          Vitals ({selectedPatient.latestVitals.time}):
                        </dt>
                        <dd className="font-mono tabular-nums text-slate-200">
                          BP {selectedPatient.latestVitals.bp ?? '—'} • Pulse{' '}
                          {selectedPatient.latestVitals.pulse ?? '—'} • SpO2{' '}
                          {selectedPatient.latestVitals.spo2 !== undefined
                            ? `${selectedPatient.latestVitals.spo2}%`
                            : '—'}
                        </dd>
                      </div>

                      <div className="flex flex-wrap gap-x-2">
                        <dt className="font-bold text-[#F3F6FA]">Injuries:</dt>
                        <dd className="text-slate-200">
                          {selectedPatient.injuries.join(', ') || 'Pending'}
                          {selectedPatient.consciousness
                            ? `, ${selectedPatient.consciousness.toLowerCase()}`
                            : ''}
                          {selectedPatient.gcs !== null
                            ? ` (GCS ~${selectedPatient.gcs})`
                            : ''}
                        </dd>
                      </div>

                      <div className="flex flex-wrap gap-x-2">
                        <dt className="font-bold text-[#F3F6FA]">Given:</dt>
                        <dd className="text-slate-200">{givenSummary}</dd>
                      </div>

                      {selectedPatient.allergies.length > 0 && (
                        <div className="flex flex-wrap gap-x-2">
                          <dt className="font-bold text-[#F3F6FA]">Allergies:</dt>
                          <dd className="text-red-300 font-medium">
                            {selectedPatient.allergies.join(', ')}
                          </dd>
                        </div>
                      )}

                      <div className="flex flex-wrap gap-x-2">
                        <dt className="font-bold text-[#F3F6FA]">AI flag:</dt>
                        <dd className={`font-semibold ${sev.text}`}>
                          {selectedPatient.aiFlagShort}
                        </dd>
                      </div>

                      <div className="flex flex-wrap gap-x-2">
                        <dt className="font-bold text-[#F3F6FA]">Prepare:</dt>
                        <dd className="text-slate-200">
                          {selectedPatient.prepareItems.join(', ')}
                        </dd>
                      </div>
                    </dl>

                    {/* Interactive ER Preparation Checklist */}
                    <div className="mt-4 pt-4 border-t border-white/[0.08]">
                      <div className="flex items-center justify-between gap-2 mb-2.5">
                        <span className="text-xs font-semibold text-slate-400">
                          ER Readiness Checklist
                        </span>
                        <span className="text-xs font-mono tabular-nums text-slate-400">
                          {
                            selectedPatient.prepareItems.filter(
                              (item) => selectedPatient.preparedChecklist[item]
                            ).length
                          }
                          /{selectedPatient.prepareItems.length} ready
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {selectedPatient.prepareItems.map((item) => {
                          const checked = Boolean(selectedPatient.preparedChecklist[item]);
                          return (
                            <label
                              key={item}
                              className={`min-h-[44px] px-3.5 py-2 rounded-xl border flex items-center gap-2.5 cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-emerald-500/12 border-emerald-500/40 text-emerald-200'
                                  : 'bg-[#0B0F14] border-white/10 text-slate-200 hover:border-white/25'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => onTogglePrepItem(selectedPatient.id, item)}
                                className="w-4 h-4 accent-emerald-500 rounded"
                              />
                              <span className="text-sm font-medium">{item}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    {/* Compact Hospital ER ADK Function-Calling Command Bar (live incoming trip) */}
                    {selectedPatient.isLiveTrip && (
                      <div className="mt-4 pt-4 border-t border-white/[0.08] space-y-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {[
                            'CT aur O-neg blood ready mark karo',
                            'ER team ready hai, ambulance ko acknowledge bhejo',
                          ].map((quickCmd) => (
                            <button
                              key={quickCmd}
                              type="button"
                              disabled={isSendingERCommand}
                              onClick={() => onSendERCommand(quickCmd)}
                              className="min-h-[34px] px-3 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs text-slate-300 hover:text-white transition-colors text-left disabled:opacity-50"
                            >
                              “{quickCmd}”
                            </button>
                          ))}
                        </div>

                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const cleaned = erInput.trim();
                            if (!cleaned || isSendingERCommand) return;
                            setErInput('');
                            onSendERCommand(cleaned);
                          }}
                          className="flex items-center gap-2"
                        >
                          <label htmlFor="er-agent-command" className="sr-only">
                            Hospital ER update command
                          </label>
                          <input
                            id="er-agent-command"
                            type="text"
                            value={erInput}
                            onChange={(e) => setErInput(e.target.value)}
                            placeholder="ER command likhein: CT ready karo, blood arrange hai, acknowledge..."
                            className="flex-1 min-h-[42px] rounded-xl bg-[#0B0F14] border border-white/10 px-3.5 text-sm text-[#F3F6FA] placeholder:text-slate-500 focus:border-amber-500/70"
                          />
                          <button
                            type="submit"
                            disabled={isSendingERCommand || !erInput.trim()}
                            className="min-h-[42px] px-3.5 rounded-xl bg-[#F3F6FA] hover:bg-white disabled:opacity-40 text-[#0B0F14] font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                          >
                            {isSendingERCommand ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Send className="w-4 h-4" />
                            )}
                            <span>Bhejo</span>
                          </button>
                        </form>

                        {erAgentReply && (
                          <p className="text-xs text-emerald-300 font-medium">
                            {erAgentReply}
                          </p>
                        )}
                        {erAgentError && (
                          <p role="alert" className="text-xs text-red-300">
                            {erAgentError}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* ER Doctor Actions */}
                  <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => onAcknowledgePatient(selectedPatient.id)}
                        className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                          selectedPatient.erAcknowledged
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40'
                            : 'bg-amber-500 hover:bg-amber-400 text-[#0B0F14]'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {selectedPatient.erAcknowledged
                          ? 'ER Team Acknowledged'
                          : 'ER Team Ready — Acknowledge'}
                      </button>

                      {selectedPatient.isLiveTrip && (
                        <button
                          type="button"
                          onClick={onDownloadLiveHandover}
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1A232E] hover:bg-white/10 text-[#F3F6FA] border border-white/12 text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                        >
                          <FileDown className="w-4 h-4" />
                          Handover PDF
                        </button>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400">
                      AI suggestion only · Clinical decision by ER doctor
                    </span>
                  </div>
                </section>

                {/* RIGHT: Wireframe Pulse Trend + Live Route Cards */}
                <aside
                  aria-label="Live Pulse Trend and Route Telemetry"
                  className="lg:col-span-4 flex flex-col gap-4 justify-between"
                >
                  <PulseTrendChart
                    vitalsTimeline={selectedPatient.vitalsTimeline}
                    severity={selectedPatient.severity}
                  />
                  <LiveRouteCard
                    hospitalName={selectedPatient.hospitalName}
                    etaMinutes={selectedPatient.etaMinutes}
                    tripId={selectedPatient.tripId}
                    mapsUrl={mapsUrl}
                  />
                </aside>
              </div>
            );
          })()
        ) : (
          <div className="rounded-2xl bg-[#131A22] border border-white/[0.08] p-8 text-center text-sm text-slate-400">
            Is triage category mein koi incoming patient nahi hai.
          </div>
        )}

        {/* Wireframe-Matched Compact Queue Strips Below (YELLOW • ..., GREEN • ...) */}
        {secondaryPatients.length > 0 && (
          <section aria-label="Other Incoming Patients" className="flex flex-col gap-2.5">
            {secondaryPatients.map((patient) => {
              const sev = getSeverityClasses(patient.severity);
              return (
                <button
                  key={patient.id}
                  type="button"
                  onClick={() => setSelectedId(patient.id)}
                  className={`w-full min-h-[48px] text-left rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 transition-colors ${sev.strip}`}
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                    <span className={`font-mono font-bold ${sev.text}`}>
                      {patient.severity}
                    </span>
                    <span aria-hidden="true" className="text-slate-500">
                      •
                    </span>
                    <span className="font-semibold text-[#F3F6FA]">
                      {patient.demographics}
                    </span>
                    <span aria-hidden="true" className="text-slate-500">
                      •
                    </span>
                    <span className="text-slate-200">{patient.summaryLine}</span>
                    <span aria-hidden="true" className="text-slate-500">
                      •
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-[#F3F6FA]">
                      ETA {patient.etaMinutes} min
                    </span>
                  </div>
                  <span className="text-xs text-slate-300 font-medium whitespace-nowrap">
                    Open card →
                  </span>
                </button>
              );
            })}
          </section>
        )}

        {/* Fleet / Admin Trip Audit Trail (from Use-case actors diagram) */}
        <section
          aria-label="Trip Audit Trail"
          className="rounded-2xl bg-[#131A22] border border-white/[0.08] p-4"
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-bold text-[#F3F6FA]">
                Trip Audit Trail (Fleet / Quality Log)
              </h3>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              {auditLog.length} events
            </span>
          </div>
          <ol className="space-y-2 text-xs">
            {[...auditLog].reverse().slice(0, 6).map((entry) => (
              <li
                key={entry.id}
                className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-slate-300 border-t border-white/[0.05] pt-2 first:border-t-0 first:pt-0"
              >
                <span className="font-mono tabular-nums text-slate-500 shrink-0">
                  {entry.time}
                </span>
                <span className="font-semibold text-amber-300 shrink-0">
                  {entry.actor}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span>{entry.action}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
