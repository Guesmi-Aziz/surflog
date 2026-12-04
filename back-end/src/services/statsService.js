/** A surfer's own stats, with Data Detective's checks applied to their sessions. */
import { surferStats } from '../domain/stats.js';
import { badRequest } from '../errors.js';

const PARIS_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' });

export function createStatsService(db, { sessions, now }) {
  const anomalies = db.prepare('SELECT id, status, correction_description, correction_effect FROM anomalies');

  /** { sessionId: check } for every session an anomaly would exclude or adjust. */
  function checks() {
    const out = {};
    for (const a of anomalies.all()) {
      if (a.status === 'REJECTED' || a.status === 'SUPERSEDED') continue;
      const effect = JSON.parse(a.correction_effect);
      const base = { anomalyId: a.id, status: a.status, description: a.correction_description };
      for (const id of effect.exclude ?? []) out[id] = { ...base, kind: 'excluded', minutes: 0 };
      for (const [id, minutes] of Object.entries(effect.overrides ?? {})) out[id] = { ...base, kind: 'adjusted', minutes };
    }
    return out;
  }

  return {
    forSurfer(waterman) {
      const name = typeof waterman === 'string' ? waterman.trim() : '';
      if (!name) throw badRequest('Pseudo manquant.');
      return { waterman: name, ...surferStats(sessions.allFor(name), PARIS_DAY.format(now()), checks()) };
    },
  };
}
