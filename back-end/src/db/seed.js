import { existsSync, readFileSync } from 'node:fs';
import { normalize, spotLabel } from '../domain/spots.js';
import { transaction } from './connection.js';

const SOURCES = new URL('../../data/sources/', import.meta.url);
const readJson = (name) => JSON.parse(readFileSync(new URL(name, SOURCES), 'utf8'));

export const spotsSource = readJson('spots-cotiers.json');

/** Loads the official spots when the table is empty, then the saved conditions snapshot. */
export function seedDatabase(db) {
  if (db.prepare('SELECT COUNT(*) AS n FROM spots').get().n === 0) {
    const insert = db.prepare(`INSERT INTO spots
      (id, name, label, commune, commune_code, department_code, department, latitude, longitude, official_quality, data_status, search_text)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    transaction(db, () => {
      for (const s of spotsSource.spots) {
        const label = spotLabel(s.name);
        insert.run(s.id, s.name, label, s.commune, s.communeCode, s.departmentCode, s.department,
          s.latitude, s.longitude, s.officialQuality, s.dataStatus, normalize(`${label} ${s.commune} ${s.department}`));
      }
    });
  }
  loadConditionsSnapshot(db);
}

/**
 * data/sources/conditions-snapshot.json (npm run snapshot:conditions) holds real
 * Open-Meteo responses for the demo spots. They only fill an empty cache: the app
 * then shows them as "données du …" if the network is down during the demo.
 */
function loadConditionsSnapshot(db) {
  if (!existsSync(new URL('conditions-snapshot.json', SOURCES))) return;
  const insert = db.prepare(`INSERT OR IGNORE INTO conditions_cache (spot_id, fetched_at, payload)
    SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM spots WHERE id = ?)`);
  for (const entry of readJson('conditions-snapshot.json').entries) {
    insert.run(entry.spotId, entry.fetchedAt, JSON.stringify(entry.payload), entry.spotId);
  }
}

export const DEMO_RESULT = {
  id: 'EXPO-CDB-2026-11',
  name: 'Temps d’exposition cumulé',
  description: 'Temps total passé dans l’eau par les surfeur·euse·s à la Côte des Basques en novembre 2026, hors saison de surveillance officielle.',
  spotId: '64122-cote-des-basques',
  periodStart: '2026-11-01',
  periodEnd: '2026-11-30',
  unit: 'minutes',
};

const demoFile = new URL('../../data/seed/sessions-demo.json', import.meta.url);

/**
 * Demo data for the Surfrider dashboard and Data Detective: the verified result
 * and the generated November sessions (see scripts/generateDemo.js). Loaded
 * once; `npm run seed` resets it.
 */
export function seedDemo(db) {
  if (db.prepare('SELECT COUNT(*) AS n FROM results').get().n > 0) return;
  const r = DEMO_RESULT;
  const insertSession = db.prepare(`INSERT INTO sessions (
      id, client_id, waterman, spot_id, activity, date, start_time, end_time, declared_duration, duration_minutes, duration_source,
      swimmers, nautical_users, boats_fishing, boats_leisure, boats_sailing, products, products_other, waste_level, pollution, notes,
      symptoms, symptoms_at, health_consent, wave_height, wave_period, swell_height, water_temperature, air_temperature, wind_speed,
      sea_level, submitted_at, origin)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 'demo')`);
  transaction(db, () => {
    db.prepare('INSERT INTO results (id, name, description, spot_id, period_start, period_end, unit) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(r.id, r.name, r.description, r.spotId, r.periodStart, r.periodEnd, r.unit);
    for (const s of JSON.parse(readFileSync(demoFile, 'utf8')).sessions) {
      const a = s.attendance;
      const c = s.conditions;
      insertSession.run(
        s.id, s.clientId, s.waterman, s.spotId, s.activity, s.date, s.startTime, s.endTime, s.declaredDuration, s.durationMinutes, s.durationSource,
        a.swimmers, a.nauticalUsers, a.boatsFishing, a.boatsLeisure, a.boatsSailing, JSON.stringify(s.products), s.wasteLevel, JSON.stringify(s.pollution),
        s.symptoms ? JSON.stringify(s.symptoms) : null, s.symptoms ? s.submittedAt : null, s.symptoms ? 1 : 0,
        c.waveHeight, c.wavePeriod, c.swellHeight, c.waterTemperature, c.airTemperature, c.windSpeed, s.submittedAt,
      );
    }
  });
}

/** Back to a clean demo: removes decisions, anomalies and every session, then reloads. */
export function resetDemo(db) {
  transaction(db, () => {
    db.exec('DELETE FROM decisions; DELETE FROM anomalies; DELETE FROM results; DELETE FROM sessions;');
  });
  seedDemo(db);
}
