// The three screens of Bán hàng round 5 (Công nợ phải thu, Thu tiền list, new receipt) with Kế toán switched off, started from
// tests/client/page-harness.test.tsx: each opens, shows no word or link that points to Kế toán, and keeps its collect buttons.
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthenticationProvider,
  authenticationClientToken,
} from '@nocobase/app-plugin-authentication/client';
import {
  AuthorizationClient,
  authorizationClientToken,
  type AuthorizationSnapshot,
} from '@nocobase/app-plugin-authorization/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import PaymentCreatePage from '../../client/pages/sales/receipts/create.js';
import { PaymentListPage } from '../../client/pages/sales/receipts/list-page.js';
import ReceivablesPage from '../../client/pages/sales/receivables/page.js';
import {
  FeaturesContext,
  type FeaturesState,
} from '../../client/lib/features.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const permissions: AuthorizationSnapshot = {
  unrestricted: true,
  permissions: [],
};

const figures = (total: number, overdue = 0) => ({
  thisWeek: overdue,
  overdue,
  nextWeek: 0,
  later: total - overdue,
  returns: 0,
  advances: 0,
  debt: total,
  total,
});

const receivables = {
  asOf: '2026-12-21',
  weekEnd: '2026-12-27',
  currency: 'VND',
  totals: {
    receivable: 300000,
    debt: 300000,
    overdue: 100000,
    thisWeek: 100000,
    nextWeek: 0,
    later: 200000,
    returns: 0,
    advances: 0,
    unbilled: 0,
    overdueInvoices: 1,
    overdueCustomers: 1,
    customers: 1,
  },
  view: 'customer',
  customers: [
    {
      customer: 'c1',
      name: 'Xây dựng An Khang',
      currency: 'VND',
      own: figures(300000, 100000),
      base: figures(300000, 100000),
      invoices: 2,
      note: { kind: 'overdue', amount: 100000, days: 19, invoices: 1 },
      hasDue: true,
      unbilled: 0,
      creditLimit: 0,
      creditLeft: null,
    },
  ],
  invoices: [],
  total: 1,
  nextCursor: null,
};

const open = {
  asOf: '2026-12-21',
  weekEnd: '2026-12-27',
  currency: 'VND',
  currencies: ['VND'],
  invoices: [
    {
      type: 'salesInvoice',
      id: 'i1',
      number: 'HDB-1',
      einvoiceNumber: null,
      invoiceDate: '2026-11-01',
      dueDate: '2026-12-01',
      currency: 'VND',
      outstanding: 100000,
      bucket: 'overdue1_30',
      daysOverdue: 20,
      daysLeft: null,
      salesOrder: null,
      salesOrderNumber: null,
    },
    {
      type: 'salesInvoice',
      id: 'i2',
      number: 'HDB-2',
      einvoiceNumber: null,
      invoiceDate: '2026-12-10',
      dueDate: '2027-01-10',
      currency: 'VND',
      outstanding: 200000,
      bucket: 'notDue',
      daysOverdue: 0,
      daysLeft: 20,
      salesOrder: null,
      salesOrderNumber: null,
    },
  ],
  orders: [],
  advances: [],
  credits: [],
  sources: [{ id: 'cash', name: null, accountNo: null, currency: 'VND' }],
  suggestion: [{ type: 'salesInvoice', id: 'i1', amount: 100000 }],
};

const receipts = {
  total: 1,
  all: 1,
  counts: { all: 1, draft: 1, ahead: 0, cash: 1, bank: 0 },
  rows: [
    {
      id: 'p1',
      number: 'PT-1',
      kind: 'receipt',
      customer: 'c1',
      customerName: 'Xây dựng An Khang',
      status: 'draft',
      date: '2026-12-19',
      source: { kind: 'cash', name: null, short: null },
      invoices: ['HDB-1'],
      orders: [],
      ahead: 0,
      amount: 100000,
      currency: 'VND',
    },
  ],
};

let answerOf = receivables;

const api = vi.fn(({ method, path }: ApiCall) => {
  if (path === 'sales/formSettings')
    return {
      data: {
        settings: { roundingMethod: 'bankers' },
        company: { defaultCurrency: 'VND' },
      },
    };
  if (path === 'authorization/permissions') return { data: permissions };
  if (method === 'GET' && path === 'documents')
    return {
      data: [{ key: 'paymentEntry', actions: ['view', 'create', 'update'] }],
    };
  if (path.startsWith('sales/receivables')) return { data: answerOf };
  if (path.startsWith('documents/customerGroup/records'))
    return { data: { items: [{ id: 'g1', name: 'Công trình' }] } };
  if (path.startsWith('sales/receipts')) return { data: receipts };
  if (path.startsWith('sales/collect/open')) return { data: open };
  if (path === 'sales/collect/preview')
    return {
      data: {
        currency: 'VND',
        allocations: [{ type: 'salesInvoice', id: 'i1', amount: 100000 }],
        credits: [],
        ahead: 0,
        total: 100000,
        owed: 300000,
        remaining: 200000,
        count: 1,
        of: 2,
        frees: [],
      },
    };
  if (path.startsWith('me/tableSettings/')) return { data: null };
  if (path.startsWith('excel/')) return { data: [] };
  return new Response(null, { status: 404 });
});

const switchedOff: FeaturesState = {
  status: 'ready',
  answer: { disabled: ['accounting'] },
  reload: () => Promise.resolve(),
};

const show = (route: string, path: string, element: ReactElement) =>
  renderWithApp(
    <AuthenticationProvider>
      <FeaturesContext.Provider value={switchedOff}>
        <Routes>
          <Route path={path} element={element} />
        </Routes>
      </FeaturesContext.Provider>
    </AuthenticationProvider>,
    {
      route,
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
      services: (app) => {
        app.container.instance(authenticationClientToken, {
          getSession: async () => ({ data: null }),
        });
        app.container.singleton(
          authorizationClientToken,
          (resolver) =>
            new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
      },
    },
  );

/** Nothing on the screen says Kế toán, and no link leads into it. */
const expectNoAccountingTrace = (): void => {
  const links = [...document.querySelectorAll('a')].map((one) =>
    one.getAttribute('href'),
  );
  expect(links.filter((href) => href?.includes('/accounting'))).toEqual([]);
  expect(document.body.textContent).not.toMatch(
    /accounting|ledger|journal|general ledger|Kế toán/iu,
  );
};

describe('Bán hàng round 5 with Kế toán off', () => {
  beforeEach(() => {
    answerOf = receivables;
    api.mockClear();
  });

  it('Công nợ phải thu opens, keeps its collect buttons and points nowhere into Kế toán', async () => {
    await show('/receivables', '/receivables', <ReceivablesPage />);
    expect(
      (await screen.findAllByText('Xây dựng An Khang')).length,
    ).toBeGreaterThan(0);
    expect(
      (await screen.findAllByRole('link', { name: /Collect payment/u })).length,
    ).toBeGreaterThan(0);
    expectNoAccountingTrace();
  });

  it('the receipts list opens with its draft tab and its collect and refund buttons', async () => {
    await show('/receipts', '/receipts', <PaymentListPage />);
    expect((await screen.findAllByText('PT-1')).length).toBeGreaterThan(0);
    expect(await screen.findByText(/Draft 1/u)).toBeTruthy();
    expect(
      (await screen.findAllByRole('button', { name: /Collect payment/u }))
        .length,
    ).toBeGreaterThan(0);
    expect(
      (await screen.findAllByRole('button', { name: /Refund/u })).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText(/1 of 1 receipts/u)).toBeTruthy();
    expectNoAccountingTrace();
  });

  it('a new receipt suggests the overdue invoice, lets the person collect it all, and shows no entries', async () => {
    const user = userEvent.setup();
    await show(
      '/receipts/new?customer=c1',
      '/receipts/new',
      <PaymentCreatePage />,
    );
    expect((await screen.findAllByText('HDB-1')).length).toBeGreaterThan(0);
    await waitFor(() => {
      expect(
        api.mock.calls.some(([call]) => call.path === 'sales/collect/preview'),
      ).toBe(true);
    });
    const all = await screen.findByRole('button', { name: /Collect all/u });
    await user.click(all);
    await waitFor(() => {
      const posted = api.mock.calls.filter(
        ([call]) => call.path === 'sales/collect/preview',
      );
      expect(posted.length).toBeGreaterThan(0);
    });
    expect(
      (
        await screen.findAllByRole('button', {
          name: /Confirm receipt|Confirm/u,
        })
      ).length,
    ).toBeGreaterThan(0);
    expectNoAccountingTrace();
  });

  it('Công nợ phải thu paints the overdue figure red only when something is overdue', async () => {
    await show('/receivables', '/receivables', <ReceivablesPage />);
    await screen.findAllByText('Xây dựng An Khang');
    const slot = await waitFor(() => {
      const found = document.querySelector('[data-slot=lead-overdue]');
      expect(found).toBeTruthy();
      return found as Element;
    });
    const figure = slot.querySelector('p.text-20') as Element;
    expect(figure.className).toContain('text-destructive');
  });

  it('Công nợ phải thu leaves a zero overdue figure in the ordinary colour', async () => {
    answerOf = {
      ...receivables,
      totals: { ...receivables.totals, overdue: 0, overdueInvoices: 0 },
    };
    await show('/receivables', '/receivables', <ReceivablesPage />);
    await screen.findAllByText('Xây dựng An Khang');
    const slot = await waitFor(() => {
      const found = document.querySelector('[data-slot=lead-overdue]');
      expect(found).toBeTruthy();
      return found as Element;
    });
    const figure = slot.querySelector('p.text-20') as Element;
    expect(figure.textContent).toMatch(/^0\s/u);
    expect(figure.className).not.toContain('text-destructive');
  });
});
