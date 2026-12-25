import { useApiClient } from '@nocobase/app-client';
import { useCallback, useEffect, useState } from 'react';

/**
 * The server figure every personal page reads from `/api/me/...`. One that cannot be read is `null`, never a zero.
 */

/** One server figure of `/api/me/...`: `undefined` while loading, `null` when it could not be read. */
export function useFigure<T>(
  path: string,
  options: {
    readonly query?: Record<string, string>;
    readonly skip?: boolean;
  } = {},
): { readonly data: T | null | undefined; readonly reload: () => void } {
  const api = useApiClient();
  const [data, setData] = useState<T | null | undefined>(undefined);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((value) => value + 1), []);
  const queryKey = JSON.stringify(options.query ?? {});
  const skip = options.skip === true;
  useEffect(() => {
    if (skip) return undefined;
    let active = true;
    api
      .request<{ data: T }>({
        path,
        query: JSON.parse(queryKey) as Record<string, string>,
      })
      .then(
        (reply) => {
          if (active) setData(reply.data);
        },
        () => {
          if (active) setData(null);
        },
      );
    return () => {
      active = false;
    };
  }, [api, path, queryKey, tick, skip]);
  return { data: skip ? null : data, reload };
}
