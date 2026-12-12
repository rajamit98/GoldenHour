import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FEATURED_INDIA_CITIES,
  INDIA_CITIES,
  filterIndiaCities,
  parsePhotonIndiaCities,
} from './indiaCities.ts';

test('INDIA_CITIES includes all 6 featured cities and covers 130+ cities across India', () => {
  assert.deepEqual(
    FEATURED_INDIA_CITIES.map((c) => c.name),
    ['Patna', 'Delhi', 'Lucknow', 'Kolkata', 'Mumbai', 'Bengaluru']
  );
  assert.ok(INDIA_CITIES.length >= 130);
});

test('filterIndiaCities matches by city name prefix, substring, and state name', () => {
  const jaipur = filterIndiaCities('Jaip');
  assert.equal(jaipur[0]?.name, 'Jaipur');

  const biharCities = filterIndiaCities('Bihar');
  assert.ok(biharCities.some((c) => c.name === 'Patna'));
  assert.ok(biharCities.some((c) => c.name === 'Gaya'));
  assert.ok(biharCities.some((c) => c.name === 'Muzaffarpur'));

  const empty = filterIndiaCities('');
  assert.equal(empty.length, 6);
});

test('parsePhotonIndiaCities filters to India coordinates and deduplicates results', () => {
  const parsed = parsePhotonIndiaCities([
    {
      geometry: { coordinates: [86.0719, 26.3483] },
      properties: { name: 'Madhubani', state: 'Bihar', countrycode: 'IN' },
    },
    {
      geometry: { coordinates: [86.0719, 26.3483] },
      properties: { name: 'Madhubani', state: 'Bihar', countrycode: 'IN' },
    },
    {
      geometry: { coordinates: [-0.1276, 51.5072] },
      properties: { name: 'London', state: 'England', countrycode: 'GB' },
    },
  ]);

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].name, 'Madhubani');
  assert.equal(parsed[0].state, 'Bihar');
});
