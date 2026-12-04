/** "hh:mm" helpers. Invalid or empty input returns null (never throws). */
const HHMM = /^(\d{1,2}):([0-5]\d)$/;

export function parseHHMM(value) {
  if (typeof value !== 'string') return null;
  const m = value.trim().match(HHMM);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export const isClockTime = (value) => {
  const m = parseHHMM(value);
  return m !== null && m < 24 * 60;
};

/** Minutes between two clock times of the same day, or null. */
export function minutesBetween(start, end) {
  const a = parseHHMM(start);
  const b = parseHHMM(end);
  return a === null || b === null ? null : b - a;
}

/** 95 → "01:35" (the Surfrider "Durée de baignade (hh:mm)" format). */
export const toHHMM = (minutes) =>
  minutes == null ? null : `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** "7:05" → "07:05" (one stored format, so times sort correctly); null if invalid. */
export const normalizeHHMM = (value) => {
  const m = parseHHMM(value);
  return m === null ? null : toHHMM(m);
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar date: "2026-02-31" or "2026-02-29" (not a leap year) are refused. */
export const isIsoDate = (v) => {
  if (typeof v !== 'string' || !DATE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
