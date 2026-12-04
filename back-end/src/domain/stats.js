/**
 * "Mes stats": a surfer's own numbers, Strava style, computed from their
 * sessions. Durations follow Data Detective: an accepted correction applies
 * here too (a duplicate is counted once), so the surfer and Surfrider see the
 * same time in the water. Sessions under an open anomaly still count, but never
 * set a record (a forgotten timer is not a personal best).
 */

const DAY_MS = 86_400_000;
const WEEKS_SHOWN = 12;
const MONTHS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
/** Official bathing-water monitoring only runs in summer (roughly June to September). */
const MONITORED_MONTHS = new Set([6, 7, 8, 9]);
export const WAVE_BUCKETS = [
  { max: 0.5, label: 'Moins de 0,5 m' },
  { max: 1, label: '0,5 à 1 m' },
  { max: 1.5, label: '1 à 1,5 m' },
  { max: 2, label: '1,5 à 2 m' },
  { max: Infinity, label: '2 m et plus' },
];

const toDay = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const fromDay = (ms) => new Date(ms).toISOString().slice(0, 10);
/** Monday of the week containing `iso` (YYYY-MM-DD). */
export function weekStart(iso) {
  const ms = toDay(iso);
  const dow = (new Date(ms).getUTCDay() + 6) % 7; // Monday = 0
  return fromDay(ms - dow * DAY_MS);
}
const monthKey = (iso) => iso.slice(0, 7);
const previousMonth = (key) => {
  const [y, m] = key.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};
const monthLabel = (key) => MONTHS_FR[Number(key.slice(5, 7)) - 1];

function record(s, value) {
  return { sessionId: s.id, date: s.date, spot: s.spot.label, value };
}

/**
 * @param sessions  the surfer's sessions (API shape)
 * @param today     YYYY-MM-DD
 * @param checks    { [sessionId]: { status, kind: 'excluded' | 'adjusted', minutes, anomalyId, description } }
 */
export function surferStats(sessions, today, checks = {}) {
  const counted = [];
  const corrections = [];
  for (const s of sessions) {
    const c = checks[s.id];
    if (c) corrections.push({ sessionId: s.id, date: s.date, spot: s.spot.label, ...c });
    if (c?.status === 'ACCEPTED' && c.kind === 'excluded') continue;
    const minutes = c?.status === 'ACCEPTED' && c.kind === 'adjusted' ? c.minutes : s.durationMinutes;
    counted.push({ ...s, minutes, open: Boolean(c) && c.status !== 'ACCEPTED' && c.status !== 'REJECTED' });
  }

  const minutes = counted.reduce((sum, s) => sum + s.minutes, 0);
  const spotMap = new Map();
  for (const s of counted) {
    const e = spotMap.get(s.spot.id) ?? { id: s.spot.id, label: s.spot.label, commune: s.spot.commune, sessions: 0, minutes: 0 };
    e.sessions += 1;
    e.minutes += s.minutes;
    spotMap.set(s.spot.id, e);
  }

  // Months: this one and the previous one, for "vs le mois dernier".
  const month = (key) => {
    const list = counted.filter((s) => monthKey(s.date) === key);
    return { month: key, label: monthLabel(key), sessions: list.length, minutes: list.reduce((a, s) => a + s.minutes, 0) };
  };
  const thisMonthKey = monthKey(today);

  // Weeks: the last 12, oldest first, including empty ones.
  const currentWeek = weekStart(today);
  const byWeek = new Map();
  for (const s of counted) {
    const w = weekStart(s.date);
    const e = byWeek.get(w) ?? { sessions: 0, minutes: 0 };
    e.sessions += 1;
    e.minutes += s.minutes;
    byWeek.set(w, e);
  }
  const weeks = [];
  for (let i = WEEKS_SHOWN - 1; i >= 0; i -= 1) {
    const start = fromDay(toDay(currentWeek) - i * 7 * DAY_MS);
    weeks.push({ start, ...(byWeek.get(start) ?? { sessions: 0, minutes: 0 }) });
  }

  // Streak: consecutive weeks with at least one session. The current week
  // does not break it while it is still going (Strava's rule).
  let cursor = toDay(currentWeek);
  if (!byWeek.has(currentWeek)) cursor -= 7 * DAY_MS;
  let streak = 0;
  while (byWeek.has(fromDay(cursor))) {
    streak += 1;
    cursor -= 7 * DAY_MS;
  }
  let best = 0;
  let run = 0;
  let prev = null;
  for (const w of [...byWeek.keys()].sort()) {
    run = prev != null && toDay(w) - toDay(prev) === 7 * DAY_MS ? run + 1 : 1;
    best = Math.max(best, run);
    prev = w;
  }

  // Records: only sessions nobody doubts.
  const sure = counted.filter((s) => !s.open);
  const maxBy = (list, f) => list.reduce((b, s) => (f(s) != null && (b == null || f(s) > f(b)) ? s : b), null);
  const longest = maxBy(sure, (s) => s.minutes);
  const waves = maxBy(sure, (s) => s.conditions?.waveHeight);
  const coldest = maxBy(sure, (s) => (s.conditions?.waterTemperature == null ? null : -s.conditions.waterTemperature));

  const waveBuckets = WAVE_BUCKETS.map((b) => ({ label: b.label, sessions: 0 }));
  for (const s of counted) {
    const h = s.conditions?.waveHeight;
    if (h != null) waveBuckets[WAVE_BUCKETS.findIndex((b) => h < b.max)].sessions += 1;
  }

  return {
    today,
    totals: {
      sessions: counted.length,
      minutes,
      spots: spotMap.size,
      averageMinutes: counted.length ? Math.round(minutes / counted.length) : 0,
      since: counted.length ? counted.reduce((a, s) => (s.date < a ? s.date : a), counted[0].date) : null,
    },
    thisMonth: month(thisMonthKey),
    lastMonth: month(previousMonth(thisMonthKey)),
    weeks,
    streak: { weeks: streak, best, activeThisWeek: byWeek.has(currentWeek) },
    records: {
      longest: longest && record(longest, longest.minutes),
      biggestWaves: waves && record(waves, waves.conditions.waveHeight),
      coldestWater: coldest && record(coldest, coldest.conditions.waterTemperature),
    },
    spots: [...spotMap.values()].sort((a, b) => b.minutes - a.minutes).slice(0, 5),
    waves: waveBuckets,
    contribution: {
      forms: counted.length,
      offSeason: counted.filter((s) => !MONITORED_MONTHS.has(Number(s.date.slice(5, 7)))).length,
      pollutionReports: counted.filter((s) => s.pollution?.length || s.wasteLevel === 'beaucoup').length,
      healthAnswered: counted.filter((s) => s.healthReported).length,
    },
    corrections: corrections.sort((a, b) => b.date.localeCompare(a.date)),
  };
}
