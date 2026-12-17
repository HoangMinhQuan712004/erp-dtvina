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
  /** Another read for a catalog the person may have no access to (a buyer and the accounts). */
  pathOf?: (catalog: string, id: string) => string | undefined,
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
      const catalog = key.slice(0, at);
      const id = key.slice(at + 1);
      void api
        .request<{ data: Record<string, unknown> }>({
          path:
            pathOf?.(catalog, id) ??
            `documents/${catalog}/records/${encodeURIComponent(id)}`,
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
  }, [missing, api, pathOf]);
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

/** The document types a journal line's reference can name (`JOURNAL_REFERENCE_TYPES`); the type's key is the record's. */
const REFERENCE_DOCUMENTS = new Set([
  'salesInvoice',
  'purchaseInvoice',
  'journalEntry',
  'paymentEntry',
  'exchangeRateRevaluation',
  'asset',
]);

export interface WantedReference {
  readonly type: string | undefined;
  readonly value: string | undefined;
}

/**
 * The words for a line's "Chứng từ tham chiếu": its document number and, for an asset, its name ("TS-2026-00168 Máy tiện"),
 * never the id the line stores. Each missing record is read once; until it arrives the answer is empty, so a sub-line or
 * panel leaves the row out instead of printing an id (owner 2026-12-05, sweep of line tables).
 */
export function useReferenceTitles(
  wanted: readonly WantedReference[],
): (type: string | undefined, value: string | undefined) => string {
  const api = useApiClient();
  const [found, setFound] = useState<Readonly<Record<string, string>>>({});
  const missing = wanted
    .flatMap(({ type, value }) =>
      type &&
      value &&
      REFERENCE_DOCUMENTS.has(type) &&
      !found[`${type}/${value}`]
        ? [`${type}/${value}`]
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
          const number = typeof data.number === 'string' ? data.number : '';
          if (!live || !number) return;
          const name = typeof data.assetName === 'string' ? data.assetName : '';
          setFound((held) => ({
            ...held,
            [key]: name ? `${number} ${name}` : number,
          }));
        })
        .catch(() => undefined);
    }
    return () => {
      live = false;
    };
  }, [missing, api]);
  return useMemo(
    () => (type, value) =>
      type && value ? (found[`${type}/${value}`] ?? '') : '',
    [found],
  );
}
