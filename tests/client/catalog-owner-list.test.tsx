// The owner and the extra list controls of every catalog (docs/design/catalogs.md, "Đợt 2"): the Trạng thái and Người
// phụ trách columns, the comment count, the sort choice, and handing the picked rows to another person. Driven through
// the unit of measure with the real route definitions, as tests/client/catalogs.test.tsx does.
import type {
  AppClientRegisteredRoute,
  AppClientRouteDefinition,
} from '@nocobase/app-client/plugins';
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
import userEvent from '@testing-library/user-event';
import { Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import { clearDrawerSettingsCache } from '../../client/hooks/use-drawer-settings.js';
import enUS from '../../client/locales/en-US.js';
import { CATALOG_CONFIGS } from '../../client/pages/catalogs/config.js';
import { CatalogModulePage } from '../../client/pages/catalogs/home.js';
import { catalogModule } from '../../client/pages/catalogs/modules.js';
import { catalogRoutes } from '../../client/pages/catalogs/routes.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import { renderRouteTree } from '../../client/routing/route-tree.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const LOAD = { timeout: 10_000 };
const copy = enUS.catalogs;

const field = (name: string, title: string, common: boolean) => ({
  name,
  title,
  common,
  type: 'string' as const,
  required: name === 'name',
  filterable: true,
  searchable: name === 'code' || name === 'name',
});

const description: DocumentTypeDescription = {
  key: 'uom',
  kind: 'catalog',
  title: 'catalogs.types.uom',
  subsystem: 'stock',
  statuses: [],
  fields: [
    field('code', 'documents.columns.code', true),
    field('name', 'catalogs.fields.name', false),
    field('active', 'documents.columns.active', true),
    { ...field('ownerId', 'documents.columns.ownerId', true), ref: 'user' },
    field('createdAt', 'documents.columns.createdAt', true),
    field('createdById', 'documents.columns.createdById', true),
    field('updatedAt', 'documents.columns.updatedAt', true),
  ],
  lines: [],
};

const base = {
  active: true,
  createdById: 'p1',
  updatedById: 'p1',
  createdAt: '2026-11-20T03:00:00.000Z',
  updatedAt: '2026-11-21T03:00:00.000Z',
};
const piece = {
  ...base,
  id: 'u1',
  code: 'DVT-001',
  name: 'Piece',
  ownerId: 'p1',
};
const box = {
  ...base,
  id: 'u2',
  code: 'DVT-002',
  name: 'Box',
  ownerId: 'p1',
  active: false,
};
const users = { p1: 'Lan Tran', p2: 'Minh Le' };

let granted: string[] = [];
let owners: () => unknown = () => ({
  data: { changed: 2, unchanged: 0, rejected: [] },
});

const api = vi.fn((call: ApiCall) => {
  const { method, path } = call;
  if (path === 'authorization/permissions')
    return {
      data: {
        unrestricted: false,
        permissions: [
          { resource: { type: 'composite', id: 'doc.uom' }, actions: granted },
        ],
      },
    };
  if (path.startsWith('me/tableSettings/')) {
    if (method === 'GET') return { data: null };
    return new Response(null, { status: 204 });
  }
  if (method === 'GET' && path === 'documents/uom')
    return { data: description };
  if (method === 'GET' && path === 'documents/uom/records')
    return {
      data: {
        items: [piece, box],
        total: 2,
        totalCapped: false,
        hasMore: false,
        refs: { users, units: {} },
        commentCounts: { u1: 3 },
      },
    };
  if (method === 'GET' && path === 'documents/uom/ownerOptions')
    return {
      data: [
        { id: 'p2', name: 'Minh Le', email: 'minh@example.test' },
        { id: 'p1', name: 'Lan Tran', email: 'lan@example.test' },
      ],
      meta: { hiddenMatches: true },
    };
  if (method === 'PUT' && path === 'documents/uom/owner') return owners();
  return new Response(null, { status: 404 });
});

/** The headers of each request by method and path, which `ApiCall` leaves out (the operation key). */
const sentHeaders = new Map<string, Headers>();
const answer = answerApi(api);
const recordingFetch = (request: Request): Promise<Response> => {
  const path = new URL(request.url).pathname.replace(/^.*?\/api\//u, '');
  sentHeaders.set(`${request.method} ${path}`, request.headers);
  return answer(request);
};

const calls = (method: string, path: string) =>
  api.mock.calls
    .map(([call]) => call)
    .filter((call) => call.method === method && call.path === path);

function register(
  definition: AppClientRouteDefinition,
  parent: string,
): AppClientRegisteredRoute {
  const source = definition as unknown as AppClientRegisteredRoute & {
    children?: AppClientRouteDefinition[];
  };
  const path = `${parent}/${String(source.path).replace(/^\//u, '')}`;
  return {
    ...source,
    id: `test:${source.name}`,
    path,
    authz: 'skip',
    packageName: packageMetadata.name,
    source: 'application',
    children: source.children?.map((child) => register(child, path)),
  };
}
const place = catalogModule('stock')
  .groups.flatMap((group) => group.places)
  .find((item) => item.key === 'uom')!;
const uom = register(catalogRoutes(place, CATALOG_CONFIGS.uom!), '/stock');
const page = (name: string, extra: Partial<AppClientRegisteredRoute>) => ({
  id: `test:${name}`,
  name,
  path: '/stock',
  auth: 'required' as const,
  authz: 'skip' as const,
  packageName: packageMetadata.name,
  source: 'application' as const,
  ...extra,
});
const routes: AppClientRegisteredRoute[] = [
  page('stock', {
    componentLoader: async () => ({
      default: () => <CatalogModulePage module='stock' />,
    }),
    children: [page('stockSetup', { children: [uom] })],
  }),
];

beforeEach(() => {
  granted = ['read', 'create', 'update', 'delete', 'duplicate', 'changeOwner'];
  owners = () => ({ data: { changed: 2, unchanged: 0, rejected: [] } });
  api.mockClear();
  clearDrawerSettingsCache();
  window.localStorage.clear();
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: 1440,
  });
  vi.stubGlobal('matchMedia', (query: string) => {
    const max = /max-width:\s*(\d+)/u.exec(query);
    return {
      matches: max ? window.innerWidth <= Number(max[1]) : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    };
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function renderList(path = '/stock/uoms') {
  const user = userEvent.setup();
  await renderWithApp(
    <RouteTreeProvider routes={routes}>
      <Routes>{renderRouteTree(routes)}</Routes>
    </RouteTreeProvider>,
    {
      route: path,
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: recordingFetch,
      services(app) {
        app.container.singleton(
          authorizationClientToken,
          (resolver) =>
            new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
      },
    },
  );
  return user;
}

describe('the catalog list columns', () => {
  it('shows the owner with a name and the comment count only where there are comments; the state shows with the "Out of use" chip', async () => {
    const user = await renderList();
    const row = (await screen.findByRole('row', { name: /DVT-001/u }, LOAD))!;
    // The owner is a name beside an avatar, never an id.
    expect(within(row).getByText('Lan Tran')).toBeInTheDocument();
    expect(within(row).getByText('3 comments')).toBeInTheDocument();
    // Out of use records are hidden by default, so a column of "In use" says nothing: no state column until the chip is on.
    expect(screen.queryByText(copy.state.active)).not.toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Out of use' }),
    );
    const retired = await screen.findByRole('row', { name: /DVT-002/u });
    expect(within(retired).getByText(copy.state.inactive)).toBeInTheDocument();
    expect(within(retired).queryByText(/comment/u)).not.toBeInTheDocument();
    // The list asks the server for the counts, in the same request as the rows.
    expect(JSON.stringify(calls('GET', 'documents/uom/records'))).toMatch(
      /"comments":"true"/u,
    );
  });

  it('has no permanent sort choice or quick boxes, and the chip decides whether out of use records are asked for (R4 job 3)', async () => {
    const user = await renderList();
    await screen.findByRole('row', { name: /DVT-001/u }, LOAD);
    expect(
      screen.queryByRole('combobox', { name: copy.sort.label }),
    ).not.toBeInTheDocument();
    expect(JSON.stringify(calls('GET', 'documents/uom/records').at(-1))).toMatch(
      /active/u,
    );
    await user.click(
      screen.getByRole('button', { name: 'Out of use' }),
    );
    await waitFor(() =>
      expect(
        JSON.stringify(calls('GET', 'documents/uom/records').at(-1)),
      ).not.toMatch(/"field":"active"/u),
    );
  });
});

describe('handing the picked rows to another person', () => {
  async function pickBoth() {
    const user = await renderList();
    await screen.findByRole('row', { name: /DVT-001/u }, LOAD);
    await user.click(
      await screen.findByRole('checkbox', { name: 'Select all on this page' }),
    );
    return user;
  }

  it('offers the action only to someone who may change owners', async () => {
    granted = ['read', 'update'];
    const user = await renderList();
    await screen.findByRole('row', { name: /DVT-001/u }, LOAD);
    const select = screen.queryAllByRole('checkbox', {
      name: 'Select all on this page',
    });
    if (select.length) await user.click(select[0]!);
    expect(
      screen.queryByRole('button', { name: copy.owner.bulk }),
    ).not.toBeInTheDocument();
  });

  it('asks for the person among those who may open the records, then sends the ids once under a key', async () => {
    const user = await pickBoth();
    await user.click(
      await screen.findByRole('button', { name: copy.owner.bulk }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('combobox', { name: copy.owner.picker }),
    );
    await user.click(await screen.findByRole('option', { name: /Minh Le/u }));
    // The people left out are said to be so.
    await user.click(
      within(dialog).getByRole('button', { name: /Hand over 2/u }),
    );
    await waitFor(() =>
      expect(calls('PUT', 'documents/uom/owner')).toHaveLength(1),
    );
    const [sent] = calls('PUT', 'documents/uom/owner');
    expect(sent).toMatchObject({
      json: { ids: ['u1', 'u2'], ownerId: 'p2' },
    });
    expect(
      sentHeaders.get('PUT documents/uom/owner')?.get('Idempotency-Key'),
    ).toBeTruthy();
    expect(
      await screen.findByText(/Handed 2 .* to Minh Le/u, {}, LOAD),
    ).toBeInTheDocument();
  });

  it('lists the records the server refused with the reason, and the rest as done', async () => {
    owners = () => ({
      data: {
        changed: 1,
        unchanged: 0,
        rejected: [{ id: 'u2', reason: 'ACTION_DENIED' }],
      },
    });
    const user = await pickBoth();
    await user.click(
      await screen.findByRole('button', { name: copy.owner.bulk }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('combobox', { name: copy.owner.picker }),
    );
    await user.click(await screen.findByRole('option', { name: /Minh Le/u }));
    await user.click(
      within(dialog).getByRole('button', { name: /Hand over 2/u }),
    );
    const outcome = await within(dialog).findByText(/DVT-002/u, {}, LOAD);
    expect(outcome.closest('li')).toHaveTextContent(
      copy.owner.reasons.ACTION_DENIED,
    );
    expect(
      within(dialog).getByText(/Handed 1 .* to Minh Le/u),
    ).toBeInTheDocument();
  });

  it('says why when the whole call is refused, and keeps the dialog open', async () => {
    owners = () =>
      new Response(
        JSON.stringify({
          error: { status: 'INVALID_ARGUMENT', reason: 'OWNER_CANNOT_VIEW' },
        }),
        { status: 400, headers: { 'content-type': 'application/json' } },
      );
    const user = await pickBoth();
    await user.click(
      await screen.findByRole('button', { name: copy.owner.bulk }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('combobox', { name: copy.owner.picker }),
    );
    await user.click(await screen.findByRole('option', { name: /Minh Le/u }));
    await user.click(
      within(dialog).getByRole('button', { name: /Hand over 2/u }),
    );
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
