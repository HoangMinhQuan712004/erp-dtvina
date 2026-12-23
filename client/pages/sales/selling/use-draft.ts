import { useApiClient } from '@nocobase/app-client';
import { useEffect, useRef } from 'react';

import {
  textOf,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { newLineKey } from '../../purchasing/model.js';
import { useRecordReader } from '../../purchasing/shared-hooks.js';

type Values = Readonly<Record<string, string>>;

/**
 * What a person's choice brings with it on a quotation or an order: the customer's currency, price list and terms; an item's unit.
 * Only a person's own choice asks: opening a saved document changes nothing. The server fills the rest (prices, taxes, the rate of
 * a foreign currency) when the document is saved.
 */
export function useSellingDraft(
  draft: CatalogDraft,
  onChange: ((next: CatalogDraft) => void) | undefined,
  companyCurrency: string,
) {
  const api = useApiClient();
  const record = useRecordReader();
  // Written by each choice before the next render, so two answers in a row build on each other.
  const nowRef = useRef(draft);
  useEffect(() => {
    nowRef.current = draft;
  });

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

  /** Another tax template: the stored rows of the last one go, so the save reads the chosen template's own. */
  const dropTaxes = (): void => {
    if (nowRef.current.lines.taxes?.length)
      commit((held) => ({ ...held, lines: { ...held.lines, taxes: [] } }));
  };

  const pickCustomer = (id: string): void => {
    setValues({
      customer: id,
      paymentTermsTemplate: '',
      taxCategory: '',
      sellingPriceList: '',
      // Another customer, another contact: the address of the last one is never kept (a quotation would go to the wrong company).
      contactEmail: '',
    });
    if (!id) return;
    void record('customer', id).then((found) => {
      if (!found || nowRef.current.values.customer !== id) return;
      setValues({
        currency: textOf(found.defaultCurrency) || companyCurrency,
        sellingPriceList: textOf(found.defaultPriceList),
        paymentTermsTemplate: textOf(found.paymentTerms),
        taxCategory: textOf(found.taxCategory),
        // The contact's email starts as the customer's (the first address when it holds several), unless one is written meanwhile.
        contactEmail:
          nowRef.current.values.contactEmail ||
          (textOf(found.email)
            .split(/[,;\s]+/u)
            .find((one) => one.includes('@')) ??
            ''),
      });
    });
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
      patchRow(key, (held) =>
        held.itemCode !== id
          ? held
          : {
              ...held,
              itemName: textOf(found.name),
              itemGroup: textOf(found.itemGroup),
              stockUom,
              uom: stockUom,
              conversionFactor: String(
                units.find((unit) => unit.uom === stockUom)?.factor ?? 1,
              ),
            },
      );
    });
  };

  const addRow = (): void =>
    setItems([...items(), { key: newLineKey(items().length), values: {} }]);
  const removeRow = (key: string): void =>
    setItems(items().filter((row) => row.key !== key));
  /** A copy of the line right under it. */
  const duplicateRow = (key: string): void =>
    setItems(
      items().flatMap((row) =>
        row.key === key
          ? [
              row,
              { key: newLineKey(items().length), values: { ...row.values } },
            ]
          : [row],
      ),
    );

  return {
    setValues,
    patchRow,
    pickCustomer,
    pickItem,
    addRow,
    removeRow,
    duplicateRow,
    dropTaxes,
  };
}
