import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Runs an async loader; `reload` keeps the previous data visible while
 * refreshing. Only the latest call may update the state: an older, slower
 * answer (e.g. the previous anomaly after a quick navigation) is ignored.
 */
export function useAsync(loader, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const lastCall = useRef(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(loader, deps);
  const reload = useCallback(async () => {
    const call = ++lastCall.current;
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await run();
      if (call === lastCall.current) setState({ data, error: null, loading: false });
      return data;
    } catch (error) {
      if (call === lastCall.current) setState((s) => ({ ...s, error, loading: false }));
      return null;
    }
  }, [run]);
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}
