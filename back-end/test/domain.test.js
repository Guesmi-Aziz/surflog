import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distanceKm, spotId, spotLabel } from '../src/domain/spots.js';
import { localHour, tideExtremes } from '../src/services/conditionsService.js';
import { minutesBetween, parseHHMM, toHHMM } from '../src/domain/time.js';

test('spot labels and ids', () => {
  assert.equal(spotLabel('COTE DES BASQUES'), 'Côte des Basques');
  assert.equal(spotLabel('LES SABLES D\'OR'), 'Les Sables d\'Or');
  assert.equal(spotLabel('L\'OCEAN'), 'L\'Ocean');
  assert.equal(spotLabel('LA MADRAGUE (CHIBERTA)'), 'La Madrague (Chiberta)');
  assert.equal(spotId('64024', 'LES SABLES D\'OR'), '64024-les-sables-d-or');
});

test('distance', () => {
  assert.ok(Math.abs(distanceKm(43.4787, -1.568, 43.4931, -1.4748) - 7.7) < 0.3); // Biarritz → Bayonne
});

test('time helpers', () => {
  assert.equal(parseHHMM('9:05'), 545);
  assert.equal(parseHHMM('ab'), null);
  assert.equal(minutesBetween('09:30', '10:45'), 75);
  assert.equal(toHHMM(95), '01:35');
});

test('local hour at the spot', () => {
  assert.equal(localHour(new Date('2026-12-04T23:30:00Z'), 3600), '2026-12-05T00:00');
  assert.equal(localHour(new Date('2026-12-04T02:10:00Z'), -4 * 3600), '2026-12-03T22:00'); // Guadeloupe
});

test('tide extremes from the hourly sea level', () => {
  const levels = [0, 1, 2, 1, 0, -1, -2, -1, 0];
  const hourly = levels.map((seaLevel, i) => ({ time: `T${i}`, seaLevel }));
  assert.deepEqual(tideExtremes(hourly), [
    { type: 'haute', time: 'T2', seaLevel: 2 },
    { type: 'basse', time: 'T6', seaLevel: -2 },
  ]);
  assert.deepEqual(tideExtremes(hourly.map((h) => ({ ...h, seaLevel: null }))), []);
});
