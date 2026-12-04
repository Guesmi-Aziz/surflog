/**
 * Saves real Open-Meteo conditions for the demo spots in
 * data/sources/conditions-snapshot.json. At startup they fill the empty cache,
 * so the demo still shows conditions (flagged with their date) without network.
 *
 *   npm run snapshot:conditions [spotId ...]
 */
import { writeFileSync } from 'node:fs';
import { openDatabase } from '../db/connection.js';
import { seedDatabase } from '../db/seed.js';
import { createSpotService } from '../services/spotService.js';
import { createConditionsService } from '../services/conditionsService.js';

const DEMO_SPOTS = [
  '64122-cote-des-basques', '64122-grande-plage-sud-casino', '64122-marbella', '64024-les-cavaliers',
  '64024-la-barre', '40065-plage-centrale', '40296-estagnots', '40304-la-graviere', '64483-lafitenia', '33214-centre',
];
const ids = process.argv.length > 2 ? process.argv.slice(2) : DEMO_SPOTS;

const db = openDatabase(':memory:');
seedDatabase(db);
const spots = createSpotService(db, {});
const conditions = createConditionsService(db, { ttlMs: 0 });

const entries = [];
for (const id of ids) {
  let spot;
  try { spot = spots.get(id); } catch { console.warn(`Spot ignoré (inconnu) : ${id}`); continue; }
  try {
    await conditions.forSpot(spot);
  } catch (error) {
    console.warn(`✗ ${spot.label} : ${error.message}`);
    continue;
  }
  const row = db.prepare('SELECT fetched_at, payload FROM conditions_cache WHERE spot_id = ?').get(id);
  entries.push({ spotId: id, fetchedAt: row.fetched_at, payload: JSON.parse(row.payload) });
  console.log(`✓ ${spot.label} (${spot.commune})`);
}
writeFileSync(new URL('../../data/sources/conditions-snapshot.json', import.meta.url), JSON.stringify({
  source: 'Open-Meteo (CC BY 4.0)', note: 'Secours hors ligne pour la démo, affiché comme données anciennes.', entries,
}) + '\n');
console.log(`${entries.length} spots enregistrés.`);
