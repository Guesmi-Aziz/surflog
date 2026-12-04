import { frDate } from './format.js';

/**
 * Business rule of the verified result:
 *   cumulative exposure time = Σ durations in the water of the sessions logged
 *   at the spot over the period.
 * `effect` applies corrections (simulated or accepted) without ever modifying
 * the sessions: { exclude: [ids], overrides: { id: minutes } }.
 */
export function computeExposure(sessions, effect = {}) {
  const exclude = new Set(effect.exclude ?? []);
  const overrides = effect.overrides ?? {};
  let exposureMinutes = 0;
  let countedSessions = 0;
  const surfers = new Set();
  for (const s of sessions) {
    if (exclude.has(s.id)) continue;
    exposureMinutes += s.id in overrides ? overrides[s.id] : s.durationMinutes;
    countedSessions += 1;
    surfers.add(s.waterman);
  }
  return {
    exposureMinutes,
    countedSessions,
    surfers: surfers.size,
    averageMinutes: countedSessions ? Math.round(exposureMinutes / countedSessions) : 0,
  };
}

/** Merges several correction effects (e.g. every accepted anomaly). */
export function mergeEffects(effects) {
  return effects.reduce(
    (acc, e) => ({ exclude: [...acc.exclude, ...(e.exclude ?? [])], overrides: { ...acc.overrides, ...(e.overrides ?? {}) } }),
    { exclude: [], overrides: {} },
  );
}

export function describeCalculation(result, calc) {
  return {
    calculationRule:
      `Somme des durées dans l’eau des ${calc.countedSessions} sessions enregistrées à ${result.spotLabel}, ` +
      `du ${frDate(result.periodStart)} au ${frDate(result.periodEnd)}. ` +
      'Durée d’une session = heure de sortie − heure d’entrée (chrono ou heures saisies), ou la durée saisie quand seule la durée est connue.',
    inputs: [
      { label: 'Sessions comptées', value: calc.countedSessions, unit: 'sessions' },
      { label: 'Surfeur·euse·s', value: calc.surfers, unit: 'personnes' },
      { label: 'Durée moyenne par session', value: calc.averageMinutes, unit: 'minutes' },
    ],
  };
}

export function compareCalculations(before, after) {
  const metric = (label, key, unit) => ({ label, unit, original: before[key], estimated: after[key], difference: after[key] - before[key] });
  return [
    metric('Temps d’exposition cumulé', 'exposureMinutes', 'minutes'),
    metric('Sessions comptées', 'countedSessions', 'sessions'),
    metric('Durée moyenne par session', 'averageMinutes', 'minutes'),
  ];
}
