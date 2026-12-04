import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp, SPOT, withServer } from './helpers.js';
import { createSurfriderService } from '../src/services/surfriderService.js';

const RESULT = 'EXPO-CDB-2026-11';
const DD = '/data-detective';
const demoApp = () => makeApp({ demo: true });

test('result: value, calculation rule and sources', async () => {
  await withServer(demoApp().app, async (api) => {
    const { body } = await api.get(`${DD}/results/${RESULT}`);
    assert.equal(body.result.originalValue, 6112); // 101 h 52
    assert.equal(body.result.currentValue, 6112);
    assert.equal(body.result.verificationStatus, 'TO_VERIFY');
    assert.match(body.result.calculationRule, /Somme des durées dans l’eau des 65 sessions/);
    assert.equal(body.result.daily.length, 30);
    assert.equal(body.result.daily.reduce((s, d) => s + d.minutes, 0), 6112, 'days add up to the result');
    assert.deepEqual(body.statistics, { totalRecords: 65, anomalies: 2, resolved: 0, pending: 2 });

    const sources = await api.get(`${DD}/results/${RESULT}/sources`);
    assert.equal(sources.body.records.length, 65);
    assert.ok(sources.body.fields.some((f) => f.key === 'durationSource'));
  });
});

test('anomalies: duplicate entry and forgotten timer, with evidence', async () => {
  await withServer(demoApp().app, async (api) => {
    const { body } = await api.get(`${DD}/results/${RESULT}/anomalies`);
    assert.deepEqual(body.anomalies.map((a) => a.type), ['DUPLICATE', 'IMPLAUSIBLE_DURATION']);

    const dup = (await api.get(`${DD}/anomalies/ANOM-001`)).body;
    assert.deepEqual(dup.affectedRecords, ['SES-015', 'SES-016']);
    assert.match(dup.explanation, /deux fois dans l’eau en même temps/);
    assert.match(dup.proposedCorrection.description, /conserver SES-015.*exclure SES-016/);

    const timer = (await api.get(`${DD}/anomalies/ANOM-002`)).body;
    assert.match(timer.explanation, /après le coucher du soleil/);
    assert.equal(timer.originalData.referenceMinutes, 95);
  });
});

test('simulation is read-only and gives the difference', async () => {
  await withServer(demoApp().app, async (api) => {
    const sim = (await api.post(`${DD}/anomalies/ANOM-002/simulate`, { resultId: RESULT })).body;
    assert.equal(sim.originalValue, 6112);
    assert.equal(sim.estimatedValue, 6112 - 522 + 95);
    assert.equal(sim.difference, -427);
    assert.equal(sim.isSimulation, true);
    assert.equal((await api.get(`${DD}/results/${RESULT}`)).body.result.currentValue, 6112, 'nothing applied');
    assert.equal((await api.post(`${DD}/anomalies/ANOM-002/simulate`, { resultId: 'OTHER' })).status, 400);
  });
});

test('decisions: reason required, accepted correction applied, history kept, no second final decision', async () => {
  await withServer(demoApp().app, async (api) => {
    assert.equal((await api.post(`${DD}/anomalies/ANOM-001/decision`, { decision: 'ACCEPT', reason: '  ' })).status, 400);
    assert.equal((await api.post(`${DD}/anomalies/ANOM-001/decision`, { decision: 'MAYBE', reason: 'x' })).status, 400);

    const review = await api.post(`${DD}/anomalies/ANOM-002/decision`, { decision: 'REVIEW', reason: 'Demander la durée réelle à lea.b', user: 'Analyste' });
    assert.equal(review.status, 201);
    assert.equal(review.body.status, 'NEEDS_REVIEW');

    const accept = await api.post(`${DD}/anomalies/ANOM-001/decision`, { decision: 'ACCEPT', reason: 'Même session saisie deux fois', user: 'Analyste' });
    assert.equal(accept.status, 201);
    const { result, statistics } = (await api.get(`${DD}/results/${RESULT}`)).body;
    assert.equal(result.originalValue, 6112, 'initial result kept');
    assert.equal(result.currentValue, 6032);
    assert.deepEqual(result.appliedCorrections, ['ANOM-001']);
    assert.equal(statistics.pending, 1);

    assert.equal((await api.post(`${DD}/anomalies/ANOM-001/decision`, { decision: 'REVIEW', reason: 'x' })).status, 409);
    // "À vérifier" is not final: it can be decided later.
    assert.equal((await api.post(`${DD}/anomalies/ANOM-002/decision`, { decision: 'ACCEPT', reason: 'Confirmé : 1h30 en réalité' })).status, 201);

    const { history } = (await api.get(`${DD}/results/${RESULT}/history`)).body;
    assert.equal(history.length, 3);
    assert.deepEqual(history.map((h) => [h.anomalyId, h.previousStatus, h.newStatus]), [
      ['ANOM-002', 'NEEDS_REVIEW', 'ACCEPTED'],
      ['ANOM-001', 'PENDING', 'ACCEPTED'],
      ['ANOM-002', 'PENDING', 'NEEDS_REVIEW'],
    ]);
    assert.equal(history[2].reason, 'Demander la durée réelle à lea.b');
    assert.equal(history[2].user, 'Analyste');
  });
});

test('a session logged from the app is checked at once', async () => {
  await withServer(demoApp().app, async (api) => {
    const base = { waterman: 'demo.jury', spotId: SPOT, date: '2026-11-28' };
    await api.post('/sessions', { ...base, startTime: '09:00', endTime: '10:30', timer: true, clientId: 'phone-1' });
    // Same session typed again by hand: different clientId, so it is stored, and flagged.
    await api.post('/sessions', { ...base, startTime: '09:05', endTime: '10:30', clientId: 'phone-2' });
    const { anomalies } = (await api.get(`${DD}/results/${RESULT}/anomalies`)).body;
    const dup = anomalies.find((a) => a.id === 'ANOM-003');
    assert.equal(dup.type, 'DUPLICATE');
    assert.equal(dup.status, 'PENDING');
    assert.equal((await api.get(`${DD}/results/${RESULT}`)).body.result.originalValue, 6112 + 90 + 85);
  });
});

test('Surfrider insights leave out excluded sessions; export says how reliable each row is', async () => {
  await withServer(demoApp().app, async (api) => {
    const before = (await api.get(`/surfrider/results/${RESULT}/insights`)).body;
    assert.equal(before.sessions, 65);
    assert.ok(before.pollution.signs.length > 0);
    assert.ok(before.health.answered > 0);
    assert.ok(before.health.symptoms.every((x) => Number.isInteger(x.count)), 'symptoms only as counts');

    await api.post(`${DD}/anomalies/ANOM-001/decision`, { decision: 'ACCEPT', reason: 'Doublon' });
    const after = (await api.get(`/surfrider/results/${RESULT}/insights`)).body;
    assert.equal(after.sessions, 64);
    assert.equal(after.excludedSessions, 1);

    const json = (await api.get(`/surfrider/results/${RESULT}/export?format=json`)).body;
    const row = (id) => json.rows.find((r) => r.session === id);
    assert.equal(row('SES-016').fiabilite, 'exclue');
    assert.equal(row('SES-016').duree_retenue, '00:00');
    assert.equal(row('SES-015').fiabilite, 'fiable');
    assert.equal(row('SES-043').fiabilite, 'à vérifier');
    assert.match(row('SES-001').surfeur, /^S-[0-9a-f]{8}$/);
    assert.ok(!JSON.stringify(json).includes('lea.b'), 'no nickname in the export');
    assert.ok(!('symptomes' in row('SES-001')), 'health data only as counts');

    assert.equal((await api.get(`/surfrider/results/${RESULT}/export?format=xml`)).status, 400);
  });
});

test('a session at a spot no result covers does not run the checks', async () => {
  const { app, db } = makeApp({ demo: true });
  let checks = 0; // Data Detective runs its rules inside one transaction
  const exec = db.exec.bind(db);
  db.exec = (sql) => { if (sql === 'BEGIN') checks += 1; return exec(sql); };
  await withServer(app, async (api) => {
    const s = { waterman: 'demo.jury', date: '2026-11-28', startTime: '09:00', endTime: '10:30' };
    await api.post('/sessions', { ...s, spotId: '64024-les-cavaliers', clientId: 'a' });
    await api.post('/sessions', { ...s, spotId: SPOT, date: '2026-12-02', clientId: 'b' }); // after the period
    assert.equal(checks, 0);
    await api.post('/sessions', { ...s, spotId: SPOT, clientId: 'c' });
    assert.equal(checks, 1, 'checked when it belongs to the result');
  });
});

test('a decided anomaly is frozen: new sessions cannot change an accepted correction', async () => {
  await withServer(demoApp().app, async (api) => {
    await api.post(`${DD}/anomalies/ANOM-002/decision`, { decision: 'ACCEPT', reason: 'Durée habituelle de lea.b' });
    const before = (await api.get(`${DD}/anomalies/ANOM-002`)).body;
    const value = (await api.get(`${DD}/results/${RESULT}`)).body.result.currentValue;
    // lea.b logs three long (but plausible) sessions: her median moves.
    for (const [i, date] of ['2026-11-26', '2026-11-28', '2026-11-29'].entries()) {
      await api.post('/sessions', { waterman: 'lea.b', spotId: SPOT, date, startTime: '13:00', endTime: '16:30', clientId: `long-${i}` });
    }
    const after = (await api.get(`${DD}/anomalies/ANOM-002`)).body;
    assert.equal(after.proposedCorrection.description, before.proposedCorrection.description);
    assert.equal(after.originalData.referenceMinutes, 95);
    const now = (await api.get(`${DD}/results/${RESULT}`)).body.result;
    assert.equal(now.currentValue - value, 3 * 210, 'only the new sessions are added');
  });
});

test('a session entered a third time replaces the open duplicate instead of adding one', async () => {
  await withServer(demoApp().app, async (api) => {
    await api.post('/sessions', { waterman: 'inaki.z', spotId: SPOT, date: '2026-11-13', startTime: '09:50', endTime: '11:00', clientId: 'third' });
    const { anomalies } = (await api.get(`${DD}/results/${RESULT}/anomalies`)).body;
    const dups = anomalies.filter((a) => a.type === 'DUPLICATE');
    assert.equal(dups.length, 1);
    assert.equal(dups[0].affectedRecords.length, 3);
    assert.equal((await api.get(`${DD}/results/${RESULT}`)).body.statistics.pending, 2);

    // A fourth copy: replaced again, and new ids never collide with old ones.
    const fourth = await api.post('/sessions', { waterman: 'inaki.z', spotId: SPOT, date: '2026-11-13', startTime: '09:45', endTime: '11:00', clientId: 'fourth' });
    assert.equal(fourth.status, 201);
    const again = (await api.get(`${DD}/results/${RESULT}/anomalies`)).body.anomalies.filter((a) => a.type === 'DUPLICATE');
    assert.equal(again.length, 1);
    assert.equal(again[0].affectedRecords.length, 4);
  });
});

test('a duplicate left to verify, then replaced, is closed as SUPERSEDED with a history line', async () => {
  await withServer(demoApp().app, async (api) => {
    await api.post(`${DD}/anomalies/ANOM-001/decision`, { decision: 'REVIEW', reason: 'À confirmer avec inaki.z' });
    await api.post('/sessions', { waterman: 'inaki.z', spotId: SPOT, date: '2026-11-13', startTime: '09:50', endTime: '11:00', clientId: 'third' });
    const old = (await api.get(`${DD}/anomalies/ANOM-001`)).body;
    assert.equal(old.status, 'SUPERSEDED');
    const { anomalies } = (await api.get(`${DD}/results/${RESULT}/anomalies`)).body;
    const open = anomalies.filter((a) => a.type === 'DUPLICATE' && a.status !== 'SUPERSEDED');
    assert.equal(open.length, 1, 'only the new, wider duplicate is still open');
    assert.equal((await api.get(`${DD}/results/${RESULT}`)).body.statistics.pending, 2);
    const [last] = (await api.get(`${DD}/results/${RESULT}/history`)).body.history;
    assert.equal(last.anomalyId, 'ANOM-001');
    assert.equal(last.decision, 'SUPERSEDE');
    assert.equal(last.previousStatus, 'NEEDS_REVIEW');
    assert.match(last.reason, new RegExp(`Remplacée par ${open[0].id}`));
    // Final: nobody can decide on it any more.
    assert.equal((await api.post(`${DD}/anomalies/ANOM-001/decision`, { decision: 'ACCEPT', reason: 'x' })).status, 409);
  });
});

test('CSV export neutralises formulas typed in free text', () => {
  const { toCsv } = createSurfriderService(null, null);
  const csv = toCsv([{ produits_autre: '=HYPERLINK("http://x";"clic")', note: '+33 6', air_c: -2, ville: 'Biarritz' }]);
  const [, row] = csv.replace('\uFEFF', '').trim().split('\r\n');
  assert.equal(row, `"'=HYPERLINK(""http://x"";""clic"")";'+33 6;-2;Biarritz`);
});
