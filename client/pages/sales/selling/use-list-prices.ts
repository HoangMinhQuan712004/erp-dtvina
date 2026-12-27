import { useApiClient } from '@nocobase/app-client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { LineDraft } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import { peekRead } from '#lib/read-ahead';

type Values = Readonly<Record<string, string>>;

/** Whether the price on the line is still the one the price list gave (`price`) and not one the person wrote. */
function fromList(values: Values, price: number | null | undefined): boolean {
  if (price === null || price === undefined)
    return !values.rate && !values.priceListRate;
  return (
    numberOf(values.priceListRate) === price &&
    (!values.rate ||
      numberOf(values.rate) === price ||
      numberOf(values.discountPercentage) > 0)
  );
}

/** The item and unit of each line that takes its price from the list, once each, in the order the read names them. */
const pairsOf = (rows: readonly LineDraft[]): readonly string[] =>
  [
    ...new Set(
      rows
        .filter((row) => row.values.itemCode && !row.values.quotationItem)
        .map((row) => `${row.values.itemCode ?? ''}:${row.values.uom ?? ''}`),
    ),
  ].sort();

/**
 * The price of the price list on a line as soon as its item is chosen (chủ dự án 2026-12-22), read from the server with the
 * rule the save uses (`GET /api/sales/linePrices`). It goes into `priceListRate`, `rate` stays empty. Another unit empties
 * the price and it is read again; another customer replaces only a price the list gave. A line taken from a quotation keeps
 * the quotation's price.
 */
export function useListPrices({
  active,
  type,
  customer,
  priceList,
  currency,
  rows,
  patchRow,
}: {
  readonly active: boolean;
  readonly type: 'quotation' | 'order';
  readonly customer: string;
  readonly priceList: string;
  readonly currency: string;
  readonly rows: readonly LineDraft[];
  readonly patchRow: (key: string, change: (held: Values) => Values) => void;
}): void {
  const api = useApiClient();
  const head = `${customer}|${priceList}|${currency}`;
  const query = useCallback(
    (lines: string): Record<string, string> => ({
      type,
      customer,
      ...(priceList ? { priceList } : {}),
      ...(currency ? { currency } : {}),
      lines,
    }),
    [type, customer, priceList, currency],
  );
  // What came with the order's page is there at the first draw (`#lib/read-ahead`).
  const [read, setRead] = useState<ReadonlyMap<string, number | null>>(() => {
    const lines = pairsOf(rows).join(',');
    const data =
      active && customer && lines
        ? peekRead<{ data: Record<string, number> }>(
            `sales/linePrices?${new URLSearchParams(query(lines)).toString()}`,
          )?.data.data
        : undefined;
    return new Map(
      data
        ? lines
            .split(',')
            .map((pair): [string, number | null] => [
              `${head}|${pair}`,
              data[pair] ?? null,
            ])
        : [],
    );
  });
  const missing = useMemo(
    () =>
      pairsOf(rows)
        .filter((pair) => !read.has(`${head}|${pair}`))
        .join(','),
    [rows, head, read],
  );
  useEffect(() => {
    if (!active || !customer || !missing) return;
    let live = true;
    void api
      .request<{ data: Record<string, number> }>({
        path: 'sales/linePrices',
        query: query(missing),
      })
      .then(({ data }) => {
        if (!live) return;
        setRead(
          (held) =>
            new Map([
              ...held,
              ...missing
                .split(',')
                .map((pair): [string, number | null] => [
                  `${head}|${pair}`,
                  data[pair] ?? null,
                ]),
            ]),
        );
      })
      // Without the answer the server still takes the price when the document is saved.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, active, customer, head, missing, query]);

  /** By row: what its price was last read for. */
  const seenRef = useRef(new Map<string, string>());
  useEffect(() => {
    if (!active || !customer) return;
    for (const row of rows) {
      const { itemCode, uom = '', quotationItem } = row.values;
      if (!itemCode || quotationItem) continue;
      const pair = `${itemCode}:${uom}`;
      const want = `${head}|${pair}`;
      const price = read.get(want);
      const before = seenRef.current.get(row.key);
      if (price === undefined || before === want) continue;
      seenRef.current.set(row.key, want);
      const empty = !row.values.rate && !row.values.priceListRate;
      const otherParty =
        before !== undefined &&
        before.endsWith(`|${pair}`) &&
        fromList(row.values, read.get(before));
      if (!(empty && price !== null) && !otherParty) continue;
      patchRow(row.key, (held) => ({
        ...held,
        priceListRate: price === null ? '' : String(price),
        rate: '',
        discountAmount: '',
      }));
    }
  });
}
