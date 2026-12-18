// Yêu cầu vật tư on screen (client/pages/purchasing/request): the list counts what waits to be ordered, and "Lấy từ
// yêu cầu vật tư" brings what is left of the chosen requests into the order, leaving another supplier's lines out.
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
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import type { CatalogDraft } from '../../client/pages/catalogs/form-model.js';
import { RequestListPage } from '../../client/pages/purchasing/request/list-page.js';
import {
  requestSources,
  stageOf,
} from '../../client/pages/purchasing/request/model.js';
import { TakeRequests } from '../../client/pages/purchasing/request/take.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const field = (name: string, type = 'string') => ({
  name,
  type,
  title: `testColumns.${name}`,
  common: true,
  filterable: true,
  searchable: false,
});

const requestType: DocumentTypeDescription = {
  key: 'materialRequest',
  kind: 'document',
  title: 'purchasingScreens.request.title',
  subsystem: 'purchasing',
  statuses: ['draft', 'approved', 'closed', 'cancelled'],
  fields: [
    field('number'),
    field('status'),
    field('itemSummary'),
    field('purpose'),
    field('autoReorder', 'boolean'),
    field('scheduleDate', 'date'),
    field('progressOrdered', 'decimal'),
    field('progressReceived', 'decimal'),
  ],
  lines: [],
};

const record = {
  id: 'r1',
  number: 'YCVT-1',
  status: 'approved',
  itemSummary: 'Steel D10',
  purpose: 'purchase',
  autoReorder: true,
  scheduleDate: '2026-12-22',
  progressOrdered: '56',
  progressReceived: '0',
};

const named = (id: string, name: string) => ({ id, name });
const viewLine = (id: string, supplier: string, remainingQty: number) => ({
  id,
  item: named(`item-${id}`, id),
  itemName: id,
  description: null,
  qty: 10,
  uom: named('u1', 'Kg'),
  stockUom: named('u1', 'Kg'),
  conversionFactor: 1,
  warehouse: named('w1', 'Main'),
  scheduleDate: '2026-12-22',
  supplier: named(supplier, supplier),
  remainingQty,
});

// The permission snapshot is the plugin's business; here the person may view requests.
vi.mock('../../client/routing/document-view-access.js', () => ({
  useDocumentCan: () => ({ can: true, isPending: false }),
}));

const permissions = {
  roles: [],
  pages: [],
  resources: [],
} as unknown as AuthorizationSnapshot;

const api = vi.fn(({ method, path }: ApiCall) => {
  if (path === 'authorization/permissions') return { data: permissions };
  if (method === 'GET' && path === 'documents')
    return { data: [{ key: 'materialRequest', actions: ['view'] }] };
  if (method === 'GET' && path === 'documents/materialRequest')
    return { data: requestType };
  if (method === 'GET' && path === 'documents/materialRequest/records')
    return {
      data: {
        items: [record],
        total: 1,
        hasMore: false,
        totalCapped: false,
        refs: { users: {}, units: {} },
      },
    };
  if (method === 'GET' && path === 'purchasing/requests')
    return {
      data: {
        rows: [record],
        total: 1,
        counts: { all: 1, toOrder: 3, waiting: 0, draft: 0 },
      },
    };
  if (method === 'GET' && path === 'purchasing/requests/r1')
    return {
      data: {
        id: 'r1',
        lines: [
          viewLine('a', 's1', 4),
          viewLine('b', 's2', 5),
          viewLine('c', 's1', 0),
        ],
      },
    };
  if (path.startsWith('me/tableSettings/')) return { data: null };
  return new Response(null, { status: 404 });
});

const copy = {
  ...enUS,
  testColumns: Object.fromEntries(
    requestType.fields.map((item) => [item.name, item.name]),
  ),
};

const show = (element: ReactElement) =>
  renderWithApp(<AuthenticationProvider>{element}</AuthenticationProvider>, {
    route: '/',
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
  });

describe('Material request screens', () => {
  beforeEach(() => {
    api.mockClear();
  });

  it('reads a request by how far it has been ordered', () => {
    expect(stageOf({ status: 'approved', progressOrdered: 0 })).toBe('waiting');
    expect(stageOf(record)).toBe('partly');
  });

  it('lists requests with the machine-made one and how many wait', async () => {
    await show(<RequestListPage />);
    expect((await screen.findAllByText('YCVT-1')).length).toBeGreaterThan(0);
    expect((await screen.findAllByText('Automatic')).length).toBeGreaterThan(0);
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: /3/u }).textContent).toBeTruthy(),
    );
  });

  it('takes what is left of a request into the order of one supplier', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(draft: CatalogDraft) => void>();
    const draft = {
      values: { supplier: 's1' },
      lines: { items: [] },
    } as unknown as CatalogDraft;
    await show(<TakeRequests draft={draft} onChange={onChange} />);
    await user.click(await screen.findByRole('button', { name: /./u }));
    await user.click(await screen.findByRole('checkbox'));
    const buttons = screen.getAllByRole('button');
    await user.click(
      buttons.find((button) => /add/iu.test(button.textContent ?? ''))!,
    );
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const taken = onChange.mock.calls[0][0];
    // Only supplier s1's line with something left: not s2's, not the one already all ordered.
    expect(taken.lines.items.map((row) => row.values)).toMatchObject([
      {
        itemCode: 'item-a',
        qty: '4',
        materialRequest: 'r1',
        materialRequestItem: 'a',
      },
    ]);
    expect(requestSources(taken)).toEqual([
      { type: 'materialRequest', id: 'r1' },
    ]);
  });
});
