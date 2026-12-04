const pad = (n) => String(n).padStart(2, '0');

/** Local "YYYY-MM-DD" and "hh:mm" of a Date (the phone's time = the spot's time). */
export const localDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const localTime = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Elapsed ms → "1:07:32" or "07:32". */
export function chrono(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const body = `${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  return h ? `${h}:${body}` : body;
}

/** 95 → "1 h 35", 40 → "40 min". */
export function duration(minutes) {
  if (minutes == null) return '—';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h ${pad(m)}` : `${m} min`;
}

/** Minutes between two "hh:mm", or null. */
export function minutesBetween(start, end) {
  const p = (t) => (/^\d{1,2}:\d{2}$/.test(t ?? '') ? Number(t.split(':')[0]) * 60 + Number(t.split(':')[1]) : null);
  const a = p(start);
  const b = p(end);
  return a === null || b === null ? null : b - a;
}

const DATE_FMT = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
export const longDate = (iso) => DATE_FMT.format(new Date(`${iso}T12:00:00`));

export const hour = (hhmm) => (hhmm ? hhmm.replace(':', 'h') : '');

export const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
