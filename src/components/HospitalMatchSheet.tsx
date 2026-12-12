import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  buildHospitalMapEmbedUrl,
  formatDistanceKm,
  type NearbyHospital,
} from '../lib/nearbyHospitals';
import type { PreAlertState, TriageLevel } from '../lib/types';

interface HospitalMatchSheetProps {
  open: boolean;
  severity: TriageLevel;
  preAlert: PreAlertState;
  onClose: () => void;
  onSelectNearbyHospital: (hospital: NearbyHospital, options?: { autoSelected?: boolean }) => void;
}

type SearchStatus = 'idle' | 'locating' | 'searching' | 'permission_denied' | 'error' | 'ready';

interface Coordinates {
  lat: number;
  lng: number;
}

// Fallback when GPS is blocked or unavailable (desktop browsers, denied permission, indoor/no fix).
const FALLBACK_CITIES: Array<{ name: string; lat: number; lng: number }> = [
  { name: 'Patna', lat: 25.6093, lng: 85.1376 },
  { name: 'Delhi', lat: 28.6139, lng: 77.209 },
  { name: 'Lucknow', lat: 26.8467, lng: 80.9462 },
  { name: 'Kolkata', lat: 22.5726, lng: 88.3639 },
  { name: 'Mumbai', lat: 19.076, lng: 72.8777 },
  { name: 'Bengaluru', lat: 12.9716, lng: 77.5946 },
];

export function HospitalMatchSheet({
  open,
  severity,
  preAlert,
  onClose,
  onSelectNearbyHospital,
}: HospitalMatchSheetProps) {
  const [status, setStatus] = useState<SearchStatus>('idle');
  const [coords, setCoords] = useState<Coordinates | null>(null);
  const [hospitals, setHospitals] = useState<NearbyHospital[]>([]);
  const [radiusKm, setRadiusKm] = useState<number>(5);
  const [autoSelectedName, setAutoSelectedName] = useState<string | null>(null);
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);
  const [locationLabel, setLocationLabel] = useState<string | null>(null);

  const requestIdRef = useRef(0);
  const onSelectRef = useRef(onSelectNearbyHospital);
  onSelectRef.current = onSelectNearbyHospital;
  const severityRef = useRef(severity);
  severityRef.current = severity;

  const fetchNearbyHospitals = useCallback(async (lat: number, lng: number, reqId: number) => {
    setStatus('searching');
    setAutoSelectedName(null);
    setSelectionNotice(null);

    try {
      const response = await fetch(
        `/api/hospitals/nearby?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`
      );
      if (requestIdRef.current !== reqId) return;

      if (!response.ok) {
        setHospitals([]);
        setStatus('error');
        return;
      }

      const data = (await response.json()) as {
        hospitals?: NearbyHospital[];
        radiusKm?: number;
      };
      if (requestIdRef.current !== reqId) return;

      const list = Array.isArray(data.hospitals) ? data.hospitals : [];
      if (list.length === 0) {
        setHospitals([]);
        setStatus('error');
        return;
      }

      setHospitals(list);
      setRadiusKm(data.radiusKm ?? 5);
      setStatus('ready');

      // RED patient -> automatically select the nearest hospital and sync ER pre-alert
      if (severityRef.current === 'RED' && list[0]) {
        onSelectRef.current(list[0], { autoSelected: true });
        setAutoSelectedName(list[0].name);
      }
    } catch {
      if (requestIdRef.current !== reqId) return;
      setHospitals([]);
      setStatus('error');
    }
  }, []);

  const requestLocationAndSearch = useCallback(() => {
    const reqId = ++requestIdRef.current;
    setStatus('locating');
    setAutoSelectedName(null);
    setSelectionNotice(null);

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('permission_denied');
      return;
    }

    const onFix = (position: GeolocationPosition) => {
      if (requestIdRef.current !== reqId) return;
      const lat = Number(position.coords.latitude.toFixed(6));
      const lng = Number(position.coords.longitude.toFixed(6));
      setCoords({ lat, lng });
      setLocationLabel(null);
      void fetchNearbyHospitals(lat, lng, reqId);
    };

    // 1st try: high-accuracy GPS. If it fails or times out (not a hard denial),
    // retry once with network/Wi-Fi location, then fall back to the city picker.
    navigator.geolocation.getCurrentPosition(
      onFix,
      (err) => {
        if (requestIdRef.current !== reqId) return;
        if (err.code === err.PERMISSION_DENIED) {
          setStatus('permission_denied');
          return;
        }
        navigator.geolocation.getCurrentPosition(
          onFix,
          () => {
            if (requestIdRef.current !== reqId) return;
            setStatus('permission_denied');
          },
          { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
        );
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 30000,
      }
    );
  }, [fetchNearbyHospitals]);

  const searchFromCity = useCallback(
    (city: { name: string; lat: number; lng: number }) => {
      const reqId = ++requestIdRef.current;
      setCoords({ lat: city.lat, lng: city.lng });
      setLocationLabel(city.name);
      void fetchNearbyHospitals(city.lat, city.lng, reqId);
    },
    [fetchNearbyHospitals]
  );

  useEffect(() => {
    if (open) {
      requestLocationAndSearch();
    } else {
      requestIdRef.current += 1;
    }
  }, [open, requestLocationAndSearch]);

  if (!open) return null;

  const isLoading = status === 'locating' || status === 'searching';
  const embedUrl = coords ? buildHospitalMapEmbedUrl(coords.lat, coords.lng) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hospital-match-title"
    >
      <div className="w-full sm:max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl bg-[#131A22] border border-white/10 shadow-2xl">
        {/* Sticky Header */}
        <div className="shrink-0 flex items-center justify-between gap-4 px-5 py-4 bg-[#131A22] border-b border-white/[0.08]">
          <div className="min-w-0">
            <h2 id="hospital-match-title" className="text-lg font-bold text-[#F3F6FA]">
              Paas ke Hospital
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {status === 'ready'
                ? `${hospitals.length} hospital mile (${radiusKm} km radius) · Paramedic koi bhi chun sakta hai`
                : 'Aapki live GPS location se aas paas ke hospital dhoond rahe hain'}
              {status === 'ready' && locationLabel ? ` · Location: ${locationLabel} (manual)` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {!isLoading && (
              <button
                type="button"
                onClick={requestLocationAndSearch}
                aria-label="Dobara search karo"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Paas ke Hospital"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Loading State */}
          {isLoading && (
            <div
              data-testid="nearby-hospitals-loading"
              className="rounded-2xl bg-[#0B0F14] border border-white/[0.08] p-8 flex flex-col items-center justify-center text-center gap-3"
            >
              <Loader2 className="w-8 h-8 text-amber-400 animate-spin" />
              <p className="text-base font-semibold text-[#F3F6FA]">
                Paas ke hospital dhoond rahe hain...
              </p>
              <p className="text-xs text-slate-400">
                {status === 'locating'
                  ? 'High-accuracy GPS location li ja rahi hai'
                  : '5 km radius mein OpenStreetMap par hospital search chal rahi hai'}
              </p>
            </div>
          )}

          {/* Location Permission Denied State */}
          {status === 'permission_denied' && (
            <div
              role="alert"
              data-testid="location-denied-box"
              className="rounded-2xl bg-amber-500/10 border border-amber-500/40 p-6 flex flex-col items-center text-center gap-4"
            >
              <MapPin className="w-9 h-9 text-amber-400" />
              <div className="space-y-1">
                <p className="text-base font-bold text-[#F3F6FA]">
                  Location allow karo taaki paas ke hospital dikh sakein
                </p>
                <p className="text-xs text-slate-300">
                  Browser settings mein location permission on karein aur dobara try karein, ya neeche apna shehar chunein.
                </p>
              </div>
              <div data-testid="city-fallback" className="flex flex-wrap justify-center gap-2">
                {FALLBACK_CITIES.map((city) => (
                  <button
                    key={city.name}
                    type="button"
                    onClick={() => searchFromCity(city)}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[#F3F6FA] text-sm font-semibold transition-colors"
                  >
                    {city.name}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={requestLocationAndSearch}
                className="min-h-[48px] px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0B0F14] font-bold text-sm inline-flex items-center gap-2 transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                Dobara try karo
              </button>
            </div>
          )}

          {/* API / Network Error State */}
          {status === 'error' && (
            <div
              role="alert"
              data-testid="nearby-hospitals-error"
              className="rounded-2xl bg-red-500/10 border border-red-500/40 p-6 flex flex-col items-center text-center gap-4"
            >
              <AlertTriangle className="w-9 h-9 text-red-400" />
              <div className="space-y-1">
                <p className="text-base font-bold text-[#F3F6FA]">
                  Hospital nahi mil paaye, dobara try karo
                </p>
                <p className="text-xs text-slate-300">
                  Internet connection check karein ya kuch der baad phir search karein.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (coords) {
                    const reqId = ++requestIdRef.current;
                    void fetchNearbyHospitals(coords.lat, coords.lng, reqId);
                  } else {
                    requestLocationAndSearch();
                  }
                }}
                className="min-h-[48px] px-6 py-2.5 rounded-xl bg-red-500 hover:bg-red-400 text-white font-bold text-sm inline-flex items-center gap-2 transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                Dobara try karo
              </button>
            </div>
          )}

          {/* Embedded Google Maps (Zero API Key) */}
          {embedUrl && (status === 'ready' || status === 'error') && (
            <div className="rounded-2xl overflow-hidden border border-white/10 bg-[#0B0F14]">
              <iframe
                title="Paas ke Hospital Map"
                src={embedUrl}
                className="w-full h-52 sm:h-60 border-0"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          )}

          {/* RED Auto-Select Pre-Alert Banner */}
          {status === 'ready' && autoSelectedName && severity === 'RED' && (
            <div
              data-testid="red-autoselect-banner"
              className="rounded-xl bg-red-500/12 border border-red-500/40 px-4 py-3 flex items-start gap-2.5"
            >
              <ShieldAlert className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm text-red-100">
                <span className="font-bold text-red-300">RED Patient Auto-Select:</span>{' '}
                Sabse paas wala hospital <span className="font-semibold">{autoSelectedName}</span>{' '}
                pre-alert ke liye chuna gaya hai aur ER Dashboard par bhej diya gaya hai. Aap neeche
                se koi doosra hospital bhi chun sakte hain.
              </div>
            </div>
          )}

          {/* Manual Selection Confirmation Notice */}
          {status === 'ready' && selectionNotice && (
            <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/40 px-4 py-2.5 flex items-center gap-2 text-xs sm:text-sm text-emerald-200 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{selectionNotice}</span>
            </div>
          )}

          {/* Nearby Hospitals List */}
          {status === 'ready' && hospitals.length > 0 && (
            <div className="space-y-3" data-testid="nearby-hospitals-list">
              {hospitals.map((hospital) => {
                const isSelected = preAlert.sent && preAlert.hospitalId === hospital.id;
                return (
                  <div
                    key={hospital.id}
                    className={`rounded-2xl border p-4 flex flex-col gap-3 transition-colors ${
                      isSelected
                        ? 'bg-emerald-500/[0.08] border-emerald-500/45'
                        : 'bg-[#0B0F14] border-white/[0.08]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-[#F3F6FA] leading-snug">
                            {hospital.name}
                          </h3>
                          {hospital.isNearest && (
                            <span
                              data-testid="sabse-paas-badge"
                              className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[11px] font-bold tracking-wide"
                            >
                              Sabse Paas
                            </span>
                          )}
                          {isSelected && (
                            <span className="text-xs font-semibold text-emerald-400">
                              · Pre-alert Active
                            </span>
                          )}
                        </div>
                        {hospital.address && (
                          <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                            <span className="truncate">{hospital.address}</span>
                          </p>
                        )}
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-mono tabular-nums text-lg font-bold text-[#F3F6FA]">
                          {formatDistanceKm(hospital.distanceKm)}
                        </div>
                        <div className="font-mono tabular-nums text-xs text-amber-400 font-semibold">
                          ETA ~{hospital.etaMinutes} min
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                      <a
                        href={hospital.mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#F3F6FA] hover:bg-white text-[#0B0F14] font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <Navigation className="w-4 h-4" />
                        Raasta dikhao
                      </a>

                      <button
                        type="button"
                        onClick={() => {
                          onSelectNearbyHospital(hospital, { autoSelected: false });
                          setAutoSelectedName(null);
                          setSelectionNotice(
                            `Pre-alert bheja gaya: ${hospital.name} • ETA ${hospital.etaMinutes} min`
                          );
                        }}
                        className={`min-h-[48px] px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                          isSelected
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/50 hover:bg-emerald-500/30'
                            : 'bg-amber-500 hover:bg-amber-400 text-[#0B0F14]'
                        }`}
                      >
                        <Send className="w-4 h-4" />
                        {isSelected ? 'ER Pre-alert Active' : 'Pre-alert ke liye chuno'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
