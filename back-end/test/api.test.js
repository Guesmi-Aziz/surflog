import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeOpenMeteo, makeApp, SPOT, withServer } from './helpers.js';

const validSession = (extra = {}) => ({
  waterman: 'demo.jury',
  spotId: SPOT,
  activity: 'surf',
  date: '2026-12-04',
  startTime: '08:15',
  endTime: '09:45',
  attendance: { swimmers: 2, nauticalUsers: 15, boatsFishing: 1 },
  products: ['creme_solaire', 'autre'],
  productsOther: 'wax',
  wasteLevel: 'quelques',
  pollution: ['dechets_plastiques', 'mousse'],
  ...extra,
});

test('spots: national coastal list, search, nearest, detail', async () => {
  const { app } = makeApp();
  await withServer(app, async (api) => {
    const search = await api.get('/spots?q=cote%20basques');
    assert.equal(search.status, 200);
    assert.equal(search.body.spots[0].id, SPOT);
    assert.equal(search.body.spots[0].label, 'Côte des Basques');
    assert.equal(search.body.spots[0].officialQualityLabel, 'Excellente');

    const near = await api.get('/spots?near=43.4787,-1.568&limit=3');
    assert.equal(near.body.spots.length, 3);
    assert.equal(near.body.spots[0].id, SPOT);
    assert.ok(near.body.spots[0].distanceKm < 0.1);

    const dept = await api.get('/spots?department=40&limit=100');
    assert.ok(dept.body.total > 30);
    assert.ok(dept.body.spots.every((s) => s.departmentCode === '40'));

    assert.equal((await api.get('/spots')).status, 400);
    assert.equal((await api.get('/spots?near=abc')).status, 400);
    assert.equal((await api.get('/spots/nope')).status, 404);
    assert.equal((await api.get(`/spots/${SPOT}`)).body.spot.commune, 'Biarritz');
  });
});

test('reference lists follow the Surfrider form', async () => {
  const { app } = makeApp();
  await withServer(app, async (api) => {
    const { body } = await api.get('/reference');
    assert.equal(body.products.length, 9);
    assert.deepEqual(body.attendance.map((a) => a.code), ['swimmers', 'nauticalUsers', 'boatsFishing', 'boatsLeisure', 'boatsSailing']);
  });
});

test('conditions: live call, current hour, tides, then served from cache', async () => {
  const om = fakeOpenMeteo();
  const { app } = makeApp({ fetch: om.fetch });
  await withServer(app, async (api) => {
    const first = await api.get(`/spots/${SPOT}/conditions`);
    assert.equal(first.status, 200);
    assert.equal(first.body.stale, false);
    assert.equal(first.body.localTime, '2026-12-04T10:00');
    assert.equal(first.body.current.time, '2026-12-04T10:00');
    assert.equal(first.body.current.windSpeed, 9);
    assert.equal(first.body.rainLast24h, 9); // 6 h × 1.5 mm, all within the last 24 h
    assert.ok(first.body.hourly.every((h) => h.time >= '2026-12-04'), 'no past day in the response');
    assert.ok(first.body.tides.upcoming.length >= 4);
    assert.ok(first.body.tides.upcoming.every((t) => t.time >= '2026-12-04T10:00'));
    assert.ok(['haute', 'basse'].includes(first.body.tides.upcoming[0].type));
    assert.ok(om.calls.some((u) => u.includes('timezone=auto')));
    assert.equal(om.calls.length, 2); // marine + weather

    await api.get(`/spots/${SPOT}/conditions`);
    assert.equal(om.calls.length, 2, 'second request served from cache');
  });
});

test('conditions: the browser may reuse the response until the next local hour or the cache expiry', async () => {
  const { app, clock } = makeApp({ ttlMs: 3_600_000 });
  await withServer(app, async (api) => {
    // 09:30 UTC = 10:30 in Biarritz: the current hour changes in 30 min, before the 1 h cache expires.
    const first = await api.get(`/spots/${SPOT}/conditions`);
    assert.equal(first.headers.get('cache-control'), 'private, max-age=1800');
    // 50 min later (11:20 local): the server cache expires in 10 min, before the next hour.
    clock.now = new Date(clock.now.getTime() + 50 * 60_000);
    const later = await api.get(`/spots/${SPOT}/conditions`);
    assert.equal(later.headers.get('cache-control'), 'private, max-age=600');
  });
});

test('conditions: expired cache is refreshed; stale data served when Open-Meteo is down', async () => {
  const om = fakeOpenMeteo();
  let down = false;
  const fetch = (...args) => (down ? Promise.reject(new TypeError('fetch failed')) : om.fetch(...args));
  const { app, clock } = makeApp({ fetch, ttlMs: 3_600_000 });
  await withServer(app, async (api) => {
    const fresh = await api.get(`/spots/${SPOT}/conditions`);
    clock.now = new Date(clock.now.getTime() + 2 * 3_600_000);
    await api.get(`/spots/${SPOT}/conditions`);
    assert.equal(om.calls.length, 4, 'refreshed after the TTL');

    clock.now = new Date(clock.now.getTime() + 2 * 3_600_000);
    down = true;
    const stale = await api.get(`/spots/${SPOT}/conditions`);
    assert.equal(stale.status, 200);
    assert.equal(stale.body.stale, true);
    assert.notEqual(stale.body.fetchedAt, fresh.body.fetchedAt);
    assert.equal(stale.headers.get('cache-control'), 'no-cache', 'stale data: retry as soon as possible');
  });
});

test('conditions: 503 when Open-Meteo is down and nothing is cached', async () => {
  const { app } = makeApp({ fetch: fakeOpenMeteo({ fail: true }).fetch });
  await withServer(app, async (api) => {
    const res = await api.get(`/spots/${SPOT}/conditions`);
    assert.equal(res.status, 503);
    assert.match(res.body.message, /Conditions indisponibles/);
  });
});

test('sessions: full Surfrider form is stored with conditions at the start hour', async () => {
  const { app } = makeApp();
  await withServer(app, async (api) => {
    const res = await api.post('/sessions', validSession());
    assert.equal(res.status, 201);
    const s = res.body.session;
    assert.equal(s.spot.commune, 'Biarritz'); // "Ville"
    assert.equal(s.durationMinutes, 90);
    assert.equal(s.duration, '01:30');
    assert.equal(s.durationSource, 'hours');
    assert.deepEqual(s.attendance, { swimmers: 2, nauticalUsers: 15, boatsFishing: 1, boatsLeisure: null, boatsSailing: null });
    assert.deepEqual(s.products, ['creme_solaire', 'autre']);
    assert.equal(s.productsOther, 'wax');
    assert.deepEqual(s.pollution, ['dechets_plastiques', 'mousse']);
    assert.equal(s.healthReported, false);
    assert.equal('symptoms' in s, false);
    assert.equal(s.conditions.waterTemperature, 14.2);
    assert.equal(s.conditions.windSpeed, 9);

    const mine = await api.get('/sessions?waterman=demo.jury');
    assert.equal(mine.body.sessions.length, 1);
  });
});

test('sessions: timer and declared durations', async () => {
  const { app } = makeApp();
  await withServer(app, async (api) => {
    const timer = await api.post('/sessions', validSession({ timer: true }));
    assert.equal(timer.body.session.durationSource, 'timer');
    const declared = await api.post('/sessions', validSession({ endTime: undefined, declaredDuration: '1:05' }));
    assert.equal(declared.status, 201);
    assert.equal(declared.body.session.durationMinutes, 65);
    assert.equal(declared.body.session.durationSource, 'declared');
    assert.equal(declared.body.session.declaredDuration, '01:05', 'stored in the form format hh:mm');

    // Times typed without the leading zero are stored as hh:mm, so they sort correctly.
    const early = await api.post('/sessions', validSession({ startTime: '7:05', endTime: '8:15', clientId: 'early' }));
    assert.equal(early.body.session.startTime, '07:05');
    assert.equal(early.body.session.endTime, '08:15');
  });
});

test('sessions: invalid input is rejected with every problem listed', async () => {
  const { app } = makeApp();
  await withServer(app, async (api) => {
    const bad = await api.post('/sessions', { spotId: 'nope', date: '2026-12-06', startTime: '25:00', products: ['savon'] });
    assert.equal(bad.status, 400);
    for (const part of ['pseudo', 'spot existant', 'futur', 'heure de début', 'Produits']) assert.match(bad.body.message, new RegExp(part));

    const incoherent = await api.post('/sessions', validSession({ declaredDuration: '04:30' }));
    assert.equal(incoherent.status, 400);
    assert.match(incoherent.body.message, /cohérente/);

    assert.equal((await api.post('/sessions', validSession({ endTime: '07:00' }))).status, 400);
    assert.equal((await api.post('/sessions', validSession({ endTime: undefined }))).status, 400);
    assert.equal((await api.post('/sessions', validSession({ attendance: { swimmers: -3 } }))).status, 400);
    assert.match((await api.post('/sessions', validSession({ date: '2026-02-29' }))).body.message, /date valide/);
    assert.match((await api.post('/sessions', validSession({ date: '1999-12-31' }))).body.message, /à partir de 2000/);
    const tooLong = await api.post('/sessions', validSession({ startTime: '22:30', endTime: undefined, declaredDuration: '02:00' }));
    assert.match(tooLong.body.message, /avant minuit/);
    assert.equal((await api.post('/sessions', validSession({ endTime: undefined, declaredDuration: '30:00' }))).status, 400);
    // Local date one day ahead of UTC (e.g. after midnight in Paris or overseas) is accepted.
    assert.equal((await api.post('/sessions', validSession({ date: '2026-12-05' }))).status, 201);
  });
});

test('sessions: re-sending the same clientId does not create a duplicate', async () => {
  const { app } = makeApp();
  await withServer(app, async (api) => {
    const body = validSession({ clientId: 'device-1-0001' });
    const [a, b] = await Promise.all([api.post('/sessions', body), api.post('/sessions', body)]);
    assert.deepEqual([a.status, b.status].sort(), [200, 201]);
    assert.equal(a.body.session.id, b.body.session.id);
    assert.equal((await api.get('/sessions')).body.sessions.length, 1);
  });
});

test('sessions: symptoms need consent and are added later by the author', async () => {
  const { app } = makeApp();
  await withServer(app, async (api) => {
    const noConsent = await api.post('/sessions', validSession({ symptoms: ['otite'] }));
    assert.equal(noConsent.status, 400);

    const { body } = await api.post('/sessions', validSession());
    const id = body.session.id;
    assert.equal((await api.patch(`/sessions/${id}/health`, { waterman: 'autre', symptoms: ['otite'], healthConsent: true })).status, 400);
    assert.equal((await api.patch(`/sessions/${id}/health`, { waterman: 'demo.jury', symptoms: ['otite'] })).status, 400);

    const ok = await api.patch(`/sessions/${id}/health`, { waterman: 'demo.jury', symptoms: ['otite', 'irritation_cutanee'], healthConsent: true });
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.body.session.symptoms, ['otite', 'irritation_cutanee']);
    assert.ok(ok.body.session.symptomsAt);

    const publicView = (await api.get(`/sessions/${id}`)).body.session;
    assert.equal(publicView.healthReported, true);
    assert.equal('symptoms' in publicView, false, 'health data never exposed by read routes');
    assert.equal('symptoms' in (await api.get('/sessions')).body.sessions[0], false);

    const none = await api.patch(`/sessions/${id}/health`, { waterman: 'demo.jury', symptoms: [], healthConsent: true });
    assert.deepEqual(none.body.session.symptoms, [], '"no symptom" is an answer too');
  });
});
