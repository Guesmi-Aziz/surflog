/** French wording helpers for generated explanations. */

/** 75 → "1 h 15", 45 → "45 min", -195 → "−3 h 15". */
export function humanDuration(minutes, { signed = false } = {}) {
  const sign = minutes < 0 ? '−' : signed && minutes > 0 ? '+' : '';
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return sign + (h === 0 ? `${m} min` : `${h} h ${String(m).padStart(2, '0')}`);
}

export const frDate = (iso) => (iso ? iso.split('-').reverse().join('/') : iso);
export const frTime = (hhmm) => (hhmm ? hhmm.replace(':', 'h') : hhmm);

const PARIS = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
/** "2026-11-13T12:35:00Z" → "13/11 à 13h35" (Paris time). */
export const frReceived = (iso) => PARIS.format(new Date(iso)).replace(' ', ' à ').replace(':', 'h');
