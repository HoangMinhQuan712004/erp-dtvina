// Hoá đơn mua of a project of short forms (`fullEntry` off; storage/ui-workflow/qt-bo-o/mau-hoa-don-mua-2): every field
// of a line is a column, the lot columns come only with a lot item, the tax table gives way to one row of the totals, and
// a number already on another invoice is said under the box. The long form and the sales invoice are what they were.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor } from '@testing-library/react';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import { FeaturesContext, type FeatureKey } from '../../client/lib/features.js';
import enUS from '../../client/locales/en-US.js';
import { InvoiceForm } from '../../client/pages/accounting/invoices/form.js';
import { INVOICE_KINDS } from '../../client/pages/accounting/invoices/kinds.js';
import {
  draftOf,
  type CatalogDraft,
  type LineDraft,
} from '../../client/pages/catalogs/form-model.js';
import {
  editableTax,
  lineTaxes,
  typedTax,
  usesShortInvoice,
} from '../../client/pages/purchasing/invoice/invoice-short-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';
import purchase from './fixtures/purchase-invoice-description.json' with { type: 'json' };

// The fixture predates the warehouse and lot fields a purchase invoice takes goods in with.
const added = (name: string, type: string, catalog?: string) => ({
  name,
  type,
  title: `doc.vat`,
  common: false,
  filterable: false,
  searchable: false,
  ...(catalog ? { catalog } : {}),
});
const fixture = purchase as unknown as DocumentTypeDescription;
const description = {
  ...fixture,
  fields: [
    ...fixture.fields,
    added('updateStock', 'boolean'),
    added('setWarehouse', 'catalog', 'warehouse'),
  ],
  lines: fixture.lines.map((table) =>
    table.key === 'items'
      ? {
          ...table,
          fields: [
            ...table.fields,
            added('warehouse', 'catalog', 'warehouse'),
            added('batchNo', 'string'),
            added('manufacturingDate', 'date'),
            added('expiryDate', 'date'),
          ],
        }
      : table,
  ),
} as unknown as DocumentTypeDescription;

const api = vi.fn(({ path }: ApiCall) => {
  if (path.startsWith('documents/item/records/'))
    return {
      data: { hasBatchNo: path.endsWith('/lot'), hasSerialNo: false },
    };
  // Asked only once a number is typed; the query is not part of `path`.
  if (path === 'purchasing/invoices/billCheck')
    return { data: { duplicate: { id: 'other', number: 'HDM-2026-00001' } } };
  if (path.startsWith('accounting/company')) return { data: {} };
  if (path.startsWith('accounting/settings')) return { data: {} };
  if (/\/options\//u.test(path)) return { data: [] };
  return new Response(null, { status: 404 });
});

const line = (key: string, values: Record<string, string> = {}): LineDraft => ({
  key,
  values: {
    itemCode: key,
    itemName: key,
    qty: '2',
    uom: 'kg',
    stockUom: 'kg',
    rate: '1000',
    amount: '2000',
    conversionFactor: '1',
    ...values,
  },
});

function start(
  items: readonly LineDraft[],
  values: Record<string, string> = {},
): CatalogDraft {
  const base = draftOf(description, undefined, {
    postingDate: '2026-12-22',
    supplier: 's1',
    updateStock: 'true',
    ...values,
  });
  return { ...base, lines: { ...base.lines, items: [...items] } };
}

function Harness({
  initial,
}: {
  readonly initial: CatalogDraft;
}): ReactElement {
  const [draft, setDraft] = useState(initial);
  return (
    <InvoiceForm
      kind={INVOICE_KINDS.purchase}
      description={description}
      draft={draft}
      onChange={setDraft}
      problems={{}}
      idPrefix='t'
      save={{
        primary: { label: 'Save draft', onSelect: () => undefined },
        edited: 1,
        send: { label: 'Confirm', onSelect: () => undefined },
      }}
    />
  );
}

const show = (initial: CatalogDraft, off: readonly FeatureKey[]) =>
  renderWithApp(
    <FeaturesContext.Provider
      value={{
        status: 'ready',
        answer: { disabled: off },
        reload: () => Promise.resolve(),
      }}
    >
      <Harness initial={initial} />
    </FeaturesContext.Provider>,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
      services: authorizationServices,
    },
  );

const SHORT: readonly FeatureKey[] = ['fullEntry', 'accounting'];
const column = (key: string): Element | null =>
  document.querySelector(`[data-doc-col="${key}"]`);

describe('the short purchase invoice', () => {
  it('stands every field of a line as a column, the lot ones only with a lot item', async () => {
    await show(start([line('plain')]), SHORT);
    expect(
      document.querySelector('[data-slot=invoice-short-head]'),
    ).not.toBeNull();
    for (const key of ['qty', 'uom', 'rate', 'amount'])
      expect([key, column(key) === null]).toEqual([key, false]);
    // The description is typed under the item's name.
    expect(
      document.querySelector('[data-doc-col=item] [data-short-description]'),
    ).not.toBeNull();
    expect(column('batchNo')).toBeNull();
    expect(column('percent')).toBeNull();
    expect(column('conversionFactor')).toBeNull();
    // No expander: nothing of a line hides behind an arrow.
    expect(document.querySelector('[data-doc-expander]')).toBeNull();
    // One button in the bar sends; the tax table is gone.
    expect(screen.getByRole('button', { name: /Confirm/u })).toBeVisible();
    expect(
      document.querySelector('[data-slot=doc-totals] [data-slot=short-tax]'),
    ).not.toBeNull();
  });

  it('adds the lot columns for a lot item and the discount column for a discounted line', async () => {
    await show(
      start([line('lot'), line('plain', { discountPercentage: '5' })]),
      SHORT,
    );
    await waitFor(() => expect(column('batchNo')).not.toBeNull());
    expect(column('expiryDate')).not.toBeNull();
    expect(column('percent')).not.toBeNull();
  });

  it('drops the warehouse and lot columns when the goods are not taken in', async () => {
    await show(start([line('lot')], { updateStock: 'false' }), SHORT);
    expect(column('batchNo')).toBeNull();
    expect(column('warehouse')).toBeNull();
    expect(document.querySelector('[data-doc-field=setWarehouse]')).toBeNull();
  });

  it('warns under the number that another invoice carries it', async () => {
    await show(start([line('plain')], { billNo: 'SEEN' }), SHORT);
    const hint = await waitFor(
      () => {
        const found = document.querySelector('[data-slot=bill-taken]');
        expect(found).not.toBeNull();
        return found!;
      },
      { timeout: 5000 },
    );
    expect(hint).toHaveTextContent('HDM-2026-00001');
    expect(hint.querySelector('a')).toHaveAttribute(
      'href',
      '/purchasing/purchase-invoices/other',
    );
  });

  it('leaves the long form as it was', async () => {
    await show(start([line('plain')]), ['accounting']);
    expect(document.querySelector('[data-slot=invoice-short-head]')).toBeNull();
    expect(document.querySelector('[data-slot=required-row]')).not.toBeNull();
  });
});

describe('the figures of the short invoice', () => {
  const row = (values: Record<string, string>): LineDraft => ({
    key: 't1',
    values,
  });

  it('is drawn for an invoice, not for a return, a debit note or a buying list', () => {
    expect(usesShortInvoice({})).toBe(true);
    expect(usesShortInvoice({ isReturn: 'true' })).toBe(false);
    expect(usesShortInvoice({ returnAgainst: 'x' })).toBe(false);
    expect(usesShortInvoice({ purchaseKind: 'buyingList' })).toBe(false);
  });

  it('keeps a typed tax as an actual row with its rate, and takes the rate back', () => {
    const rate = row({ chargeType: 'onNetTotal', rate: '10' });
    const typed = typedTax(rate, '201', 200);
    expect(typed.values).toMatchObject({
      chargeType: 'actual',
      rate: '10',
      taxAmount: '201',
    });
    expect(editableTax([typed])).toBe(typed);
    expect(typedTax(typed, '', 200).values).toMatchObject({
      chargeType: 'onNetTotal',
      taxAmount: '',
    });
    expect(typedTax(typed, '200', 200).values.chargeType).toBe('onNetTotal');
  });

  it('sums the taxes of one line', () => {
    const taxes = lineTaxes(
      [line('a'), line('b')],
      [
        { key: 'w1', values: { itemRow: '1', amount: '10' } },
        { key: 'w2', values: { itemRow: '1', amount: '2' } },
        { key: 'w3', values: { itemRow: '2', amount: '5' } },
      ],
    );
    expect(taxes.get('a')).toBe(12);
    expect(taxes.get('b')).toBe(5);
  });
});
