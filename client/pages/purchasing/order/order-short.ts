/**
 * The short purchase order of a project of short forms (`fullEntry` off; chủ dự án 2026-12-22, storage/ui-workflow/qt-bo-o/
 * mau-don-mua): every field of a line is a column, what a line leaves empty follows the head and reads faded, Enter goes from
 * the quantity to the price to the next line, and the money stands under the lines with the tax template of the whole order.
 * `fields.tsx` draws the frame, `order-short-cell.tsx` the added cells; this file holds what else the short form adds.
 */
import type { ItemTaxTemplateRow } from '@erp2/accounting-calc';
import { useApiClient } from '@nocobase/app-client';
import { useEffect, useMemo, useState } from 'react';

import type { DescribedField } from '#components/document-list';
import { type DocLineColumn } from '#components/document-form';
import {
  addedByItemTax,
  withItemTaxRows,
} from '#components/document-form/item-tax-rows';
import { useListData } from '#hooks/use-list-data';

import { textOf, type LineDraft } from '../../catalogs/form-model.js';
import { numberOf } from '../model.js';
import { useItemFacts, type ItemFact } from '../shared-hooks.js';

/** The line columns of the short form in the order of the mock, and the width each one asks for. */
const WIDTHS: Readonly<Record<string, string>> = {
  item: '15rem',
  stock: '7rem',
  qty: '6.5rem',
  uom: 'minmax(6.5rem,max-content)',
  last: '8rem',
  rate: '8rem',
  discountPercentage: '5rem',
  itemTaxTemplate: '9rem',
  amount: '8.5rem',
  scheduleDate: '10rem',
  warehouse: '12rem',
  description: '14rem',
  project: '11rem',
  costCenter: '11rem',
  expenseAccount: '12rem',
};

const ORDER = Object.keys(WIDTHS);

/** The fields of a line that become columns, and the key of their column. */
const EXTRA = [
  'discountPercentage',
  'itemTaxTemplate',
  'scheduleDate',
  'warehouse',
  'description',
  'project',
  'costCenter',
  'expenseAccount',
] as const;

export function shortColumns(
  base: readonly DocLineColumn[],
  options: {
    readonly lineField: (name: string) => DescribedField | undefined;
    readonly prices: boolean;
    readonly stockOn: boolean;
    readonly header: (name: string, field: DescribedField) => string;
  },
): DocLineColumn[] {
  const { lineField, prices, stockOn, header } = options;
  const extra: DocLineColumn[] = EXTRA.flatMap((name): DocLineColumn[] => {
    const field = lineField(name);
    if (!field) return [];
    if (name === 'warehouse' && !stockOn) return [];
    if (
      !prices &&
      (name === 'discountPercentage' || name === 'itemTaxTemplate')
    )
      return [];
    return [
      {
        key: name,
        header: header(name, field),
        role: name === 'discountPercentage' ? 'percent' : 'text',
        width: WIDTHS[name],
        card: name === 'description' ? 'full' : 'pair',
      },
    ];
  });
  return [...base, ...extra]
    .map((column) => ({
      ...column,
      width: WIDTHS[column.key] ?? column.width,
      keepFloor: true,
    }))
    .sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
}

export const isShortExtra = (key: string): boolean =>
  (EXTRA as readonly string[]).includes(key);

/**
 * Stock of each line in the warehouse that will receive it: the head's in one request (as before), and one more for each other
 * warehouse a line names.
 */
export function useLineFacts(
  items: readonly LineDraft[],
  headWarehouse: string,
  active: boolean,
  perLine: boolean,
): (row: LineDraft) => ItemFact | undefined {
  const head = useItemFacts(
    items.map((row) => row.values.itemCode ?? ''),
    headWarehouse,
    active,
  );
  const api = useApiClient();
  const [others, setOthers] = useState<ReadonlyMap<string, ItemFact>>(
    new Map(),
  );
  const wanted = useMemo(() => {
    const byPlace = new Map<string, Set<string>>();
    if (perLine)
      for (const row of items) {
        const place = row.values.warehouse ?? '';
        const item = row.values.itemCode ?? '';
        if (!place || place === headWarehouse || !item) continue;
        const held = byPlace.get(place) ?? new Set<string>();
        byPlace.set(place, held.add(item));
      }
    return [...byPlace]
      .map(([place, ids]) => `${place}:${[...ids].sort().join(',')}`)
      .sort()
      .join(';');
  }, [items, headWarehouse, perLine]);
  useEffect(() => {
    if (!active || !wanted) return;
    let live = true;
    for (const part of wanted.split(';')) {
      const [place = '', ids = ''] = part.split(':');
      void api
        .request<{ data: readonly ItemFact[] }>({
          path: 'purchasing/itemFacts',
          query: { items: ids, warehouse: place },
        })
        .then(({ data }) => {
          if (live)
            setOthers(
              (held) =>
                new Map([
                  ...held,
                  ...data.map((fact): [string, ItemFact] => [
                    `${place}:${fact.itemCode}`,
                    fact,
                  ]),
                ]),
            );
        })
        .catch(() => undefined);
    }
    return () => {
      live = false;
    };
  }, [api, active, wanted]);
  return (row) => {
    const item = row.values.itemCode ?? '';
    const place = row.values.warehouse ?? '';
    return perLine && place && place !== headWarehouse
      ? others.get(`${place}:${item}`)
      : head.get(item);
  };
}

interface TaxAnswer {
  readonly taxes: readonly Record<string, unknown>[];
  readonly itemTaxTemplates: Readonly<
    Record<
      string,
      readonly {
        readonly taxType: string;
        readonly taxRate: number | null;
        readonly notApplicable: boolean;
      }[]
    >
  >;
  readonly addFromItems?: boolean;
}

/**
 * The tax rows the totals on screen are worked out with (`GET /api/purchasing/orderTaxRows`): the draft's own rows while the
 * template is the saved one, else the chosen template's. The accounts in the answer are marks that only pair a line's own tax
 * with the order's row.
 */
export function useOrderTaxes(
  active: boolean,
  template: string,
  itemTemplates: readonly string[],
  own: readonly LineDraft[],
): {
  readonly taxes: readonly LineDraft[];
  readonly itemTaxTemplates: Readonly<
    Record<string, readonly ItemTaxTemplateRow[]>
  >;
} {
  const ids = [...new Set(itemTemplates.filter(Boolean))].sort().join(',');
  const query = new URLSearchParams({
    ...(template ? { template } : {}),
    ...(ids ? { itemTemplates: ids } : {}),
  }).toString();
  const read = useListData<{ data: TaxAnswer }>(
    `purchasing/orderTaxRows?${query}`,
    { active: active && Boolean(query), keepPreviousData: true },
  );
  const answer = query ? read.data?.data : undefined;
  return useMemo(() => {
    const served = answer?.taxes ?? [];
    const kept = own.filter((row) => !addedByItemTax(row));
    const taxes: readonly LineDraft[] = kept.length
      ? kept.map((row, index) => ({
          ...row,
          values: {
            ...row.values,
            accountHead: textOf(served[index]?.accountHead ?? ''),
          },
        }))
      : served.map((row, index) => ({
          key: `template-tax-${index}`,
          values: Object.fromEntries(
            Object.entries(row).map(([name, value]) => [name, textOf(value)]),
          ),
        }));
    const itemTaxTemplates = Object.fromEntries(
      Object.entries(answer?.itemTaxTemplates ?? {}).map(([id, rows]) => [
        id,
        rows.map((row) => ({
          taxType: row.taxType,
          taxRate: numberOf(row.taxRate),
          notApplicable: row.notApplicable,
        })),
      ]),
    );
    return {
      taxes: withItemTaxRows(
        taxes,
        itemTaxTemplates,
        ids.split(','),
        answer?.addFromItems ?? false,
      ),
      itemTaxTemplates,
    };
  }, [answer, own, ids]);
}

/** After a choice in the head the cursor stands on the next box, once the picker (or its dialog) has given its focus back. */
export function focusAfterPick(id: string, after = 80): void {
  setTimeout(() => document.getElementById(id)?.focus(), after);
}
