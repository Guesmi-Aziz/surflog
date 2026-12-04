/** npm run seed: puts the demo back in its initial state (before presenting). */
import { config } from '../config.js';
import { openDatabase } from '../db/connection.js';
import { resetDemo, seedDatabase } from '../db/seed.js';

const db = openDatabase(config.dbPath);
seedDatabase(db);
resetDemo(db);
const n = db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n;
db.close();
console.log(`Démo réinitialisée : ${n} sessions, aucune décision. Les anomalies sont détectées au démarrage de l’API.`);
