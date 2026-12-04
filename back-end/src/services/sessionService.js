/**
 * Water sessions: the digital version of the Surfrider paper form.
 * Inputs are checked at the source (the app is the only collector), so that
 * the data Surfrider exports is usable without manual cleaning.
 */
import { randomUUID } from 'node:crypto';
import { ACTIVITIES, ATTENDANCE, POLLUTION_SIGNS, PRODUCTS, SYMPTOMS, WASTE_LEVELS, codes } from '../domain/reference.js';
import { isClockTime, isIsoDate, minutesBetween, normalizeHHMM, parseHHMM, toHHMM } from '../domain/time.js';
import { badRequest, notFound } from '../errors.js';

const ACTIVITY = codes(ACTIVITIES);
const PRODUCT = codes(PRODUCTS);
const POLLUTION = codes(POLLUTION_SIGNS);
const SYMPTOM = codes(SYMPTOMS);
const WASTE = codes(WASTE_LEVELS);
const ATTENDANCE_COLUMNS = { swimmers: 'swimmers', nauticalUsers: 'nautical_users', boatsFishing: 'boats_fishing', boatsLeisure: 'boats_leisure', boatsSailing: 'boats_sailing' };
const DURATION_TOLERANCE_MIN = 15;
const DAY_MINUTES = 24 * 60;
/** Oldest accepted date: paper forms can be typed in late, but not from another era. */
const EARLIEST_DATE = '2000-01-01';
const MAX_COUNT = 10_000;

const text = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const parseJson = (v) => (v == null ? null : JSON.parse(v));

/**
 * Public view of a session. Symptoms are health data: they are never returned
 * by the read routes (there is no authentication yet), only whether they were
 * answered. Surfrider will get them in aggregate only (dashboard, export).
 */
function toSession(r, { withHealth = false } = {}) {
  return {
    id: r.id,
    clientId: r.client_id,
    waterman: r.waterman,
    spot: { id: r.spot_id, label: r.spot_label, commune: r.commune, departmentCode: r.department_code, officialQuality: r.official_quality },
    activity: r.activity,
    date: r.date,
    startTime: r.start_time,
    endTime: r.end_time,
    declaredDuration: r.declared_duration,
    durationMinutes: r.duration_minutes,
    duration: toHHMM(r.duration_minutes),
    durationSource: r.duration_source,
    attendance: Object.fromEntries(Object.entries(ATTENDANCE_COLUMNS).map(([k, col]) => [k, r[col]])),
    products: parseJson(r.products),
    productsOther: r.products_other,
    wasteLevel: r.waste_level,
    pollution: parseJson(r.pollution),
    notes: r.notes,
    healthReported: r.symptoms != null,
    ...(withHealth && { symptoms: parseJson(r.symptoms), symptomsAt: r.symptoms_at }),
    conditions: {
      waveHeight: r.wave_height, wavePeriod: r.wave_period, swellHeight: r.swell_height, waterTemperature: r.water_temperature,
      airTemperature: r.air_temperature, windSpeed: r.wind_speed, seaLevel: r.sea_level,
    },
    submittedAt: r.submitted_at,
    origin: r.origin,
  };
}

/** Validates a list of codes; returns a de-duplicated array. */
function codeList(value, allowed, label, errors) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.some((c) => !allowed.has(c))) {
    errors.push(`${label} : valeurs inconnues`);
    return [];
  }
  return [...new Set(value)];
}

function count(value, label, errors) {
  if (value == null || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > MAX_COUNT) {
    errors.push(`${label} : nombre entier entre 0 et ${MAX_COUNT}`);
    return null;
  }
  return n;
}

function symptomsInput(body, errors) {
  if (body.symptoms == null) return null;
  if (body.healthConsent !== true) {
    errors.push('les symptômes ne sont enregistrés qu’avec votre accord explicite (healthConsent)');
    return null;
  }
  return codeList(body.symptoms, SYMPTOM, 'Symptômes', errors);
}

export function createSessionService(db, { spots, conditions, now = () => new Date(), onSessionAdded = () => {} }) {
  const SELECT = `SELECT s.*, p.label AS spot_label, p.commune, p.department_code, p.official_quality
    FROM sessions s JOIN spots p ON p.id = s.spot_id`;
  const byId = db.prepare(`${SELECT} WHERE s.id = ?`);
  const byClientId = db.prepare(`${SELECT} WHERE s.client_id = ?`);
  const insert = db.prepare(`INSERT INTO sessions (
      id, client_id, waterman, spot_id, activity, date, start_time, end_time, declared_duration, duration_minutes, duration_source,
      swimmers, nautical_users, boats_fishing, boats_leisure, boats_sailing,
      products, products_other, waste_level, pollution, notes, symptoms, symptoms_at, health_consent,
      wave_height, wave_period, swell_height, water_temperature, air_temperature, wind_speed, sea_level, submitted_at, origin)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'app')`);
  const updateHealth = db.prepare('UPDATE sessions SET symptoms = ?, symptoms_at = ?, health_consent = 1 WHERE id = ?');

  function get(id, options) {
    const row = byId.get(id);
    if (!row) throw notFound(`Session inconnue : ${id}`);
    return toSession(row, options);
  }

  /** Checks and normalizes the form. Throws a single 400 listing every problem. */
  function validate(body) {
    const errors = [];
    const s = {
      clientId: text(body.clientId, 64),
      waterman: text(body.waterman, 60),
      spotId: text(body.spotId, 120),
      activity: body.activity ?? 'surf',
      date: text(body.date, 10),
      startTime: text(body.startTime, 5),
      endTime: text(body.endTime, 5),
      declaredDuration: text(body.declaredDuration, 5),
      timer: body.timer === true,
    };
    if (!s.waterman) errors.push('votre pseudo');
    let spot = null;
    if (!s.spotId) errors.push('le spot');
    else {
      try { spot = spots.get(s.spotId); } catch { errors.push('un spot existant'); }
    }
    if (!ACTIVITY.has(s.activity)) errors.push('une activité de la liste');
    // The session date is local to the spot (up to UTC+12 overseas): allow UTC today + 1 day.
    const latest = new Date(now().getTime() + 86_400_000).toISOString().slice(0, 10);
    if (!isIsoDate(s.date)) errors.push('une date valide (AAAA-MM-JJ)');
    else if (s.date > latest) errors.push('une date qui n’est pas dans le futur');
    else if (s.date < EARLIEST_DATE) errors.push('une date à partir de 2000');
    if (!isClockTime(s.startTime)) errors.push('l’heure de début de baignade (hh:mm)');
    if (s.endTime && !isClockTime(s.endTime)) errors.push('l’heure de fin au format hh:mm');
    if (s.declaredDuration && parseHHMM(s.declaredDuration) === null) errors.push('la durée au format hh:mm');

    // Retained duration: measured by the timer or computed from the hours, otherwise declared.
    const fromHours = s.endTime && isClockTime(s.startTime) && isClockTime(s.endTime) ? minutesBetween(s.startTime, s.endTime) : null;
    const declared = parseHHMM(s.declaredDuration);
    let duration = null;
    let source = null;
    if (fromHours !== null) {
      if (fromHours <= 0) errors.push('une heure de fin après l’heure de début');
      else if (declared !== null && Math.abs(declared - fromHours) > DURATION_TOLERANCE_MIN) {
        errors.push(`une durée cohérente avec les heures (${toHHMM(fromHours)} entre ${s.startTime} et ${s.endTime})`);
      } else { duration = fromHours; source = s.timer ? 'timer' : 'hours'; }
    } else if (declared !== null) {
      // Same rule as with the hours: the session ends the same day.
      if (declared <= 0) errors.push('une durée supérieure à zéro');
      else if (isClockTime(s.startTime) && parseHHMM(s.startTime) + declared > DAY_MINUTES) {
        errors.push('une durée qui se termine avant minuit');
      } else { duration = declared; source = 'declared'; }
    } else if (isClockTime(s.startTime) && !s.endTime) {
      errors.push('l’heure de fin ou la durée de baignade');
    }

    const attendance = Object.fromEntries(ATTENDANCE.map(({ code, label }) => [code, count(body.attendance?.[code], label, errors)]));
    const products = codeList(body.products, PRODUCT, 'Produits', errors);
    const pollution = codeList(body.pollution, POLLUTION, 'Pollution', errors);
    const wasteLevel = body.wasteLevel ?? null;
    if (wasteLevel !== null && !WASTE.has(wasteLevel)) errors.push('un niveau de déchets de la liste');
    const symptoms = symptomsInput(body, errors);

    if (errors.length) throw badRequest(`Session incomplète : merci d’indiquer ${errors.join(', ')}.`);
    return {
      ...s, spot, duration, source, attendance, products, pollution, wasteLevel, symptoms,
      startTime: normalizeHHMM(s.startTime),
      endTime: s.endTime ? normalizeHHMM(s.endTime) : null,
      declaredDuration: s.declaredDuration ? normalizeHHMM(s.declaredDuration) : null,
      productsOther: products.includes('autre') ? text(body.productsOther, 120) : null,
      notes: text(body.notes, 500),
    };
  }

  return {
    get,

    /** Every session of one surfer, oldest first (for their stats). */
    allFor(waterman) {
      return db.prepare(`${SELECT} WHERE s.waterman = ? ORDER BY s.date, s.start_time`).all(String(waterman)).map((r) => toSession(r));
    },

    list({ waterman, limit } = {}) {
      const max = Math.min(Math.max(Number(limit) || 50, 1), 200);
      const rows = waterman
        ? db.prepare(`${SELECT} WHERE s.waterman = ? ORDER BY s.date DESC, s.start_time DESC LIMIT ?`).all(String(waterman), max)
        : db.prepare(`${SELECT} ORDER BY s.submitted_at DESC LIMIT ?`).all(max);
      return { sessions: rows.map(toSession) };
    },

    /**
     * Saves a session. A session sent again with the same clientId (offline
     * re-sync, double tap) is not stored twice: the existing one is returned.
     */
    async create(body = {}) {
      const v = validate(body);
      if (v.clientId) {
        const existing = byClientId.get(v.clientId);
        if (existing) return { session: toSession(existing), created: false };
      }
      const c = (await conditions.atHour(v.spot, v.date, v.startTime)) ?? {};
      const id = `SES-${randomUUID().slice(0, 8).toUpperCase()}`;
      const nowIso = now().toISOString();
      try {
        insert.run(
          id, v.clientId, v.waterman, v.spot.id, v.activity, v.date, v.startTime, v.endTime, v.declaredDuration, v.duration, v.source,
          v.attendance.swimmers, v.attendance.nauticalUsers, v.attendance.boatsFishing, v.attendance.boatsLeisure, v.attendance.boatsSailing,
          JSON.stringify(v.products), v.productsOther, v.wasteLevel, JSON.stringify(v.pollution), v.notes,
          v.symptoms ? JSON.stringify(v.symptoms) : null, v.symptoms ? nowIso : null, v.symptoms ? 1 : 0,
          c.waveHeight ?? null, c.wavePeriod ?? null, c.swellHeight ?? null, c.waterTemperature ?? null,
          c.airTemperature ?? null, c.windSpeed ?? null, c.seaLevel ?? null, nowIso,
        );
      } catch (error) {
        // Same clientId sent twice at the same time: the other request won.
        const existing = v.clientId && byClientId.get(v.clientId);
        if (existing) return { session: toSession(existing), created: false };
        throw error;
      }
      onSessionAdded({ spotId: v.spot.id, date: v.date });
      return { session: get(id), created: true };
    },

    /**
     * Symptoms usually appear hours or days after the session: they are added
     * later, by the same waterman, with explicit consent (health data).
     */
    reportHealth(id, body = {}) {
      const session = get(id);
      if (text(body.waterman, 60) !== session.waterman) throw badRequest('Seul·e l’auteur·e de la session peut y ajouter des symptômes.');
      const errors = [];
      const symptoms = symptomsInput({ ...body, symptoms: body.symptoms ?? [] }, errors);
      if (errors.length) throw badRequest(`Symptômes non enregistrés : ${errors.join(', ')}.`);
      updateHealth.run(JSON.stringify(symptoms), now().toISOString(), id);
      return { session: get(id, { withHealth: true }) };
    },
  };
}
