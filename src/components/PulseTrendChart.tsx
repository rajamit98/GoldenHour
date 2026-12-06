import type { TriageLevel, VitalEntry } from '../lib/types';

interface PulseTrendChartProps {
  vitalsTimeline: VitalEntry[];
  severity: TriageLevel;
}

export function PulseTrendChart({ vitalsTimeline, severity }: PulseTrendChartProps) {
  const points = vitalsTimeline
    .filter((v): v is VitalEntry & { pulse: number } => v.pulse !== undefined)
    .map((v) => ({ time: v.time, pulse: v.pulse }));

  const strokeColor =
    severity === 'RED' ? '#EF4444' : severity === 'YELLOW' ? '#F59E0B' : '#22C55E';

  const latestPulse = points.length > 0 ? points[points.length - 1].pulse : null;
  const firstPulse = points.length > 1 ? points[0].pulse : null;
  const delta =
    latestPulse !== null && firstPulse !== null ? latestPulse - firstPulse : null;

  const width = 260;
  const height = 84;
  const padX = 14;
  const padY = 14;

  const values = points.map((p) => p.pulse);
  const minVal = values.length > 0 ? Math.min(...values, 70) - 6 : 60;
  const maxVal = values.length > 0 ? Math.max(...values, 125) + 6 : 140;
  const range = Math.max(10, maxVal - minVal);

  const coords = points.map((pt, i) => {
    const x =
      points.length === 1
        ? width / 2
        : padX + (i / (points.length - 1)) * (width - padX * 2);
    const y = height - padY - ((pt.pulse - minVal) / range) * (height - padY * 2);
    return { ...pt, x, y };
  });

  const pathD =
    coords.length > 1
      ? coords
          .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
          .join(' ')
      : '';

  return (
    <div
      data-testid="pulse-trend-card"
      className="rounded-2xl bg-[#131A22] border border-white/[0.08] p-4"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold text-[#F3F6FA]">Pulse trend</h3>
        <div className="font-mono tabular-nums text-xs">
          <span className="font-bold text-[#F3F6FA]">
            {latestPulse !== null ? `${latestPulse} bpm` : '—'}
          </span>
          {delta !== null && delta !== 0 && (
            <span
              className={`ml-1.5 font-semibold ${
                delta > 0 ? 'text-red-400' : 'text-emerald-400'
              }`}
            >
              {delta > 0 ? `+${delta}` : delta}
            </span>
          )}
        </div>
      </div>

      <div className="mt-3 rounded-xl bg-[#0B0F14] border border-white/[0.06] px-2 py-2">
        {coords.length === 0 ? (
          <div className="h-[84px] flex items-center justify-center text-xs text-slate-500">
            Waiting for pulse readings
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`Pulse trend chart: ${points
              .map((p) => `${p.pulse} bpm at ${p.time}`)
              .join(', ')}`}
            className="w-full h-[84px] overflow-visible"
          >
            {/* Subtle horizontal reference lines */}
            <line
              x1={padX}
              y1={padY}
              x2={width - padX}
              y2={padY}
              stroke="rgba(255,255,255,0.06)"
              strokeDasharray="3 3"
            />
            <line
              x1={padX}
              y1={height / 2}
              x2={width - padX}
              y2={height / 2}
              stroke="rgba(255,255,255,0.06)"
              strokeDasharray="3 3"
            />
            <line
              x1={padX}
              y1={height - padY}
              x2={width - padX}
              y2={height - padY}
              stroke="rgba(255,255,255,0.06)"
            />

            {pathD && (
              <path
                d={pathD}
                fill="none"
                stroke={strokeColor}
                strokeWidth="2.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {coords.map((c, idx) => (
              <circle
                key={`${c.time}-${idx}`}
                cx={c.x}
                cy={c.y}
                r={idx === coords.length - 1 ? 4.5 : 3}
                fill={strokeColor}
                stroke="#0B0F14"
                strokeWidth="1.5"
              />
            ))}
          </svg>
        )}

        {coords.length > 0 && (
          <div className="mt-1 px-2 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
            <span>
              {coords[0].time} ({coords[0].pulse})
            </span>
            {coords.length > 1 && (
              <span>
                {coords[coords.length - 1].time} ({coords[coords.length - 1].pulse})
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
