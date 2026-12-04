/**
 * Form lists (activities, products, pollution…) come from GET /api/reference.
 * Kept on the phone so the form still works offline.
 */
import { useEffect } from 'react';
import { api } from './api.js';
import { useStored } from './storage.js';

let request = null;

export function useReference() {
  const [reference, setReference] = useStored('reference', null);
  useEffect(() => {
    if (!request) request = api.reference().then(setReference).catch(() => { request = null; });
  }, [setReference]);
  return reference;
}

export const labelOf = (list, code) => list?.find((x) => x.code === code)?.label ?? code;
