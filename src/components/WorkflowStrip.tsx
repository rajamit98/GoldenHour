import { ArrowRight } from 'lucide-react';
import type { PipelineStage } from '../lib/types';

interface WorkflowStripProps {
  activeStage: PipelineStage;
}

const STEPS: Array<{
  id: PipelineStage;
  num: string;
  label: string;
  sub: string;
  activeClass: string;
  textClass: string;
}> = [
  {
    id: 'speak',
    num: '1',
    label: 'Speak',
    sub: 'Hinglish voice',
    activeClass: 'bg-red-500/15 border-red-500/50',
    textClass: 'text-red-400',
  },
  {
    id: 'understand',
    num: '2',
    label: 'Understand',
    sub: 'Gemini Live',
    activeClass: 'bg-sky-500/15 border-sky-500/50',
    textClass: 'text-sky-400',
  },
  {
    id: 'extract',
    num: '3',
    label: 'Extract',
    sub: 'Triage fields',
    activeClass: 'bg-sky-500/15 border-sky-500/50',
    textClass: 'text-sky-400',
  },
  {
    id: 'confirm',
    num: '4',
    label: 'Confirm',
    sub: 'Read-back gate',
    activeClass: 'bg-amber-500/15 border-amber-500/55',
    textClass: 'text-amber-400',
  },
  {
    id: 'act',
    num: '5',
    label: 'Act',
    sub: 'Score & pre-alert',
    activeClass: 'bg-emerald-500/15 border-emerald-500/50',
    textClass: 'text-emerald-400',
  },
  {
    id: 'handover',
    num: '6',
    label: 'Handover',
    sub: 'ER ready + PDF',
    activeClass: 'bg-red-500/15 border-red-500/50',
    textClass: 'text-red-400',
  },
];

export function WorkflowStrip({ activeStage }: WorkflowStripProps) {
  return (
    <div
      aria-label="Continuous 6-step GoldenHour workflow"
      className="mb-4 rounded-2xl bg-[#131A22] border border-white/[0.08] px-3.5 py-3"
    >
      <div className="flex items-center justify-between gap-2 overflow-x-auto pb-0.5">
        {STEPS.map((step, idx) => {
          const isActive = step.id === activeStage;
          return (
            <div key={step.id} className="flex items-center gap-1.5 shrink-0">
              <div
                aria-current={isActive ? 'step' : undefined}
                className={`px-2.5 py-1.5 rounded-xl border transition-colors ${
                  isActive
                    ? step.activeClass
                    : 'bg-[#0B0F14]/70 border-white/[0.06] opacity-75'
                }`}
              >
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  <span className="font-mono tabular-nums text-[11px] text-slate-400">
                    {step.num}.
                  </span>
                  <span
                    className={`text-xs font-bold ${
                      isActive ? step.textClass : 'text-slate-200'
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 whitespace-nowrap mt-0.5">
                  {step.sub}
                </div>
              </div>
              {idx < STEPS.length - 1 && (
                <ArrowRight
                  aria-hidden="true"
                  className="w-3.5 h-3.5 text-slate-600 shrink-0"
                />
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] text-slate-400">
        New vitals spoken on the way → record &amp; pre-alert update continuously
      </p>
    </div>
  );
}
