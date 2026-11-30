// The reconciliation tool as "Làm lại 3" builds it (docs/design/accounting-ui.md, "Đối trừ công nợ"; job C): one row of
// parameters, two tables, one block at the bottom. Choosing the party reads both tables by itself, there is one primary
// button at a time, what is ticked is counted in one place, and the note date of a return invoice is checked against the
// closed period. The operation key and the partial answer of the server stay as U7 made them.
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
import { screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import {
  filtersQuery,
  NO_FILTERS,
  readFilters,
} from '../../client/pages/accounting/reconciliation/filters-model.js';
import { ReconciliationPage } from '../../client/pages/accounting/reconciliation/page.js';
import packageMetadata from '../../package.json' with { type: 'json' };

let permissions: unknown;
let reconcileAnswer: () => Response | { data: unknown };
let controls: Record<string, unknown>;
let payments: Record<string, unknown>[];
const calls: ApiCall[] = [];
const keys = new Map<string, string | null>();

const advance = {
  referenceType: 'paymentEntry',
  referenceName: 'pay1',
  referenceNumber: 'PT-2026-00001',
  referenceRow: null,
  postingDate: '2026-11-02',
  isAdvance: true,
  amount: 300,
  costCenter: null,
  remarks: null,
};
const returnInvoice = {
  referenceType: 'salesInvoice',
  referenceName: 'ret1',
  referenceNumber: 'HDB-2026-00009',
  referenceRow: null,
  postingDate: '2026-11-03',
  isAdvance: false,
  amount: 300,
  costCenter: null,
  remarks: null,
};

const api = vi.fn((call: ApiCall) => {
  calls.push(call);
  const { method, path } = call;
  if (path === 'authorization/permissions') return { data: permissions };
  if (method === 'GET' && path === 'accounting/controls')
    return { data: controls };
  if (method === 'GET' && path === 'accounting/reconciliation/entries')
    return {
      data: {
        invoices: [
          {
            invoiceType: 'salesInvoice',
            invoiceNumber: 'HDB-2026-00001',
            invoiceLabel: 'HDB-2026-00001',
            invoiceDate: '2026-11-01',
            dueDate: '2026-12-01',
            amount: 300,
            outstandingAmount: 300,
            costCenter: null,
          },
        ],
        payments,
        invoicesPage: { total: 1, totalCapped: false, limit: 50 },
        paymentsPage: { total: payments.length, totalCapped: false, limit: 50 },
      },
    };
  if (method === 'POST' && path === 'accounting/reconciliation/allocate') {
    const body = call.json as { payments: Record<string, unknown>[] };
    const first = body.payments[0] ?? advance;
    return {
      data: [
        {
          referenceType: first.referenceType,
          referenceName: first.referenceName,
          referenceNumber: first.referenceNumber,
          referenceRow: null,
          invoiceType: 'salesInvoice',
          invoiceNumber: 'HDB-2026-00001',
          allocatedAmount: 300,
          unreconciledAmount: 300,
          costCenter: null,
        },
      ],
    };
  }
  if (method === 'POST' && path === 'accounting/reconciliation/reconcile')
    return reconcileAnswer();
  if (method === 'GET' && path === 'accounting/options/costCenter')
    return {
      data: [{ id: 'cc1', code: 'CC1', name: 'Main office', active: true }],
    };
  if (method === 'GET' && path === 'documents/salesInvoice/options/customer')
    return { data: [{ id: 'c1', code: 'KH1', name: 'An Phat', active: true }] };
  if (method === 'GET' && path === 'documents/customer/records/c1')
    return { data: { lines: { accounts: [{ account: 'acc131' }] } } };
  if (method === 'GET' && path === 'accounting/reconciliation/advanceAccount')
    return { data: { account: 'acc131' } };
  if (method === 'GET' && path === 'accounting/options/account')
    return {
      data: [{ id: 'acc131', code: '131', name: 'Receivable', active: true }],
    };
  return { data: [] };
});

const services = (app: {
  container: {
    singleton: (token: unknown, factory: (resolver: never) => unknown) => void;
  };
}) =>
  app.container.singleton(
    authorizationClientToken,
    ((resolver: { resolve: (token: unknown) => never }) =>
      new AuthorizationClient(resolver.resolve(apiClientToken))) as never,
  );

const render = (route = '/') =>
  renderWithApp(
    <Routes>
      <Route path='/' element={<ReconciliationPage />} />
    </Routes>,
    {
      route,
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: async (request) => {
        if (request.method === 'POST')
          keys.set(
            new URL(request.url).pathname,
            request.headers.get('Idempotency-Key'),
          );
        return answerApi(api)(request);
      },
      services: services as never,
    },
  );

beforeEach(() => {
  api.mockClear();
  calls.length = 0;
  keys.clear();
  permissions = { unrestricted: true, permissions: [] };
  reconcileAnswer = () => ({ data: { allocations: 1 } });
  controls = {
    frozenTillDate: null,
    mayWriteFrozen: false,
    isCreditController: false,
  };
  payments = [advance];
});

const entriesCalls = () =>
  calls.filter((call) => call.path === 'accounting/reconciliation/entries');
const dock = () =>
  document.querySelector<HTMLElement>('[data-slot="recon-dock"]');
const isPrimary = (button: Element) =>
  button.className.split(/\s+/u).includes('bg-primary');

async function choosePartyAndWait() {
  const user = userEvent.setup();
  await render();
  await user.click(await screen.findByRole('combobox', { name: 'Party' }));
  await user.click(await screen.findByRole('option', { name: /An Phat/u }));
  // As ERPNext, nothing is read until "Get Unreconciled Entries" is pressed.
  await user.click(
    await screen.findByRole('button', { name: 'Get Unreconciled Entries' }),
  );
  await waitFor(() => expect(entriesCalls().length).toBeGreaterThan(0), {
    timeout: 4000,
  });
  await waitFor(() =>
    expect(
      document.querySelector('[data-line-slot="invoice-row"]'),
    ).not.toBeNull(),
  );
  return user;
}

async function tickBothSides(user: ReturnType<typeof userEvent.setup>) {
  const invoice = document.querySelector(
    '[data-line-slot="invoice-row"]',
  ) as HTMLElement;
  await user.click(within(invoice).getByRole('checkbox'));
  const payment = document.querySelector(
    '[data-line-slot="payment-row"]',
  ) as HTMLElement;
  await user.click(within(payment).getByRole('checkbox'));
}

describe('the filters of the tool', () => {
  it('reads and writes them as text on the URL and makes the query of the lists', () => {
    const filters = readFilters(
      new URLSearchParams(
        'from=2026-10-01&to=2026-11-28&invoiceFrom=2026-10-15&invoiceAbove=1000000&paymentBelow=50000000&paymentLimit=900&costCenter=cc1',
      ),
    );
    const query = filtersQuery(filters);
    // One range of days for both sides; a side's own range wins over it.
    expect(query).toMatchObject({
      fromInvoiceDate: '2026-10-15',
      toInvoiceDate: '2026-11-28',
      fromPaymentDate: '2026-10-01',
      toPaymentDate: '2026-11-28',
      minimumInvoiceAmount: '1000000',
      maximumPaymentAmount: '50000000',
      paymentLimit: '500',
      costCenter: 'cc1',
    });
    expect(filtersQuery(NO_FILTERS)).toEqual({});
  });
});

describe('the reconciliation tool', () => {
  it('draws the parameters on one row: one switch for the kind of party, one box for the party', async () => {
    await render();
    const params = await screen.findByRole('radiogroup', {
      name: 'Party type',
    });
    expect(within(params).getAllByRole('radio')).toHaveLength(2);
    // The kind and the party are not two boxes: no second combobox named for the kind.
    expect(screen.queryByRole('combobox', { name: 'Party type' })).toBeNull();
    expect(screen.getAllByRole('combobox', { name: 'Party' })).toHaveLength(1);
    expect(document.querySelector('[data-action="fetch"]')).toBeNull();
    expect(
      screen.getByText('Choose a customer to see the documents.'),
    ).toBeVisible();
  });

  it('has no buttons for someone without the reconcile permission', async () => {
    permissions = { unrestricted: false, permissions: [] };
    const user = userEvent.setup();
    await render();
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        expect.objectContaining({ path: 'authorization/permissions' }),
      ),
    );
    await user.click(await screen.findByRole('combobox', { name: 'Party' }));
    await user.click(await screen.findByRole('option', { name: /An Phat/u }));
    await user.click(
      await screen.findByRole('button', { name: 'Get Unreconciled Entries' }),
    );
    await waitFor(() =>
      expect(
        document.querySelector('[data-line-slot="invoice-row"]'),
      ).not.toBeNull(),
    );
    const invoice = document.querySelector(
      '[data-line-slot="invoice-row"]',
    ) as HTMLElement;
    await user.click(within(invoice).getByRole('checkbox'));
    const payment = document.querySelector(
      '[data-line-slot="payment-row"]',
    ) as HTMLElement;
    await user.click(within(payment).getByRole('checkbox'));
    expect(dock()!.querySelectorAll('button')).toHaveLength(0);
    expect(document.querySelector('[data-action="pair"]')).toBeNull();
    expect(document.querySelector('[data-action="apply"]')).toBeNull();
  });

  it('reads both tables only when "Get Unreconciled Entries" is pressed, with the party and its account', async () => {
    const user = userEvent.setup();
    await render();
    await user.click(await screen.findByRole('combobox', { name: 'Party' }));
    await user.click(await screen.findByRole('option', { name: /An Phat/u }));
    const button = await screen.findByRole('button', {
      name: 'Get Unreconciled Entries',
    });
    // Choosing the party reads nothing.
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(entriesCalls()).toHaveLength(0);
    await user.click(button);
    await waitFor(() => expect(entriesCalls()).toHaveLength(1));
    expect(entriesCalls()[0]!.query).toMatchObject({
      partyType: 'customer',
      party: 'c1',
      receivablePayableAccount: 'acc131',
    });
    await waitFor(() =>
      expect(
        document.querySelectorAll(
          '[data-slot="invoice-table"] [data-slot="data-table"], [data-slot="payment-table"] [data-slot="data-table"]',
        ),
      ).toHaveLength(2),
    );
  });

  it('reads again when the invoice name changes (payment_reconciliation.js:226), and for no other condition', async () => {
    const user = await choosePartyAndWait();
    const before = entriesCalls().length;
    await user.click(screen.getByRole('button', { name: 'Filter' }));
    // A condition that is not a name waits for the button.
    await user.type(
      await screen.findByRole('textbox', { name: 'Most invoices to show' }),
      '5{Enter}',
    );
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(entriesCalls()).toHaveLength(before);
    // The invoice name reads at once, with the name in the query.
    await user.type(
      await screen.findByRole('textbox', { name: 'Invoice number' }),
      'HDB-7{Enter}',
    );
    await waitFor(() => expect(entriesCalls().length).toBe(before + 1));
    expect(entriesCalls().at(-1)!.query).toMatchObject({
      invoiceName: 'HDB-7',
    });
  });

  it('has one primary button at a time: "Match", then "Reconcile" with "Match again" beside it', async () => {
    const user = await choosePartyAndWait();
    // Nothing ticked: as ERPNext's Allocate, every row of both tables is matched, and the block says so.
    expect(
      within(dock()!).getByText(/every row of both tables/u),
    ).toBeVisible();
    let buttons: Element[] = [...dock()!.querySelectorAll('button')];
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.getAttribute('data-action')).toBe('pair');
    expect(isPrimary(buttons[0]!)).toBe(true);

    await tickBothSides(user);
    await waitFor(() =>
      expect(dock()!.querySelector('[data-total="invoices"]')).not.toBeNull(),
    );
    buttons = [...dock()!.querySelectorAll('button')];
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.textContent).toBe('Match');
    expect(document.querySelector('[data-action="apply"]')).toBeNull();

    await user.click(buttons[0]!);
    await waitFor(() =>
      expect(document.querySelector('[data-action="apply"]')).not.toBeNull(),
    );
    // The pair stays a secondary button; the one primary is "Reconcile <amount>".
    buttons = [...dock()!.querySelectorAll('[data-action]')];
    expect(buttons.filter(isPrimary)).toHaveLength(1);
    expect(
      isPrimary(
        buttons.find((b) => b.getAttribute('data-action') === 'apply')!,
      ),
    ).toBe(true);
    expect(
      buttons.find((b) => b.getAttribute('data-action') === 'pair')!
        .textContent,
    ).toBe('Match');
    expect(
      document.querySelector('[data-action="apply"]')!.textContent,
    ).toBe('Reconcile');
  });

  it('matches every row of both tables when nothing is ticked, as ERPNext does', async () => {
    const user = await choosePartyAndWait();
    await user.click(document.querySelector('[data-action="pair"]')!);
    await waitFor(() =>
      expect(document.querySelector('[data-action="apply"]')).not.toBeNull(),
    );
    const allocate = calls.find(
      (call) => call.path === 'accounting/reconciliation/allocate',
    )!;
    const body = allocate.json as { payments: unknown[]; invoices: unknown[] };
    expect(body.payments).toHaveLength(1);
    expect(body.invoices).toHaveLength(1);
  });

  it('shows a row as ERPNext lists it: the number, its day and its kind', async () => {
    await choosePartyAndWait();
    const invoice = document.querySelector('[data-line-slot="invoice-row"]')!;
    expect(invoice.textContent).toContain('HDB-2026-00001');
    expect(invoice.textContent).toContain('Sales invoice');
    const payment = document.querySelector('[data-line-slot="payment-row"]')!;
    expect(payment.textContent).toContain('PT-2026-00001');
    expect(payment.textContent).toContain('Payment entry');
    expect(payment.textContent).toContain('advance');
  });

  it('lets the cost centre of a pair be chosen and sends it', async () => {
    const user = await choosePartyAndWait();
    await user.click(document.querySelector('[data-action="pair"]')!);
    await waitFor(() =>
      expect(
        document.querySelector('[data-slot="pair-cost-center"]'),
      ).not.toBeNull(),
    );
    await user.click(
      within(
        document.querySelector('[data-slot="pair-cost-center"]') as HTMLElement,
      ).getByRole('combobox'),
    );
    await user.click(
      await screen.findByRole('option', { name: /Main office/u }),
    );
    await user.click(document.querySelector('[data-action="apply"]')!);
    await waitFor(() =>
      expect(
        calls.some(
          (call) => call.path === 'accounting/reconciliation/reconcile',
        ),
      ).toBe(true),
    );
    const post = calls.find(
      (call) => call.path === 'accounting/reconciliation/reconcile',
    )!;
    expect(
      (post.json as { allocations: { costCenter: string }[] }).allocations[0]!
        .costCenter,
    ).toBe('cc1');
  });

  it('counts what is ticked in the block at the bottom and nowhere else', async () => {
    const user = await choosePartyAndWait();
    await tickBothSides(user);
    await waitFor(() =>
      expect(dock()!.querySelector('[data-total="invoices"]')).not.toBeNull(),
    );
    expect(document.querySelectorAll('[data-total="invoices"]')).toHaveLength(
      1,
    );
    expect(document.querySelectorAll('[data-total="payments"]')).toHaveLength(
      1,
    );
    expect(
      dock()!.contains(document.querySelector('[data-total="invoices"]')),
    ).toBe(true);
    // The heads of the two tables only name the list and how many rows it has.
    for (const slot of ['invoice-table', 'payment-table']) {
      const heading = document.querySelector(`[data-slot="${slot}"] h3`)!;
      expect(heading.textContent).not.toMatch(/selected/iu);
    }
    // The difference of the two tickings is in the block too.
    expect(
      dock()!.querySelector('[data-total="difference"]')!.textContent,
    ).toBe('0');
  });

  async function pairAndApply(user: ReturnType<typeof userEvent.setup>) {
    await tickBothSides(user);
    await user.click(
      await waitFor(() => {
        const button = document.querySelector('[data-action="pair"]');
        expect(button).not.toBeNull();
        return button as HTMLElement;
      }),
    );
    await user.click(
      await waitFor(() => {
        const button = document.querySelector('[data-action="apply"]');
        expect(button).not.toBeNull();
        return button as HTMLElement;
      }),
    );
  }

  it('posts the pairs with an operation key and reads both tables again', async () => {
    const user = await choosePartyAndWait();
    const readBefore = entriesCalls().length;
    await pairAndApply(user);
    await waitFor(() =>
      expect(
        calls.some(
          (call) => call.path === 'accounting/reconciliation/reconcile',
        ),
      ).toBe(true),
    );
    const sent = [...keys.entries()].find(([path]) =>
      path.endsWith('accounting/reconciliation/reconcile'),
    );
    expect(sent?.[1]).toMatch(/^\d{13}\.[0-9a-f-]{36}$/u);
    await waitFor(() =>
      expect(entriesCalls().length).toBeGreaterThan(readBefore),
    );
  });

  it('says what went through when the server refuses after applying part of the pairs', async () => {
    reconcileAnswer = () =>
      Response.json(
        {
          error: {
            code: 'ACCOUNTING_RECON_SAME_VOUCHER',
            reason: 'ACCOUNTING_RECON_SAME_VOUCHER',
            message: 'refused',
            metadata: { applied: 1, notes: ['second pair: invoice is paid'] },
          },
        },
        { status: 409 },
      );
    const readsBefore = entriesCalls().length;
    const user = await choosePartyAndWait();
    await pairAndApply(user);
    expect(
      await screen.findByText(
        /Only 1 pairs were reconciled; the rest was not done/u,
      ),
    ).toBeVisible();
    expect(entriesCalls().length).toBeGreaterThan(readsBefore + 1);
  });

  it('refuses a pair above what is left, in words beside the pair, and sends nothing', async () => {
    const user = await choosePartyAndWait();
    await tickBothSides(user);
    await user.click(
      await waitFor(() => {
        const button = document.querySelector('[data-action="pair"]');
        expect(button).not.toBeNull();
        return button as HTMLElement;
      }),
    );
    const amount = await screen.findByRole('textbox', { name: 'Amount' });
    await user.clear(amount);
    await user.type(amount, '999');
    expect(await screen.findByText(/The amount is at most 300/u)).toBeVisible();
    expect(amount).toHaveAttribute('aria-invalid', 'true');
    await user.click(document.querySelector('[data-action="apply"]')!);
    expect(
      calls.some((call) => call.path === 'accounting/reconciliation/reconcile'),
    ).toBe(false);
    // The button is still there and still the primary one: it never greys out.
    expect(isPrimary(document.querySelector('[data-action="apply"]')!)).toBe(
      true,
    );
  });
});

describe('the day of the credit note of a return invoice (A1, item 7)', () => {
  beforeEach(() => {
    payments = [returnInvoice];
  });

  async function pairedReturn() {
    const user = await choosePartyAndWait();
    await tickBothSides(user);
    await user.click(
      await waitFor(() => {
        const button = document.querySelector('[data-action="pair"]');
        expect(button).not.toBeNull();
        return button as HTMLElement;
      }),
    );
    await waitFor(() =>
      expect(document.querySelector('[data-slot="note-date"]')).not.toBeNull(),
    );
    return user;
  }

  it('shows the day, today by default, only for a return invoice', async () => {
    payments = [advance];
    const user = await choosePartyAndWait();
    await tickBothSides(user);
    await user.click(document.querySelector('[data-action="pair"]')!);
    await waitFor(() =>
      expect(document.querySelector('[data-action="apply"]')).not.toBeNull(),
    );
    expect(document.querySelector('[data-slot="note-date"]')).toBeNull();
  });

  it('is today by default and goes to the server as the pair carries it', async () => {
    const user = await pairedReturn();
    const note = document.querySelector('[data-slot="note-date"]')!;
    expect(
      within(note as HTMLElement).getByText('Credit note dated'),
    ).toBeVisible();
    expect(note.querySelector('[data-slot="frozen-date-note"]')).toBeNull();
    await user.click(document.querySelector('[data-action="apply"]')!);
    await waitFor(() =>
      expect(
        calls.some(
          (call) => call.path === 'accounting/reconciliation/reconcile',
        ),
      ).toBe(true),
    );
    const post = calls.find(
      (call) => call.path === 'accounting/reconciliation/reconcile',
    )!;
    const sent = (post.json as { allocations: Record<string, string>[] })
      .allocations[0]!;
    expect(sent.debitOrCreditNotePostingDate).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
  });

  it('says so and sends nothing when the day falls in a closed period', async () => {
    controls = {
      frozenTillDate: '2099-12-31',
      mayWriteFrozen: false,
      isCreditController: false,
    };
    const user = await pairedReturn();
    await waitFor(() =>
      expect(
        document.querySelector('[data-slot="frozen-date-note"]'),
      ).not.toBeNull(),
    );
    await user.click(document.querySelector('[data-action="apply"]')!);
    // The refusal is in words beside the pair, and nothing is sent.
    expect(
      await screen.findByText(/The books are closed up to/u),
    ).toBeVisible();
    expect(
      calls.some((call) => call.path === 'accounting/reconciliation/reconcile'),
    ).toBe(false);
    expect(
      document.querySelector('[data-slot="note-date"] [data-invalid]'),
    ).not.toBeNull();
    expect(isPrimary(document.querySelector('[data-action="apply"]')!)).toBe(
      true,
    );
  });

  it('lets someone with the role for closed periods go on', async () => {
    controls = {
      frozenTillDate: '2099-12-31',
      mayWriteFrozen: true,
      isCreditController: false,
    };
    const user = await pairedReturn();
    await user.click(document.querySelector('[data-action="apply"]')!);
    await waitFor(() =>
      expect(
        calls.some(
          (call) => call.path === 'accounting/reconciliation/reconcile',
        ),
      ).toBe(true),
    );
  });
});
