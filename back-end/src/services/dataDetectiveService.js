/**
 * Data Detective (défi BGH Experts & Conseils): can the user trust the result?
 * From the cumulative exposure time shown on the Surfrider dashboard, the user
 * can see the source sessions and the calculation rule, replay a correction
 * (simulation, read-only), then accept it or leave it to verify, with a reason
 * that stays in an append-only history.
 */
import { transaction } from '../db/connection.js';
import { compareCalculations, computeExposure, describeCalculation, mergeEffects } from '../domain/calculation.js';
import { detectAnomalies } from '../domain/rules.js';
import { humanDuration } from '../domain/format.js';
import { badRequest, HttpError, notFound } from '../errors.js';

// SUPERSEDED: replaced by a newer finding on the same sessions (set by the
// system, never by a user); kept, with its history, but never applied.
const FINAL_STATUSES = new Set(['ACCEPTED', 'REJECTED', 'SUPERSEDED']);
const SYSTEM_USER = 'SurfLog (contrôle automatique)';
const DECISION_TO_STATUS = { ACCEPT: 'ACCEPTED', REVIEW: 'NEEDS_REVIEW', REJECT: 'REJECTED' };
const MAX_REASON_LENGTH = 2000;
const conflict = (message) => new HttpError(409, message);

/** Columns of the source evidence, so the frontend does not hardcode the domain. */
export const SESSION_FIELDS = [
  { key: 'id', label: 'Session', type: 'id' },
  { key: 'waterman', label: 'Surfeur·euse', type: 'text' },
  { key: 'date', label: 'Date', type: 'date' },
  { key: 'startTime', label: 'Entrée', type: 'time' },
  { key: 'endTime', label: 'Sortie', type: 'time' },
  { key: 'durationMinutes', label: 'Durée', type: 'minutes' },
  { key: 'durationSource', label: 'Mesure', type: 'source' },
  { key: 'submittedAt', label: 'Reçue le', type: 'timestamp' },
  { key: 'waveHeight', label: 'Vagues (m)', type: 'number' },
];

const parse = (json) => JSON.parse(json);

const toResult = (row) => row && {
  id: row.id, name: row.name, description: row.description, spotId: row.spot_id, spotLabel: row.spot_label,
  commune: row.commune, latitude: row.latitude, longitude: row.longitude,
  periodStart: row.period_start, periodEnd: row.period_end, unit: row.unit,
};

const toSession = (row) => ({
  id: row.id, waterman: row.waterman, date: row.date, startTime: row.start_time, endTime: row.end_time,
  durationMinutes: row.duration_minutes, durationSource: row.duration_source, submittedAt: row.submitted_at,
  waveHeight: row.wave_height, origin: row.origin,
});

const toAnomaly = (row) => row && {
  id: row.id, resultId: row.result_id, type: row.type, severity: row.severity, status: row.status,
  description: row.description, validationRule: row.validation_rule, explanation: row.explanation,
  affectedRecords: parse(row.affected_records), highlightedFields: parse(row.highlighted_fields),
  originalData: parse(row.original_data),
  proposedCorrection: { action: row.correction_action, description: row.correction_description },
  effect: parse(row.correction_effect), detectedAt: row.detected_at,
};

const toDecision = (row) => ({
  id: row.id, anomalyId: row.anomaly_id, decision: row.decision, previousStatus: row.previous_status,
  newStatus: row.new_status, reason: row.reason, user: row.user, createdAt: row.created_at,
});

function publicAnomaly(a) {
  const { effect, resultId, ...rest } = a; // eslint-disable-line no-unused-vars
  return rest;
}

function listItem(a) {
  const { originalData, proposedCorrection, explanation, ...rest } = publicAnomaly(a); // eslint-disable-line no-unused-vars
  return rest;
}

function simulationExplanation(anomaly, before, after) {
  const diff = after.exposureMinutes - before.exposureMinutes;
  const was = humanDuration(before.exposureMinutes);
  const now = humanDuration(after.exposureMinutes);
  if (diff === 0) {
    return `La correction proposée ne change aucune durée prise en compte : le temps d’exposition reste de ${was}. Elle permet seulement de documenter l’anomalie.`;
  }
  const cause = {
    DUPLICATE: `La même session était comptée ${anomaly.affectedRecords.length} fois. En ne la comptant qu’une seule fois`,
    IMPLAUSIBLE_DURATION: `La session ${anomaly.affectedRecords[0]} comptait ${humanDuration(anomaly.originalData.durationMinutes)} dans l’eau. En retenant la durée estimée`,
  }[anomaly.type] ?? 'En appliquant la correction proposée';
  return `${cause}, le temps d’exposition cumulé passe de ${was} à ${now} (${humanDuration(diff, { signed: true })}). Cette simulation ne tient pas compte des autres anomalies.`;
}

/** Same calculation, day by day: the days add up to the initial value. */
function dailyBreakdown(result, sessions, anomalies) {
  const days = [];
  for (let d = new Date(`${result.periodStart}T00:00:00Z`); d <= new Date(`${result.periodEnd}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    const date = d.toISOString().slice(0, 10);
    const daySessions = sessions.filter((s) => s.date === date);
    const ids = new Set(daySessions.map((s) => s.id));
    days.push({
      date,
      minutes: computeExposure(daySessions).exposureMinutes,
      sessions: daySessions.length,
      anomalies: anomalies.filter((a) => a.affectedRecords.some((id) => ids.has(id))).map((a) => ({ id: a.id, status: a.status })),
    });
  }
  return days;
}

export function createDataDetectiveService(db, { now = () => new Date() } = {}) {
  const q = {
    result: db.prepare(`SELECT r.*, p.label AS spot_label, p.commune, p.latitude, p.longitude
      FROM results r JOIN spots p ON p.id = r.spot_id WHERE r.id = ?`),
    results: db.prepare(`SELECT r.*, p.label AS spot_label, p.commune, p.latitude, p.longitude
      FROM results r JOIN spots p ON p.id = r.spot_id ORDER BY r.id`),
    sessions: db.prepare(`SELECT * FROM sessions WHERE spot_id = ? AND date BETWEEN ? AND ?
      ORDER BY date, start_time, submitted_at, id`),
    anomalies: db.prepare('SELECT * FROM anomalies WHERE result_id = ? ORDER BY id'),
    anomaly: db.prepare('SELECT * FROM anomalies WHERE id = ?'),
    byFingerprint: db.prepare('SELECT id, status FROM anomalies WHERE fingerprint = ?'),
    open: db.prepare("SELECT id, fingerprint, status, affected_records FROM anomalies WHERE result_id = ? AND status IN ('PENDING', 'NEEDS_REVIEW')"),
    decisionsOf: db.prepare('SELECT COUNT(*) AS n FROM decisions WHERE anomaly_id = ?'),
    deleteAnomaly: db.prepare('DELETE FROM anomalies WHERE id = ?'),
    maxAnomaly: db.prepare("SELECT COALESCE(MAX(CAST(SUBSTR(id, 6) AS INTEGER)), 0) AS n FROM anomalies"),
    insertAnomaly: db.prepare(`INSERT INTO anomalies (id, result_id, fingerprint, type, severity, status, description,
      validation_rule, explanation, affected_records, highlighted_fields, original_data, correction_action,
      correction_description, correction_effect, detected_at) VALUES (?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    refreshAnomaly: db.prepare(`UPDATE anomalies SET severity = ?, description = ?, validation_rule = ?, explanation = ?,
      highlighted_fields = ?, original_data = ?, correction_action = ?, correction_description = ?, correction_effect = ?
      WHERE id = ?`),
    setStatus: db.prepare('UPDATE anomalies SET status = ? WHERE id = ?'),
    nextDecision: db.prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM decisions'),
    insertDecision: db.prepare(`INSERT INTO decisions (id, anomaly_id, result_id, decision, previous_status, new_status,
      reason, user, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    history: db.prepare('SELECT * FROM decisions WHERE result_id = ? ORDER BY seq DESC'),
  };

  const sessionsFor = (r) => q.sessions.all(r.spotId, r.periodStart, r.periodEnd).map(toSession);
  const listAnomalies = (resultId) => q.anomalies.all(resultId).map(toAnomaly);
  const requireResult = (id) => {
    const r = toResult(q.result.get(id));
    if (!r) throw notFound(`Résultat ${id} introuvable.`);
    return r;
  };
  const requireAnomaly = (id) => {
    const a = toAnomaly(q.anomaly.get(id));
    if (!a) throw notFound(`Anomalie ${id} introuvable.`);
    return a;
  };

  function upsertAnomaly(resultId, finding, detectedAt) {
    const fingerprint = `${resultId}:${finding.fingerprint}`;
    const json = JSON.stringify;
    const c = finding.correction;
    const existing = q.byFingerprint.get(fingerprint);
    if (existing) {
      // A decided anomaly is frozen: what was accepted (e.g. "1 h 35") must not
      // change silently when new sessions move a median.
      if (FINAL_STATUSES.has(existing.status)) return;
      // Still open: evidence refreshed, id, status and detection date kept.
      q.refreshAnomaly.run(finding.severity, finding.description, finding.validationRule, finding.explanation,
        json(finding.highlightedFields), json(finding.originalData), c.action, c.description, json(c.effect), existing.id);
      return;
    }
    const id = `ANOM-${String(q.maxAnomaly.get().n + 1).padStart(3, '0')}`;
    q.insertAnomaly.run(id, resultId, fingerprint, finding.type, finding.severity, finding.description, finding.validationRule,
      finding.explanation, json(finding.affectedRecords), json(finding.highlightedFields), json(finding.originalData),
      c.action, c.description, json(c.effect), detectedAt);
  }

  /**
   * A finding can be replaced: a session entered a third time turns the
   * duplicate A+B into A+B+C. The open anomaly that is no longer detected must
   * not be counted twice. Without any decision it is removed (no history to
   * keep); after a "leave to verify" it is closed as SUPERSEDED, with a history
   * line naming the anomaly that replaces it.
   */
  function retireReplaced(resultId, findings, at) {
    const current = new Set(findings.map((f) => `${resultId}:${f.fingerprint}`));
    for (const old of q.open.all(resultId)) {
      if (current.has(old.fingerprint)) continue;
      if (q.decisionsOf.get(old.id).n === 0) {
        q.deleteAnomaly.run(old.id);
        continue;
      }
      const records = JSON.parse(old.affected_records);
      const by = findings.find((f) => records.every((id) => f.affectedRecords.includes(id)));
      const byId = by && q.byFingerprint.get(`${resultId}:${by.fingerprint}`)?.id;
      const reason = byId
        ? `Remplacée par ${byId}, qui porte sur les mêmes sessions et de nouvelles données (${by.affectedRecords.join(', ')}).`
        : 'Plus détectée : les données qui la déclenchaient ont changé.';
      q.setStatus.run('SUPERSEDED', old.id);
      q.insertDecision.run(`HIST-${String(q.nextDecision.get().n).padStart(3, '0')}`, old.id, resultId, 'SUPERSEDE',
        old.status, 'SUPERSEDED', reason, SYSTEM_USER, at);
    }
  }

  /** Effect of every accepted correction, per result. */
  function acceptedEffect(anomalies) {
    return mergeEffects(anomalies.filter((a) => a.status === 'ACCEPTED').map((a) => a.effect));
  }

  return {
    sessionsFor,
    requireResult,
    listAnomaliesRaw: listAnomalies,
    acceptedEffect,

    /**
     * Runs the rules on every result's sessions and stores new findings. Idempotent.
     * With a new session ({ spotId, date }), only the results it belongs to are
     * checked: a result's anomalies depend only on its own sessions, and most
     * sessions are logged at spots no result covers.
     */
    syncAnomalies(added) {
      const results = q.results.all().map(toResult)
        .filter((r) => !added || (r.spotId === added.spotId && added.date >= r.periodStart && added.date <= r.periodEnd));
      if (!results.length) return;
      const detectedAt = now().toISOString();
      transaction(db, () => {
        for (const result of results) {
          const spot = { latitude: result.latitude, longitude: result.longitude };
          const findings = detectAnomalies(sessionsFor(result), { spot });
          for (const finding of findings) upsertAnomaly(result.id, finding, detectedAt);
          retireReplaced(result.id, findings, detectedAt);
        }
      });
    },

    getOverview(resultId) {
      const result = requireResult(resultId);
      const sessions = sessionsFor(result);
      const anomalies = listAnomalies(resultId);
      const original = computeExposure(sessions);
      const accepted = anomalies.filter((a) => a.status === 'ACCEPTED');
      const corrected = computeExposure(sessions, acceptedEffect(anomalies));
      const resolved = anomalies.filter((a) => FINAL_STATUSES.has(a.status)).length;
      const pending = anomalies.length - resolved;
      return {
        result: {
          ...result,
          originalValue: original.exposureMinutes,
          ...describeCalculation(result, original),
          calculatedAt: sessions.map((s) => s.submittedAt).sort().at(-1) ?? null,
          currentValue: corrected.exposureMinutes,
          appliedCorrections: accepted.map((a) => a.id),
          verificationStatus: pending > 0 ? 'TO_VERIFY' : 'VERIFIED',
          daily: dailyBreakdown(result, sessions, anomalies),
        },
        statistics: { totalRecords: sessions.length, anomalies: anomalies.length, resolved, pending },
      };
    },

    getSources(resultId) {
      const result = requireResult(resultId);
      return { records: sessionsFor(result).map(({ origin, ...s }) => s), fields: SESSION_FIELDS }; // eslint-disable-line no-unused-vars
    },

    listAnomalies(resultId) {
      requireResult(resultId);
      return { anomalies: listAnomalies(resultId).map(listItem) };
    },

    getAnomaly(anomalyId) {
      return publicAnomaly(requireAnomaly(anomalyId));
    },

    /** Read-only: recomputes the result with only this anomaly's correction applied. */
    simulate(anomalyId, resultId) {
      const anomaly = requireAnomaly(anomalyId);
      if (resultId && resultId !== anomaly.resultId) throw badRequest(`L’anomalie ${anomalyId} ne concerne pas le résultat ${resultId}.`);
      const sessions = sessionsFor(requireResult(anomaly.resultId));
      const before = computeExposure(sessions);
      const after = computeExposure(sessions, anomaly.effect);
      return {
        originalValue: before.exposureMinutes,
        estimatedValue: after.exposureMinutes,
        difference: after.exposureMinutes - before.exposureMinutes,
        unit: 'minutes',
        explanation: simulationExplanation(anomaly, before, after),
        metrics: compareCalculations(before, after),
        isSimulation: true,
      };
    },

    /** Status change and history entry are written together, or not at all. */
    decide(anomalyId, { decision, reason, user }) {
      const newStatus = DECISION_TO_STATUS[decision];
      if (!newStatus) throw badRequest('Décision invalide : valeurs acceptées ACCEPT, REVIEW ou REJECT.');
      const cleanReason = typeof reason === 'string' ? reason.trim() : '';
      if (!cleanReason) throw badRequest('Un motif est obligatoire : il reste consultable dans l’historique.');
      if (cleanReason.length > MAX_REASON_LENGTH) throw badRequest(`Le motif ne doit pas dépasser ${MAX_REASON_LENGTH} caractères.`);
      const author = typeof user === 'string' && user.trim() ? user.trim().slice(0, 120) : 'Analyste Surfrider';

      return transaction(db, () => {
        const anomaly = requireAnomaly(anomalyId);
        if (FINAL_STATUSES.has(anomaly.status)) throw conflict(`L’anomalie ${anomalyId} a déjà été traitée (statut ${anomaly.status}).`);
        const createdAt = now().toISOString();
        const id = `HIST-${String(q.nextDecision.get().n).padStart(3, '0')}`;
        q.setStatus.run(newStatus, anomalyId);
        q.insertDecision.run(id, anomalyId, anomaly.resultId, decision, anomaly.status, newStatus, cleanReason, author, createdAt);
        return { success: true, id, anomalyId, status: newStatus, previousStatus: anomaly.status, decision, reason: cleanReason, user: author, createdAt };
      });
    },

    getHistory(resultId) {
      requireResult(resultId);
      return { history: q.history.all(resultId).map(toDecision) };
    },
  };
}
