/**
 * Live sea and weather conditions per spot (Open-Meteo Marine + Forecast, CC BY 4.0,
 * no API key). Responses are cached in SQLite for `ttlMs`: every surfer checking
 * the same spot within the hour costs a single external call. When Open-Meteo
 * cannot be reached, the last saved response is served with `stale: true`.
 */
import { parseHHMM } from '../domain/time.js';
import { unavailable } from '../errors.js';

const MARINE_URL = 'https://marine-api.open-meteo.com/v1/marine';
const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast';
const MARINE_VARS = ['wave_height', 'wave_direction', 'wave_period', 'swell_wave_height', 'swell_wave_direction',
  'swell_wave_period', 'sea_surface_temperature', 'sea_level_height_msl'];
const WEATHER_VARS = ['temperature_2m', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'precipitation', 'weather_code'];
const TIMEOUT_MS = 8000;
// past_days=1: a session logged the day after still gets its conditions.
const WINDOW = 'past_days=1&forecast_days=3&timezone=auto';

export const SOURCE = {
  name: 'Open-Meteo (Marine Weather API + Weather Forecast API)',
  license: 'CC BY 4.0',
  url: 'https://open-meteo.com/',
};

const UNITS = {
  waveHeight: 'm', waveDirection: '°', wavePeriod: 's', swellHeight: 'm', swellDirection: '°', swellPeriod: 's',
  waterTemperature: '°C', seaLevel: 'm', airTemperature: '°C', windSpeed: 'km/h', windDirection: '°',
  windGusts: 'km/h', precipitation: 'mm',
};

/** Merges the two Open-Meteo responses into one hourly series (keyed by local time). */
export function normalizeResponses(marine, weather) {
  const w = weather.hourly;
  const weatherAt = new Map(w.time.map((t, i) => [t, i]));
  const m = marine.hourly;
  const hourly = m.time.map((time, i) => {
    const j = weatherAt.get(time);
    const at = (arr) => (j === undefined ? null : arr[j] ?? null);
    return {
      time,
      waveHeight: m.wave_height[i],
      waveDirection: m.wave_direction[i],
      wavePeriod: m.wave_period[i],
      swellHeight: m.swell_wave_height[i],
      swellDirection: m.swell_wave_direction[i],
      swellPeriod: m.swell_wave_period[i],
      waterTemperature: m.sea_surface_temperature[i],
      seaLevel: m.sea_level_height_msl[i],
      airTemperature: at(w.temperature_2m),
      windSpeed: at(w.wind_speed_10m),
      windDirection: at(w.wind_direction_10m),
      windGusts: at(w.wind_gusts_10m),
      precipitation: at(w.precipitation),
      weatherCode: at(w.weather_code),
    };
  });
  return {
    timezone: marine.timezone,
    utcOffsetSeconds: marine.utc_offset_seconds,
    // The marine model uses its nearest offshore grid cell, a few km from the beach.
    marineGridPoint: { latitude: marine.latitude, longitude: marine.longitude },
    units: UNITS,
    hourly,
  };
}

/** Local "YYYY-MM-DDTHH:00" at the spot for a given instant. */
export function localHour(now, utcOffsetSeconds) {
  return new Date(now.getTime() + utcOffsetSeconds * 1000).toISOString().slice(0, 13) + ':00';
}

/**
 * High and low tides from the hourly sea level (local extrema). Hourly data:
 * times are approximate to within about 30 minutes.
 */
export function tideExtremes(hourly) {
  const out = [];
  for (let i = 1; i < hourly.length - 1; i += 1) {
    const [a, b, c] = [hourly[i - 1].seaLevel, hourly[i].seaLevel, hourly[i + 1].seaLevel];
    if (a == null || b == null || c == null) continue;
    if (b > a && b >= c) out.push({ type: 'haute', time: hourly[i].time, seaLevel: b });
    else if (b < a && b <= c) out.push({ type: 'basse', time: hourly[i].time, seaLevel: b });
  }
  return out;
}

export function createConditionsService(db, { fetch = globalThis.fetch, now = () => new Date(), ttlMs = 3_600_000 } = {}) {
  const read = db.prepare('SELECT fetched_at, payload FROM conditions_cache WHERE spot_id = ?');
  const write = db.prepare(`INSERT INTO conditions_cache (spot_id, fetched_at, payload) VALUES (?, ?, ?)
    ON CONFLICT(spot_id) DO UPDATE SET fetched_at = excluded.fetched_at, payload = excluded.payload`);
  const inFlight = new Map(); // concurrent requests for the same spot share one call

  async function getJson(url) {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
    return res.json();
  }

  async function fetchLive(spot) {
    const coords = `latitude=${spot.latitude}&longitude=${spot.longitude}`;
    const [marine, weather] = await Promise.all([
      getJson(`${MARINE_URL}?${coords}&hourly=${MARINE_VARS.join(',')}&${WINDOW}`),
      getJson(`${WEATHER_URL}?${coords}&hourly=${WEATHER_VARS.join(',')}&${WINDOW}`),
    ]);
    return normalizeResponses(marine, weather);
  }

  /** Returns { payload, fetchedAt, stale } from cache or Open-Meteo. */
  async function load(spot) {
    const cached = read.get(spot.id);
    const age = cached ? now().getTime() - Date.parse(cached.fetched_at) : Infinity;
    if (cached && age < ttlMs) return { payload: JSON.parse(cached.payload), fetchedAt: cached.fetched_at, stale: false };

    if (!inFlight.has(spot.id)) {
      inFlight.set(spot.id, fetchLive(spot).finally(() => inFlight.delete(spot.id)));
    }
    try {
      const payload = await inFlight.get(spot.id);
      const fetchedAt = now().toISOString();
      write.run(spot.id, fetchedAt, JSON.stringify(payload));
      return { payload, fetchedAt, stale: false };
    } catch (error) {
      if (cached) return { payload: JSON.parse(cached.payload), fetchedAt: cached.fetched_at, stale: true };
      throw unavailable(`Conditions indisponibles pour ce spot (Open-Meteo injoignable : ${error.cause?.code ?? error.message}).`);
    }
  }

  /**
   * Seconds during which this exact response stays valid: it only changes when
   * the server cache expires or at the next local hour (current hour, upcoming
   * tides). Never for stale data: the app must retry as soon as possible.
   */
  function validFor(fetchedAt, stale, utcOffsetSeconds) {
    if (stale) return 0;
    const t = now().getTime();
    const untilExpiry = Math.floor((Date.parse(fetchedAt) + ttlMs - t) / 1000);
    const localSeconds = Math.floor(t / 1000) + (utcOffsetSeconds ?? 0);
    const untilNextHour = 3600 - (((localSeconds % 3600) + 3600) % 3600);
    return Math.max(0, Math.min(untilExpiry, untilNextHour));
  }

  /** Conditions for the spot from today (local) onwards, current hour and upcoming tides. */
  async function forSpot(spot) {
    const { payload, fetchedAt, stale } = await load(spot);
    return { body: describe(spot, payload, fetchedAt, stale), maxAge: validFor(fetchedAt, stale, payload.utcOffsetSeconds) };
  }

  function describe(spot, payload, fetchedAt, stale) {
    const hour = localHour(now(), payload.utcOffsetSeconds);
    const today = hour.slice(0, 10);
    const hourly = payload.hourly.filter((h) => h.time >= today);
    const levels = hourly.map((h) => h.seaLevel).filter((v) => v != null);
    // Rain washes run-off and overflows into the sea: the last 24 h matter before going in.
    const lastDay = payload.hourly.filter((h) => h.time <= hour).slice(-24);
    const rain = lastDay.filter((h) => h.precipitation != null);
    return {
      spotId: spot.id,
      fetchedAt,
      stale,
      localTime: hour,
      timezone: payload.timezone,
      current: payload.hourly.find((h) => h.time === hour) ?? null,
      rainLast24h: rain.length ? Math.round(rain.reduce((sum, h) => sum + h.precipitation, 0) * 10) / 10 : null,
      tides: {
        upcoming: tideExtremes(payload.hourly).filter((t) => t.time >= hour).slice(0, 6),
        rangeM: levels.length ? Math.round((Math.max(...levels) - Math.min(...levels)) * 100) / 100 : null,
        note: 'Hauteur d’eau du modèle au large, à l’heure près : indicatif, ne remplace pas un annuaire des marées.',
      },
      hourly,
      units: payload.units,
      marineGridPoint: payload.marineGridPoint,
      source: SOURCE,
    };
  }

  return {
    /** Response body only. */
    forSpot: async (spot) => (await forSpot(spot)).body,
    /** Body plus how long a client may reuse it unchanged (Cache-Control max-age). */
    forSpotWithMaxAge: forSpot,

    /** Conditions at the start hour of a session, or null if not available. Never throws. */
    async atHour(spot, date, startTime) {
      try {
        const { payload } = await load(spot);
        const hour = String(Math.floor(parseHHMM(startTime) / 60)).padStart(2, '0');
        return payload.hourly.find((h) => h.time === `${date}T${hour}:00`) ?? null;
      } catch {
        return null;
      }
    },
  };
}
