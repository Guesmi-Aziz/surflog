import { config } from './config.js';
import { openDatabase } from './db/connection.js';
import { createApp } from './app.js';

const db = openDatabase(config.dbPath);
const { app } = createApp({ db, corsOrigins: config.corsOrigins, conditionsTtlMs: config.conditionsTtlMs });

const server = app.listen(config.port, () => {
  console.log(`SurfLog API → http://localhost:${config.port}/api  (db: ${config.dbPath})`);
});

const shutdown = () => server.close(() => { db.close(); process.exit(0); });
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
