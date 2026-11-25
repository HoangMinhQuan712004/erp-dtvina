// The screens every catalog shares (docs/design/catalogs.md, "Giao diện"): the list, "Thêm", the record's drawer,
// "Ngừng dùng" and "Xoá". Driven through the unit of measure, whose screens are the plain frame, with the real route
// definitions. Started from tests/client/page-harness.test.tsx.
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
import { Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import type { RecordPageBundle } from '../../client/components/record-page/model.js';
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
    field('createdAt', 'documents.columns.createdAt', true),
    field('createdById', 'documents.columns.createdById', true),
    field('updatedAt', 'documents.columns.updatedAt', true),
  ],
  lines: [],
};

const record = {
  id: 'u1',
  code: 'DVT-001',
  name: 'Piece',
  active: true,
  createdById: 'p1',
  updatedById: 'p1',
  createdAt: '2026-11-20T03:00:00.000Z',
  updatedAt: '2026-11-21T03:00:00.000Z',
};

const bundle: RecordPageBundle = {
  record,
  refs: { users: { p1: 'Lan Tran' }, units: {} },
  type: {
    key: 'uom',
    kind: 'catalog',
    title: 'catalogs.types.uom',
    tone: 'teal',
    subsystem: 'stock',
  },
  permissions: {
    update: true,
    delete: true,
    duplicate: true,
    changeOwner: false,
    cancel: false,
    comment: false,
  },
  process: null,
  related: { ancestors: [], descendants: [], pending: [] },
  approval: { taskId: null, hasRuns: false },
  commentCount: 0,
};

/** What the fake server holds, changed per test. */
let items: unknown[] = [];
let retired: unknown[] = [];
let granted: string[] = [];
let deletion: () => unknown = () => new Response(null, { status: 204 });

const api = vi.fn((call: ApiCall) => {
  const { method, path } = call;
  if (path === 'authorization/permissions')
    return {
      data: {
        unrestricted: false,
        permissions: [
          {
            resource: { type: 'composite', id: 'doc.uom' },
            actions: granted,
          },
        ],
      },
    };
  if (path.startsWith('me/tableSettings/')) {
    if (method === 'GET') return { data: null };
    return new Response(null, { status: 204 });
  }
  if (method === 'GET' && path === 'documents/uom')
    return { data: description };
  if (method === 'GET' && path === 'documents/uom/records') {
    const sent = JSON.stringify(call);
    const found = /false/u.test(sent) ? retired : items;
    return {
      data: {
        items: found,
        total: found.length,
        totalCapped: false,
        hasMore: false,
        refs: { users: { p1: 'Lan Tran' }, units: {} },
      },
    };
  }
  if (method === 'POST' && path === 'documents/uom/records')
    return { data: { id: 'u2', code: 'DVT-002' } };
  if (method === 'GET' && path === 'documents/uom/records/u1/page')
    return { data: bundle };
  if (method === 'PUT' && path === 'documents/uom/records/u1/active')
    return { data: {} };
  if (method === 'DELETE' && path === 'documents/uom/records/u1')
    return deletion();
  if (method === 'GET' && path === 'documents/uom/records/u1/activity/actors')
    return { data: [] };
  if (method === 'GET' && path.startsWith('documents/uom/records/u1/'))
    return { data: { items: [], nextCursor: null } };
  return new Response(null, { status: 404 });
});

const sent = (method: string, path: string) =>
  api.mock.calls
    .map(([call]) => call)
    .filter((call) => call.method === method && call.path === path);

/** The application's own definitions, registered as the runtime would under `/stock`. */
function register(
  definition: AppClientRouteDefinition,
  base: string,
): AppClientRegisteredRoute {
  const source = definition as unknown as AppClientRegisteredRoute & {
    children?: AppClientRouteDefinition[];
  };
  const path = `${base}/${String(source.path).replace(/^\//u, '')}`;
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
// The module as the application registers it: its home, and a menu group (no page, the module's own address) around
// the catalog.
const routes: AppClientRegisteredRoute[] = [
  page('stock', {
    componentLoader: async () => ({
      default: () => <CatalogModulePage module='stock' />,
    }),
    children: [page('stockSetup', { children: [uom] })],
  }),
];

function LocationProbe() {
  const location = useLocation();
  return (
    <>
      <output data-testid='location'>{location.pathname}</output>
      <output data-testid='search'>{location.search}</output>
    </>
  );
}

const location = () => screen.getByTestId('location').textContent;

beforeEach(() => {
  items = [record];
  retired = [];
  granted = ['read', 'create', 'update', 'delete', 'duplicate'];
  deletion = () => new Response(null, { status: 204 });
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

async function renderAt(path = '/stock/uoms') {
  const user = userEvent.setup();
  const view = await renderWithApp(
    <RouteTreeProvider routes={routes}>
      <LocationProbe />
      <Routes>{renderRouteTree(routes)}</Routes>
    </RouteTreeProvider>,
    {
      route: path,
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
      services(app) {
        app.container.singleton(
          authorizationClientToken,
          (resolver) =>
            new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
      },
    },
  );
  return { user, view };
}

/** "Add" is in the page header, drawn once for wide screens and once for phones. */
const addButtons = () =>
  screen.queryAllByRole('button', { name: copy.uom.new });

describe('a module', () => {
  it('shows its home at its own address, not an empty menu group', async () => {
    await renderAt('/stock');
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: copy.modules.stock.title },
        LOAD,
      ),
    ).toBeInTheDocument();
  });
});

describe('a catalog list', () => {
  it('asks for the records in use and offers "add" with the permission', async () => {
    await renderAt();
    expect(
      await screen.findByRole('cell', { name: 'Piece' }, LOAD),
    ).toBeInTheDocument();
    await waitFor(() => expect(addButtons()).not.toHaveLength(0));
    expect(JSON.stringify(sent('GET', 'documents/uom/records'))).toMatch(
      /active/u,
    );
  });

  it('hides "add" without the permission and says who to ask when empty', async () => {
    granted = ['read'];
    items = [];
    await renderAt();
    expect(
      await screen.findByText(copy.uom.emptyTitle, {}, LOAD),
    ).toBeInTheDocument();
    expect(screen.getByText(/ask an administrator/u)).toBeInTheDocument();
    expect(addButtons()).toHaveLength(0);
  });

  it('says every record is retired rather than that there are none', async () => {
    items = [];
    retired = [{ ...record, active: false }];
    await renderAt();
    expect(
      await screen.findByText(/has been retired/u, {}, LOAD),
    ).toBeInTheDocument();
  });
});

describe('"add" on a catalog', () => {
  it('checks the name first, then creates and opens the record', async () => {
    const { user } = await renderAt('/stock/uoms/new');
    const dialog = await screen.findByRole(
      'dialog',
      { name: copy.uom.newTitle },
      LOAD,
    );
    const name = await within(dialog).findByLabelText(/^Name/u, {}, LOAD);
    const add = within(dialog).getByRole('button', { name: copy.uom.new });
    await user.click(add);
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(sent('POST', 'documents/uom/records')).toHaveLength(0);
    await user.type(name, 'Box');
    // A field being filled in drops its error at once.
    expect(name).not.toHaveAttribute('aria-invalid');
    await user.click(add);
    await waitFor(() => expect(location()).toBe('/stock/uoms/u2'));
    const [call] = sent('POST', 'documents/uom/records');
    expect(call).toMatchObject({ json: { values: { name: 'Box' } } });
  });

  it('keeps the dialog open and empty for the next one with "Add another"', async () => {
    const { user } = await renderAt('/stock/uoms/new');
    const dialog = await screen.findByRole(
      'dialog',
      { name: copy.uom.newTitle },
      LOAD,
    );
    const name = await within(dialog).findByLabelText(/^Name/u, {}, LOAD);
    await user.click(
      within(dialog).getByRole('switch', { name: copy.common.createMore }),
    );
    await user.type(name, 'Box{Enter}');
    await waitFor(() =>
      expect(sent('POST', 'documents/uom/records')).toHaveLength(1),
    );
    await waitFor(() =>
      expect(within(dialog).getByLabelText(/^Name/u)).toHaveValue(''),
    );
    expect(location()).toBe('/stock/uoms/new');
  });
});

describe("a catalog record's drawer", () => {
  const open = async () => {
    const view = await renderAt('/stock/uoms/u1');
    const drawer = await screen.findByRole(
      'dialog',
      { name: copy.uom.title },
      LOAD,
    );
    await within(drawer).findByRole('heading', { name: 'DVT-001 Piece' }, LOAD);
    return { ...view, drawer };
  };

  it('saves the changed field only and shows the code as fixed', async () => {
    const { user, drawer } = await open();
    const name = await within(drawer).findByLabelText(/^Name/u, {}, LOAD);
    expect(
      within(drawer).getByText(copy.common.codeLocked),
    ).toBeInTheDocument();
    await user.type(name, ' set');
    await user.click(
      within(drawer).getByRole('button', { name: enUS.recordPage.save }),
    );
    await waitFor(() =>
      expect(sent('PATCH', 'documents/uom/records/u1')).toHaveLength(1),
    );
    expect(sent('PATCH', 'documents/uom/records/u1')[0]).toMatchObject({
      json: { values: { name: 'Piece set' } },
    });
  });

  it("drops a field's error of the last save once the field is right", async () => {
    const { user, drawer } = await open();
    const name = await within(drawer).findByLabelText(/^Name/u, {}, LOAD);
    await user.clear(name);
    await user.click(
      within(drawer).getByRole('button', { name: enUS.recordPage.save }),
    );
    await waitFor(() => expect(name).toHaveAttribute('aria-invalid', 'true'));
    // Blank still: the error stays.
    await user.type(name, ' ');
    expect(name).toHaveAttribute('aria-invalid', 'true');
    await user.type(name, 'Set');
    expect(name).not.toHaveAttribute('aria-invalid');
    expect(drawer.querySelector('[data-slot="record-tab-error"]')).toBeNull();
    expect(name).toHaveFocus();
  });

  it('closes without the open tab, so the next record opens on its fields', async () => {
    const { user } = await renderAt('/stock/uoms/u1?detailTab=log&q=Pie');
    const drawer = await screen.findByRole(
      'dialog',
      { name: copy.uom.title },
      LOAD,
    );
    await within(drawer).findByRole('heading', { name: 'DVT-001 Piece' }, LOAD);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(location()).toBe('/stock/uoms'));
    expect(screen.getByTestId('search').textContent).toBe('?q=Pie');
  });

  it('keeps the delete dialog open and lists where the record is used', async () => {
    deletion = () =>
      Response.json(
        {
          error: {
            code: 400,
            reason: 'RECORD_IN_USE',
            message: 'In use.',
            metadata: {
              count: 2,
              capped: false,
              usages: [
                {
                  type: 'item',
                  title: 'catalogs.types.item',
                  field: 'uom',
                  count: 2,
                },
              ],
            },
          },
        },
        { status: 400 },
      );
    const { user, drawer } = await open();
    await user.click(
      within(drawer).getByRole('button', {
        name: enUS.recordPage.more,
      }),
    );
    await user.click(
      await screen.findByRole('menuitem', { name: enUS.docs.actions.delete }),
    );
    const dialog = await screen.findByRole('alertdialog', {}, LOAD);
    // Retiring is offered first and chosen.
    const permanent = within(dialog).getByRole('radio', {
      name: new RegExp(copy.delete.permanent, 'u'),
    });
    await user.click(permanent);
    await user.click(
      within(dialog).getByRole('button', {
        name: copy.delete.action.replace('{{noun}}', 'unit of measure'),
      }),
    );
    expect(
      await within(dialog).findByText(/Cannot delete: DVT-001/u),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('Item: 2')).toBeInTheDocument();
    expect(location()).toBe('/stock/uoms/u1');
    expect(
      within(dialog).getByRole('button', { name: copy.common.deactivate }),
    ).toBeEnabled();
  });
});
