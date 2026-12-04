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
