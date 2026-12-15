import { useEffect, useMemo, useState } from 'react';

/** Request identity hides old results immediately; aborted requests cannot overwrite a new filter or ID. */
export function useApiResource<T>(key: string, load: (signal: AbortSignal) => Promise<T>) {
  const [revision, setRevision] = useState(0);
  const request = useMemo(() => ({ key, revision, load }), [key, revision, load]);
  const [result, setResult] = useState<{ request?: typeof request; data?: T; error: unknown }>({ error: null });
  useEffect(() => {
    const controller = new AbortController();
    request.load(controller.signal).then(data => {
      if (!controller.signal.aborted) setResult({ request, data, error: null });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setResult({ request, error });
    });
    return () => controller.abort();
  }, [request]);
  const current = result.request === request;
  const refreshing = !current && result.request?.key === key && result.request.revision !== revision;
  return { data: current ? result.data : undefined, error: current ? result.error : null,
    loading: !current, refreshing, reload: () => setRevision(value => value + 1) };
}
