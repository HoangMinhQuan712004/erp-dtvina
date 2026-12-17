// U5 of the Kế toán module, what `journal_entry.js` does beyond the form (docs/design/accounting-ui.md 7.1): "Lấy hoá đơn còn nợ"
// on a write-off entry (replaces the table at once, as get_outstanding_invoices), and the "Nhập nhanh" box that makes a two-line draft.
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { cleanup, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import type { LineDraft } from '../../client/pages/catalogs/form-model.js';
import { useJournalFill } from '../../client/pages/accounting/journal/fill-bar.js';
import { writeOffLines } from '../../client/pages/accounting/journal/fill-lines.js';
import { QuickEntryDialog } from '../../client/pages/accounting/journal/quick-entry.js';
import packageMetadata from '../../package.json' with { type: 'json' };

// ---- The scripted API ----

const calls: ApiCall[] = [];
let outstanding: { items: unknown[]; truncated: boolean };
let createAnswer: () => Response | { data: unknown };
const api = vi.fn((call: ApiCall) => {
  calls.push(call);
  const { method, path } = call;
  if (path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (
    method === 'GET' &&
    path === 'accounting/journalEntries/outstandingInvoices'
  )
    return { data: outstanding };
  if (method === 'GET' && path === 'accounting/company')
    return { data: { costCenter: 'cc-main' } };
  if (
    method === 'GET' &&
    path === 'documents/journalEntry/options/accounts.account'
  )
    return {
      data: [
        {
          id: 'a-exp',
          code: '642',
          number: '642',
          name: 'Admin expense',
          active: true,
          rootType: 'expense',
        },
        {
          id: 'a-cash',
          code: '111',
          number: '111',
          name: 'Cash',
          active: true,
          rootType: 'asset',
        },
      ],
    };
  if (method === 'POST' && path === 'documents/journalEntry/records')
    return createAnswer();
  return { data: [] };
});

const options = (element: React.ReactElement) =>
  renderWithApp(element, {
    route: '/',
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
    services: ((app: {
      container: {
        singleton: (
          token: unknown,
          factory: (resolver: never) => unknown,
        ) => void;
      };
    }) =>
      app.container.singleton(
        authorizationClientToken,
        ((resolver: { resolve: (token: unknown) => never }) =>
          new AuthorizationClient(resolver.resolve(apiClientToken))) as never,
      )) as never,
  });

afterEach(cleanup);
beforeEach(() => {
  api.mockClear();
  calls.length = 0;
  outstanding = { items: [], truncated: false };
  createAnswer = () => ({ data: { id: 'je-1', number: 'PKT-1' } });
});

// ---- What the buttons put in the table ----

describe('the lines a fill makes', () => {
  it('credits each sales invoice and debits the balancing line with the total; the reverse for purchases', () => {
    const invoices = [
      {
        id: 'i1',
        number: 'SI-1',
        postingDate: '2026-01-01',
        party: 'c1',
        partyName: 'A',
        account: 'ar',
        outstanding: 100,
        currency: 'VND',
        bookValue: 100,
        exchangeRate: 1,
      },
      {
        id: 'i2',
        number: 'SI-2',
        postingDate: '2026-01-02',
        party: 'c2',
        partyName: 'B',
        account: 'ar',
        outstanding: 50.5,
        currency: 'VND',
        bookValue: 50.5,
        exchangeRate: 1,
      },
    ];
    const sales = writeOffLines(invoices, 'receivable');
    expect(sales).toHaveLength(3);
    expect(sales[0]?.values).toMatchObject({
      account: 'ar',
      party: 'c1',
      partyType: 'customer',
      referenceType: 'salesInvoice',
      referenceName: 'i1',
      creditInAccountCurrency: '100',
      debitInAccountCurrency: '',
    });
    expect(sales[2]?.values).toEqual({
      debitInAccountCurrency: '150.5',
      creditInAccountCurrency: '',
    });
    const bought = writeOffLines(invoices, 'payable');
    expect(bought[0]?.values).toMatchObject({
      partyType: 'supplier',
      referenceType: 'purchaseInvoice',
      debitInAccountCurrency: '100',
    });
    expect(bought[2]?.values.creditInAccountCurrency).toBe('150.5');
  });

  it('keeps the currency and rate of a foreign debt on its line and balances with its booked value', () => {
    const lines = writeOffLines(
      [
        {
          id: 'i3',
          number: 'SI-3',
          postingDate: '2026-01-03',
          party: 'c3',
          partyName: 'C',
          account: 'ar',
          outstanding: 60.01,
          currency: 'USD',
          bookValue: 1_536_256,
          exchangeRate: 25_600,
        },
      ],
      'receivable',
    );
    expect(lines[0]?.values).toMatchObject({
      creditInAccountCurrency: '60.01',
      accountCurrency: 'USD',
      exchangeRate: '25600',
    });
    expect(lines[1]?.values.debitInAccountCurrency).toBe('1536256');
  });
});

// ---- The buttons ----

function Bar(props: Parameters<typeof useJournalFill>[0]) {
  return useJournalFill(props).button;
}

describe('the fill bar', () => {
  const bar = async (
    over: Partial<Parameters<typeof useJournalFill>[0]> = {},
  ) => {
    const onRows = vi.fn();
    await options(
      <Bar
        voucherType='writeOffEntry'
        writeOffBasedOn=''
        writeOffAmount=''
        onRows={onRows}
        {...over}
      />,
    );
    return onRows;
  };

  it('shows nothing for an ordinary entry or an opening entry', async () => {
    await bar({ voucherType: 'journalEntry' });
    expect(
      screen.queryByRole('button', { name: 'Fill outstanding invoices' }),
    ).toBeNull();
    cleanup();
    await bar({ voucherType: 'openingEntry' });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('reads nothing and says nothing before a basis is chosen, as ERPNext', async () => {
    const user = userEvent.setup();
    const onRows = await bar();
    await user.click(
      screen.getByRole('button', { name: 'Fill outstanding invoices' }),
    );
    expect(onRows).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(
      calls.some((call) => call.path.endsWith('outstandingInvoices')),
    ).toBe(false);
  });

  it('reads the invoices of the basis with the amount limit and replaces the table at once, with no question', async () => {
    const user = userEvent.setup();
    outstanding = {
      truncated: false,
      items: [
        {
          id: 'i1',
          number: 'SI-1',
          postingDate: '2026-01-01',
          party: 'c1',
          partyName: 'A',
          account: 'ar',
          outstanding: 70,
        },
      ],
    };
    const onRows = await bar({
      writeOffBasedOn: 'receivable',
      writeOffAmount: '100',
    });
    await user.click(
      screen.getByRole('button', { name: 'Fill outstanding invoices' }),
    );
    await waitFor(() => expect(onRows).toHaveBeenCalledTimes(1));
    const call = calls.find((item) =>
      item.path.endsWith('outstandingInvoices'),
    );
    expect(call?.query).toMatchObject({
      basedOn: 'receivable',
      writeOffAmount: '100',
    });
    expect((onRows.mock.calls[0]?.[0] as LineDraft[]).length).toBe(2);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('empties the table when no invoice is outstanding, with no message', async () => {
    const user = userEvent.setup();
    const onRows = await bar({ writeOffBasedOn: 'payable' });
    await user.click(
      screen.getByRole('button', { name: 'Fill outstanding invoices' }),
    );
    await waitFor(() => expect(onRows).toHaveBeenCalledWith([]));
    expect(screen.queryByRole('status')).toBeNull();
  });
});

// ---- Nhập nhanh ----

describe('the quick entry box', () => {
  const open = async () => {
    const onCreated = vi.fn();
    await options(
      <QuickEntryDialog
        open
        postingDate='2026-11-28'
        onClose={() => undefined}
        onCreated={onCreated}
      />,
    );
    return onCreated;
  };

  async function pick(
    user: ReturnType<typeof userEvent.setup>,
    label: string,
    name: RegExp,
  ) {
    await user.click(screen.getByRole('combobox', { name: label }));
    await user.click(await screen.findByRole('option', { name }));
  }

  it('says what is missing and makes nothing', async () => {
    const user = userEvent.setup();
    const onCreated = await open();
    await user.click(
      await screen.findByRole('button', { name: /^Make draft/u }),
    );
    expect(await screen.findAllByText('Choose an account')).toHaveLength(2);
    expect(screen.getByText('Type an amount greater than 0')).toBeVisible();
    expect(onCreated).not.toHaveBeenCalled();
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('makes a draft of two lines, the profit-and-loss one with the company cost centre, and hands it over', async () => {
    const user = userEvent.setup();
    const onCreated = await open();
    await pick(user, 'Debit account', /Admin expense/u);
    await pick(user, 'Credit account', /Cash/u);
    await user.type(screen.getByLabelText(/^Amount/u), '100000');
    await user.type(screen.getByLabelText(/^Remark/u), '[[e2e] rent');
    await user.click(screen.getByRole('button', { name: /^Make draft/u }));
    await waitFor(() =>
      expect(onCreated).toHaveBeenCalledWith({ id: 'je-1', number: 'PKT-1' }),
    );
    const post = calls.find((call) => call.method === 'POST');
    expect(post?.json).toMatchObject({
      values: {
        voucherType: 'journalEntry',
        postingDate: '2026-11-28',
        customRemark: true,
        remark: '[e2e] rent',
      },
    });
    const lines = (
      post?.json as {
        lines: { accounts: { values: Record<string, unknown> }[] };
      }
    ).lines.accounts;
    expect(lines).toHaveLength(2);
    expect(lines[0]?.values).toMatchObject({
      account: 'a-exp',
      debitInAccountCurrency: '100000',
      creditInAccountCurrency: 0,
      costCenter: 'cc-main',
    });
    expect(lines[1]?.values).toMatchObject({
      account: 'a-cash',
      creditInAccountCurrency: '100000',
    });
    expect(lines[1]?.values.costCenter).toBeUndefined();
  });

  it('refuses the same account on both sides', async () => {
    const user = userEvent.setup();
    await open();
    await pick(user, 'Debit account', /Cash/u);
    await pick(user, 'Credit account', /Cash/u);
    await user.type(screen.getByLabelText(/^Amount/u), '5');
    await user.click(screen.getByRole('button', { name: /^Make draft/u }));
    expect(
      await screen.findByText('Debit and credit must be different accounts'),
    ).toBeVisible();
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('keeps the box open with the reason when the server refuses', async () => {
    const user = userEvent.setup();
    createAnswer = () =>
      new Response(
        JSON.stringify({
          error: {
            status: 'INVALID_ARGUMENT',
            reason: 'INVALID_ARGUMENT',
            fieldViolations: [
              { field: 'lines.accounts.0.party', description: 'required' },
            ],
          },
        }),
        { status: 400, headers: { 'content-type': 'application/json' } },
      );
    const onCreated = await open();
    await pick(user, 'Debit account', /Admin expense/u);
    await pick(user, 'Credit account', /Cash/u);
    await user.type(screen.getByLabelText(/^Amount/u), '5');
    await user.click(screen.getByRole('button', { name: /^Make draft/u }));
    expect(
      await screen.findByText(/needs to name the customer or supplier/u),
    ).toBeVisible();
    expect(onCreated).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /^Make draft/u })).toBeEnabled();
  });
});
