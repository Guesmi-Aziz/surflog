import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA_VERSION = 2; // 2: Data Detective (results, anomalies, decisions)

const SCHEMA = `
-- Official coastal bathing sites (data.gouv.fr), loaded from data/sources/spots-cotiers.json.
CREATE TABLE IF NOT EXISTS spots (
  id                TEXT PRIMARY KEY,     -- "<code INSEE>-<slug du nom>"
  name              TEXT NOT NULL,        -- official name (upper case)
  label             TEXT NOT NULL,        -- display name
  commune           TEXT NOT NULL,        -- "Ville" of the Surfrider form
  commune_code      TEXT NOT NULL,
  department_code   TEXT NOT NULL,
  department        TEXT NOT NULL,
  latitude          REAL NOT NULL,
  longitude         REAL NOT NULL,
  official_quality  TEXT,
  data_status       TEXT,
  search_text       TEXT NOT NULL         -- accent-free, lower case: label + commune + department
);
CREATE INDEX IF NOT EXISTS spots_department ON spots(department_code);

-- One water session. Field names follow the Surfrider paper form.
-- Sessions are never rewritten after the fact, except to add symptoms later.
CREATE TABLE IF NOT EXISTS sessions (
  id                 TEXT PRIMARY KEY,
  client_id          TEXT UNIQUE,          -- generated on the device: makes offline re-sync idempotent
  waterman           TEXT NOT NULL,        -- pseudonym
  spot_id            TEXT NOT NULL REFERENCES spots(id),
  activity           TEXT NOT NULL,
  date               TEXT NOT NULL,        -- YYYY-MM-DD (local date at the spot)
  start_time         TEXT NOT NULL,        -- hh:mm
  end_time           TEXT,                 -- hh:mm
  declared_duration  TEXT,                 -- hh:mm, as typed (null when measured by the timer)
  duration_minutes   INTEGER,              -- retained duration
  duration_source    TEXT NOT NULL,        -- 'timer' | 'hours' | 'declared'
  -- Fréquentation du spot (estimations)
  swimmers           INTEGER,
  nautical_users     INTEGER,
  boats_fishing      INTEGER,
  boats_leisure      INTEGER,
  boats_sailing      INTEGER,
  -- Produits utilisés dans la journée, pollution visible (JSON arrays of codes)
  products           TEXT NOT NULL DEFAULT '[]',
  products_other     TEXT,
  waste_level        TEXT,
  pollution          TEXT NOT NULL DEFAULT '[]',
  notes              TEXT,
  -- Health, reported later and only with explicit consent
  symptoms           TEXT,                 -- JSON array, null = not answered yet
  symptoms_at        TEXT,
  health_consent     INTEGER NOT NULL DEFAULT 0,
  -- Conditions at the start hour (Open-Meteo), copied so the session stays self-contained
  wave_height        REAL,
  wave_period        REAL,
  swell_height       REAL,
  water_temperature  REAL,
  air_temperature    REAL,
  wind_speed         REAL,
  sea_level          REAL,
  submitted_at       TEXT NOT NULL,
  origin             TEXT NOT NULL DEFAULT 'app'   -- 'app' | 'demo'
);
CREATE INDEX IF NOT EXISTS sessions_spot_date ON sessions(spot_id, date);
CREATE INDEX IF NOT EXISTS sessions_waterman ON sessions(waterman);

-- A result shown to users that can be verified (Data Detective): the cumulative
-- exposure time at a spot over a period.
CREATE TABLE IF NOT EXISTS results (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  description   TEXT,
  spot_id       TEXT NOT NULL REFERENCES spots(id),
  period_start  TEXT NOT NULL,   -- YYYY-MM-DD, inclusive
  period_end    TEXT NOT NULL,   -- YYYY-MM-DD, inclusive
  unit          TEXT NOT NULL
);

-- Detected anomalies. The correction is an effect applied at calculation time
-- ({ exclude, overrides }); sessions are never modified.
CREATE TABLE IF NOT EXISTS anomalies (
  id                     TEXT PRIMARY KEY,
  result_id              TEXT NOT NULL REFERENCES results(id),
  fingerprint            TEXT NOT NULL UNIQUE,
  type                   TEXT NOT NULL,
  severity               TEXT NOT NULL,
  status                 TEXT NOT NULL DEFAULT 'PENDING',
  description            TEXT NOT NULL,
  validation_rule        TEXT NOT NULL,
  explanation            TEXT,
  affected_records       TEXT NOT NULL,  -- JSON array of session ids
  highlighted_fields     TEXT NOT NULL,  -- JSON array of field names
  original_data          TEXT NOT NULL,  -- JSON object
  correction_action      TEXT NOT NULL,
  correction_description TEXT NOT NULL,
  correction_effect      TEXT NOT NULL,  -- JSON { exclude: [ids], overrides: { id: minutes } }
  detected_at            TEXT NOT NULL
);

-- Append-only log of user decisions (who, when, why, status before and after).
CREATE TABLE IF NOT EXISTS decisions (
  seq              INTEGER PRIMARY KEY AUTOINCREMENT,
  id               TEXT NOT NULL UNIQUE,
  anomaly_id       TEXT NOT NULL REFERENCES anomalies(id),
  result_id        TEXT NOT NULL REFERENCES results(id),
  decision         TEXT NOT NULL,
  previous_status  TEXT NOT NULL,
  new_status       TEXT NOT NULL,
  reason           TEXT NOT NULL,
  user             TEXT NOT NULL,
  created_at       TEXT NOT NULL
);

-- Last Open-Meteo response per spot. Fresh entries avoid repeated calls; stale
-- entries are still served (flagged) when the API cannot be reached.
CREATE TABLE IF NOT EXISTS conditions_cache (
  spot_id     TEXT PRIMARY KEY REFERENCES spots(id),
  fetched_at  TEXT NOT NULL,
  payload     TEXT NOT NULL
);
`;

export function openDatabase(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  // During the night the schema moves fast: an older database is rebuilt, not migrated.
  if (db.prepare('PRAGMA user_version').get().user_version !== SCHEMA_VERSION) {
    db.exec(`PRAGMA foreign_keys = OFF;
      DROP TABLE IF EXISTS decisions; DROP TABLE IF EXISTS anomalies; DROP TABLE IF EXISTS results;
      DROP TABLE IF EXISTS conditions_cache; DROP TABLE IF EXISTS sessions; DROP TABLE IF EXISTS spots;
      PRAGMA foreign_keys = ON;`);
    db.exec(SCHEMA);
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  }
  return db;
}

/** Runs `fn` inside a transaction (node:sqlite has no helper for it). */
export function transaction(db, fn) {
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
