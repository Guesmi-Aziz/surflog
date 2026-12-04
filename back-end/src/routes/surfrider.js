import { Router } from 'express';

/** Data Detective (same contract as the BGH prototype) and Surfrider dashboard routes. */
export function dataDetectiveRouter(detective) {
  const r = Router();
  r.get('/results/:resultId', (req, res) => res.json(detective.getOverview(req.params.resultId)));
  r.get('/results/:resultId/sources', (req, res) => res.json(detective.getSources(req.params.resultId)));
  r.get('/results/:resultId/anomalies', (req, res) => res.json(detective.listAnomalies(req.params.resultId)));
  r.get('/results/:resultId/history', (req, res) => res.json(detective.getHistory(req.params.resultId)));
  r.get('/anomalies/:anomalyId', (req, res) => res.json(detective.getAnomaly(req.params.anomalyId)));
  r.post('/anomalies/:anomalyId/simulate', (req, res) => res.json(detective.simulate(req.params.anomalyId, req.body?.resultId)));
  r.post('/anomalies/:anomalyId/decision', (req, res) => {
    const { decision, reason, user } = req.body ?? {};
    res.status(201).json(detective.decide(req.params.anomalyId, { decision, reason, user }));
  });
  return r;
}

export function surfriderRouter(surfrider) {
  const r = Router();
  r.get('/results/:resultId/insights', (req, res) => res.json(surfrider.insights(req.params.resultId)));
  r.get('/results/:resultId/export', (req, res) => {
    const format = surfrider.checkFormat(req.query.format ?? 'csv');
    const rows = surfrider.exportRows(req.params.resultId);
    const name = `surflog-${req.params.resultId.toLowerCase()}`;
    res.set('Content-Disposition', `attachment; filename="${name}.${format}"`);
    if (format === 'json') return res.json({ resultId: req.params.resultId, rows });
    return res.type('text/csv; charset=utf-8').send(surfrider.toCsv(rows));
  });
  return r;
}
