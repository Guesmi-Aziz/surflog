/**
 * Builds the DEMONSTRATION sessions shown on the Surfrider dashboard. No open
 * dataset of individual surf sessions exists: that is what the app collects.
 *
 * Sessions are generated deterministically (seeded PRNG) from the REAL hourly
 * conditions of November 2026 at Côte des Basques (Open-Meteo):
 *   - surfers go out in daylight when waves are surfable and wind is moderate;
 *   - each session stores the real conditions at its start hour;
 *   - pollution signs and symptoms are more frequent after real rainy days
 *     (run-off and sewer overflows), which is what Surfrider documents.
 *
 * Two data-quality problems that the app cannot block at input are planted,
 * for the Data Detective control:
 *   1. the same session entered twice: with the timer, then by hand 2 h later
 *      (two different devices/entries, so two clientIds)       → DUPLICATE
 *   2. a timer left running: 10h10 → 18h52, after sunset      → IMPLAUSIBLE_DURATION
 *
 * Usage: npm run generate:demo   (writes data/seed/sessions-demo.json)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const CONDITIONS_FILE = new URL('../../data/sources/conditions-cote-des-basques-2026-11.json', import.meta.url);
export const DEMO_FILE = new URL('../../data/seed/sessions-demo.json', import.meta.url);
export const DEMO_SPOT = '64122-cote-des-basques';

// Pseudonymous demo surfers: [handle, probability of a session on a good day, typical duration (min), activity]
const SURFERS = [
  ['lea.b', 0.62, 95, 'surf'], ['tom.e', 0.45, 80, 'surf'], ['inaki.z', 0.55, 75, 'surf'], ['maite.l', 0.4, 110, 'longboard'],
  ['hugo.d', 0.33, 70, 'bodyboard'], ['sara.k', 0.45, 90, 'surf'], ['jon.a', 0.5, 120, 'surf'], ['nina.p', 0.3, 65, 'bodyboard'],
];

function mulberry32(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n) => String(n).padStart(2, '0');
const toHHMM = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
const toMin = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
/** Paris local time in November is UTC+1. */
const parisToUtcIso = (date, hhmm, extraMinutes = 0) =>
  new Date(Date.parse(`${date}T${hhmm}:00+01:00`) + extraMinutes * 60_000).toISOString().replace('.000Z', 'Z');

const surfable = (h) =>
  h.waveHeight !== null && h.windSpeed !== null && h.waveHeight >= 0.7 && h.waveHeight <= 2.8 && h.windSpeed <= 32;

export function generateDemo(conditions, seed = 2026) {
  const rand = mulberry32(seed);
  const chance = (p) => rand() < p;
  const between = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
  const hourly = new Map(conditions.hourly.map((h) => [h.time, h]));
  /** Rain over the 24 h before a given local hour. */
  const rainBefore = (date, hour) => {
    const end = Date.parse(`${date}T${pad(hour)}:00Z`);
    let total = 0;
    for (let i = 1; i <= 24; i += 1) {
      const t = new Date(end - i * 3_600_000).toISOString().slice(0, 13) + ':00';
      total += hourly.get(t)?.precipitation ?? 0;
    }
    return total;
  };

  const byDay = new Map();
  for (const h of conditions.hourly) {
    const [date, time] = h.time.split('T');
    const hour = Number(time.slice(0, 2));
    if (hour < 8 || hour > 15) continue; // daylight start hours
    if (!byDay.has(date)) byDay.set(date, []);
    byDay.get(date).push({ ...h, hour });
  }

  const sessions = [];
  for (const [date, hours] of byDay) {
    const good = hours.filter(surfable);
    if (good.length === 0) continue;
    for (const [waterman, p, typical, activity] of SURFERS) {
      if (rand() > p) continue; // one session max per surfer per day
      const slot = good[Math.floor(rand() * good.length)];
      const startTime = `${pad(slot.hour)}:${pad([0, 15, 30, 45][Math.floor(rand() * 4)])}`;
      const duration = Math.max(40, Math.round((typical + (rand() - 0.5) * 50) / 5) * 5);
      const endTime = toHHMM(toMin(startTime) + duration);
      const rain = rainBefore(date, slot.hour);
      const wet = rain >= 5;

      const pollution = [];
      if (chance(wet ? 0.55 : 0.12)) pollution.push('dechets_plastiques');
      if (chance(wet ? 0.35 : 0.04)) pollution.push('eau_coloree');
      if (chance(wet ? 0.25 : 0.03)) pollution.push('mousse');
      if (chance(wet ? 0.2 : 0.02)) pollution.push('odeur');
      if (chance(0.1)) pollution.push('megots');
      const answered = chance(0.7);
      const symptoms = [];
      if (answered) {
        if (chance(wet ? 0.18 : 0.04)) symptoms.push('otite');
        if (chance(wet ? 0.12 : 0.02)) symptoms.push('gastro');
        if (chance(wet ? 0.1 : 0.03)) symptoms.push('irritation_cutanee');
      }
      sessions.push({
        waterman,
        spotId: DEMO_SPOT,
        activity,
        date,
        startTime,
        endTime,
        declaredDuration: null,
        durationMinutes: duration,
        durationSource: chance(0.7) ? 'timer' : 'hours',
        attendance: {
          swimmers: chance(0.6) ? between(0, 3) : null,
          nauticalUsers: chance(0.8) ? Math.round(slot.waveHeight * between(8, 18)) : null,
          boatsFishing: chance(0.5) ? between(0, 2) : null,
          boatsLeisure: chance(0.5) ? between(0, 1) : null,
          boatsSailing: chance(0.5) ? 0 : null,
        },
        products: [
          ...(chance(0.15) ? ['creme_solaire'] : []),
          ...(chance(0.15) ? ['parfum_deodorant'] : []),
          ...(chance(0.12) ? ['creme_hydratante'] : []),
          ...(chance(0.08) ? ['cigarette'] : []),
        ],
        wasteLevel: pollution.includes('dechets_plastiques') ? (wet && chance(0.5) ? 'beaucoup' : 'quelques') : 'aucun',
        pollution,
        symptoms: answered ? symptoms : null,
        conditions: {
          waveHeight: slot.waveHeight, wavePeriod: slot.wavePeriod, swellHeight: slot.swellHeight,
          waterTemperature: slot.waterTemperature, airTemperature: slot.airTemperature, windSpeed: slot.windSpeed,
        },
        submittedAt: parisToUtcIso(date, endTime, between(10, 90)),
      });
    }
  }

  const sortKey = (s) => `${s.date} ${s.startTime} ${s.waterman}`;
  sessions.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));

  // --- Plant the two anomalies on fixed, explainable sessions ------------------
  const used = new Set();
  const pick = (waterman, fromDate) => {
    const own = sessions.filter((s) => s.waterman === waterman && !used.has(s));
    const found = own.find((s) => s.date >= fromDate) ?? own.at(-1);
    if (!found) throw new Error(`No generated session for ${waterman} to plant an anomaly.`);
    used.add(found);
    return found;
  };

  // 1. Same session entered twice: timer 09h45 → 11h00, then typed by hand 2 h later as 09h40 → 11h00.
  const original = pick('inaki.z', '2026-11-12');
  Object.assign(original, { startTime: '09:45', endTime: '11:00', durationMinutes: 75, durationSource: 'timer' });
  original.submittedAt = parisToUtcIso(original.date, '11:00', 25);
  const retyped = {
    ...original,
    startTime: '09:40',
    endTime: '11:00',
    durationMinutes: 80,
    durationSource: 'hours',
    submittedAt: parisToUtcIso(original.date, '13:35'),
  };
  sessions.splice(sessions.indexOf(original) + 1, 0, retyped);

  // 2. Timer left running: in the water at 10h10, timer stopped at 18h52 (after dark).
  const forgotten = pick('lea.b', '2026-11-20');
  const ten = hourly.get(`${forgotten.date}T10:00`);
  Object.assign(forgotten, {
    startTime: '10:10',
    endTime: '18:52',
    durationMinutes: toMin('18:52') - toMin('10:10'),
    durationSource: 'timer',
    submittedAt: parisToUtcIso(forgotten.date, '18:52', 1),
    conditions: {
      waveHeight: ten.waveHeight, wavePeriod: ten.wavePeriod, swellHeight: ten.swellHeight,
      waterTemperature: ten.waterTemperature, airTemperature: ten.airTemperature, windSpeed: ten.windSpeed,
    },
  });

  return sessions.map((s, i) => ({ id: `SES-${String(i + 1).padStart(3, '0')}`, clientId: `demo-${String(i + 1).padStart(3, '0')}`, ...s }));
}

export const loadDemoConditions = () => JSON.parse(readFileSync(CONDITIONS_FILE, 'utf8'));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sessions = generateDemo(loadDemoConditions());
  writeFileSync(DEMO_FILE, JSON.stringify({
    description:
      'Sessions de DÉMONSTRATION générées à partir des conditions réelles (Open-Meteo) de novembre 2026 à la Côte des Basques. Pseudonymes fictifs.',
    generatedBy: 'src/scripts/generateDemo.js (seed 2026)',
    sessions,
  }, null, 2) + '\n');
  console.log(`${sessions.length} sessions de démonstration écrites dans data/seed/.`);
}
