// qt-mold re-check (2026-12-22), the small items: 6 (stock refusals have words), 8 (a batch's cost is money), 9 (a paid-in-full
// invoice in the address ticks nothing), 10 (a deleted record is not read again).
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  markRecordGone,
  useListData,
} from '../../client/hooks/use-list-data.js';
import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';
import zhCN from '../../client/locales/zh-CN.js';
import { formatAmount } from '../../client/pages/catalogs/form-model.js';
import { filled } from '../../client/pages/sales/receipts/fill.js';
import type { PayOpen } from '../../client/pages/sales/receipts/model.js';
import { emptyForm } from '../../client/pages/sales/receipts/use-pay.js';
import packageMetadata from '../../package.json' with { type: 'json' };

describe('item 6: the shelf-life refusal has words in every language', () => {
  it.each([
    ['en', enUS],
    ['vi', viVN],
    ['zh', zhCN],
  ])('%s', (_name, locale) => {
    const errors = (locale as unknown as { docs: { errors: Record<string, string> } })
      .docs.errors;
    expect(errors.ACCOUNTING_STOCK_SHELF_LIFE).toBeTruthy();
  });
});

describe('item 8: the cost of a batch', () => {
  it('has at most two decimals as money, six as any other figure', () => {
    expect(formatAmount('1010444.416667', 'en-US', 2)).toBe('1,010,444.42');
    expect(formatAmount('15666.7', 'en-US', 2)).toBe('15,666.7');
    expect(formatAmount('1.123456', 'en-US')).toBe('1.123456');
  });
});

describe('item 9: a receipt opened from an invoice that is paid in full', () => {
  const open = {
    currencies: ['VND'],
    credits: [],
    orders: [],
    sources: [],
    invoices: [
      { id: 'other', currency: 'VND', outstanding: 1000000 },
    ],
    suggestion: [{ id: 'other', amount: 1000000 }],
  } as unknown as PayOpen;

  it('ticks no invoice, least of all another of the customer', () => {
    const form = filled({ ...emptyForm('2026-12-22'), customer: 'c' }, open, {
      invoice: 'paid',
    });
    expect(form.invoices).toEqual({});
  });

  it('still ticks the invoice named when it is open', () => {
    const form = filled({ ...emptyForm('2026-12-22'), customer: 'c' }, open, {
      invoice: 'other',
    });
    expect(Object.keys(form.invoices)).toEqual(['other']);
  });
});

describe('item 10: a record that was deleted', () => {
  it('is not read again by what still shows it', async () => {
    const api = vi.fn((_call: ApiCall) => ({ data: 'x' }));
    function Reader() {
      const read = useListData<{ data: string }>(
        'documents/manufactureEntry/records/gone-1/process',
      );
      return <button onClick={read.reload}>again</button>;
    }
    markRecordGone('documents/manufactureEntry/records/gone-1');
    await renderWithApp(<Reader />, {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
    });
    await userEvent.click(await screen.findByText('again'));
    expect(
      api.mock.calls.filter(([call]) => call.path.includes('gone-1')),
    ).toHaveLength(0);
  });
});
