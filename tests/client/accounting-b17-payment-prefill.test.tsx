// U-B17: a receipt started from a dollar invoice. ERPNext's `get_payment_entry` gives the paid-from account's currency and each side's
// rate of the day, so the rate cell of the dollar side shows (the company's own side has none) and the money received into a
// bank in dong is worked out from it, never read as dollars.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import { forgetCurrencies } from '../../client/hooks/use-currencies.js';
import enUS from '../../client/locales/en-US.js';
import {
  parseFromInvoice,
  usePrefill,
} from '../../client/pages/accounting/payments/prefill.js';
import { holds } from '../../client/pages/catalogs/conditions.js';
import { PAYMENT_MONEY } from '../../client/pages/accounting/payments/kinds.js';
import { authorizationServices } from './authorization-services.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import payment from './fixtures/payment-entry-description.json' with { type: 'json' };

const description = payment as unknown as DocumentTypeDescription;

const api = vi.fn(({ path, query }: ApiCall) => {
  if (path === 'documents/salesInvoice/records/inv1')
    return {
      data: {
        id: 'inv1',
        number: 'HDB-1',
        customer: 'c1',
        customerName: 'Khach USD',
        debitTo: 'usd-receivable',
        currency: 'USD',
        postingDate: '2026-11-11',
        grandTotal: 100,
        outstandingAmount: 100,
      },
    };
  if (path === 'documents/account/records/usd-receivable')
    return {
      data: {
        id: 'usd-receivable',
        accountType: 'receivable',
        accountCurrency: 'USD',
      },
    };
  if (path === 'documents/account/records/bank-vnd')
    return {
      data: { id: 'bank-vnd', accountType: 'bank', accountCurrency: 'VND' },
    };
  if (path === 'accounting/exchangeRate') {
    const from = String((query as Record<string, unknown>)?.from);
    return { data: { rate: from === 'USD' ? 26000 : 0 } };
  }
  if (path === 'accounting/settings')
    return { data: { roundingMethod: 'bankers' } };
  if (path === 'accounting/company')
    return {
      data: { defaultBankAccount: 'bank-vnd', defaultCurrency: 'VND' },
    };
  if (path.startsWith('documents/currency/records'))
    return {
      data: {
        items: [
          {
            name: 'VND',
            currencyName: 'Vietnamese dong',
            active: true,
            precision: 0,
          },
          {
            name: 'USD',
            currencyName: 'US dollar',
            active: true,
            precision: 2,
          },
        ],
      },
    };
  return new Response(null, { status: 404 });
});

function Probe(): ReactElement {
  const prefill = usePrefill({
    from: parseFromInvoice('salesInvoice:inv1'),
    description,
    settings: { roundingMethod: 'bankers' } as never,
    company: { defaultBankAccount: 'bank-vnd' } as never,
    ready: true,
  });
  return (
    <pre data-testid='draft'>
      {JSON.stringify(prefill.draft?.values ?? null)}
    </pre>
  );
}

/** Whether the head cell shows, by the rule the screen declares for it. */
const shown = (values: Record<string, string>, name: string): boolean =>
  holds(PAYMENT_MONEY.depends?.[name], { values });

beforeEach(() => {
  api.mockClear();
  forgetCurrencies();
});

describe('a receipt from a dollar invoice', () => {
  it('knows the account currencies and the dollar side rate of the day', async () => {
    renderWithApp(<Probe />, {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
      services: authorizationServices,
    });
    await waitFor(() =>
      expect(screen.getByTestId('draft').textContent).not.toBe('null'),
    );
    const values = JSON.parse(
      screen.getByTestId('draft').textContent ?? '{}',
    ) as Record<string, string>;
    expect(values.paidFromAccountCurrency).toBe('USD');
    expect(values.paidToAccountCurrency).toBe('VND');
    expect(values.sourceExchangeRate).toBe('26000');
    expect(values.targetExchangeRate).toBe('1');
    // So the dollar side asks for its rate and the dong side does not.
    expect(shown(values, 'sourceExchangeRate')).toBe(true);
    expect(shown(values, 'targetExchangeRate')).toBe(false);
  });

  it('shows no rate cell before an account is chosen', () => {
    expect(shown({}, 'sourceExchangeRate')).toBe(false);
    expect(
      shown({ paidFromAccountCurrency: 'VND' }, 'sourceExchangeRate'),
    ).toBe(false);
    expect(
      shown({ paidFromAccountCurrency: 'USD' }, 'sourceExchangeRate'),
    ).toBe(true);
  });
});
