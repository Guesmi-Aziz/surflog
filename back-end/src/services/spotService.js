import { distanceKm, normalize, QUALITY_LABELS } from '../domain/spots.js';
import { badRequest, notFound } from '../errors.js';

const MAX_LIMIT = 100;

export const toSpot = (r) => ({
  id: r.id,
  label: r.label,
  officialName: r.name,
  commune: r.commune,
  departmentCode: r.department_code,
  department: r.department,
  latitude: r.latitude,
  longitude: r.longitude,
  officialQuality: r.official_quality,
  officialQualityLabel: QUALITY_LABELS[r.official_quality] ?? r.official_quality,
  dataStatus: r.data_status,
});

function parseLimit(value, fallback) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw badRequest('Paramètre limit : entier positif attendu.');
  return Math.min(n, MAX_LIMIT);
}

/**
 * Indices of the `k` smallest values, in ascending order; ties keep the
 * original order (same result as a stable sort, without sorting everything).
 */
function smallest(values, k) {
  const top = [];
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i];
    if (top.length === k && v >= values[top[k - 1]]) continue;
    let j = top.length === k ? k - 1 : top.length;
    while (j > 0 && values[top[j - 1]] > v) {
      top[j] = top[j - 1];
      j -= 1;
    }
    top[j] = i;
  }
  return top;
}

export function createSpotService(db, source) {
  const byId = db.prepare('SELECT * FROM spots WHERE id = ?');
  // Spots only change when the official dataset is re-imported, at startup
  // (seedDatabase runs before this service is created): their coordinates are
  // read once, not on every "spots near me" request.
  const index = db.prepare('SELECT id, latitude, longitude FROM spots').all();
  const distances = new Float64Array(index.length);
  const sourceInfo = { name: source.source, publisher: source.publisher, license: source.license, url: source.url, note: source.note };

  return {
    get(id) {
      const row = byId.get(id);
      if (!row) throw notFound(`Spot inconnu : ${id}`);
      return toSpot(row);
    },

    /**
     * ?near=lat,lon → nearest spots with distanceKm (geolocation, no external API).
     * ?q=texte      → accent-insensitive search on name, commune, department.
     * ?department=64 → spots of a department.
     * Never returns the whole national list at once.
     */
    search({ near, q, department, limit } = {}) {
      const max = parseLimit(limit, near ? 10 : 30);
      let rows;
      if (near) {
        const [lat, lon] = String(near).split(',').map(Number);
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
          throw badRequest('Paramètre near attendu au format latitude,longitude.');
        }
        for (let i = 0; i < index.length; i += 1) distances[i] = distanceKm(lat, lon, index[i].latitude, index[i].longitude);
        const nearest = smallest(distances, max).map((i) => ({ ...byId.get(index[i].id), distance: distances[i] }));
        return {
          total: index.length,
          spots: nearest.map((r) => ({ ...toSpot(r), distanceKm: Math.round(r.distance * 10) / 10 })),
          source: sourceInfo,
        };
      } else {
        const where = [];
        const params = [];
        if (department) { where.push('department_code = ?'); params.push(String(department)); }
        if (q) {
          for (const word of normalize(q).split(/\s+/).filter(Boolean)) {
            where.push("search_text LIKE ? ESCAPE '\\'");
            params.push(`%${word.replace(/[\\%_]/g, '\\$&')}%`);
          }
        }
        if (!where.length) throw badRequest('Indiquez near, q ou department pour rechercher un spot.');
        rows = db.prepare(`SELECT * FROM spots WHERE ${where.join(' AND ')} ORDER BY department_code, commune, label`).all(...params);
      }
      return {
        total: rows.length,
        spots: rows.slice(0, max).map(toSpot),
        source: sourceInfo,
      };
    },
  };
}
