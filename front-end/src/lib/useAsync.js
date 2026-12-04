import { useCallback, useEffect, useState } from 'react';

/** Runs an async loader; `reload` keeps the previous data visible while refreshing. */
export function useAsync(loader, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(loader, deps);
  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await run();
      setState({ data, error: null, loading: false });
      return data;
    } catch (error) {
      setState((s) => ({ ...s, error, loading: false }));
      return null;
    }
  }, [run]);
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}
