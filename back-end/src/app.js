import cors from 'cors';
import express from 'express';
import { seedDatabase, seedDemo, spotsSource } from './db/seed.js';
import { createSpotService } from './services/spotService.js';
import { createConditionsService } from './services/conditionsService.js';
import { createSessionService } from './services/sessionService.js';
import { apiRouter } from './routes/api.js';
import { createDataDetectiveService } from './services/dataDetectiveService.js';
import { createSurfriderService } from './services/surfriderService.js';
import { createStatsService } from './services/statsService.js';
import { dataDetectiveRouter, surfriderRouter } from './routes/surfrider.js';
import { HttpError } from './errors.js';

/**
 * Builds the Express app on an open database (seeded if empty).
 * `fetch` and `now` are injectable so tests never touch the network or the clock.
 */
export function createApp({ db, corsOrigins = [], fetch = globalThis.fetch, now = () => new Date(), conditionsTtlMs = 3_600_000, demo = true }) {
  seedDatabase(db);
  if (demo) seedDemo(db);
  const spots = createSpotService(db, spotsSource);
  const conditions = createConditionsService(db, { fetch, now, ttlMs: conditionsTtlMs });
  const detective = createDataDetectiveService(db, { now });
  const surfrider = createSurfriderService(db, detective);
  detective.syncAnomalies();
  // Every new session is checked at once, like a real data-quality pipeline.
  const sessions = createSessionService(db, { spots, conditions, now, onSessionAdded: (added) => detective.syncAnomalies(added) });
  const stats = createStatsService(db, { sessions, now });

  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: corsOrigins }));
  app.use(express.json({ limit: '50kb' }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api', apiRouter({ spots, conditions, sessions, stats }));
  app.use('/api/data-detective', dataDetectiveRouter(detective));
  app.use('/api/surfrider', surfriderRouter(surfrider));

  app.use((req, res) => res.status(404).json({ message: `Route introuvable : ${req.method} ${req.path}` }));

  // Every error is returned as JSON { message } in French (shown as is by the frontend).
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ message: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Corps de requête JSON invalide.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ message: 'Requête trop volumineuse.' });
    console.error(err);
    return res.status(500).json({ message: 'Erreur interne du serveur.' });
  });

  return { app, detective };
}
