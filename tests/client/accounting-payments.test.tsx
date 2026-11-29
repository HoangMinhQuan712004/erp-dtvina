// The U7 screens of the Kế toán module (docs/design/accounting-ui.md 6, 7.3, 7.4): the payment entry's form rules (a new kind
// puts the accounts on the right sides, a bank account asks for the bank's reference, no allocation above what an invoice
// owes, the difference goes to a deduction), the form a payment starts from an invoice, "Gỡ đối trừ" and its warning, and the
// reconciliation tool (the operation key and what the server says when only part went through).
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
import { useState } from 'react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UnreconcileDialog } from '#components/accounting-document/unreconcile-dialog';

import enUS from '../../client/locales/en-US.js';
import {
  allocateOldestFirst,
  recalculate,
  referenceRow,
  type Outstanding,
  type PaymentContext,
} from '../../client/pages/accounting/payments/calc.js';
import {
  type CompanyData,
  type SettingsData,
  sidesOf,
  usePaymentEngine,
} from '../../client/pages/accounting/payments/engine.js';
import {
  checkConfig,
  PAYMENT_KINDS,
} from '../../client/pages/accounting/payments/kinds.js';
import { OutstandingDialog } from '../../client/pages/accounting/payments/outstanding-dialog.js';
import { parseFromInvoice } from '../../client/pages/accounting/payments/prefill.js';
import { ReconciliationPage } from '../../client/pages/accounting/reconciliation/page.js';
import {
  fieldShown,
  type CatalogDraft,
} from '../../client/pages/catalogs/form-model.js';
import { holds } from '../../client/pages/catalogs/conditions.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const context: PaymentContext = {
  roundingMethod: 'bankers',
  bankChargesAccount: 'acc-bank-charges',
  costCenter: 'cc-main',
};

const draftOf = (
  values: Record<string, string>,
  lines: CatalogDraft['lines'] = {},
): CatalogDraft => ({ values, lines });

const owed = (
  id: string,
  dueDate: string | null,
  outstanding: number,
): Outstanding => ({
  type: 'salesInvoice',
  id,
  number: `HDB-${id}`,
  dueDate,
  total: outstanding,
  outstanding,
  billNo: '',
  account: 'acc131',
  postingDate: '2026-11-01',
});

// ---- The form's rules ----

describe('what a payment asks for', () => {
  it('asks for the bank reference only while an account of the entry is a bank account', () => {
    const rule = checkConfig().mandatory?.chequeNo;
    expect(holds(rule, { values: { paidToAccountType: 'bank' } })).toBe(true);
    expect(holds(rule, { values: { paidFromAccountType: 'bank' } })).toBe(true);
    expect(holds(rule, { values: { paidToAccountType: 'cash' } })).toBe(false);
    expect(holds(checkConfig().mandatory?.chequeDate, { values: {} })).toBe(
      false,
    );
  });

  it('shows the second account and the received amount of a transfer only', () => {
    const config = checkConfig();
    const transfer = { paymentType: 'internalTransfer' };
    expect(fieldShown(config, 'receivedAmount', transfer)).toBe(true);
    expect(fieldShown(config, 'receivedAmount', { paymentType: 'pay' })).toBe(
      false,
    );
    expect(fieldShown(config, 'paidToBankAccount', transfer)).toBe(true);
  });

  it('knows the three kinds and which side of each is the party', () => {
    expect(PAYMENT_KINDS).toEqual(['receive', 'pay', 'internalTransfer']);
    expect(sidesOf('receive')).toEqual({
      party: 'paidFrom',
      money: ['paidTo'],
    });
    expect(sidesOf('pay')).toEqual({ party: 'paidTo', money: ['paidFrom'] });
    expect(sidesOf('internalTransfer').party).toBeUndefined();
  });
});

describe('the figures of a payment', () => {
  it('lets the received amount follow the paid one and leaves what is not allocated as an advance', () => {
    const result = recalculate(
      draftOf(
        {
          paymentType: 'receive',
          partyType: 'customer',
          party: 'c1',
          paidAmount: '1000',
        },
        {
          references: [
            referenceRow(owed('a', '2026-12-01', 400), 400, 'receive', 'r1'),
          ],
        },
      ),
      context,
    );
    expect(result.draft.values.receivedAmount).toBe('1000');
    expect(result.draft.values.totalAllocatedAmount).toBe('400');
    expect(result.draft.values.unallocatedAmount).toBe('600');
    expect(result.draft.values.differenceAmount).toBe('0');
  });

  it('turns a shortfall into a difference that a deduction row closes', () => {
    // 900 is received for an invoice of 1,000 that is allocated whole: the 100 is not explained until a deduction says what it is.
    const rows = [
      referenceRow(owed('a', '2026-12-01', 1000), 1000, 'receive', 'r1'),
    ];
    const base = {
      paymentType: 'receive',
      partyType: 'customer',
      party: 'c1',
      paidAmount: '900',
    };
    const open = recalculate(draftOf(base, { references: rows }), context);
    expect(Number(open.draft.values.differenceAmount)).toBe(100);
    // The write-off button adds that row and the difference is gone.
    const closed = recalculate(
      draftOf(base, {
        references: rows,
        deductions: [
          {
            key: 'new-line-write-off-0',
            values: {
              account: 'acc-bank-charges',
              costCenter: 'cc-main',
              amount: '100',
            },
          },
        ],
      }),
      context,
    );
    expect(Number(closed.draft.values.differenceAmount)).toBe(0);
  });

  it('writes the exchange row of a transfer that pays out more than it receives', () => {
    const result = recalculate(
      draftOf({
        paymentType: 'internalTransfer',
        paidAmount: '1000',
        receivedAmount: '990',
      }),
      context,
    );
    const rows = result.draft.lines.deductions ?? [];
    expect(rows).toHaveLength(1);
    expect(rows[0]?.values.amount).toBe('10');
    expect(rows[0]?.values.account).toBe('acc-bank-charges');
  });
});

describe('the allocation of "Lấy chứng từ còn nợ"', () => {
  it('spreads the amount over the oldest due first and never gives a document more than it owes', () => {
    const taken = allocateOldestFirst(
      [
        owed('late', '2026-12-20', 500),
        owed('early', '2026-11-30', 300),
        owed('mid', '2026-12-05', 400),
      ],
      900,
    );
    expect(taken.get('early')).toBe(300);
    expect(taken.get('mid')).toBe(400);
    expect(taken.get('late')).toBe(200);
    for (const [id, amount] of taken)
      expect(amount).toBeLessThanOrEqual(
        { late: 500, early: 300, mid: 400 }[id] ?? 0,
      );
  });

  it('gives a return back as far as ERPNext does: the money paid, less what is given back, is what the invoices take', () => {
    const taken = allocateOldestFirst(
      [owed('a', '2026-12-01', 500), owed('ret', '2026-11-01', -200)],
      100,
    );
    expect(taken.get('ret')).toBe(-200);
    expect(taken.get('a')).toBe(300);
  });
});

describe('the form a payment starts from an invoice', () => {
  it('reads the link the invoice button makes and refuses anything else', () => {
    expect(parseFromInvoice('salesInvoice:abc')).toEqual({
      type: 'salesInvoice',
      id: 'abc',
    });
    expect(parseFromInvoice('purchaseInvoice:xyz')).toEqual({
      type: 'purchaseInvoice',
      id: 'xyz',
    });
    expect(parseFromInvoice('journalEntry:abc')).toBeUndefined();
    expect(parseFromInvoice('salesInvoice:')).toBeUndefined();
    expect(parseFromInvoice(null)).toBeUndefined();
  });
});

// ---- The scripted API ----

let permissions: unknown;
let reconcileAnswer: () => Response | { data: unknown };
const calls: ApiCall[] = [];
const keys = new Map<string, string | null>();
const api = vi.fn((call: ApiCall) => {
  calls.push(call);
  const { method, path } = call;
  if (path === 'authorization/permissions') return { data: permissions };
  if (method === 'GET' && path === 'accounting/unreconcile/linked')
    return {
      data: [
        {
          referenceDoctype: 'salesInvoice',
          referenceName: 'inv1',
          referenceNumber: 'HDB-2026-00001',
          allocatedAmount: 250000,
          account: 'acc131',
        },
        {
          referenceDoctype: 'salesInvoice',
          referenceName: 'inv2',
          referenceNumber: 'HDB-2026-00002',
          allocatedAmount: 100000,
          account: 'acc131',
        },
      ],
    };
  if (method === 'POST' && path === 'accounting/unreconcile')
    return { data: { number: 'UR-1' } };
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
        payments: [
          {
            referenceType: 'paymentEntry',
            referenceName: 'pay1',
            referenceNumber: 'PT-2026-00001',
            referenceRow: null,
            postingDate: '2026-11-02',
            isAdvance: true,
            amount: 300,
            costCenter: null,
            remarks: null,
          },
        ],
      },
    };
  if (method === 'POST' && path === 'accounting/reconciliation/allocate')
    return {
      data: [
        {
          referenceType: 'paymentEntry',
          referenceName: 'pay1',
          referenceNumber: 'PT-2026-00001',
          referenceRow: null,
          invoiceType: 'salesInvoice',
          invoiceNumber: 'HDB-2026-00001',
          allocatedAmount: 300,
          unreconciledAmount: 300,
          costCenter: null,
        },
      ],
    };
  if (method === 'POST' && path === 'accounting/reconciliation/reconcile')
    return reconcileAnswer();
  if (method === 'GET' && path === 'documents/salesInvoice/options/customer')
    return { data: [{ id: 'c1', code: 'KH1', name: 'An Phat', active: true }] };
  if (method === 'GET' && path === 'documents/customer/records/c1')
    return { data: { lines: { accounts: [{ account: 'acc131' }] } } };
  if (method === 'GET' && path === 'accounting/options/account')
    return {
      data: [{ id: 'acc131', code: '131', name: 'Receivable', active: true }],
    };
  if (method === 'GET' && path === 'documents/salesInvoice/records')
    return {
      data: {
        items: [
          {
            id: 'i1',
            number: 'HDB-1',
            dueDate: '2026-12-20',
            postingDate: '2026-11-01',
            grandTotal: 400,
            outstandingAmount: 400,
          },
          {
            id: 'i2',
            number: 'HDB-2',
            dueDate: '2026-12-01',
            postingDate: '2026-11-01',
            grandTotal: 300,
            outstandingAmount: 300,
          },
        ],
      },
    };
  if (path === 'documents') return { data: [] };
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

const options = (element: React.ReactElement, route = '/') =>
  renderWithApp(element, {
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
  });

beforeEach(() => {
  api.mockClear();
  calls.length = 0;
  keys.clear();
  permissions = { unrestricted: true, permissions: [] };
  reconcileAnswer = () => ({ data: { allocations: 1 } });
});

// ---- The engine: a new kind ----

const settings: SettingsData = { roundingMethod: 'bankers' } as SettingsData;
const company = {
  defaultReceivableAccount: 'acc131',
  defaultPayableAccount: 'acc331',
  defaultBankAccount: 'acc112',
} as unknown as CompanyData;

function Engine({ start }: { readonly start: CatalogDraft }) {
  const [draft, setDraft] = useState(start);
  const engine = usePaymentEngine({
    draft,
    onChange: setDraft,
    settings,
    company,
  });
  return (
    <div>
      <output data-testid='draft'>{JSON.stringify(draft.values)}</output>
      <button
        type='button'
        onClick={() =>
          engine.change({
            ...draft,
            values: { ...draft.values, paymentType: 'pay' },
          })
        }
      >
        make-pay
      </button>
    </div>
  );
}

describe('a new kind', () => {
  it('swaps the accounts to the other sides and brings in the company defaults', async () => {
    const user = userEvent.setup();
    await options(
      <Engine
        start={draftOf({
          paymentType: 'receive',
          partyType: 'customer',
          party: 'c1',
          paidFrom: 'acc131',
          paidTo: 'acc112',
        })}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'make-pay' }));
    await waitFor(() => {
      const values = JSON.parse(
        screen.getByTestId('draft').textContent ?? '{}',
      ) as Record<string, string>;
      expect(values.paymentType).toBe('pay');
      // The party goes (a customer is not a supplier); the payable account is the party side and the bank the money side.
      expect(values.partyType).toBe('supplier');
      expect(values.party).toBe('');
      expect(values.paidTo).toBe('acc331');
      expect(values.paidFrom).toBe('acc112');
    });
  });
});

// ---- Lấy chứng từ còn nợ ----

describe('"Lấy chứng từ còn nợ"', () => {
  const dialog = (amount: number, onTake = vi.fn()) =>
    options(
      <OutstandingDialog
        open
        partyType='customer'
        party='c1'
        partyName='An Phat'
        paymentType='receive'
        amount={amount}
        onClose={() => undefined}
        onTake={onTake}
      />,
    );

  it('reads by itself, with no filter button, and ticks the oldest due first for the amount typed', async () => {
    const onTake = vi.fn();
    const user = userEvent.setup();
    await dialog(350, onTake);
    await waitFor(() => expect(screen.getByText('HDB-2')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Filter' })).toBeNull();
    // 350 needs the one due first (300) and the next (400): both ticked.
    await waitFor(() =>
      expect(
        screen.getByText('2 selected, 700 outstanding'),
      ).toBeInTheDocument(),
    );
    await user.click(screen.getByRole('button', { name: /Take 2 documents/ }));
    expect(onTake).toHaveBeenCalledTimes(1);
    expect(onTake.mock.calls[0]?.[0].spread).toBe(true);
    const read = calls.filter(
      (call) => call.path === 'documents/salesInvoice/records',
    );
    expect(read).toHaveLength(1);
    const filter = JSON.parse(String(read[0]?.query?.filter)) as {
      field: string;
      op: string;
    }[];
    expect(
      filter.some((item) => item.field === 'customer' && item.op === 'eq'),
    ).toBe(true);
  });

  it('ticks nothing when no amount is typed', async () => {
    await dialog(0);
    await waitFor(() => expect(screen.getByText('HDB-1')).toBeInTheDocument());
    expect(screen.getByText('Nothing selected')).toBeInTheDocument();
  });
});

// ---- Gỡ đối trừ ----

describe('"Gỡ đối trừ"', () => {
  it('warns that the document it makes cannot be cancelled, before anything is sent', async () => {
    await options(
      <UnreconcileDialog
        open
        onClose={() => undefined}
        onDone={() => undefined}
        voucher={{ type: 'paymentEntry', id: 'pay1', number: 'PT-2026-00001' }}
      />,
    );
    const warning = await screen.findByText(
      'The unreconcile document cannot be cancelled',
    );
    expect(warning).toBeVisible();
    expect(
      calls.some(
        (call) =>
          call.method === 'POST' && call.path === 'accounting/unreconcile',
      ),
    ).toBe(false);
  });

  it('lists the reconciled rows, sends only the ticked ones and reports the new document', async () => {
    const user = userEvent.setup();
    const done = vi.fn();
    await options(
      <UnreconcileDialog
        open
        onClose={() => undefined}
        onDone={done}
        voucher={{ type: 'paymentEntry', id: 'pay1', number: 'PT-2026-00001' }}
      />,
    );
    const rows = await screen.findAllByRole('checkbox');
    expect(rows.length).toBeGreaterThanOrEqual(2);
    const first = rows[0] as HTMLElement;
    await user.click(first);
    await user.click(
      screen.getByRole('button', { name: 'Unreconcile selected' }),
    );
    await waitFor(() => expect(done).toHaveBeenCalled());
    const post = calls.find(
      (call) =>
        call.method === 'POST' && call.path === 'accounting/unreconcile',
    );
    expect(post?.json).toMatchObject({
      voucherType: 'paymentEntry',
      voucherNo: 'pay1',
      allocations: [
        { referenceDoctype: 'salesInvoice', referenceName: 'inv1' },
      ],
    });
    expect((post?.json as { allocations: unknown[] }).allocations).toHaveLength(
      1,
    );
  });
});

// ---- Đối trừ công nợ ----

function Reconciliation() {
  return (
    <Routes>
      <Route path='/' element={<ReconciliationPage />} />
    </Routes>
  );
}

describe('the reconciliation tool', () => {
  it('has no buttons for someone without the reconcile permission', async () => {
    permissions = { unrestricted: false, permissions: [] };
    await options(<Reconciliation />);
    expect(
      await screen.findByRole('heading', { name: 'Reconciliation' }),
    ).toBeVisible();
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        expect.objectContaining({ path: 'authorization/permissions' }),
      ),
    );
    expect(document.querySelector('[data-action="fetch"]')).toBeNull();
    expect(document.querySelector('[data-action="apply"]')).toBeNull();
  });

  it('shows the fetch button to someone who may reconcile', async () => {
    await options(<Reconciliation />);
    await waitFor(() =>
      expect(document.querySelector('[data-action="fetch"]')).not.toBeNull(),
    );
  });

  async function pairAndApply() {
    const user = userEvent.setup();
    await options(<Reconciliation />);
    await user.click(await screen.findByRole('combobox', { name: 'Party' }));
    await user.click(await screen.findByRole('option', { name: /An Phat/u }));
    const fetch = await waitFor(() => {
      const button = document.querySelector<HTMLButtonElement>(
        '[data-action="fetch"]',
      );
      expect(button).not.toBeNull();
      expect(button?.disabled).toBe(false);
      return button as HTMLButtonElement;
    });
    await user.click(fetch);
    const invoice = await waitFor(() => {
      const row = document.querySelector('[data-line-slot="invoice-row"]');
      expect(row).not.toBeNull();
      return row as HTMLElement;
    });
    // The two lists are the shared DataTable: ticking a row counts it in "Selected", and the strip follows the ticks.
    expect(
      document.querySelectorAll(
        '[data-slot="invoice-table"] [data-slot="data-table"], [data-slot="payment-table"] [data-slot="data-table"]',
      ),
    ).toHaveLength(2);
    expect(
      document.querySelector('[data-total="difference"]')!.textContent,
    ).toBe('0');
    await user.click(within(invoice).getByRole('checkbox'));
    await waitFor(() =>
      expect(
        document.querySelector('[data-total="invoices"]')!.textContent,
      ).not.toBe('0'),
    );
    const payment = document.querySelector(
      '[data-line-slot="payment-row"]',
    ) as HTMLElement;
    await user.click(within(payment).getByRole('checkbox'));
    await waitFor(() =>
      expect(
        document.querySelector('[data-total="payments"]')!.textContent,
      ).not.toBe('0'),
    );
    await user.click(
      document.querySelector('[data-action="pair"]') as HTMLElement,
    );
    await user.click(
      await waitFor(() => {
        const button = document.querySelector('[data-action="apply"]');
        expect(button).not.toBeNull();
        return button as HTMLElement;
      }),
    );
    return user;
  }

  it('posts the pairs with an operation key and reloads both tables', async () => {
    await pairAndApply();
    await waitFor(() =>
      expect(
        calls.some(
          (call) => call.path === 'accounting/reconciliation/reconcile',
        ),
      ).toBe(true),
    );
    const post = calls.find(
      (call) => call.path === 'accounting/reconciliation/reconcile',
    );
    expect(post?.method).toBe('POST');
    const sent = [...keys.entries()].find(([path]) =>
      path.endsWith('accounting/reconciliation/reconcile'),
    );
    expect(sent?.[1]).toBeTruthy();
    const fetched = calls.filter(
      (call) => call.path === 'accounting/reconciliation/entries',
    );
    await waitFor(() =>
      expect(
        calls.filter(
          (call) => call.path === 'accounting/reconciliation/entries',
        ).length,
      ).toBeGreaterThan(fetched.length - 1),
    );
    expect(fetched.length).toBeGreaterThanOrEqual(2);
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
    await pairAndApply();
    expect(
      await screen.findByText(
        /Only 1 pairs were reconciled; the rest was not done/u,
      ),
    ).toBeVisible();
    const fetched = calls.filter(
      (call) => call.path === 'accounting/reconciliation/entries',
    );
    expect(fetched.length).toBeGreaterThanOrEqual(2);
  });
});
