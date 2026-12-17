// U-B17: the exchange rate revaluation screen (exchange_rate_revaluation.js): "Get entries" fills the table from the books, an approved
// revaluation makes its two journals with a button and shows links to them, and "Reverse" reverses them.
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
import enUS from '../../client/locales/en-US.js';
import { RevaluationFields } from '../../client/pages/accounting/revaluation/fields.js';
import type { CatalogDraft } from '../../client/pages/catalogs/form-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const field = (
  name: string,
  type: 'string' | 'date' | 'decimal' | 'catalog' = 'string',
  extra: Record<string, unknown> = {},
) => ({
  name,
  type,
  title: `accounting.exchangeRateRevaluation.fields.${name}`,
  common: false,
  filterable: false,
  searchable: false,
  ...extra,
});
const description: DocumentTypeDescription = {
  key: 'exchangeRateRevaluation',
  kind: 'document',
  title: 'accounting.exchangeRateRevaluation.title',
  subsystem: 'accounting',
  statuses: ['draft', 'approved', 'cancelled'],
  fields: [
    field('postingDate', 'date', { required: true }),
    field('roundingLossAllowance', 'decimal'),
    field('totalGainLoss', 'decimal'),
    field('gainLossUnbooked', 'decimal'),
    field('gainLossBooked', 'decimal'),
  ],
  lines: [
    {
      key: 'accounts',
      title: 'accounting.exchangeRateRevaluation.lines.accounts',
      fields: [field('account', 'catalog', { catalog: 'account' })],
    },
  ],
};

const REFS = { account: { a1: { number: '1122', name: 'Receivable USD' } } };

let journals: Record<string, unknown>[] = [];
const api = vi.fn(({ path, method }: ApiCall) => {
  if (path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (path === 'accounting/exchangeRateRevaluation/entries')
    return {
      data: [
        {
          account: 'a1',
          partyType: null,
          party: null,
          accountCurrency: 'USD',
          balanceInAccountCurrency: 100,
          currentExchangeRate: 25000,
          balanceInBaseCurrency: 2_500_000,
          newExchangeRate: 26000,
          newBalanceInBaseCurrency: 2_600_000,
          gainLoss: 100_000,
          zeroBalance: false,
          newBalanceInAccountCurrency: 100,
        },
      ],
    };
  if (path.endsWith('/journals') && method === 'POST') {
    journals = [
      {
        id: 'j1',
        number: 'PKT-2026-00001',
        status: 'approved',
        voucherType: 'exchangeRateRevaluation',
        remark: 'Đánh giá lại tỷ giá DGL-2026-00001',
      },
      {
        id: 'j2',
        number: 'PKT-2026-00002',
        status: 'approved',
        voucherType: 'exchangeGainOrLoss',
        remark: 'Đánh giá lại tỷ giá DGL-2026-00001',
      },
    ];
    return { data: { ok: true } };
  }
  if (path.endsWith('/reverse') && method === 'POST') {
    journals = journals.map((one) => ({ ...one, status: 'cancelled' }));
    return { data: { ok: true } };
  }
  if (path.startsWith('documents/journalEntry/records'))
    return { data: { items: journals } };
  return new Response(null, { status: 404 });
});

function Screen({
  initial,
  saved,
  status,
}: {
  readonly initial: CatalogDraft;
  readonly saved?: boolean;
  readonly status?: string;
}): ReactElement {
  const [draft, setDraft] = useState(initial);
  return (
    <RevaluationFields
      description={description}
      draft={draft}
      onChange={saved ? undefined : setDraft}
      problems={{}}
      idPrefix='r'
      refs={REFS as never}
      recordId={saved ? 'rev-1' : undefined}
      record={
        saved
          ? { status: status ?? 'approved', number: 'DGL-2026-00001' }
          : undefined
      }
      onReload={() => undefined}
    />
  );
}

const show = (ui: ReactElement) =>
  renderWithApp(ui, {
    route: '/',
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
    services: authorizationServices,
  });

const draftOf = (
  values: Record<string, string>,
  accounts: CatalogDraft['lines'][string] = [],
): CatalogDraft => ({ values, lines: { accounts } }) as unknown as CatalogDraft;

beforeEach(() => {
  api.mockClear();
  journals = [];
});

describe('the exchange rate revaluation screen', () => {
  it('fills the table from the books with "Get entries", each balance in its own currency and each gain in the company’s', async () => {
    const user = userEvent.setup();
    await show(
      <Screen
        initial={draftOf({
          postingDate: '2026-11-30',
          roundingLossAllowance: '0',
        })}
      />,
    );
    await user.click(
      await screen.findByRole('button', { name: /Get entries/u }),
    );
    await waitFor(() => expect(document.body.textContent).toContain('100 USD'));
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'accounting/exchangeRateRevaluation/entries',
        query: expect.objectContaining({ postingDate: '2026-11-30' }),
      }),
    );
    expect(document.body.textContent).toContain('1122 Receivable USD');
    expect(document.body.textContent).toContain('100,000 VND');
  });

  it('makes the two journals of an approved revaluation, links them by number, and reverses them', async () => {
    const user = userEvent.setup();
    await show(
      <Screen
        saved
        initial={draftOf({
          postingDate: '2026-11-30',
          roundingLossAllowance: '0',
        })}
      />,
    );
    const make = await screen.findByRole('button', {
      name: /Make journal entries/u,
    });
    // Nothing to reverse before the journals are made.
    expect(screen.getByRole('button', { name: /^Reverse/u })).toBeDisabled();
    await user.click(make);
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        expect.objectContaining({
          path: 'accounting/exchangeRateRevaluation/rev-1/journals',
          method: 'POST',
        }),
      ),
    );
    const links = await screen.findByText('PKT-2026-00001');
    expect(links.closest('a')).not.toBeNull();
    expect(screen.getByText('PKT-2026-00002')).toBeInTheDocument();
    // The ids never reach the screen.
    expect(document.body.textContent).not.toContain('j1');
    expect(make).toBeDisabled();
    // The journals were approved: "Reverse" works, calls the reversal, and a reversed journal drops off the screen.
    const reverse = screen.getByRole('button', { name: /^Reverse/u });
    await waitFor(() => expect(reverse).toBeEnabled());
    await user.click(reverse);
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        expect.objectContaining({
          path: 'accounting/exchangeRateRevaluation/rev-1/reverse',
          method: 'POST',
        }),
      ),
    );
    await waitFor(() =>
      expect(screen.queryByText('PKT-2026-00001')).toBeNull(),
    );
  });
});
