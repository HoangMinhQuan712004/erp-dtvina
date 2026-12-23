import { useApiClient } from '@nocobase/app-client';
import { useEffect, useRef } from 'react';

import { amountOf } from '../../../accounting/invoices/calc.js';
import type { CatalogDraft, LineDraft } from '../../../catalogs/form-model.js';
import { fromSource } from './model.js';

/**
 * "Đơn giá" filled when a line's item, unit or customer changes, from the price list the server would take
 * (`GET /api/sales/linePrices`, the same read the save of an order does). A price a person typed stays; a line made from an order or a note keeps that document's.
 * Returns what marks a line's price as typed.
 */
export function useSalePrices({
  rows,
  customer,
  priceList,
  currency,
  active,
  latest,
  change,
}: {
  readonly rows: readonly LineDraft[];
  readonly customer: string;
  readonly priceList: string;
  readonly currency: string;
  readonly active: boolean;
  readonly latest: () => CatalogDraft;
  readonly change: (draft: CatalogDraft) => void;
}): (rowKey: string) => void {
  const api = useApiClient();
  const seenRef = useRef(new Map<string, { item: string; key: string }>());
  const typedRef = useRef(new Set<string>());
  const pricesRef = useRef(new Map<string, string>());
  const writeRef = useRef({ latest, change });
  useEffect(() => {
    writeRef.current = { latest, change };
  });

  useEffect(() => {
    if (!active || !customer) return;
    for (const row of rows) {
      const { itemCode: item, uom, rate, priceListRate } = row.values;
      if (!item) {
        // An empty line seen now: the item picked into it later asks for its price.
        seenRef.current.set(row.key, { item: '', key: '' });
        continue;
      }
      if (!uom || fromSource(row)) continue;
      const key = [customer, item, uom, priceList, currency].join('|');
      const before = seenRef.current.get(row.key);
      // A line that arrives with its price (a saved draft, opened or re-keyed by a save) keeps it.
      if (!before && (amountOf(rate) || amountOf(priceListRate))) {
        seenRef.current.set(row.key, { item, key });
        continue;
      }
      if (before && before.item !== item) typedRef.current.delete(row.key);
      if (typedRef.current.has(row.key)) {
        seenRef.current.set(row.key, { item, key });
        continue;
      }
      // Asked already: written again only when the item's own defaults came after and emptied the box.
      // The box may hold "0" then, not nothing (a scanned line: the sums write it), so the list price tells.
      if (
        before?.key === key &&
        (amountOf(priceListRate) || !pricesRef.current.get(key))
      )
        continue;
      seenRef.current.set(row.key, { item, key });
      const write = (price: string): void => {
        // No price on any list: the box keeps what it holds.
        if (!price) return;
        const now = writeRef.current.latest();
        if (
          seenRef.current.get(row.key)?.key !== key ||
          typedRef.current.has(row.key)
        )
          return;
        writeRef.current.change({
          ...now,
          lines: {
            ...now.lines,
            items: (now.lines.items ?? []).map((line) =>
              line.key === row.key && line.values.itemCode === item
                ? {
                    ...line,
                    values: {
                      ...line.values,
                      priceListRate: price,
                      rate:
                        amountOf(line.values.discountPercentage) > 0
                          ? ''
                          : price,
                    },
                  }
                : line,
            ),
          },
        });
      };
      const known = pricesRef.current.get(key);
      if (known !== undefined) {
        write(known);
        continue;
      }
      const query = new URLSearchParams({
        type: 'invoice',
        customer,
        lines: `${item}:${uom}`,
        ...(priceList ? { priceList } : {}),
        ...(currency ? { currency } : {}),
      });
      void api
        .request<{ data: Readonly<Record<string, number>> }>({
          path: `sales/linePrices?${query.toString()}`,
        })
        .then(({ data }) => {
          const found = data[`${item}:${uom}`];
          const price = found === undefined ? '' : String(found);
          pricesRef.current.set(key, price);
          write(price);
        })
        // With no answer the box keeps what it holds; the person types it.
        .catch(() => undefined);
    }
  }, [api, active, rows, customer, priceList, currency]);

  return (rowKey) => {
    typedRef.current.add(rowKey);
  };
}
