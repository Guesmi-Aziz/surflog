/**
 * Sessions are sent right away; when the network is missing they wait in an
 * outbox on the phone and are re-sent automatically. Each one carries a
 * clientId, so the server never stores the same session twice.
 */
import { api, ApiError, isNetworkError } from './api.js';
import { load, save, useStored } from './storage.js';

const KEY = 'outbox';
let flushing = null;

/**
 * Random id for idempotent sending. crypto.randomUUID only exists on HTTPS or
 * localhost; a phone testing the app over the local network (http://192.168…)
 * uses getRandomValues, available everywhere.
 */
export function newClientId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // variant
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const update = (fn) => save(KEY, fn(load(KEY, [])));

/**
 * Sends a session. Resolves { status: 'sent', session } or { status: 'queued' }.
 * Rejects with ApiError when the server refuses the content (shown in the form).
 */
export async function submitSession(body, spot) {
  try {
    const { session } = await api.createSession(body);
    return { status: 'sent', session };
  } catch (error) {
    if (!isNetworkError(error)) throw error;
    update((list) => [...list.filter((x) => x.body.clientId !== body.clientId), { body, spot, queuedAt: new Date().toISOString() }]);
    return { status: 'queued' };
  }
}

/** Re-sends waiting sessions. Refused ones stay, with the server's message. */
export function flushOutbox() {
  if (flushing) return flushing;
  flushing = (async () => {
    for (const item of load(KEY, [])) {
      try {
        await api.createSession(item.body);
        update((list) => list.filter((x) => x.body.clientId !== item.body.clientId));
      } catch (error) {
        if (isNetworkError(error)) break; // still offline: try again later
        const message = error instanceof ApiError ? error.message : String(error);
        update((list) => list.map((x) => (x.body.clientId === item.body.clientId ? { ...x, error: message } : x)));
      }
    }
  })().finally(() => { flushing = null; });
  return flushing;
}

export const discardQueued = (clientId) => update((list) => list.filter((x) => x.body.clientId !== clientId));

export const useOutbox = () => useStored(KEY, [])[0];

/** Flushes at startup and whenever the phone gets its connection back. */
export function startOutboxSync() {
  flushOutbox();
  window.addEventListener('online', flushOutbox);
}
