import { Router } from 'express';
import { ACTIVITIES, ATTENDANCE, POLLUTION_SIGNS, PRODUCTS, SYMPTOMS, WASTE_LEVELS } from '../domain/reference.js';

export function apiRouter({ spots, conditions, sessions, stats }) {
  const r = Router();

  r.get('/reference', (_req, res) => {
    res.set('Cache-Control', 'public, max-age=86400');
    res.json({ activities: ACTIVITIES, products: PRODUCTS, attendance: ATTENDANCE, pollution: POLLUTION_SIGNS, symptoms: SYMPTOMS, wasteLevels: WASTE_LEVELS });
  });

  r.get('/spots', (req, res) => res.json(spots.search(req.query)));
  r.get('/spots/:id', (req, res) => res.json({ spot: spots.get(req.params.id) }));
  r.get('/spots/:id/conditions', async (req, res) => {
    const { body, maxAge } = await conditions.forSpotWithMaxAge(spots.get(req.params.id));
    // The browser reuses the response while the server would answer the same thing.
    res.set('Cache-Control', maxAge > 0 ? `private, max-age=${maxAge}` : 'no-cache');
    res.json(body);
  });

  r.get('/surfers/:waterman/stats', (req, res) => res.json(stats.forSurfer(req.params.waterman)));
  r.get('/sessions', (req, res) => res.json(sessions.list(req.query)));
  r.get('/sessions/:id', (req, res) => res.json({ session: sessions.get(req.params.id) }));
  r.post('/sessions', async (req, res) => {
    const { session, created } = await sessions.create(req.body);
    res.status(created ? 201 : 200).json({ session, created });
  });
  r.patch('/sessions/:id/health', (req, res) => res.json(sessions.reportHealth(req.params.id, req.body)));

  return r;
}
