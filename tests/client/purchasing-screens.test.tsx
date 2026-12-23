// The Mua hàng screens (client/pages/purchasing), started from tests/client/page-harness.test.tsx: an order reads by what it
// still waits for, and "Nhận hàng" comes filled from the order and saves its rows with their source.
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

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import {
  orderShown,
  priceInLineUnit,
  receiptShown,
} from '../../client/pages/purchasing/model.js';
import { OrderListPage } from '../../client/pages/purchasing/order/list-page.js';
import { ReceiptCreatePage } from '../../client/pages/purchasing/receipt/create.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const field = (name: string, type = 'string') => ({
  name,
  type,
  title: `testColumns.${name}`,
  common: true,
  filterable: true,
  searchable: false,
});

const orderType: DocumentTypeDescription = {
  key: 'purchaseOrder',
  kind: 'document',
  title: 'purchasingScreens.order.title',
  subsystem: 'purchasing',
  statuses: ['draft', 'approved', 'paused', 'closed', 'cancelled'],
  fields: [
    field('number'),
    field('status'),
    field('supplier'),
    field('transactionDate', 'date'),
    field('scheduleDate', 'date'),
    field('progressReceived', 'decimal'),
    field('progressInvoiced', 'decimal'),
    field('grandTotal', 'decimal'),
    field('currency'),
  ],
  lines: [],
};

const receiptType = {
  ...orderType,
  key: 'purchaseReceipt',
  title: 'purchasingScreens.receipt.title',
  fields: [
    field('supplier'),
    field('postingDate', 'date'),
    field('currency'),
    field('conversionRate', 'decimal'),
    field('setWarehouse'),
  ],
  lines: [
    {
      key: 'items',
      title: 'purchasingScreens.lines',
      fields: [
        'itemCode',
        'qty',
        'uom',
        'conversionFactor',
        'rate',
        'purchaseOrder',
        'purchaseOrderItem',
      ].map((name) => field(name)),
    },
  ],
} as unknown as DocumentTypeDescription;

const row = (id: string, progressReceived: string, scheduleDate: string) => ({
  id,
  number: id,
  status: 'approved',
  supplier: 's1',
  transactionDate: '2026-11-01',
  scheduleDate,
  progressReceived,
  progressInvoiced: '0',
  grandTotal: '1000',
  currency: 'VND',
});

const permissions = {
  roles: [],
  pages: [],
  resources: [],
} as unknown as AuthorizationSnapshot;

const line = {
  itemCode: 'i1',
  qty: '4',
  uom: 'u1',
  conversionFactor: '1',
  rate: '1000',
  purchaseOrder: 'o1',
  purchaseOrderItem: 'l1',
};

const api = vi.fn(({ method, path }: ApiCall) => {
  if (path === 'authorization/permissions') return { data: permissions };
  if (method === 'GET' && path === 'documents/purchaseOrder')
    return { data: orderType };
  if (method === 'GET' && path === 'documents/purchaseReceipt')
    return { data: receiptType };
  if (method === 'GET' && path === 'documents/purchaseOrder/records')
    return {
      data: {
        items: [
          row('PO-1', '0', '2999-01-01'),
          row('PO-2', '40', '2026-01-01'),
          row('PO-3', '100', '2026-01-01'),
        ],
        total: 3,
        hasMore: false,
        totalCapped: false,
        refs: { users: {}, units: {} },
      },
    };
  if (method === 'GET' && path === 'documents/purchaseOrder/records/o1')
    return { data: { number: 'PO-1', supplierName: 'Hoà Phát' } };
  if (method === 'POST' && path === 'documents/purchaseReceipt/draft')
    return {
      data: {
        values: { supplier: 's1', currency: 'VND', conversionRate: '1' },
        lines: { items: [{ values: line }] },
      },
    };
  if (method === 'POST' && path === 'documents/purchaseReceipt/records')
    return { data: { id: 'r1', number: 'PNK-1' } };
  if (path.startsWith('me/tableSettings/')) return { data: null };
  return new Response(null, { status: 404 });
});

const copy = {
  ...enUS,
  testColumns: Object.fromEntries(
    [...orderType.fields, ...receiptType.fields].map((item) => [
      item.name,
      item.name,
    ]),
  ),
};

const show = (route: string, path: string, element: ReactElement) =>
  renderWithApp(
    <AuthenticationProvider>
      <Routes>
        <Route path={path} element={element} />
      </Routes>
    </AuthenticationProvider>,
    {
      route,
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: copy },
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

describe('Mua hàng screens', () => {
  beforeEach(() => {
    api.mockClear();
  });

  it('reads an order by what it still waits for', () => {
    expect(orderShown({ status: 'approved', progressReceived: 0 })).toBe(
      'waiting',
    );
    expect(orderShown({ status: 'active', progressReceived: '40' })).toBe(
      'partial',
    );
    expect(orderShown({ status: 'approved', progressReceived: 100 })).toBe(
      'awaitingBill',
    );
    expect(orderShown({ status: 'paused', progressReceived: 40 })).toBe(
      'paused',
    );
    expect(receiptShown({ status: 'approved', progressInvoiced: 0 })).toBe(
      'waitingBill',
    );
    // 1.000 a piece is 12.000 a box of 12, and 0,48 dollars at 25.000.
    expect(priceInLineUnit(1000, 12, 1)).toBe(12000);
    expect(priceInLineUnit(1000, 12, 25000)).toBe(0.48);
  });

  it('lists orders with what each still waits for and how late it is', async () => {
    await show('/orders', '/orders', <OrderListPage />);
    expect((await screen.findAllByText('PO-1')).length).toBeGreaterThan(0);
    expect((await screen.findAllByText('To receive')).length).toBeGreaterThan(
      0,
    );
    expect(
      (await screen.findAllByText('Waiting for the rest')).length,
    ).toBeGreaterThan(0);
    expect((await screen.findAllByText('To bill')).length).toBeGreaterThan(0);
    expect((await screen.findAllByText(/days late/u)).length).toBeGreaterThan(
      0,
    );
  });

  it('receives from an order: the rows come filled and keep their source', async () => {
    const user = userEvent.setup();
    await show(
      '/receipts/new?order=o1',
      '/receipts/new',
      <ReceiptCreatePage />,
    );
    await user.click(
      (await screen.findAllByRole('button', { name: /Save draft/u }))[0]!,
    );
    await waitFor(() => {
      const posted = api.mock.calls.find(
        ([call]) =>
          call.method === 'POST' &&
          call.path === 'documents/purchaseReceipt/records',
      );
      expect(posted?.[0].json).toMatchObject({
        sources: [{ type: 'purchaseOrder', id: 'o1' }],
        lines: {
          items: [
            { source: { type: 'purchaseOrder', id: 'o1', lineId: 'l1' } },
          ],
        },
      });
    });
    expect(
      api.mock.calls.find(
        ([call]) => call.path === 'documents/purchaseReceipt/draft',
      )?.[0].json,
    ).toEqual({ sources: [{ type: 'purchaseOrder', id: 'o1' }] });
  });
});
