/** Thin client for the SurfLog API. Errors carry the server's French message. */
const BASE = import.meta.env.VITE_API_URL ?? '/api';

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/** True when the request never reached the server (offline, server down). */
export const isNetworkError = (error) => !(error instanceof ApiError) || error.status >= 500;

async function request(method, path, body) {
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new TypeError('Pas de connexion au serveur.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.message ?? `Erreur ${res.status}`, res.status);
  return data;
}

export const api = {
  reference: () => request('GET', '/reference'),
  nearSpots: (lat, lon, limit = 6) => request('GET', `/spots?near=${lat},${lon}&limit=${limit}`),
  searchSpots: (q, limit = 8) => request('GET', `/spots?q=${encodeURIComponent(q)}&limit=${limit}`),
  conditions: (spotId) => request('GET', `/spots/${encodeURIComponent(spotId)}/conditions`),
  myStats: (waterman) => request('GET', `/surfers/${encodeURIComponent(waterman)}/stats`),
  mySessions: (waterman) => request('GET', `/sessions?waterman=${encodeURIComponent(waterman)}&limit=100`),
  createSession: (body) => request('POST', '/sessions', body),
  reportHealth: (id, body) => request('PATCH', `/sessions/${encodeURIComponent(id)}/health`, body),

  // Surfrider space and Data Detective
  result: (id) => request('GET', `/data-detective/results/${encodeURIComponent(id)}`),
  sources: (id) => request('GET', `/data-detective/results/${encodeURIComponent(id)}/sources`),
  anomalies: (id) => request('GET', `/data-detective/results/${encodeURIComponent(id)}/anomalies`),
  history: (id) => request('GET', `/data-detective/results/${encodeURIComponent(id)}/history`),
  anomaly: (id) => request('GET', `/data-detective/anomalies/${encodeURIComponent(id)}`),
  simulate: (id, resultId) => request('POST', `/data-detective/anomalies/${encodeURIComponent(id)}/simulate`, { resultId }),
  decide: (id, body) => request('POST', `/data-detective/anomalies/${encodeURIComponent(id)}/decision`, body),
  insights: (id) => request('GET', `/surfrider/results/${encodeURIComponent(id)}/insights`),
  exportUrl: (id, format) => `${BASE}/surfrider/results/${encodeURIComponent(id)}/export?format=${format}`,
};
