import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useRef, useState } from 'react';

import { COMPANY_CURRENCY, useCurrencies } from '#hooks/use-currencies';
import { useDocumentCan } from '../../routing/document-view-access.js';
import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';

import { formatAmount, type CatalogDraft } from '../catalogs/form-model.js';

import { useRouteCan } from '../../routing/document-view-access.js';

export interface PurchaseDefaults {
  readonly companyCurrency: string;
  readonly roundingMethod: string;
}

/** The company's currency and the rounding the totals on screen are worked out with (`GET /api/purchasing/formSettings`). */
export function usePurchaseDefaults(): PurchaseDefaults {
  const read = useListData<{
    data: {
      settings: { roundingMethod?: string };
      company: { defaultCurrency?: string };
    };
  }>('purchasing/formSettings', { remember: true });
  return {
    companyCurrency:
      read.data?.data.company.defaultCurrency ?? COMPANY_CURRENCY,
    roundingMethod: read.data?.data.settings.roundingMethod ?? 'bankers',
  };
}

/** Whether the company uses a currency besides its own: if not, the currency and rate are not on the face of a document. */
export function useManyCurrencies(base: string): boolean {
  // Who may not read the currency catalog (a storekeeper) is not sent to ask for it.
  const may = useDocumentCan('currency', 'view');
  const { list } = useCurrencies({ enabled: may.can });
  return list.some((currency) => currency.enabled && currency.code !== base);
}

export interface ItemFact {
  readonly itemCode: string;
  readonly stockQty: number;
  readonly stockUom?: string;
  readonly incomingQty: number;
  /** Per stock unit, in the company's currency; absent without the right to see prices. */
  readonly lastBaseRate?: number;
}

/** Stock, goods on the way and the last price of the items on screen (`GET /api/purchasing/itemFacts`), one request. */
export function useItemFacts(
  items: readonly string[],
  warehouse: string,
  active: boolean,
): ReadonlyMap<string, ItemFact> {
  const off = useFeatureOff('purchaseOrdering');
  const list = [...new Set(items.filter(Boolean))].sort().join(',');
  const read = useListData<{ data: readonly ItemFact[] }>(
    `purchasing/itemFacts?${new URLSearchParams({ items: list, ...(warehouse ? { warehouse } : {}) }).toString()}`,
    { active: active && !off && Boolean(list) },
  );
  return new Map((read.data?.data ?? []).map((fact) => [fact.itemCode, fact]));
}

export interface LineStock {
  readonly itemCode: string;
  readonly warehouse: string;
  readonly stockQty: number;
  readonly incomingQty?: number;
  readonly stockUom?: string;
  readonly defaultWarehouse?: string | null;
}

/**
 * The stock of each line in its own warehouse (`GET /api/purchasing/lineStock`), one request for the whole table.
 * The answer is read by `item@warehouse`, `warehouse` as asked.
 */
export function useLineStock(
  lines: readonly { readonly itemCode: string; readonly warehouse: string }[],
  itemDefault: boolean,
  active: boolean,
): ReadonlyMap<string, LineStock> {
  const off = useFeatureOff('purchaseOrdering');
  const pairs = [
    ...new Set(
      lines
        .filter((line) => line.itemCode)
        .map((line) => `${line.itemCode}@${line.warehouse}`),
    ),
  ]
    .sort()
    .join(',');
  const read = useListData<{ data: readonly LineStock[] }>(
    `purchasing/lineStock?${new URLSearchParams({ pairs, ...(itemDefault ? { itemDefault: 'true' } : {}) }).toString()}`,
    { active: active && !off && Boolean(pairs) },
  );
  return new Map(
    (read.data?.data ?? []).map((fact) => [
      `${fact.itemCode}@${fact.warehouse}`,
      fact,
    ]),
  );
}

/** A money amount with its unit, "1.234.567 đ" for the company's currency. */
export function useMoney(
  currency: string,
  base: string,
): (value: number) => string {
  const { t, i18n } = useTranslation();
  return (value: number) =>
    `${formatAmount(String(Math.round(value * 100) / 100), i18n.language)} ${currency && currency !== base ? currency : t('purchasingScreens.currency')}`;
}

/** One catalog record, for the fields a form fills from it (an item's buying unit, a supplier's currency). */
export function useRecordReader(): (
  type: string,
  id: string,
) => Promise<Record<string, unknown> | undefined> {
  const api = useApiClient();
  const [reader] = useState(
    () =>
      (
        type: string,
        id: string,
      ): Promise<Record<string, unknown> | undefined> =>
        api
          .request<{ data: Record<string, unknown> }>({
            path: `documents/${type}/records/${encodeURIComponent(id)}`,
          })
          .then((answer) => answer.data)
          .catch(() => undefined),
  );
  return reader;
}

/** The day `yyyy-mm-dd` once the typing settled: what a request for the day's rate or tax rule waits for. */
export function useSettled<T>(value: T, ms = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/**
 * The draft as the last choice left it: each choice writes it before the next render, so two answers in a row build on
 * each other.
 */
export function useDraftCommit(
  draft: CatalogDraft,
  onChange: ((next: CatalogDraft) => void) | undefined,
): {
  readonly latest: () => CatalogDraft;
  readonly commit: (next: CatalogDraft) => void;
} {
  const ref = useRef(draft);
  useEffect(() => {
    ref.current = draft;
  });
  return {
    latest: () => ref.current,
    commit: (next) => {
      ref.current = next;
      onChange?.(next);
    },
  };
}

const DEBT_REPORTS = {
  resource: { type: 'settings', id: 'purchasing.reports' },
  action: 'view',
} as const;

/** Whether this session may read what is owed to suppliers: without it a screen does not ask. */
export const useSeesDebts = (): boolean => useRouteCan(DEBT_REPORTS).can;
