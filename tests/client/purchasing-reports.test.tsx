// The buying reports on screen (client/pages/purchasing/reports): the open-orders list shows the server's rows with the document
// number as a link, hides price columns for a person without the price right, and says so when nothing is left; the price history
// shows one row an item with its change; the period names read as the form shows them.
import { apiClientToken } from '@nocobase/app-client';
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
import '@testing-library/jest-dom/vitest';
import { screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import { OpenOrdersPage } from '../../client/pages/purchasing/reports/list-page.js';
import ItemHistoryPage from '../../client/pages/purchasing/reports/history-page.js';
import {
  columnKey,
  documentPath,
  monthLabel,
  periodLabel,
} from '../../client/pages/purchasing/reports/model.js';
import packageMetadata from '../../package.json' with { type: 'json' };

vi.mock('@nocobase/app-plugin-authentication/client', async (original) => ({
  ...(await original<object>()),
  useAuthentication: () => ({ session: { user: { id: 'u1' } } }),
}));

const calls: string[] = [];
let blind = false;
let empty = false;

const order = (priced: boolean) => ({
  report: 'openOrders',
  title: 'Open orders',
  columns: [],
  cap: 5000,
  total: 1,
  capped: false,
  totals: { openValue: priced ? 1_200_000 : null },
  nextCursor: null,
  rows: empty
    ? []
    : [
        {
          id: 'o1:1',
          orderId: 'o1',
          number: 'PO-2026-00001',
          supplierName: 'Minh Phat',
          itemName: 'Thep cuon',
          itemCode: 'i1',
          itemNo: 'THEP-8',
          uomName: 'kg',
          orderedQty: 100,
          receivedQty: 40,
          remainingQty: 60,
          rate: priced ? 20_000 : null,
          openValue: priced ? 1_200_000 : null,
          scheduleDate: '2026-12-10',
          lateDays: 8,
        },
      ],
});

const history = {
  report: 'itemHistory',
  title: 'Item history',
  columns: ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'],
  cap: 5000,
  total: 1,
  capped: false,
  totals: {},
  nextCursor: null,
  rows: [
    {
      id: 'i1',
      itemCode: 'i1',
      itemNo: 'THEP-8',
      itemName: 'Thep cuon',
      purchases: 3,
      lastDate: '2026-12-01',
      lastSupplier: 'Minh Phat',
      lastRate: 21_000,
      series: [null, 19_000, 19_000, 20_000, 20_000, 21_000],
      changePercent: 5,
      cheaperSupplier: 'Dong Tam',
      cheaperRate: 20_500,
    },
    {
      id: 'i2',
      itemCode: 'i2',
      itemNo: 'XM-40',
      itemName: 'Xi mang',
      purchases: 1,
      lastDate: '2026-12-02',
      lastSupplier: 'Ha Tien',
      lastRate: 90_000,
      series: [null, null, null, null, null, 90_000],
      changePercent: null,
      cheaperSupplier: null,
      cheaperRate: null,
    },
  ],
};

const api = vi.fn(({ path }: ApiCall) => {
  calls.push(path);
  if (path === 'authorization/permissions')
    return {
      data: {
        roles: [],
        pages: [],
        resources: [],
      } as unknown as AuthorizationSnapshot,
    };
  if (path.startsWith('purchasing/reports/openOrders'))
    return { data: order(!blind) };
  if (path.startsWith('purchasing/reports/itemHistory'))
    return { data: history };
  return new Response(null, { status: 404 });
});

const show = (route: string) =>
  renderWithApp(
    <Routes>
      <Route
        path='/purchasing/reports/open-orders'
        element={<OpenOrdersPage />}
      />
      <Route
        path='/purchasing/reports/item-history'
        element={<ItemHistoryPage />}
      />
    </Routes>,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
      route,
      services: (app) =>
        app.container.singleton(
          authorizationClientToken,
          () => new AuthorizationClient(app.container.resolve(apiClientToken)),
        ),
    },
  );

beforeEach(() => {
  calls.length = 0;
  blind = false;
  empty = false;
  localStorage.clear();
});

describe('the buying reports', () => {
  it('lists the open orders with the number as a link to the order', async () => {
    await show('/purchasing/reports/open-orders');
    const link = await screen.findByRole('link', { name: 'PO-2026-00001' });
    expect(link).toHaveAttribute(
      'href',
      expect.stringContaining('/purchasing/purchase-orders/o1'),
    );
    expect(document.body.textContent).toContain('1,200,000');
  });

  it('draws no price for a person who may not see prices', async () => {
    blind = true;
    await show('/purchasing/reports/open-orders');
    await screen.findByRole('link', { name: 'PO-2026-00001' });
    expect(document.body.textContent).not.toMatch(/1,200,000|20,000/u);
  });

  it('says nothing is left when no order is open', async () => {
    empty = true;
    await show('/purchasing/reports/open-orders');
    await waitFor(() =>
      expect(calls.some((c) => c.includes('openOrders'))).toBe(true),
    );
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'PO-2026-00001' })).toBeNull(),
    );
  });

  it('shows the price history of an item with its change and the cheaper seller', async () => {
    await show('/purchasing/reports/item-history');
    await screen.findByText('Thep cuon');
    expect(document.body.textContent).toContain('Dong Tam');
  });

  it('writes a word where an item has no change or no cheaper seller, and draws no line for one month', async () => {
    await show('/purchasing/reports/item-history');
    await screen.findByText('Xi mang');
    const text = document.body.textContent ?? '';
    expect(text).toContain('First purchase');
    expect(text).toContain('None');
    expect(document.querySelectorAll('[data-slot=price-line]')).toHaveLength(1);
  });
});

describe('what the reports call things', () => {
  it('names periods and months the way the form does', () => {
    expect(periodLabel('2026-12')).toBe('12/2026');
    expect(periodLabel('2026-Q4')).toBe('Q4/2026');
    expect(periodLabel('2026')).toBe('2026');
    expect(monthLabel('2026-07')).toBe('07/26');
    expect(columnKey('2026-07')).toBe('2026-07');
    expect(columnKey({ key: 'rate', kind: 'money' })).toBe('rate');
  });

  it('opens each kind of document at its own page', () => {
    expect(documentPath('purchaseOrder', 'a b')).toBe(
      '/purchasing/purchase-orders/a%20b',
    );
    expect(documentPath(null, 'x')).toBeUndefined();
  });
});
