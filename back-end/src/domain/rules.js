/**
 * Data-quality rules on the sessions behind a result. The app already rejects
 * malformed input (missing times, duration contradicting the times, resent
 * sessions with the same clientId): these rules catch what input validation
 * cannot see, because each session is valid on its own.
 *
 * Each rule only reads sessions and returns findings: evidence, an explanation
 * and a proposed correction expressed as an effect on the calculation
 * ({ exclude, overrides }). Sessions themselves are never modified.
 */
import { frDate, frReceived, frTime, humanDuration } from './format.js';
import { daylight } from './sun.js';
import { parseHHMM } from './time.js';

export const MAX_PLAUSIBLE_MINUTES = 4 * 60;
const SOURCE_LABEL = { timer: 'mesurée par le chrono', hours: 'heures saisies à la main', declared: 'durée saisie à la main' };

const startOf = (s) => parseHHMM(s.startTime);
const endOf = (s) => (s.endTime ? parseHHMM(s.endTime) : startOf(s) + s.durationMinutes);
const byReception = (a, b) => a.submittedAt.localeCompare(b.submittedAt);
const describe = (s) =>
  `${s.id} (${frTime(s.startTime)} → ${frTime(s.endTime) ?? '?'}, ${SOURCE_LABEL[s.durationSource] ?? s.durationSource}, reçue le ${frReceived(s.submittedAt)})`;

function median(values) {
  const v = [...values].sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : Math.round((v[mid - 1] + v[mid]) / 2 / 5) * 5;
}

/** Groups of sessions of the same waterman that overlap in time on the same day. */
function overlapGroups(sessions) {
  const byDay = new Map();
  for (const s of sessions) {
    const key = `${s.waterman}|${s.date}`;
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(s);
  }
  const groups = [];
  for (const list of byDay.values()) {
    const sorted = [...list].sort((a, b) => startOf(a) - startOf(b));
    let current = [sorted[0]];
    let currentEnd = endOf(sorted[0]);
    for (const s of sorted.slice(1)) {
      if (startOf(s) < currentEnd) {
        current.push(s);
        currentEnd = Math.max(currentEnd, endOf(s));
      } else {
        groups.push(current);
        current = [s];
        currentEnd = endOf(s);
      }
    }
    groups.push(current);
  }
  return groups.filter((g) => g.length > 1);
}

/** Durations not questioned by any rule: the reference for estimates. */
function reliableSessions(sessions) {
  const copies = new Set(overlapGroups(sessions).flatMap((g) => [...g].sort(byReception).slice(1).map((s) => s.id)));
  return sessions.filter((s) => !copies.has(s.id) && s.durationMinutes <= MAX_PLAUSIBLE_MINUTES);
}

export const duplicateSessionRule = {
  type: 'DUPLICATE',
  validationRule:
    'Un·e surfeur·euse ne peut pas être dans l’eau deux fois au même moment : deux sessions de la même personne qui se chevauchent sont une seule et même session, comptée une seule fois.',
  detect(sessions) {
    return overlapGroups(sessions).map((group) => {
      const sorted = [...group].sort(byReception);
      const [kept, ...copies] = sorted;
      const extra = copies.reduce((sum, s) => sum + s.durationMinutes, 0);
      return {
        severity: extra >= 60 ? 'HIGH' : 'MEDIUM',
        description: 'Session enregistrée deux fois',
        affectedRecords: sorted.map((s) => s.id),
        highlightedFields: ['waterman', 'date', 'startTime', 'endTime', 'durationSource', 'submittedAt'],
        explanation:
          `${kept.waterman} apparaît ${sorted.length} fois dans l’eau au même moment le ${frDate(kept.date)} : ` +
          `${sorted.map(describe).join(' et ')}. ` +
          'On ne peut pas être deux fois dans l’eau en même temps : la même session a été enregistrée une seconde fois ' +
          `(saisie à la main après le chrono, ou depuis un autre téléphone). ${humanDuration(extra)} d’exposition est donc comptée en trop.`,
        originalData: {
          waterman: kept.waterman,
          date: kept.date,
          entries: sorted.map((s) => ({ id: s.id, startTime: s.startTime, endTime: s.endTime, durationMinutes: s.durationMinutes, durationSource: s.durationSource, submittedAt: s.submittedAt })),
        },
        correction: {
          action: 'EXCLUDE_DUPLICATE',
          description: `Ne compter cette session qu’une fois : conserver ${kept.id}, reçue en premier, et exclure ${copies.map((s) => s.id).join(', ')}.`,
          effect: { exclude: copies.map((s) => s.id), overrides: {} },
        },
      };
    });
  },
};

export const implausibleDurationRule = {
  type: 'IMPLAUSIBLE_DURATION',
  validationRule:
    `Une session de plus de ${humanDuration(MAX_PLAUSIBLE_MINUTES)} d’affilée dans l’eau n’est pas plausible en surf : la durée est probablement fausse (chrono pas arrêté en sortant de l’eau, ou heures mal saisies). L’heure du coucher du soleil au spot est donnée comme preuve supplémentaire.`,
  detect(sessions, { spot } = {}) {
    const reliable = reliableSessions(sessions);
    return sessions
      .filter((s) => s.durationMinutes > MAX_PLAUSIBLE_MINUTES)
      .map((s) => {
        const own = reliable.filter((r) => r.waterman === s.waterman).map((r) => r.durationMinutes);
        const ownMedian = own.length >= 3 ? median(own) : null;
        const reference = ownMedian ?? median(reliable.map((r) => r.durationMinutes));
        const sun = spot ? daylight(s.date, spot.latitude, spot.longitude) : null;
        const afterDark = sun?.sunset && s.endTime && parseHHMM(s.endTime) > parseHHMM(sun.sunset);
        const referenceText = ownMedian !== null
          ? `la durée médiane des ${own.length} autres sessions de ${s.waterman} sur la période`
          : 'la durée médiane des sessions fiables du spot sur la période';
        return {
          severity: s.durationMinutes >= 6 * 60 ? 'HIGH' : 'MEDIUM',
          description: s.durationSource === 'timer' ? 'Chrono probablement pas arrêté' : 'Durée de session improbable',
          affectedRecords: [s.id],
          highlightedFields: ['startTime', 'endTime', 'durationMinutes', 'durationSource'],
          explanation:
            `La session ${s.id} de ${s.waterman} du ${frDate(s.date)} dure ${humanDuration(s.durationMinutes)} (${frTime(s.startTime)} → ${frTime(s.endTime)}, ${SOURCE_LABEL[s.durationSource] ?? s.durationSource})` +
            (afterDark ? `, et se termine après le coucher du soleil (${frTime(sun.sunset)}).` : '.') +
            (s.durationSource === 'timer'
              ? ' Le chrono a très probablement continué de tourner après la sortie de l’eau.'
              : ' Une erreur de saisie des heures est probable.') +
            ` Elle pèse à elle seule ${humanDuration(s.durationMinutes)} dans le temps d’exposition.`,
          originalData: {
            sessionId: s.id, waterman: s.waterman, date: s.date, startTime: s.startTime, endTime: s.endTime,
            durationMinutes: s.durationMinutes, durationSource: s.durationSource, sunset: sun?.sunset ?? null,
            referenceMinutes: reference, referenceSessions: ownMedian !== null ? own.length : reliable.length,
          },
          correction: reference === null
            ? {
                action: 'FLAG_FOR_REVIEW',
                description: 'Aucune durée de référence disponible : demander la durée réelle au surfeur·euse.',
                effect: { exclude: [], overrides: {} },
              }
            : {
                action: 'ESTIMATE_MEDIAN',
                description: `Remplacer la durée par ${humanDuration(reference)}, ${referenceText} (estimation, à confirmer avec ${s.waterman}).`,
                effect: { exclude: [], overrides: { [s.id]: reference } },
              },
        };
      });
  },
};

/** Order matters: it defines the order in which new anomaly IDs are assigned. */
export const RULES = [duplicateSessionRule, implausibleDurationRule];

/**
 * Runs every rule and gives each finding a stable fingerprint (type + sorted
 * affected sessions), used to match it with an already stored anomaly.
 */
export function detectAnomalies(sessions, context, rules = RULES) {
  return rules.flatMap((rule) =>
    rule.detect(sessions, context).map((finding) => ({
      ...finding,
      type: rule.type,
      validationRule: rule.validationRule,
      fingerprint: `${rule.type}:${[...finding.affectedRecords].sort().join(',')}`,
    })),
  );
}
