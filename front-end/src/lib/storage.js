/**
 * Everything the app keeps on the phone (localStorage), so a session survives
 * a locked screen, a reload or a dead network on the beach.
 */
import { useCallback, useSyncExternalStore } from 'react';

const PREFIX = 'surflog.';
const listeners = new Set();

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

const cache = new Map();
function snapshot(key, fallback) {
  if (!cache.has(key)) cache.set(key, read(key, fallback));
  return cache.get(key);
}

export function save(key, value) {
  cache.set(key, value);
  try {
    if (value === null || value === undefined) localStorage.removeItem(PREFIX + key);
    else localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage full or blocked (some private modes): the app keeps working for
    // this visit with the in-memory copy instead of crashing.
  }
  listeners.forEach((l) => l());
}

export const load = (key, fallback = null) => snapshot(key, fallback);

function subscribe(listener) {
  listeners.add(listener);
  const onStorage = (e) => {
    if (e.key?.startsWith(PREFIX)) {
      cache.delete(e.key.slice(PREFIX.length));
      listener();
    }
  };
  window.addEventListener('storage', onStorage); // another tab
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** React state backed by localStorage. */
export function useStored(key, fallback = null) {
  const value = useSyncExternalStore(subscribe, () => snapshot(key, fallback));
  const set = useCallback((next) => save(key, typeof next === 'function' ? next(snapshot(key, fallback)) : next), [key, fallback]);
  return [value, set];
}
