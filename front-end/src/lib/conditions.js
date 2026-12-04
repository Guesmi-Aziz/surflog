/** Display helpers for sea and weather conditions (Open-Meteo values). */

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];

/** 290° → "ONO" (direction the swell or wind comes from). */
export const compass = (deg) => (deg == null ? '' : COMPASS[Math.round(deg / 22.5) % 16]);

/** WMO weather codes, grouped. */
export function weatherLabel(code) {
  if (code == null) return null;
  if (code === 0) return 'Ciel dégagé';
  if (code <= 2) return 'Quelques nuages';
  if (code === 3) return 'Couvert';
  if (code <= 48) return 'Brouillard';
  if (code <= 57) return 'Bruine';
  if (code <= 67) return 'Pluie';
  if (code <= 77) return 'Neige';
  if (code <= 82) return 'Averses';
  if (code <= 86) return 'Averses de neige';
  return 'Orage';
}

const num = (v, digits = 1) => (v == null ? '—' : v.toLocaleString('fr-FR', { maximumFractionDigits: digits, minimumFractionDigits: digits }));
// Non-breaking space: a number never wraps away from its unit ("13 km/h").
const NBSP = '\u00a0';
export const meters = (v) => `${num(v, 1)}${NBSP}m`;
export const seconds = (v) => `${num(v, 0)}${NBSP}s`;
export const kmh = (v) => `${num(v, 0)}${NBSP}km/h`;
export const celsius = (v) => `${num(v, 0)}${NBSP}°C`;

/** "2026-12-04T13:00" → "13h" */
export const hourOf = (time) => `${Number(time.slice(11, 13))}h`;
