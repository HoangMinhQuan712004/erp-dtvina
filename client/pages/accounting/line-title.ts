import { useApiClient } from '@nocobase/app-client';
import { useEffect, useMemo, useState } from 'react';

import type { CatalogRefs, DescribedField } from '#components/document-list';

type Known = CatalogRefs[string][string];

const titleOf = (known: Known): string =>
  known.number ? `${known.number} ${known.name}` : known.name;

/**
 * The name a line carries at the head of its detail panel: a link by its number and name ("1121 Tiền gửi ngân hàng
 * Vietcombank"), else the text it holds. Empty when the page does not know it yet, so the panel falls back to "Dòng 1".
 */
export function linkTitle(
  field: DescribedField | undefined,
  value: string | undefined,
  refs: CatalogRefs | undefined,
): string {
  if (!value) return '';
  if (field?.type !== 'catalog' || !field.catalog) return value;
  const known = refs?.[field.catalog]?.[value];
  return known ? titleOf(known) : '';
}

export interface WantedLink {
  readonly field: DescribedField | undefined;
  readonly value: string | undefined;
}

/**
 * `linkTitle` for links the page holds only as ids (a draft's picked account has no entry in the page's refs): each
 * missing record is read once, by its own record, and then named like a known one.
 */
export function useLinkTitles(
  refs: CatalogRefs | undefined,
  wanted: readonly WantedLink[],
): (field: DescribedField | undefined, value: string | undefined) => string {
  const api = useApiClient();
  const [found, setFound] = useState<Readonly<Record<string, Known>>>({});
  const missing = wanted
    .flatMap(({ field, value }) =>
      field?.type === 'catalog' &&
      field.catalog &&
      value &&
      !refs?.[field.catalog]?.[value] &&
      !found[`${field.catalog}/${value}`]
        ? [`${field.catalog}/${value}`]
        : [],
    )
    .filter((key, at, all) => all.indexOf(key) === at)
    .join(',');
  useEffect(() => {
    if (!missing) return;
    let live = true;
    for (const key of missing.split(',')) {
      const at = key.indexOf('/');
      void api
        .request<{ data: Record<string, unknown> }>({
          path: `documents/${key.slice(0, at)}/records/${encodeURIComponent(key.slice(at + 1))}`,
        })
        .then(({ data }) => {
          if (!live || typeof data.name !== 'string' || !data.name) return;
          const number = data.accountNumber ?? data.number;
          setFound((held) => ({
            ...held,
            [key]: {
              code: typeof data.code === 'string' ? data.code : '',
              name: data.name as string,
              active: data.active !== false,
              number: typeof number === 'string' ? number : null,
            },
          }));
        })
        .catch(() => undefined);
    }
    return () => {
      live = false;
    };
  }, [missing, api]);
  return useMemo(
    () => (field, value) => {
      const own = linkTitle(field, value, refs);
      if (own || field?.type !== 'catalog' || !field.catalog || !value)
        return own;
      const known = found[`${field.catalog}/${value}`];
      return known ? titleOf(known) : '';
    },
    [refs, found],
  );
}
