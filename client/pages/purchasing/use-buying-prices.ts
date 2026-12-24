import { useApiClient } from '@nocobase/app-client';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { LineDraft } from '../catalogs/form-model.js';
import { numberOf } from './model.js';

type Values = Readonly<Record<string, string>>;
interface Price {
  readonly rate: number;
  /** It came from a price list, not from the last receipt. */
  readonly listed: boolean;
}

/** A line taken from another document keeps that document's price. */
const SOURCES = [
  'materialRequestItem',
  'supplierQuotationItem',
  'purchaseOrderItem',
  'purchaseReceiptItem',
] as const;

const pairOf = (values: Values): string =>
  values.itemCode && values.uom && !SOURCES.some((name) => values[name])
    ? `${values.itemCode}:${values.uom}`
    : '';

/** Whether the person has not written over the rate: nothing there, or still what was filled in. */
const untouched = (values: Values, filled: number | undefined): boolean =>
  !values.rate || (filled !== undefined && numberOf(values.rate) === filled);

/**
 * The buying price on a line as soon as its item is chosen, read from the server with the rule the save uses
 * (`GET /api/purchasing/linePrices`). Another supplier or currency replaces only a price filled in here; another unit
 * always reads the price again. A line with a price typed by hand, or one already there when the document opens, keeps it.
 */
export function useBuyingPrices({
  active,
  type,
  supplier,
  priceList,
  currency,
  conversionRate,
  rows,
  patchRow,
}: {
  readonly active: boolean;
  readonly type: 'order' | 'invoice' | 'receipt';
  readonly supplier: string;
  readonly priceList: string;
  readonly currency: string;
  readonly conversionRate: string;
  readonly rows: readonly LineDraft[];
  readonly patchRow: (key: string, change: (held: Values) => Values) => void;
}): void {
  const api = useApiClient();
  const rateOfExchange = numberOf(conversionRate) > 0 ? conversionRate : '';
  const head = `${supplier}|${priceList}|${currency}|${rateOfExchange}`;
  const [read, setRead] = useState<ReadonlyMap<string, Price | null>>(
    new Map(),
  );
  const missing = useMemo(
    () =>
      [
        ...new Set(
          rows
            .map((row) => pairOf(row.values))
            .filter((pair) => pair && !read.has(`${head}|${pair}`)),
        ),
      ]
        .sort()
        .join(','),
    [rows, head, read],
  );
  useEffect(() => {
    if (!active || !supplier || !missing) return;
    let live = true;
    void api
      .request<{ data: Record<string, Price> }>({
        path: 'purchasing/linePrices',
        query: {
          type,
          supplier,
          ...(priceList ? { priceList } : {}),
          ...(currency ? { currency } : {}),
          ...(rateOfExchange ? { conversionRate: rateOfExchange } : {}),
          lines: missing,
        },
      })
      .then(({ data }) => {
        if (!live) return;
        setRead(
          (held) =>
            new Map([
              ...held,
              ...missing
                .split(',')
                .map((pair): [string, Price | null] => [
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
  }, [
    api,
    active,
    type,
    supplier,
    priceList,
    currency,
    rateOfExchange,
    head,
    missing,
  ]);

  /** By row: what its price was last settled for, and the rate filled in then. */
  const seenRef = useRef(
    new Map<string, { head: string; pair: string; filled?: number }>(),
  );
  /** Rows seen here before their item was filled in: a zero there is the calculation's, not something typed. */
  const newRef = useRef(new Set<string>());
  // A scan adds a row with its item already on it: what was there when the form opened tells it from a saved line.
  const atOpenRef = useRef<ReadonlySet<string>>(undefined);
  useEffect(() => {
    const atOpen = (atOpenRef.current ??= new Set(rows.map((row) => row.key)));
    for (const row of rows)
      if (!row.values.itemCode || !row.values.uom) newRef.current.add(row.key);
    if (!active || !supplier) return;
    for (const row of rows) {
      const pair = pairOf(row.values);
      if (!pair) continue;
      const price = read.get(`${head}|${pair}`);
      const before = seenRef.current.get(row.key);
      if (price === undefined) continue;
      if (before && before.head === head && before.pair === pair) continue;
      const otherUnit =
        before !== undefined &&
        before.pair !== pair &&
        before.pair.split(':')[0] === row.values.itemCode;
      const zero =
        before === undefined &&
        (newRef.current.has(row.key) ||
          (Boolean(row.values.hasItemScanned) && !atOpen.has(row.key))) &&
        numberOf(row.values.rate) === 0;
      if (!otherUnit && !zero && !untouched(row.values, before?.filled)) {
        seenRef.current.set(row.key, { head, pair });
        continue;
      }
      seenRef.current.set(row.key, { head, pair, filled: price?.rate });
      // Nothing to write and nothing filled before to take back.
      if (!price && !row.values.rate && !row.values.priceListRate) continue;
      patchRow(row.key, (held) => ({
        ...held,
        rate: price ? String(price.rate) : '',
        priceListRate: price?.listed ? String(price.rate) : '',
        discountPercentage: '',
        discountAmount: '',
      }));
    }
  });
}
