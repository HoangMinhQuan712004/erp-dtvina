// The Phiếu kho list page, started from tests/client/page-harness.test.tsx: the entry type shows by name, the warehouse comes from the
// lines when the header has none, a draft says how many of its lines are short and a transfer just sent says "on the road since today";
// the figures of the whole page are ONE request (performance.md), not one per row.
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
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import { EntryListPage } from '../../client/pages/stock/entry/list-page.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const field = (name: string, type = 'string') => ({
  name,
  type,
  title: `testColumns.${name}`,
  common: true,
  filterable: true,
  searchable: false,
});

const description: DocumentTypeDescription = {
  key: 'stockEntry',
  kind: 'document',
  title: 'stockScreens.entry.title',
  subsystem: 'stock',
  statuses: ['draft', 'approved', 'cancelled'],
  fields: [
    field('number'),
    field('status'),
    field('postingDate', 'date'),
    field('stockEntryType'),
    field('fromWarehouse'),
    field('toWarehouse'),
    field('totalAmount', 'decimal'),
    field('purpose'),
    field('transitStatus'),
    field('remarks'),
  ],
  lines: [],
};

const today = new Intl.DateTimeFormat('en-CA').format(new Date());

const rows = [
  {
    id: 'e1',
    number: 'PXK-2026-00001',
    status: 'draft',
    postingDate: today,
    stockEntryType: 'type-issue',
    purpose: 'materialIssue',
    totalAmount: '0',
    remarks: 'Xuất dùng cho xưởng',
  },
  {
    id: 'e2',
    number: 'PCK-2026-00002',
    status: 'approved',
    postingDate: today,
    stockEntryType: 'type-transit',
    purpose: 'materialTransfer',
    transitStatus: 'inTransit',
    addToTransit: true,
    totalAmount: '1000',
    fromWarehouse: 'w-a',
    toWarehouse: 'w-b',
  },
];

const permissions = { roles: [], pages: [], resources: [] } as unknown as AuthorizationSnapshot;

const api = vi.fn(({ method, path }: ApiCall) => {
  if (path === 'authorization/permissions') return { data: permissions };
  if (method === 'GET' && path === 'documents/stockEntry') return { data: description };
  if (method === 'GET' && path === 'documents/stockEntry/records')
    return {
      data: { items: rows, total: rows.length, hasMore: false, totalCapped: false, refs: { users: {}, units: {} } },
    };
  if (method === 'GET' && path === 'documents/stockEntryType/records')
    return {
      data: {
        items: [
          { id: 'type-issue', name: 'Xuất dùng nội bộ' },
          { id: 'type-transit', name: 'Chuyển kho đi đường' },
        ],
      },
    };
  if (method === 'GET' && path === 'documents/warehouse/records')
    return {
      data: {
        items: [
          { id: 'w-a', name: 'Kho tổng' },
          { id: 'w-b', name: 'Cửa hàng Lê Lợi' },
          { id: 'w-c', name: 'Kho xưởng' },
        ],
      },
    };
  if (method === 'GET' && path === 'stock/entries/listFigures')
    return {
      data: {
        e1: { fromWarehouses: ['w-c'], toWarehouses: [], shortLines: 2 },
        e2: { fromWarehouses: ['w-a'], toWarehouses: ['w-b'], shortLines: 0 },
      },
    };
  if (path.startsWith('me/tableSettings/')) return { data: null };
  return new Response(null, { status: 404 });
});

const copy = {
  ...enUS,
  testColumns: Object.fromEntries(description.fields.map((item) => [item.name, item.name])),
  stockScreens: {
    ...(enUS as unknown as { stockScreens: Record<string, unknown> }).stockScreens,
  },
};

describe('Phiếu kho list page', () => {
  beforeEach(() => {
    api.mockClear();
  });

  it('shows the type name, the warehouse of the lines, the shortage and the transit hint', async () => {
    await renderWithApp(
      <AuthenticationProvider>
        <Routes>
          <Route path='/entries' element={<EntryListPage />} />
        </Routes>
      </AuthenticationProvider>,
      {
        route: '/entries',
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: copy },
        fetch: answerApi(api),
        services: (app) => {
          app.container.instance(authenticationClientToken, {
            getSession: async () => ({ data: null }),
          });
          app.container.singleton(
            authorizationClientToken,
            (resolver) => new AuthorizationClient(resolver.resolve(apiClientToken)),
          );
        },
      },
    );
    expect((await screen.findAllByText('PXK-2026-00001')).length).toBeGreaterThan(0);
    expect((await screen.findAllByText('Xuất dùng nội bộ')).length).toBeGreaterThan(0);
    // The draft's header has no warehouse: the one on its line shows.
    expect((await screen.findAllByText('Kho xưởng')).length).toBeGreaterThan(0);
    expect((await screen.findAllByText('Short on 2 lines')).length).toBeGreaterThan(0);
    expect((await screen.findAllByText('On the road since today')).length).toBeGreaterThan(0);
    // One figures request for the whole page, however many rows and cells ask.
    await waitFor(() => {
      const figures = api.mock.calls.filter(([call]) => call.path === 'stock/entries/listFigures');
      expect(figures.length).toBe(1);
      expect(String(figures[0]![0].query?.ids).split(',').sort()).toEqual(['e1', 'e2']);
    });
  });
});
