/**
 * What Surfrider sees: aggregates of the sessions behind a result, and an
 * export (CSV for spreadsheets, JSON for tools). Sessions excluded by an
 * accepted Data Detective correction are left out of the aggregates, and every
 * exported row says how reliable it is.
 * Health data only ever leaves as counts (that is what surfers consent to),
 * and exported rows carry a pseudonymous code instead of the nickname.
 */
import { createHash } from 'node:crypto';
import { ATTENDANCE, POLLUTION_SIGNS, PRODUCTS, SYMPTOMS, WASTE_LEVELS } from '../domain/reference.js';
import { toHHMM } from '../domain/time.js';
import { badRequest } from '../errors.js';

const ATTENDANCE_COLUMNS = { swimmers: 'swimmers', nauticalUsers: 'nautical_users', boatsFishing: 'boats_fishing', boatsLeisure: 'boats_leisure', boatsSailing: 'boats_sailing' };
const parse = (v) => (v == null ? null : JSON.parse(v));
/** Stable pseudonymous code, so an export never carries nicknames. */
const pseudonym = (waterman) => `S-${createHash('sha256').update(`surflog:${waterman}`).digest('hex').slice(0, 8)}`;
const round1 = (v) => Math.round(v * 10) / 10;

function countCodes(list, rows, pick) {
  const counts = new Map(list.map((x) => [x.code, 0]));
  for (const r of rows) for (const code of pick(r) ?? []) counts.set(code, (counts.get(code) ?? 0) + 1);
  return list.map((x) => ({ code: x.code, label: x.label, count: counts.get(x.code) })).filter((x) => x.count > 0).sort((a, b) => b.count - a.count);
}

/**
 * One CSV cell: ; separated (French spreadsheets), quoted when needed. Free
 * text starting like a formula (=, +, -, @) is prefixed with ' so a
 * spreadsheet shows it instead of running it (CSV injection).
 */
const cell = (v) => {
  const raw = v == null ? '' : String(v);
  const s = typeof v === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function createSurfriderService(db, detective) {
  const rowsFor = (r) => db.prepare(`SELECT s.*, p.label AS spot_label, p.commune FROM sessions s JOIN spots p ON p.id = s.spot_id
    WHERE s.spot_id = ? AND s.date BETWEEN ? AND ? ORDER BY s.date, s.start_time, s.submitted_at, s.id`).all(r.spotId, r.periodStart, r.periodEnd);

  /** Reliability of each session, from the anomalies and their status. */
  function reliability(anomalies) {
    const bySession = new Map();
    for (const a of anomalies) {
      for (const id of a.affectedRecords) {
        const excluded = a.effect.exclude.includes(id);
        const override = a.effect.overrides[id];
        let status;
        if (a.status === 'ACCEPTED') status = excluded ? 'exclue' : override !== undefined ? 'corrigée' : 'fiable';
        else if (a.status === 'REJECTED' || a.status === 'SUPERSEDED') status = 'fiable';
        else if (excluded || override !== undefined) status = 'à vérifier';
        else continue; // the session kept by a duplicate correction is not in doubt
        const previous = bySession.get(id);
        if (!previous || previous.status === 'fiable') bySession.set(id, { status, anomalyId: a.id, override: a.status === 'ACCEPTED' ? override : undefined });
      }
    }
    return bySession;
  }

  return {
    insights(resultId) {
      const result = detective.requireResult(resultId);
      const anomalies = detective.listAnomaliesRaw(resultId);
      const excluded = new Set(detective.acceptedEffect(anomalies).exclude);
      const rows = rowsFor(result).filter((r) => !excluded.has(r.id));
      const answered = rows.filter((r) => r.symptoms != null);
      const attendance = ATTENDANCE.map(({ code, label }) => {
        const values = rows.map((r) => r[ATTENDANCE_COLUMNS[code]]).filter((v) => v != null);
        return { code, label, average: values.length ? round1(values.reduce((a, b) => a + b, 0) / values.length) : null, reports: values.length };
      });
      const water = rows.map((r) => r.water_temperature).filter((v) => v != null);
      return {
        resultId,
        sessions: rows.length,
        surfers: new Set(rows.map((r) => r.waterman)).size,
        excludedSessions: excluded.size,
        pollution: {
          sessionsWithSigns: rows.filter((r) => parse(r.pollution).length > 0).length,
          signs: countCodes(POLLUTION_SIGNS, rows, (r) => parse(r.pollution)),
          waste: countCodes(WASTE_LEVELS, rows, (r) => (r.waste_level ? [r.waste_level] : [])),
        },
        products: countCodes(PRODUCTS, rows, (r) => parse(r.products)),
        health: {
          answered: answered.length,
          withSymptoms: answered.filter((r) => parse(r.symptoms).length > 0).length,
          symptoms: countCodes(SYMPTOMS, answered, (r) => parse(r.symptoms)),
        },
        attendance,
        waterTemperature: water.length ? { min: Math.min(...water), max: Math.max(...water), average: round1(water.reduce((a, b) => a + b, 0) / water.length) } : null,
      };
    },

    /** Every session behind the result, with its reliability. */
    exportRows(resultId) {
      const result = detective.requireResult(resultId);
      const status = reliability(detective.listAnomaliesRaw(resultId));
      return rowsFor(result).map((r) => {
        const rel = status.get(r.id) ?? { status: 'fiable' };
        const retained = rel.status === 'exclue' ? 0 : rel.override ?? r.duration_minutes;
        return {
          session: r.id,
          surfeur: pseudonym(r.waterman),
          ville: r.commune,
          spot: r.spot_label,
          activite: r.activity,
          date: r.date,
          heure_debut: r.start_time,
          heure_fin: r.end_time,
          duree_baignade: toHHMM(r.duration_minutes),
          mesure: r.duration_source,
          fiabilite: rel.status,
          anomalie: rel.anomalyId ?? null,
          duree_retenue: toHHMM(retained),
          ...Object.fromEntries(Object.entries(ATTENDANCE_COLUMNS).map(([k, col]) => [`frequentation_${k}`, r[col]])),
          produits: parse(r.products).join(','),
          produits_autre: r.products_other,
          dechets: r.waste_level,
          pollution: parse(r.pollution).join(','),
          vagues_m: r.wave_height,
          periode_s: r.wave_period,
          eau_c: r.water_temperature,
          air_c: r.air_temperature,
          vent_kmh: r.wind_speed,
          recue_le: r.submitted_at,
        };
      });
    },

    toCsv(rows) {
      if (!rows.length) return '';
      const keys = Object.keys(rows[0]);
      return `﻿${[keys.join(';'), ...rows.map((r) => keys.map((k) => cell(r[k])).join(';'))].join('\r\n')}\r\n`;
    },

    checkFormat(format) {
      if (!['csv', 'json'].includes(format)) throw badRequest('Format d’export : csv ou json.');
      return format;
    },
  };
}
