// U-B17: the currency and the exchange rate on the invoice head, as ERPNext draws them (transaction.js `currency()` and the
// `depends_on` of `conversion_rate`): the rate is absent for a voucher in the company's currency, present for a foreign one, filled
// from `GET /accounting/exchangeRate` when the currency or the date changes, typed over by the person, and a day with no rate says so
// at the rate cell.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import { forgetCurrencies } from '../../client/hooks/use-currencies.js';
import enUS from '../../client/locales/en-US.js';
import { InvoiceForm } from '../../client/pages/accounting/invoices/form.js';
import { INVOICE_KINDS } from '../../client/pages/accounting/invoices/kinds.js';
import {
  draftOf,
  type CatalogDraft,
} from '../../client/pages/catalogs/form-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import sales from './fixtures/sales-invoice-description.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const description = sales as unknown as DocumentTypeDescription;

/** What the books answer for a day: a rate per posting date; a day not listed has none (the server answers 0). */
let rates: Record<string, number> = {};
/** A sale whose writer cannot read the books asks Bán hàng for the rate. */
const RATE_PATH = 'sales/exchangeRate';

const api = vi.fn(({ path, query }: ApiCall) => {
  if (path === 'accounting/settings')
    return { data: { roundingMethod: 'bankers' } };
  if (path === 'accounting/company')
    return { data: { defaultReceivableAccount: 'a131', defaultCurrency: 'VND' } };
  if (path.startsWith('documents/currency/records'))
    return {
      data: {
        items: [
          { name: 'VND', currencyName: 'Vietnamese dong', active: true, precision: 0 },
          { name: 'USD', currencyName: 'US dollar', active: true, precision: 2 },
        ],
      },
    };
  if (path === RATE_PATH) {
    const date = String((query as Record<string, unknown>)?.date);
    return { data: { rate: rates[date] ?? 0 } };
  }
  if (/\/options\//u.test(path)) return { data: [] };
  return new Response(null, { status: 404 });
});

function Harness({ initial }: { readonly initial: CatalogDraft }): ReactElement {
  const [draft, setDraft] = useState(initial);
  return (
    <InvoiceForm
      kind={INVOICE_KINDS.sales}
      description={description}
      draft={draft}
      onChange={setDraft}
      problems={{}}
      idPrefix='t'
      save={{
        primary: { label: 'Save invoice', onSelect: () => undefined },
        edited: 0,
      }}
    />
  );
}

const start = (values: Record<string, string> = {}): CatalogDraft => {
  const base = draftOf(description, undefined, {
    postingDate: '2026-11-11',
    customer: 'c1',
    debitTo: 'a131',
    currency: 'VND',
    conversionRate: '1',
    ...values,
  });
  return {
    ...base,
    lines: {
      ...base.lines,
      items: [
        {
          key: 'r1',
          values: {
            itemCode: 'i1',
            itemName: 'Service',
            qty: '1',
            uom: 'Unit',
            rate: '100',
            conversionFactor: '1',
            amount: '100',
          },
        },
      ],
    },
  };
};

async function show(initial: CatalogDraft) {
  return renderWithApp(<Harness initial={initial} />, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
    services: authorizationServices,
  });
}

/** A day of the open calendar: the button inside its grid cell. */
const dayButton = (number: number) =>
  screen
    .getAllByRole('button')
    .find(
      (button) =>
        button.closest('[role="gridcell"]') &&
        button.textContent === String(number) &&
        !button.closest('[data-outside]'),
    );

const rateCell = () =>
  document.querySelector<HTMLElement>('[data-doc-field="conversionRate"]');
const rateBox = () =>
  document.querySelector<HTMLInputElement>('#t-conversionRate');

beforeEach(() => {
  forgetCurrencies();
  api.mockClear();
  rates = { '2026-11-11': 25000, '2026-11-21': 26000 };
});

describe('the exchange rate of an invoice', () => {
  it('is absent while the invoice is in the company’s currency', async () => {
    await show(start());
    await waitFor(() =>
      expect(document.querySelector('[data-doc-field="currency"]')).not.toBeNull(),
    );
    expect(rateCell()).toBeNull();
    // A voucher in VND asks the books for no rate.
    expect(api).not.toHaveBeenCalledWith(
      expect.objectContaining({ path: RATE_PATH }),
    );
  });

  it('shows for a foreign currency, and a rate typed over the filled one stays', async () => {
    const user = userEvent.setup();
    await show(start({ currency: 'USD', conversionRate: '25000' }));
    await waitFor(() => expect(rateCell()).not.toBeNull());
    expect(rateBox()).toHaveValue('25,000');
    // Typed by hand: the cell is not locked and keeps what was typed.
    await user.clear(rateBox()!);
    await user.type(rateBox()!, '25500');
    await waitFor(() => expect(rateBox()!.value.replace(/\D/gu, '')).toBe('25500'));
  });

  it('is filled from the books when the currency is chosen, and again when the date changes', async () => {
    const user = userEvent.setup();
    // The posting date is typed over only when "edit date and time" is on (ERPNext `set_posting_time`).
    await show(start({ setPostingTime: 'true' }));
    await waitFor(() =>
      expect(document.querySelector('[data-doc-field="currency"]')).not.toBeNull(),
    );
    await user.click(screen.getByRole('combobox', { name: /Currency/u }));
    await user.click(await screen.findByRole('option', { name: /USD/u }));
    await waitFor(() => expect(rateCell()).not.toBeNull());
    await waitFor(() => expect(rateBox()!.value.replace(/\D/gu, '')).toBe('25000'));
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({
        path: RATE_PATH,
        query: expect.objectContaining({
          from: 'USD',
          to: 'VND',
          date: '2026-11-11',
        }),
      }),
    );
    // Another day, another rate.
    await user.click(screen.getAllByRole('button', { name: /(posting|invoice) date/iu })[0]!);
    await waitFor(() => expect(dayButton(21)).toBeDefined());
    await user.click(dayButton(21)!);
    await waitFor(() =>
      expect(rateBox()!.value.replace(/\D/gu, '')).toBe('26000'),
    );
  });

  it('names a day with no rate at the rate cell, and the cell stays empty', async () => {
    const user = userEvent.setup();
    rates = {};
    await show(start());
    await waitFor(() =>
      expect(document.querySelector('[data-doc-field="currency"]')).not.toBeNull(),
    );
    await user.click(screen.getByRole('combobox', { name: /Currency/u }));
    await user.click(await screen.findByRole('option', { name: /USD/u }));
    await waitFor(() => expect(rateCell()).not.toBeNull());
    await waitFor(() =>
      expect(rateCell()!.textContent).toMatch(/exchange rate/iu),
    );
    expect(rateBox()).toHaveValue('');
    // The message is inside the rate cell, not at some other cell.
    expect(
      document.querySelector('[data-doc-field="currency"]')!.textContent,
    ).not.toMatch(/no exchange rate/iu);
  });
});
