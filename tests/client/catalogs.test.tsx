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
import { CATALOG_PARTS } from '../../client/pages/catalogs/parts.js';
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
/** Where the record is named, as `GET …/usage` answers. */
let usage: unknown = { count: 0, capped: false, usages: [] };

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
  // The record the "add" tests make, read the way the server would give it.
  if (method === 'GET' && path === 'documents/uom/records/u2/page')
    return {
      data: {
        ...bundle,
        record: { ...record, id: 'u2', code: 'DVT-002', name: 'Box' },
      },
    };
  if (method === 'GET' && path.startsWith('documents/uom/records/u2/'))
    return { data: { items: [], nextCursor: null } };
  if (method === 'PATCH' && path === 'documents/uom/records/u1')
    return { data: {} };
  if (method === 'GET' && path === 'documents/uom/records/u1/usage')
    return { data: usage };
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
  usage = { count: 0, capped: false, usages: [] };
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
    // The new record opens read, not as a form: nothing is typed in until "Sửa" is pressed.
    const drawer = await screen.findByRole(
      'dialog',
      { name: copy.uom.title },
      LOAD,
    );
    await within(drawer).findByRole('heading', { name: 'Box' }, LOAD);
    expect(within(drawer).queryByLabelText(/^Name/u)).toBeNull();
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
    await within(drawer).findByRole('heading', { name: 'Piece' }, LOAD);
    return { ...view, drawer };
  };

  it('opens as the record read: no box to type in, and "Sửa" turns the same drawer into its form with the cursor on the name', async () => {
    const { user, drawer } = await open();
    // Read: the values, no field.
    expect(within(drawer).queryByLabelText(/^Name/u)).toBeNull();
    // A unit's conversions are rows of their own, typed directly (MH0a); the record's fields are read.
    expect(
      within(drawer)
        .queryAllByRole('textbox')
        .filter((box) => !box.closest('[data-slot="uom-conversions"]')),
    ).toEqual([]);
    expect(within(drawer).getAllByText('Piece').length).toBeGreaterThan(0);
    await user.click(
      within(drawer).getAllByRole('button', { name: /^Edit/u })[0]!,
    );
    const name = await within(drawer).findByLabelText(/^Name/u, {}, LOAD);
    // What was read is what is in the box, and the cursor is in it.
    expect(name).toHaveValue('Piece');
    await waitFor(() => expect(name).toHaveFocus());
    expect(location()).toBe('/stock/uoms/u1');
  });

  it('turns to its form on "E", but not while typing in a box', async () => {
    const { user, drawer } = await open();
    await user.keyboard('e');
    const name = await within(drawer).findByLabelText(/^Name/u, {}, LOAD);
    await user.type(name, 'e');
    expect(name).toHaveValue('Piecee');
  });

  it('saves the changed field only and keeps the code out of the boxes, then reads again', async () => {
    const { user, drawer } = await open();
    await user.keyboard('e');
    const name = await within(drawer).findByLabelText(/^Name/u, {}, LOAD);
    // The code never changes, so it is no box. A unit is named by its name (`autoname: field:uom_name`), so its code is not shown.
    expect(within(drawer).queryByLabelText(/^Code/u)).toBeNull();
    expect(drawer.querySelector('[data-slot="record-code"]')).toBeNull();
    await user.type(name, ' set');
    // The save bar says what was edited, once.
    expect(within(drawer).getByText(/changed, not saved/u)).toBeInTheDocument();
    await user.click(
      within(drawer).getByRole('button', {
        name: new RegExp(`^${enUS.recordPage.save}`, 'u'),
      }),
    );
    await waitFor(() =>
      expect(sent('PATCH', 'documents/uom/records/u1')).toHaveLength(1),
    );
    expect(sent('PATCH', 'documents/uom/records/u1')[0]).toMatchObject({
      json: { values: { name: 'Piece set' } },
    });
    // Saved: the drawer reads again.
    await waitFor(() =>
      expect(within(drawer).queryByLabelText(/^Name/u)).toBeNull(),
    );
  });

  it('asks before leaving the form with something typed, and Esc steps back to reading instead of closing', async () => {
    const { user, drawer } = await open();
    await user.keyboard('e');
    const name = await within(drawer).findByLabelText(/^Name/u, {}, LOAD);
    await user.type(name, 'x');
    await user.keyboard('{Escape}');
    expect(
      await screen.findByText(/Discard 1 unsaved change/u),
    ).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: /^Stay/u }));
    expect(location()).toBe('/stock/uoms/u1');
    expect(name).toHaveValue('Piecex');
    await user.keyboard('{Escape}');
    await user.click(
      await screen.findByRole('button', { name: 'Discard changes' }),
    );
    await waitFor(() =>
      expect(within(drawer).queryByLabelText(/^Name/u)).toBeNull(),
    );
    expect(location()).toBe('/stock/uoms/u1');
  });

  it("drops a field's error of the last save once the field is right", async () => {
    const { user, drawer } = await open();
    await user.keyboard('e');
    const name = await within(drawer).findByLabelText(/^Name/u, {}, LOAD);
    await user.clear(name);
    await user.click(
      within(drawer).getByRole('button', {
        name: new RegExp(`^${enUS.recordPage.save}`, 'u'),
      }),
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
    await within(drawer).findByRole('heading', { name: 'Piece' }, LOAD);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(location()).toBe('/stock/uoms'));
    expect(screen.getByTestId('search').textContent).toBe('?q=Pie');
  });

  const openDelete = async () => {
    const { user, drawer } = await open();
    await user.click(
      within(drawer).getByRole('button', { name: enUS.recordPage.more }),
    );
    await user.click(
      await screen.findByRole('menuitem', { name: enUS.docs.actions.delete }),
    );
    return { user, drawer };
  };

  it('offers only "Ngừng dùng" for a record that is used, saying where, and no delete button', async () => {
    usage = {
      count: 2,
      capped: false,
      usages: [
        { type: 'item', title: 'catalogs.types.item', field: 'uom', count: 2 },
        {
          type: 'uom',
          title: 'catalogs.types.uom',
          field: 'baseUnit',
          count: 1,
        },
      ],
    };
    const { user } = await openDelete();
    const dialog = await screen.findByRole('dialog', { name: /Piece/u }, LOAD);
    expect(
      await within(dialog).findByText(
        /It cannot be deleted because it is used in/u,
      ),
    ).toBeInTheDocument();
    // Where it is used is a link to that list already filtered to this record (R4-4), as ERPNext lists the documents.
    const place = within(dialog).getByRole('link', { name: /1 .*unit/iu });
    const filter = new URL(
      place.getAttribute('href') ?? '',
      'http://x',
    ).searchParams.get('filter');
    expect(JSON.parse(filter ?? '[]')).toEqual([
      { field: 'baseUnit', op: 'in', value: ['u1'] },
    ]);
    // A place whose list this viewer cannot open is words, not a dead link.
    expect(
      within(dialog)
        .getByText(/2 item/u)
        .closest('a'),
    ).toBeNull();
    expect(
      within(dialog).queryByRole('button', {
        name: enUS.catalogForm.delete.remove,
      }),
    ).toBeNull();
    await user.click(
      within(dialog).getByRole('button', {
        name: new RegExp(`^${copy.common.deactivate}`, 'u'),
      }),
    );
    await waitFor(() =>
      expect(sent('PUT', 'documents/uom/records/u1/active')).toHaveLength(1),
    );
    expect(sent('PUT', 'documents/uom/records/u1/active')[0]).toMatchObject({
      json: { active: false },
    });
    // The record is never deleted from here.
    expect(sent('DELETE', 'documents/uom/records/u1')).toHaveLength(0);
  });

  it('offers "Xoá" in red and "Ngừng dùng thay vì xoá" for a record nothing names', async () => {
    const { user } = await openDelete();
    const dialog = await screen.findByRole('dialog', { name: /Piece/u }, LOAD);
    expect(
      await within(dialog).findByText(/cannot be undone/u),
    ).toBeInTheDocument();
    const remove = within(dialog).getByRole('button', {
      name: new RegExp(`^${enUS.catalogForm.delete.remove}`, 'u'),
    });
    expect(remove).toBeEnabled();
    expect(
      within(dialog).getByRole('button', {
        name: enUS.catalogForm.delete.instead,
      }),
    ).toBeInTheDocument();
    // Cancel: nothing was sent.
    await user.click(within(dialog).getByRole('button', { name: /^Cancel/u }));
    expect(sent('DELETE', 'documents/uom/records/u1')).toHaveLength(0);
    expect(sent('PUT', 'documents/uom/records/u1/active')).toHaveLength(0);
  });

  it('turns into the "used" dialog when the server still refuses the delete', async () => {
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
    const { user } = await openDelete();
    const dialog = await screen.findByRole('dialog', { name: /Piece/u }, LOAD);
    await user.click(
      await within(dialog).findByRole('button', {
        name: new RegExp(`^${enUS.catalogForm.delete.remove}`, 'u'),
      }),
    );
    expect(
      await within(dialog).findByText(
        /It cannot be deleted because it is used in/u,
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/2 item/u)).toBeInTheDocument();
    expect(location()).toBe('/stock/uoms/u1');
    expect(
      within(dialog).queryByRole('button', {
        name: enUS.catalogForm.delete.remove,
      }),
    ).toBeNull();
  });

  it('hides "Xoá" from someone who may not delete', async () => {
    bundle.permissions.delete = false;
    try {
      const { user, drawer } = await open();
      await user.click(
        within(drawer).getByRole('button', { name: enUS.recordPage.more }),
      );
      await screen.findByRole('menuitem', { name: /Copy link/u });
      expect(
        screen.queryByRole('menuitem', { name: enUS.docs.actions.delete }),
      ).toBeNull();
    } finally {
      bundle.permissions.delete = true;
    }
  });

  it('takes "Ngừng dùng" back for eight seconds ("Hoàn tác")', async () => {
    const { user, drawer } = await open();
    await user.click(
      within(drawer).getByRole('button', { name: enUS.recordPage.more }),
    );
    await user.click(
      await screen.findByRole('menuitem', { name: copy.common.deactivate }),
    );
    await waitFor(() =>
      expect(sent('PUT', 'documents/uom/records/u1/active')).toHaveLength(1),
    );
    // The toast stands outside the open drawer, which makes it inert to the accessibility tree.
    await user.click(
      await screen.findByRole('button', {
        name: copy.common.undo,
        hidden: true,
      }),
    );
    await waitFor(() =>
      expect(sent('PUT', 'documents/uom/records/u1/active')).toHaveLength(2),
    );
    expect(sent('PUT', 'documents/uom/records/u1/active')[1]).toMatchObject({
      json: { active: true },
    });
  });
});

// Owner rule 12-13 (no edit-mode gate): a catalog whose part sets `liveEdit` (item, warehouse) opens with its fields live for
// someone who may edit, with no "Sửa" button and no save bar until the first change; everyone else keeps reading. The unit of
// measure stands in for the item here, its part switched on for the test.
describe('a live-edit catalog record', () => {
  beforeEach(() => {
    CATALOG_PARTS.uom = { liveEdit: true };
  });
  afterEach(() => {
    delete CATALOG_PARTS.uom;
  });
  const open = async () => {
    const view = await renderAt('/stock/uoms/u1');
    const drawer = await screen.findByRole(
      'dialog',
      { name: copy.uom.title },
      LOAD,
    );
    await within(drawer).findByRole('heading', { name: 'Piece' }, LOAD);
    return { ...view, drawer };
  };

  it('shows the boxes at once with no "Sửa" and no save bar, then the bar after the first change, and saves it', async () => {
    const { user, drawer } = await open();
    const name = await within(drawer).findByLabelText(/^Name/u, {}, LOAD);
    expect(name).toHaveValue('Piece');
    expect(drawer.querySelector('[data-slot="catalog-edit"]')).toBeNull();
    expect(within(drawer).queryByRole('button', { name: /^Edit/u })).toBeNull();
    expect(within(drawer).queryByText(/changed, not saved/u)).toBeNull();
    await user.type(name, ' set');
    expect(within(drawer).getByText(/changed, not saved/u)).toBeInTheDocument();
    await user.click(
      within(drawer).getByRole('button', {
        name: new RegExp(`^${enUS.recordPage.save}`, 'u'),
      }),
    );
    await waitFor(() =>
      expect(sent('PATCH', 'documents/uom/records/u1')).toHaveLength(1),
    );
    expect(sent('PATCH', 'documents/uom/records/u1')[0]).toMatchObject({
      json: { values: { name: 'Piece set' } },
    });
  });

  it('asks before dropping a change with Esc, and closes with Esc when nothing was typed', async () => {
    const { user, drawer } = await open();
    const name = await within(drawer).findByLabelText(/^Name/u, {}, LOAD);
    await user.type(name, 'x');
    await user.keyboard('{Escape}');
    expect(
      await screen.findByText(/Discard 1 unsaved change/u),
    ).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: /^Stay/u }));
    expect(name).toHaveValue('Piecex');
    await user.keyboard('{Escape}');
    await user.click(
      await screen.findByRole('button', { name: 'Discard changes' }),
    );
    await waitFor(() =>
      expect(within(drawer).getByLabelText(/^Name/u)).toHaveValue('Piece'),
    );
    expect(location()).toBe('/stock/uoms/u1');
  });

  it('keeps reading for someone who may not edit: no box, no "Sửa"', async () => {
    bundle.permissions.update = false;
    try {
      const { drawer } = await open();
      expect(within(drawer).queryByRole('textbox')).toBeNull();
      expect(
        within(drawer).queryByRole('button', { name: /^Edit/u }),
      ).toBeNull();
    } finally {
      bundle.permissions.update = true;
    }
  });

  it('leaves a catalog without the option as it was: read first, "Sửa" opens the form', async () => {
    delete CATALOG_PARTS.uom;
    const { user, drawer } = await open();
    expect(within(drawer).queryByLabelText(/^Name/u)).toBeNull();
    await user.click(
      within(drawer).getAllByRole('button', { name: /^Edit/u })[0]!,
    );
    expect(
      await within(drawer).findByLabelText(/^Name/u, {}, LOAD),
    ).toHaveValue('Piece');
  });
});
