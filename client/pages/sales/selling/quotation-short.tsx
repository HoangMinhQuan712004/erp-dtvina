import { useApiClient } from '@nocobase/app-client';
import { useEffect, useRef } from 'react';

import {
  addedByItemTax,
  withItemTaxRows,
} from '#components/document-form/item-tax-rows';
import { useListData } from '#hooks/use-list-data';

import { textOf, type LineDraft } from '../../catalogs/form-model.js';

interface TaxRows {
  readonly taxes: readonly Readonly<Record<string, unknown>>[];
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
 * The tax template of the short quotation. The template a tax rule picks for the customer (the server takes it anyway when none
 * is sent) stands in the box from the start, and the rows of the chosen templates are read for the estimate, so "Tổng cộng" on
 * screen is what the server saves. They never go into the draft: the save reads the template itself, accounts and all.
 */
export function useQuotationTaxes({
  active,
  customer,
  date,
  template,
  itemTemplates,
  own,
  saved,
  setValues,
}: {
  readonly active: boolean;
  readonly customer: string;
  readonly date: string;
  readonly template: string;
  /** The item tax templates the lines name. */
  readonly itemTemplates: readonly string[];
  /** The draft's own tax rows. */
  readonly own?: readonly LineDraft[];
  /** The stored quotation, which keeps what it has until the person changes the customer or the template. */
  readonly saved?: Readonly<Record<string, unknown>>;
  readonly setValues: (patch: Record<string, string>) => void;
}): {
  readonly pick: (id: string) => void;
  /** The rows the estimate is worked out with: the chosen template's and the ones the lines' own taxes add. */
  readonly taxes: readonly LineDraft[];
  readonly itemTaxTemplates: TaxRows['itemTaxTemplates'];
} {
  const api = useApiClient();
  const pick = (id: string): void => setValues({ taxesAndCharges: id });
  const pickRef = useRef(pick);
  useEffect(() => {
    pickRef.current = pick;
  });

  const untouched = Boolean(
    saved &&
    textOf(saved.customer) === customer &&
    textOf(saved.taxesAndCharges) === template,
  );
  useEffect(() => {
    if (!active || !customer || template || untouched) return;
    let live = true;
    void api
      .request<{ data: { taxesAndCharges: string | null } }>({
        path: 'sales/taxTemplate',
        query: { party: customer, postingDate: date },
      })
      .then(({ data }) => {
        if (live && data.taxesAndCharges) pickRef.current(data.taxesAndCharges);
      })
      // Without the right to read tax rules the server still applies them when the quotation is saved.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, active, customer, date, template, untouched]);

  const items = [...new Set(itemTemplates.filter(Boolean))].sort().join(',');
  const read = useListData<{ data: TaxRows }>(
    `sales/taxRows?${new URLSearchParams({
      ...(template ? { template } : {}),
      ...(items ? { itemTemplates: items } : {}),
    }).toString()}`,
    { active: active && Boolean(template || items) },
  );
  const rows = read.data?.data;
  return {
    pick,
    taxes: withItemTaxRows(
      template && rows
        ? rows.taxes.map((row, index) => ({
            key: `template-tax-${index}`,
            values: Object.fromEntries(
              Object.entries(row)
                .filter(([, value]) => value !== null && value !== undefined)
                .map(([name, value]) => [name, textOf(value)]),
            ),
          }))
        : (own ?? []).filter((row) => !addedByItemTax(row)),
      rows?.itemTaxTemplates ?? {},
      itemTemplates,
      rows?.addFromItems ?? false,
    ),
    itemTaxTemplates: rows?.itemTaxTemplates ?? {},
  };
}
