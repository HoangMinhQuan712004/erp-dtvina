import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

/**
 * The budget a cancelled budget was revised as (`revisionOf` of another budget names it): its id, or `undefined` when there is none
 * or the budget is not cancelled. One read, for a cancelled budget only.
 */
export function useRevisionOf(
  id: string | undefined,
  cancelled: boolean,
): string | undefined {
  const api = useApiClient();
  const [found, setFound] = useState<string>();
  useEffect(() => {
    let live = true;
    if (!id || !cancelled) return undefined;
    void api
      .request<{ data: { items: { id: string }[] } }>({
        path: 'documents/budget/records',
        query: {
          filter: JSON.stringify([{ field: 'revisionOf', op: 'eq', value: id }]),
          includeCancelled: 'true',
          limit: '1',
          count: 'false',
        },
      })
      .then(({ data }) => live && setFound(data.items[0]?.id))
      .catch(() => live && setFound(undefined));
    return () => {
      live = false;
    };
  }, [api, id, cancelled]);
  return id && cancelled ? found : undefined;
}
