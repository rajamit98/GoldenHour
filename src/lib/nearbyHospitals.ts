export interface NearbyHospital {
  id: string;
  name: string;
  lat: number;
  lng: number;
  distanceKm: number;
  etaMinutes: number;
  address?: string;
  mapsUrl: string;
  isNearest: boolean;
}

export interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: {
    lat: number;
    lon: number;
  };
  tags?: Record<string, string>;
}

const EARTH_RADIUS_KM = 6371;
const AMBULANCE_AVG_SPEED_KMH = 40;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((EARTH_RADIUS_KM * c).toFixed(2));
}

export function formatDistanceKm(distanceKm: number): string {
  return `${distanceKm.toFixed(1)} km`;
}

export function estimateEtaMinutes(distanceKm: number): number {
  const minutes = (distanceKm / AMBULANCE_AVG_SPEED_KMH) * 60;
  return Math.max(1, Math.round(minutes));
}

export function buildOverpassQuery(
  lat: number,
  lng: number,
  radiusMeters: number
): string {
  return `[out:json];(node["amenity"="hospital"](around:${radiusMeters},${lat},${lng});way["amenity"="hospital"](around:${radiusMeters},${lat},${lng}););out center 20;`;
}

export function buildHospitalMapEmbedUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=hospital&ll=${lat},${lng}&z=14&output=embed`;
}

export function buildDirectHospitalMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

export function parseOverpassHospitals(
  elements: OverpassElement[],
  userLat: number,
  userLng: number
): NearbyHospital[] {
  const seen = new Set<string>();
  const parsed: NearbyHospital[] = [];

  for (const el of elements) {
    const lat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
    const lng = typeof el.lon === 'number' ? el.lon : el.center?.lon;
    if (typeof lat !== 'number' || typeof lng !== 'number') continue;

    const rawName =
      el.tags?.name?.trim() ||
      el.tags?.['name:en']?.trim() ||
      el.tags?.['name:hi']?.trim() ||
      '';
    const name = rawName || 'Nearby Hospital';

    const dedupeKey = `${name.toLowerCase()}@${lat.toFixed(3)},${lng.toFixed(3)}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const distanceKm = haversineDistanceKm(userLat, userLng, lat, lng);
    const etaMinutes = estimateEtaMinutes(distanceKm);
    const addressParts = [
      el.tags?.['addr:street'],
      el.tags?.['addr:suburb'],
      el.tags?.['addr:city'],
    ].filter(Boolean);

    parsed.push({
      id: `osm-${el.type}-${el.id}`,
      name,
      lat,
      lng,
      distanceKm,
      etaMinutes,
      address: addressParts.length > 0 ? addressParts.join(', ') : undefined,
      mapsUrl: buildDirectHospitalMapsUrl(lat, lng),
      isNearest: false,
    });
  }

  parsed.sort((a, b) => a.distanceKm - b.distanceKm);
  if (parsed.length > 0) {
    parsed[0].isNearest = true;
  }
  return parsed;
}

export interface PhotonFeature {
  geometry?: {
    coordinates?: [number, number]; // [lng, lat]
  };
  properties?: {
    osm_type?: string;
    osm_id?: number;
    osm_key?: string;
    osm_value?: string;
    name?: string;
    street?: string;
    district?: string;
    city?: string;
  };
}

export function buildBoundingBox(
  lat: number,
  lng: number,
  radiusKm: number
): { minLng: number; minLat: number; maxLng: number; maxLat: number } {
  const latDelta = radiusKm / 111.32;
  const cosLat = Math.max(0.1, Math.cos(toRadians(lat)));
  const lngDelta = radiusKm / (111.32 * cosLat);
  return {
    minLng: Number((lng - lngDelta).toFixed(5)),
    minLat: Number((lat - latDelta).toFixed(5)),
    maxLng: Number((lng + lngDelta).toFixed(5)),
    maxLat: Number((lat + latDelta).toFixed(5)),
  };
}

export function parsePhotonHospitals(
  features: PhotonFeature[],
  userLat: number,
  userLng: number,
  maxRadiusKm: number
): NearbyHospital[] {
  const seen = new Set<string>();
  const parsed: NearbyHospital[] = [];

  for (const feat of features) {
    const coords = feat.geometry?.coordinates;
    const props = feat.properties;
    if (!coords || coords.length < 2) continue;
    if (props?.osm_value && props.osm_value !== 'hospital') continue;

    const [lng, lat] = coords;
    if (typeof lat !== 'number' || typeof lng !== 'number') continue;

    const distanceKm = haversineDistanceKm(userLat, userLng, lat, lng);
    if (distanceKm > maxRadiusKm) continue;

    const name = props?.name?.trim() || 'Nearby Hospital';
    const dedupeKey = `${name.toLowerCase()}@${lat.toFixed(3)},${lng.toFixed(3)}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const addressParts = [props?.street, props?.district, props?.city].filter(Boolean);

    parsed.push({
      id: `osm-${props?.osm_type ?? 'N'}-${props?.osm_id ?? parsed.length}`,
      name,
      lat,
      lng,
      distanceKm,
      etaMinutes: estimateEtaMinutes(distanceKm),
      address: addressParts.length > 0 ? addressParts.join(', ') : undefined,
      mapsUrl: buildDirectHospitalMapsUrl(lat, lng),
      isNearest: false,
    });
  }

  parsed.sort((a, b) => a.distanceKm - b.distanceKm);
  if (parsed.length > 0) {
    parsed[0].isNearest = true;
  }
  return parsed.slice(0, 20);
}

