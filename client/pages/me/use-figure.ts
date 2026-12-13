import { useApiClient } from '@nocobase/app-client';
import { useCallback, useEffect, useState } from 'react';

/**
 * Hooks every personal page shares: the server figure of `/api/me/...` and the "Để sau" of a suggestion. A figure that
 * cannot be read is `null`, never a zero, so the page shows no suggestion for it.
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

const LATER_DAYS = 7;
const laterKey = (id: string) => `erp2.me.later.${id}`;

/** "Để sau": hides one suggestion in this browser for a week. */
export function useLater(id: string): readonly [boolean, () => void] {
  const [hidden, setHidden] = useState(() => {
    try {
      const at = Number(window.localStorage.getItem(laterKey(id)));
      return at > 0 && Date.now() - at < LATER_DAYS * 86_400_000;
    } catch {
      return false;
    }
  });
  const later = useCallback(() => {
    try {
      window.localStorage.setItem(laterKey(id), String(Date.now()));
    } catch {
      // A browser that keeps nothing simply shows it again next time.
    }
    setHidden(true);
  }, [id]);
  return [hidden, later];
}
