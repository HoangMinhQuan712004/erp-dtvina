import type { ItemTaxTemplateRow } from '@erp2/accounting-calc';
import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState, useRef } from 'react';

import { useBuyingReads } from '#hooks/use-buying-reads';

import {
  textOf,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { newLineKey, numberOf } from '../model.js';
import { useRecordReader } from '../shared-hooks.js';
import { ORDER_KEY } from '../config.js';

type Values = Readonly<Record<string, string>>;

/** The columns of a tax template's rows that are worked out, not copied onto a document (server `templateTaxes`). */
export const TAX_COLUMNS = [
  'category',
  'addDeductTax',
  'chargeType',
  'rowId',
  'includedInPrintRate',
  'accountHead',
  'costCenter',
  'description',
  'rate',
  'taxAmount',
  'vatDeductible',
];

/**
 * What a person's choice brings with it on a purchase order: the supplier's currency, price list, terms and tax template;
 * the day's rate of a foreign currency; an item's buying unit. Only a person's own choice asks: opening a saved order
 * changes nothing.
 */
export function useOrderDraft(
  draft: CatalogDraft,
  onChange: ((next: CatalogDraft) => void) | undefined,
  companyCurrency: string,
  /**
   * The short order form: a chosen template's rows are not copied onto the draft. The server takes them from the template
   * (it keeps their accounts, which a project without the books never shows) and the screen reads its own copy to add up.
   */
  { serverRows = false }: { readonly serverRows?: boolean } = {},
) {
  const api = useApiClient();
  const reads = useBuyingReads();
  const record = useRecordReader();
  // Written by each choice before the next render, so two answers in a row build on each other.
  const nowRef = useRef(draft);
  useEffect(() => {
    nowRef.current = draft;
  });
  const [rateMissing, setRateMissing] = useState(false);

  const commit = (change: (held: CatalogDraft) => CatalogDraft): void => {
    const next = change(nowRef.current);
    nowRef.current = next;
    onChange?.(next);
  };
  const setValues = (patch: Record<string, string>): void =>
    commit((held) => ({ ...held, values: { ...held.values, ...patch } }));
  const items = (): readonly LineDraft[] => nowRef.current.lines.items ?? [];
  const setItems = (next: readonly LineDraft[]): void =>
    commit((held) => ({ ...held, lines: { ...held.lines, items: next } }));
  const patchRow = (key: string, change: (held: Values) => Values): void =>
    setItems(
      items().map((row) =>
        row.key === key ? { ...row, values: change(row.values) } : row,
      ),
    );

  const fillRate = (currency: string, date: string): void => {
    if (!currency || currency === companyCurrency) {
      setRateMissing(false);
      setValues({ conversionRate: '1' });
      return;
    }
    const viaBuying = reads !== 'accounting';
    void api
      .request<{ data: { rate: number | string } }>({
        path: viaBuying ? 'purchasing/exchangeRate' : 'accounting/exchangeRate',
        query: {
          from: currency,
          to: companyCurrency,
          date,
          ...(viaBuying ? {} : { side: 'forBuying', forType: ORDER_KEY }),
        },
      })
      .then((answer) => Number(answer.data.rate) || 0)
      .catch(() => 0)
      .then((rate) => {
        const held = nowRef.current.values;
        if (held.currency !== currency || held.transactionDate !== date) return;
        setRateMissing(rate === 0);
        setValues({ conversionRate: rate ? String(rate) : '' });
      });
  };

  const fillTaxes = async (id: string): Promise<void> => {
    const found = id
      ? await record('purchaseTaxesAndChargesTemplate', id)
      : undefined;
    if (nowRef.current.values.taxesAndCharges !== id) return;
    const rows = (
      (found?.lines ?? {}) as Record<string, Record<string, unknown>[]>
    ).taxes;
    commit((held) => ({
      ...held,
      lines: {
        ...held.lines,
        taxes: (rows ?? []).map((row, index) => ({
          key: `template-tax-${index}`,
          values: Object.fromEntries(
            TAX_COLUMNS.filter(
              (name) => row[name] !== null && row[name] !== undefined,
            ).map((name) => [name, textOf(row[name])]),
          ),
        })),
      },
    }));
  };

  const pickTemplate = (id: string): void => {
    setValues({ taxesAndCharges: id });
    if (serverRows)
      commit((held) => ({ ...held, lines: { ...held.lines, taxes: [] } }));
    else void fillTaxes(id);
  };

  /** The template a tax rule picks for the supplier and the day, as the purchase invoice asks it. */
  const askTaxTemplate = (supplier: string, date: string): void => {
    void api
      .request<{ data: { taxesAndCharges: string | null } }>({
        path:
          reads === 'accounting'
            ? 'accounting/taxTemplate'
            : 'purchasing/taxTemplate',
        query: {
          ...(reads === 'accounting' ? { partyType: 'supplier' } : {}),
          party: supplier,
          postingDate: date,
        },
      })
      .then(({ data }) => {
        const held = nowRef.current.values;
        if (held.supplier !== supplier) return;
        const id = data.taxesAndCharges ?? '';
        if (id && id !== held.taxesAndCharges) pickTemplate(id);
      })
      .catch(() => undefined);
  };

  const pickSupplier = (id: string): void => {
    setValues({
      supplier: id,
      paymentTermsTemplate: '',
      taxCategory: '',
      buyingPriceList: '',
    });
    if (!id) return;
    void record('supplier', id).then((found) => {
      if (!found || nowRef.current.values.supplier !== id) return;
      const currency = textOf(found.defaultCurrency) || companyCurrency;
      setValues({
        currency,
        buyingPriceList: textOf(found.defaultPriceList),
        paymentTermsTemplate: textOf(found.paymentTerms),
        taxCategory: textOf(found.taxCategory),
      });
      fillRate(currency, nowRef.current.values.transactionDate ?? '');
      askTaxTemplate(id, nowRef.current.values.transactionDate ?? '');
    });
  };

  const pickCurrency = (currency: string): void => {
    const before = numberOf(nowRef.current.values.conversionRate) || 1;
    setValues({ currency, conversionRate: '' });
    // A price typed in another currency means nothing in this one: the server and the screen work it out again.
    if (before)
      setItems(
        items().map((row) => ({
          ...row,
          values: { ...row.values, rate: '', priceListRate: '' },
        })),
      );
    fillRate(currency, nowRef.current.values.transactionDate ?? '');
  };

  const pickDate = (date: string): void => {
    setValues({ transactionDate: date });
    const currency = nowRef.current.values.currency ?? '';
    if (currency && currency !== companyCurrency) fillRate(currency, date);
  };

  const pickItem = (key: string, id: string): void => {
    patchRow(key, () => ({ itemCode: id }));
    if (!id) return;
    void Promise.all([
      record('item', id),
      api
        .request<{
          data: Record<string, { units: { uom: string; factor: number }[] }>;
        }>({ path: `documents/item/units?ids=${encodeURIComponent(id)}` })
        .then((answer) => answer.data[id]?.units ?? [])
        .catch(() => []),
    ]).then(([found, units]) => {
      if (!found) return;
      const stockUom = textOf(found.uom);
      const uom = textOf(found.purchaseUom) || stockUom;
      patchRow(key, (held) =>
        held.itemCode !== id
          ? held
          : {
              ...held,
              itemName: textOf(found.name),
              itemGroup: textOf(found.itemGroup),
              stockUom,
              uom,
              conversionFactor: String(
                units.find((unit) => unit.uom === uom)?.factor ?? 1,
              ),
            },
      );
    });
  };

  const addRow = (): void =>
    setItems([...items(), { key: newLineKey(items().length), values: {} }]);
  const removeRow = (key: string): void =>
    setItems(items().filter((row) => row.key !== key));
  /** A copy of the line, under it. */
  const duplicateRow = (key: string): void => {
    const held = items();
    const at = held.findIndex((row) => row.key === key);
    if (at < 0) return;
    setItems([
      ...held.slice(0, at + 1),
      { key: newLineKey(held.length), values: { ...held[at]!.values } },
      ...held.slice(at + 1),
    ]);
  };

  return {
    rateMissing,
    setValues,
    patchRow,
    pickSupplier,
    pickCurrency,
    pickDate,
    pickItem,
    pickTemplate,
    addRow,
    removeRow,
    duplicateRow,
  };
}

/** The rows of the item tax templates the lines name, read once each, for the totals on screen. */
export function useItemTaxRows(
  ids: readonly string[],
): Readonly<Record<string, readonly ItemTaxTemplateRow[]>> {
  const record = useRecordReader();
  const [held, setHeld] = useState<
    Readonly<Record<string, readonly ItemTaxTemplateRow[]>>
  >({});
  const wanted = [...new Set(ids.filter(Boolean))].sort().join(',');
  useEffect(() => {
    let live = true;
    for (const id of wanted ? wanted.split(',') : [])
      void record('itemTaxTemplate', id).then((found) => {
        if (!live || !found) return;
        const rows =
          ((found.lines ?? {}) as Record<string, Record<string, unknown>[]>)
            .taxes ?? [];
        setHeld((before) => ({
          ...before,
          [id]: rows.map((row) => ({
            taxType: textOf(row.taxType),
            taxRate: numberOf(row.taxRate),
            notApplicable: row.notApplicable === true,
          })),
        }));
      });
    return () => {
      live = false;
    };
  }, [wanted, record]);
  return held;
}
