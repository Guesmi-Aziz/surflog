import { fileURLToPath } from 'node:url';

const env = process.env;

export const config = {
  port: Number(env.PORT ?? 3000),
  dbPath: env.DB_PATH ?? fileURLToPath(new URL('../data/surflog.db', import.meta.url)),
  corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:5173,http://localhost:4173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  /** How long live conditions are reused before calling Open-Meteo again. */
  conditionsTtlMs: Number(env.CONDITIONS_TTL_MIN ?? 60) * 60_000,
};
