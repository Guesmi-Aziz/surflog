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

export function createSpotService(db, source) {
  const byId = db.prepare('SELECT * FROM spots WHERE id = ?');
  const all = db.prepare('SELECT * FROM spots');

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
        rows = all.all()
          .map((r) => ({ ...r, distance: distanceKm(lat, lon, r.latitude, r.longitude) }))
          .sort((a, b) => a.distance - b.distance);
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
        spots: rows.slice(0, max).map((r) => ({
          ...toSpot(r),
          ...(r.distance !== undefined && { distanceKm: Math.round(r.distance * 10) / 10 }),
        })),
        source: { name: source.source, publisher: source.publisher, license: source.license, url: source.url, note: source.note },
      };
    },
  };
}
