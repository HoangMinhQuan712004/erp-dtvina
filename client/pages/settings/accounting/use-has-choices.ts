import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

import type { CatalogOption } from '#components/catalog-picker';

import type { AccountFilter } from './form.js';

/** The query of an account picker's filter, as `accounting/options/account` takes it. */
export function filterQuery(
  filter: AccountFilter | undefined,
): Record<string, string> {
  return {
    ...(filter?.accountType
      ? { accountType: filter.accountType.join(',') }
      : {}),
    ...(filter?.rootType ? { rootType: filter.rootType.join(',') } : {}),
  };
}

/**
 * Whether the catalog has anything the field could take (docs/design/accounting-ui.md, "Ô trống có lý do"): one request
 * for an empty field, none while `enabled` is false. `undefined` until the answer is in, and when it fails (then no
 * reason is shown, since none is known).
 */
export function useHasChoices(
  source: string,
  filter: AccountFilter | undefined,
  enabled: boolean,
): boolean | undefined {
  const api = useApiClient();
  const query = filterQuery(filter);
  const key = `${source}?${JSON.stringify(query)}`;
  const [answer, setAnswer] = useState<{ key: string; has: boolean }>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void api
      .request<{ data: CatalogOption[] }>({
        path: source,
        query,
        signal: controller.signal,
      })
      .then(
        ({ data }) => setAnswer({ key, has: data.length > 0 }),
        () => undefined,
      );
    return () => controller.abort();
    // `key` holds the source and the query.
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps
  }, [api, enabled, key]);
  return enabled && answer?.key === key ? answer.has : undefined;
}

/** The records of a catalog by id (the ones a form holds), so a saved value can be shown as number and name. */
export function useOptionLookup(
  kind: 'account' | 'costCenter' | 'paymentTermsTemplate',
  ids: readonly string[],
): ReadonlyMap<string, CatalogOption> {
  const api = useApiClient();
  const key = [...new Set(ids)].sort().join(',');
  const [found, setFound] = useState<{
    key: string;
    items: ReadonlyMap<string, CatalogOption>;
  }>();
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    void api
      .request<{ data: CatalogOption[] }>({
        path: `accounting/options/${kind}`,
        query: { ids: key },
        signal: controller.signal,
      })
      .then(
        ({ data }) =>
          setFound({
            key,
            items: new Map(data.map((item) => [item.id, item])),
          }),
        () => undefined,
      );
    return () => controller.abort();
  }, [api, kind, key]);
  return found?.key === key ? found.items : EMPTY;
}

const EMPTY: ReadonlyMap<string, CatalogOption> = new Map();
