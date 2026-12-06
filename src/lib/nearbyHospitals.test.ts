import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBoundingBox,
  buildDirectHospitalMapsUrl,
  buildHospitalMapEmbedUrl,
  buildOverpassQuery,
  estimateEtaMinutes,
  formatDistanceKm,
  haversineDistanceKm,
  parseOverpassHospitals,
  parsePhotonHospitals,
} from './nearbyHospitals';

test('haversineDistanceKm calculates realistic distance between two coordinates', () => {
  // ~2.4 km between Connaught Place and India Gate in New Delhi
  const dist = haversineDistanceKm(28.6315, 77.2167, 28.6129, 77.2295);
  assert.ok(dist > 2.0 && dist < 3.0, `Expected ~2.4 km, got ${dist}`);
  assert.equal(haversineDistanceKm(28.6, 77.2, 28.6, 77.2), 0);
});

test('estimateEtaMinutes computes distance divided by 40 km/h with 1 min floor', () => {
  assert.equal(estimateEtaMinutes(4), 6);
  assert.equal(estimateEtaMinutes(10), 15);
  assert.equal(estimateEtaMinutes(0.2), 1);
  assert.equal(formatDistanceKm(1.24), '1.2 km');
});

test('buildOverpassQuery generates exact 5km and 15km Overpass QL queries', () => {
  assert.equal(
    buildOverpassQuery(28.5672, 77.21, 5000),
    '[out:json];(node["amenity"="hospital"](around:5000,28.5672,77.21);way["amenity"="hospital"](around:5000,28.5672,77.21););out center 20;'
  );
  assert.equal(
    buildOverpassQuery(28.5672, 77.21, 15000),
    '[out:json];(node["amenity"="hospital"](around:15000,28.5672,77.21);way["amenity"="hospital"](around:15000,28.5672,77.21););out center 20;'
  );
});

test('buildHospitalMapEmbedUrl and buildDirectHospitalMapsUrl produce exact zero-key URLs', () => {
  assert.equal(
    buildHospitalMapEmbedUrl(28.5672, 77.21),
    'https://www.google.com/maps?q=hospital&ll=28.5672,77.21&z=14&output=embed'
  );
  assert.equal(
    buildDirectHospitalMapsUrl(28.57, 77.22),
    'https://www.google.com/maps/dir/?api=1&destination=28.57,77.22'
  );
});

test('parseOverpassHospitals handles node + way centers, sorts nearest first, and tags isNearest', () => {
  const result = parseOverpassHospitals(
    [
      {
        type: 'way',
        id: 202,
        center: { lat: 28.6, lon: 77.24 },
        tags: { name: 'Far General Hospital', 'addr:city': 'New Delhi' },
      },
      {
        type: 'node',
        id: 101,
        lat: 28.57,
        lon: 77.215,
        tags: { name: 'Safdarjung Trauma Wing' },
      },
      {
        type: 'node',
        id: 102,
        lat: 28.5701,
        lon: 77.2151,
        tags: { name: 'Safdarjung Trauma Wing' },
      },
    ],
    28.5672,
    77.21
  );

  assert.equal(result.length, 2);
  assert.equal(result[0].name, 'Safdarjung Trauma Wing');
  assert.equal(result[0].isNearest, true);
  assert.equal(result[1].name, 'Far General Hospital');
  assert.equal(result[1].isNearest, false);
  assert.ok(result[0].distanceKm < result[1].distanceKm);
  assert.equal(
    result[0].mapsUrl,
    'https://www.google.com/maps/dir/?api=1&destination=28.57,77.215'
  );
});

test('parsePhotonHospitals filters by radiusKm, sorts nearest first, and computes ETA', () => {
  const bbox = buildBoundingBox(28.5672, 77.21, 5);
  assert.ok(bbox.minLat < 28.5672 && bbox.maxLat > 28.5672);

  const list = parsePhotonHospitals(
    [
      {
        geometry: { coordinates: [77.2067, 28.5687] },
        properties: { osm_type: 'N', osm_id: 1, osm_value: 'hospital', name: 'Safdarjung Hospital', city: 'New Delhi' },
      },
      {
        geometry: { coordinates: [77.4, 28.8] },
        properties: { osm_type: 'N', osm_id: 2, osm_value: 'hospital', name: 'Too Far Hospital' },
      },
    ],
    28.5672,
    77.21,
    5
  );

  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'Safdarjung Hospital');
  assert.equal(list[0].isNearest, true);
});
