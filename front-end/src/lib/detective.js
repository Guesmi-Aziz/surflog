/** Labels and formatting for the Surfrider space and Data Detective. */
export const RESULT_ID = 'EXPO-CDB-2026-11';

export const STATUS = {
  PENDING: { label: 'À traiter', tone: 'bad' },
  NEEDS_REVIEW: { label: 'À vérifier', tone: 'warn' },
  ACCEPTED: { label: 'Correction acceptée', tone: 'good' },
  REJECTED: { label: 'Pas une erreur', tone: 'muted' },
  SUPERSEDED: { label: 'Remplacée', tone: 'muted' },
};
export const FINAL = new Set(['ACCEPTED', 'REJECTED', 'SUPERSEDED']);

export const TYPE = {
  DUPLICATE: 'Doublon',
  IMPLAUSIBLE_DURATION: 'Durée incohérente',
};

export const SEVERITY = { HIGH: 'Impact fort', MEDIUM: 'Impact moyen', LOW: 'Impact faible' };

export const DECISIONS = {
  ACCEPT: { label: 'Accepter la correction', done: 'Correction acceptée' },
  REVIEW: { label: 'Laisser à vérifier', done: 'Laissée à vérifier' },
  REJECT: { label: 'Ce n’est pas une erreur', done: 'Marquée comme pas une erreur' },
};
/** Written by the system, not offered to users. */
export const SYSTEM_DECISIONS = { SUPERSEDE: 'Remplacée automatiquement' };

export const SOURCE = { timer: 'Chrono', hours: 'Heures saisies', declared: 'Durée saisie' };

/** 6112 → "101 h 52" ; signed: −80 → "−1 h 20". */
export function hours(minutes, { signed = false } = {}) {
  if (minutes == null) return '—';
  const sign = minutes < 0 ? '−' : signed && minutes > 0 ? '+' : '';
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60);
  const m = String(abs % 60).padStart(2, '0');
  return h ? `${sign}${h} h ${m}` : `${sign}${abs % 60} min`;
}

const DT = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const received = (iso) => (iso ? DT.format(new Date(iso)).replace(':', 'h') : '—');
const D = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
export const day = (iso) => (iso ? D.format(new Date(`${iso}T12:00:00`)) : '—');
const DS = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
export const shortDay = (iso) => DS.format(new Date(`${iso}T12:00:00`));
