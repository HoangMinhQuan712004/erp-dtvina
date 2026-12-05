// How an approved invoice reads (U6 fixes): the item rows as one table with a foot row and details on a click, the posting
// chip only while something is wrong, the posting date asked for and never cleared.
import {
  answerApi,
  renderWithApp,
} from '@nocobase/app-testing/client';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PostingStatusBadge } from '../../client/components/accounting-document/posting-status';
import { DatePicker } from '../../client/components/date-picker';
import enUS from '../../client/locales/en-US.js';
import type { LineDraft } from '../../client/pages/catalogs/form-model.js';
import { LinesEditor } from '../../client/pages/catalogs/lines-editor.js';
import { holds } from '../../client/pages/catalogs/conditions.js';
import {
  INVOICE_KINDS,
  PURCHASE_HEAD,
  SALES_HEAD,
  checkConfigOf,
  itemRules,
  itemTaxRateText,
  itemsSpec,
} from '../../client/pages/accounting/invoices/kinds.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const field = (
  name: string,
  type: 'decimal' | 'string' | 'catalog' = 'decimal',
) => ({
  name,
  title: 'catalogs.lines.items',
  type,
  catalog: type === 'catalog' ? 'item' : undefined,
  common: false,
  required: false,
  filterable: false,
  searchable: false,
});
const line = {
  key: 'items',
  title: 'catalogs.lines.items',
  fields: [
    field('itemCode', 'catalog'),
    field('qty'),
    field('uom', 'string'),
    field('rate'),
    field('discountPercentage'),
    field('amount'),
    field('itemName', 'string'),
    field('description', 'string'),
  ],
  unique: [],
};
const row = (n: number, qty: string, rate: string, amount: string): LineDraft => ({
  key: `row-${n}`,
  values: {
    itemCode: `item-${n}`,
    qty,
    uom: 'Cái',
    rate,
    discountPercentage: '',
    amount,
    itemName: `Mặt hàng ${n}`,
    description: `Mô tả ${n}`,
  },
});
const rows = [row(1, '3', '1000', '3000'), row(2, '1', '500', '500')];
const refs = {
  item: {
    'item-1': { code: 'A', name: 'Laptop', active: true },
    'item-2': { code: 'B', name: 'Chuột', active: true },
  },
};
const wise: LineDraft[] = [
  { key: 'w1', values: { itemRow: '1', taxRow: '1', rate: '10' } },
  { key: 'w2', values: { itemRow: '1', taxRow: '2', rate: '5' } },
];

async function renderTable(onChange?: () => void) {
  const user = userEvent.setup();
  await renderWithApp(
    <RouteTreeProvider routes={[]}>
      <LinesEditor
        spec={itemsSpec(INVOICE_KINDS.sales, wise, 'en-US')}
        place={{ module: 'sales' }}
        catalog='salesInvoice'
        line={line}
        rows={rows}
        onChange={onChange}
        problems={{}}
        refs={refs}
      />
    </RouteTreeProvider>,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(() => new Response(null, { status: 404 })),
      services: authorizationServices,
    },
  );
  return user;
}

describe('the reading table of the item rows', () => {
  it('is the shared DataTable of the main columns with a foot row, and the details of a line as a sub-line under its name', async () => {
    const user = await renderTable();
    const slot = document.querySelector<HTMLElement>('[data-slot="lines-editor"]')!;
    // The shared table, one row per line, no cards and no frame of its own.
    expect(slot.querySelector('[data-slot="data-table"]')).not.toBeNull();
    const rowsEls = slot.querySelectorAll<HTMLElement>('[data-line-slot="invoice-item"]');
    expect(rowsEls).toHaveLength(2);
    // The foot row: quantity 3 + 1 and amount 3.000 + 500, under their own columns.
    const totals = slot.querySelector<HTMLElement>('[data-line="total"]')!;
    expect(totals).not.toBeNull();
    expect(totals.textContent).toContain('4');
    expect(totals.textContent).toContain('3,500');
    // The tax rate is worked out from the item-wise detail: 10 % and 5 % on row 1, none on row 2.
    expect(rowsEls[0]!.textContent).toContain('15%');
    expect(rowsEls[1]!.textContent).toContain('–');
    // A read-only table has no editing controls; the details of a line (two texts here) are a sub-line under its name,
    // always there: no button, no strip, no panel (docs/design/line-details.md).
    expect(within(slot).queryByRole('textbox')).toBeNull();
    expect(document.querySelector('[data-slot="lines-details"]')).toBeNull();
    expect(document.querySelector('[data-slot="lines-line-panel"]')).toBeNull();
    const sub = rowsEls[0]!.querySelector('[data-slot="doc-subline"]');
    expect(sub?.textContent).toContain('Mô tả 1');
    expect(rowsEls[1]!.querySelector('[data-slot="doc-subline"]')?.textContent).toContain('Mô tả 2');
    // Clicking the row opens nothing: a line whose details are all in the sub-line has no panel.
    await user.click(rowsEls[0]!.querySelector('[data-part="qty"]')!);
    expect(document.querySelector('[data-slot="doc-line-details"]')).toBeNull();
  });

  it('sorts a column from its heading on the screen, never touching the saved order', async () => {
    const user = await renderTable();
    const slot = document.querySelector<HTMLElement>('[data-slot="lines-editor"]')!;
    const order = () =>
      [...slot.querySelectorAll<HTMLElement>('[data-line-slot="invoice-item"]')].map(
        (row) => row.getAttribute('data-line-key'),
      );
    expect(order()).toEqual(['row-1', 'row-2']);
    // Amount 3.000 then 500: the first press sorts up, so the smaller one comes first.
    await user.click(within(slot).getByRole('button', { name: /^Amount/u }));
    expect(order()).toEqual(['row-2', 'row-1']);
    await user.click(within(slot).getByRole('button', { name: /^Amount/u }));
    expect(order()).toEqual(['row-1', 'row-2']);
  });

  it('names the tax rate of a row by its number, and says nothing for a row with no tax', () => {
    expect(itemTaxRateText(1, wise, 'en-US')).toBe('15%');
    expect(itemTaxRateText(2, wise, 'en-US')).toBe('–');
  });
});

describe('PostingStatusBadge', () => {
  it('draws only a posting that waits or failed: a posting that went through is the normal state', () => {
    const { rerender, container } = render(<PostingStatusBadge status='pending' />);
    expect(container.querySelector('[data-posting="pending"]')).not.toBeNull();
    rerender(<PostingStatusBadge status='failed' />);
    expect(container.querySelector('[data-posting="failed"]')).not.toBeNull();
    for (const status of ['posted', 'reversed', null, undefined] as const) {
      rerender(<PostingStatusBadge status={status} />);
      expect(container.querySelector('[data-slot="posting-status"]')).toBeNull();
    }
  });
});

describe('the posting date', () => {
  it('is required on both heads and locked unless "Cho sửa ngày giờ hạch toán" is on', () => {
    for (const head of [SALES_HEAD, PURCHASE_HEAD]) {
      expect(holds(head.mandatory?.postingDate, { values: {} })).toBe(true);
      expect(
        holds(head.readOnlyWhen?.postingDate, {
          values: { setPostingTime: 'false' },
        }),
      ).toBe(true);
      expect(
        holds(head.readOnlyWhen?.postingDate, {
          values: { setPostingTime: 'true' },
        }),
      ).toBe(false);
    }
    // The party is required too, on the form and in the check before saving.
    expect(holds(SALES_HEAD.mandatory?.customer, { values: {} })).toBe(true);
    expect(holds(PURCHASE_HEAD.mandatory?.supplier, { values: {} })).toBe(true);
    expect(
      holds(checkConfigOf(INVOICE_KINDS.purchase).mandatory?.supplier, {
        values: {},
      }),
    ).toBe(true);
  });

  it('draws the cells the field tables require as required, without stopping a draft for them', () => {
    const sales = itemRules(INVOICE_KINDS.sales);
    const purchase = itemRules(INVOICE_KINDS.purchase);
    for (const name of ['uom', 'conversionFactor', 'rate', 'incomeAccount', 'costCenter'])
      expect(holds(sales.expected?.[name], { values: {} })).toBe(true);
    expect(holds(purchase.expected?.qty, { values: {} })).toBe(true);
    // `expected` is only drawn: the check before saving reads `mandatory`.
    expect(sales.mandatory?.rate).toBeUndefined();
  });

  it('has no clear button once the day is required', async () => {
    const namespace = '@nocobase/posting-date-test';
    const options = {
      namespace,
      namespaces: { [namespace]: { 'en-US': async () => ({ default: enUS }) } },
    };
    const { unmount } = await renderWithApp(
      <DatePicker value='2026-11-28' label='Posting date' onChange={vi.fn()} />,
      options,
    );
    expect(screen.queryByRole('button', { name: 'Clear Posting date' })).not.toBeNull();
    unmount();
    await renderWithApp(
      <DatePicker
        value='2026-11-28'
        label='Posting date'
        clearable={false}
        onChange={vi.fn()}
      />,
      options,
    );
    expect(screen.queryByRole('button', { name: 'Clear Posting date' })).toBeNull();
  });
});
