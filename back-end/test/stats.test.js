import { test } from 'node:test';
import assert from 'node:assert/strict';
import { surferStats, weekStart } from '../src/domain/stats.js';
import { makeApp, withServer } from './helpers.js';

const spot = { id: 'X', label: 'Spot', commune: 'Ville' };
const s = (id, date, minutes, extra = {}) => ({ id, date, durationMinutes: minutes, spot, conditions: {}, ...extra });

test('weeks start on Monday', () => {
  assert.equal(weekStart('2026-12-04'), '2026-11-30'); // Friday
  assert.equal(weekStart('2026-11-30'), '2026-11-30'); // Monday
  assert.equal(weekStart('2026-01-01'), '2025-12-29'); // across years
});

test('streak: an empty current week does not break it; a gap does', () => {
  const sessions = [s('a', '2026-11-02', 60), s('b', '2026-11-16', 60), s('c', '2026-11-24', 60)];
  const st = surferStats(sessions, '2026-12-04');
  assert.deepEqual(st.streak, { weeks: 2, best: 2, activeThisWeek: false });
  assert.equal(st.weeks.length, 12);
  assert.equal(st.weeks.at(-1).start, '2026-11-30');
  assert.equal(surferStats([...sessions, s('d', '2026-12-01', 30)], '2026-12-04').streak.weeks, 3);
});

test('checks: accepted corrections apply, open ones never set a record', () => {
  const sessions = [s('a', '2026-11-02', 60), s('b', '2026-11-02', 55), s('c', '2026-11-03', 500, { conditions: { waveHeight: 3 } })];
  const open = surferStats(sessions, '2026-11-10', { c: { status: 'PENDING', kind: 'adjusted', minutes: 60 } });
  assert.equal(open.totals.minutes, 615, 'still counted while being checked');
  assert.equal(open.records.longest.sessionId, 'a');
  assert.equal(open.records.biggestWaves, null);
  assert.equal(open.corrections.length, 1);

  const done = surferStats(sessions, '2026-11-10', {
    b: { status: 'ACCEPTED', kind: 'excluded', minutes: 0 },
    c: { status: 'ACCEPTED', kind: 'adjusted', minutes: 60 },
  });
  assert.equal(done.totals.sessions, 2);
  assert.equal(done.totals.minutes, 120);
  assert.equal(done.records.biggestWaves.value, 3, 'a corrected session is trusted again');
});

test('GET /surfers/:waterman/stats follows Data Detective decisions', async () => {
  await withServer(makeApp({ demo: true }).app, async (api) => {
    const lea = (await api.get('/surfers/lea.b/stats')).body;
    assert.equal(lea.today, '2026-12-04');
    assert.equal(lea.totals.sessions, 9);
    assert.notEqual(lea.records.longest.sessionId, 'SES-043', 'forgotten timer is not a record');
    assert.equal(lea.corrections[0].status, 'PENDING');
    assert.equal(lea.contribution.offSeason, 9);

    const before = (await api.get('/surfers/inaki.z/stats')).body.totals;
    await api.post('/data-detective/anomalies/ANOM-001/decision', { decision: 'ACCEPT', reason: 'Doublon' });
    const after = (await api.get('/surfers/inaki.z/stats')).body.totals;
    assert.equal(after.sessions, before.sessions - 1);
    assert.equal(after.minutes, before.minutes - 80);

    const nobody = (await api.get('/surfers/personne/stats')).body;
    assert.equal(nobody.totals.sessions, 0);
    assert.equal(nobody.records.longest, null);
  });
});
