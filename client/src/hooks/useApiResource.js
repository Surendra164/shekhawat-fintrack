import { useCallback, useEffect, useMemo, useState } from 'react';

export function useApiResource(loader, params = {}, enabled = true) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [isLoading, setIsLoading] = useState(Boolean(enabled));
  const [revision, setRevision] = useState(0);
  const serializedParams = useMemo(() => JSON.stringify(params), [params]);

  const refetch = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    if (!enabled) {
      setIsLoading(false);
      return undefined;
    }
    let active = true;
    setIsLoading(true);
    setError(null);
    loader(JSON.parse(serializedParams))
      .then((result) => { if (active) setData(result); })
      .catch((requestError) => { if (active) setError(requestError.apiError || { message: requestError.message }); })
      .finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, [loader, serializedParams, enabled, revision]);

  return { data, error, isLoading, refetch };
}
