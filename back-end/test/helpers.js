import { openDatabase } from '../src/db/connection.js';
import { createApp } from '../src/app.js';

export const SPOT = '64122-cote-des-basques';
/** 4 Dec 2026, 10:30 in Biarritz (UTC+1). */
export const NOW = new Date('2026-12-04T09:30:00Z');

/** Fake Open-Meteo: 4 days of hourly data from 3 Dec (past_days=1), semi-diurnal tide. */
export function fakeOpenMeteo({ fail = false } = {}) {
  const calls = [];
  const time = Array.from({ length: 96 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 11, 3, i));
    return d.toISOString().slice(0, 13) + ':00';
  });
  const series = (f) => time.map((_, i) => f(i));
  const base = { latitude: 43.458, longitude: -1.625, timezone: 'Europe/Paris', utc_offset_seconds: 3600 };
  const fetch = async (url) => {
    calls.push(url);
    if (fail) throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } });
    const hourly = url.includes('marine')
      ? {
          time,
          wave_height: series((i) => 1 + (i % 24) / 100),
          wave_direction: series(() => 290),
          wave_period: series(() => 11),
          swell_wave_height: series(() => 0.9),
          swell_wave_direction: series(() => 295),
          swell_wave_period: series(() => 12),
          sea_surface_temperature: series(() => 14.2),
          sea_level_height_msl: series((i) => Math.round(Math.cos((2 * Math.PI * i) / 12.4) * 150) / 100),
        }
      : {
          time,
          temperature_2m: series(() => 12),
          wind_speed_10m: series(() => 9),
          wind_direction_10m: series(() => 120),
          wind_gusts_10m: series(() => 20),
          precipitation: series((i) => (i >= 20 && i < 26 ? 1.5 : 0)),
          weather_code: series(() => 3),
        };
    return { ok: true, status: 200, json: async () => ({ ...base, hourly }) };
  };
  return { fetch, calls };
}

/** App on an in-memory database with a controllable clock. */
export function makeApp({ fetch = fakeOpenMeteo().fetch, ttlMs, demo = false } = {}) {
  const clock = { now: NOW };
  const db = openDatabase(':memory:');
  const { app } = createApp({ db, fetch, now: () => clock.now, conditionsTtlMs: ttlMs, demo });
  // The committed offline snapshot must not hide the fake API in tests.
  db.exec('DELETE FROM conditions_cache');
  return { app, db, clock };
}

/** Minimal HTTP client on an ephemeral port. */
export async function withServer(app, fn) {
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (method, path, body) => {
    const res = await globalThis.fetch(base + path, {
      method,
      headers: body ? { 'content-type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, headers: res.headers, body: await res.json() };
  };
  try {
    return await fn({ get: (p) => call('GET', p), post: (p, b) => call('POST', p, b), patch: (p, b) => call('PATCH', p, b) });
  } finally {
    await new Promise((r) => server.close(r));
  }
}
