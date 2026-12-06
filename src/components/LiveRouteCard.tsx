import { ExternalLink } from 'lucide-react';

interface LiveRouteCardProps {
  hospitalName: string;
  etaMinutes: number;
  tripId: string;
  mapsUrl: string;
}

export function LiveRouteCard({
  hospitalName,
  etaMinutes,
  tripId,
  mapsUrl,
}: LiveRouteCardProps) {
  return (
    <div
      data-testid="live-route-card"
      className="rounded-2xl bg-[#131A22] border border-white/[0.08] p-4"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold text-[#F3F6FA]">Live route</h3>
        <span className="font-mono tabular-nums text-xs font-bold text-emerald-400">
          ETA {etaMinutes} min
        </span>
      </div>
      <p className="text-xs text-slate-400 mt-1">
        Ambulance location &amp; ETA via Google Maps
      </p>

      {/* Schematic live ambulance -> hospital corridor matching the wireframe */}
      <div className="mt-3 rounded-xl bg-[#0B0F14] border border-white/[0.06] px-3.5 py-4">
        <svg
          viewBox="0 0 260 56"
          role="img"
          aria-label={`Live route from Ambulance Trip ${tripId} to ${hospitalName}, ETA ${etaMinutes} minutes`}
          className="w-full h-[56px]"
        >
          {/* Dotted route corridor */}
          <line
            x1="44"
            y1="38"
            x2="216"
            y2="16"
            stroke="#38BDF8"
            strokeWidth="2.5"
            strokeDasharray="4 6"
            strokeLinecap="round"
          />
          {/* Ambulance current position (red dot) */}
          <circle cx="44" cy="38" r="10" fill="rgba(239,68,68,0.22)" />
          <circle cx="44" cy="38" r="5.5" fill="#EF4444" stroke="#0B0F14" strokeWidth="1.5" />

          {/* Destination hospital marker (green dot) */}
          <circle cx="216" cy="16" r="10" fill="rgba(34,197,94,0.2)" />
          <circle cx="216" cy="16" r="5.5" fill="#22C55E" stroke="#0B0F14" strokeWidth="1.5" />
        </svg>

        <div className="mt-1 flex items-center justify-between gap-3 text-[11px] font-mono tabular-nums text-slate-300">
          <span className="text-red-400 font-semibold whitespace-nowrap shrink-0">
            Amb #{tripId}
          </span>
          <span className="text-emerald-400 font-semibold truncate min-w-0">{hospitalName}</span>
        </div>
      </div>

      <a
        href={mapsUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 w-full min-h-[40px] px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
      >
        <ExternalLink className="w-3.5 h-3.5" />
        Open in Google Maps
      </a>
    </div>
  );
}
