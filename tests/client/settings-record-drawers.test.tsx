// System settings modules that open a record in the right-hand drawer (docs/design/drawer.md, "Mở bản ghi bằng ngăn
// ở các module", 2026-11-22): a unit of Organisation from its table, a numbering pattern from its row, a document
// type's process definition and a person's profile. Each keeps its address and its page permission; a unit's and a
// pattern's "Edit" stacks the edit dialog on the drawer and closing it returns to the drawer. Started from
// tests/client/page-harness.test.tsx.
import type { AppClientRouteContribution } from '@nocobase/app-client/plugins';
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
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
import type { ReactElement } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import NumberingPage from '../../client/pages/settings/numbering/index.js';
import NextNumberDialog from '../../client/pages/settings/numbering/next-dialog.js';
import numberingRoutes from '../../client/pages/settings/numbering/routes.js';
import SeriesDialog from '../../client/pages/settings/numbering/series-dialog.js';
import SeriesDrawer from '../../client/pages/settings/numbering/series-drawer.js';
import OrganizationPage from '../../client/pages/settings/organization/index.js';
import type { OrgUnitRow } from '../../client/pages/settings/organization/model.js';
import organizationRoutes from '../../client/pages/settings/organization/routes.js';
import UnitDrawer from '../../client/pages/settings/organization/unit-drawer.js';
import UnitEditDialog from '../../client/pages/settings/organization/unit-edit.js';
import ProcessDefinitionPage from '../../client/pages/settings/process/definition.js';
import processRoutes from '../../client/pages/settings/process/routes.js';
import settingsRoutes from '../../client/pages/settings/routes.js';
import UserDetail from '../../client/pages/settings/user-admin/profile.js';

const namespace = '@nocobase/settings-record-drawers-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

const LOAD = { timeout: 10_000 };
let calls: ApiCall[] = [];

function LocationProbe(): ReactElement {
  const location = useLocation();
  return (
    <output data-testid='location'>{`${location.pathname}${location.search}`}</output>
  );
}
const location = () => screen.getByTestId('location').textContent;

async function render(
  ui: ReactElement,
  route: string,
  answer: (call: ApiCall) => unknown,
) {
  calls = [];
  await renderWithApp(
    <>
      {ui}
      <LocationProbe />
    </>,
    {
      route,
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        calls.push(call);
        if (call.path === 'authorization/permissions')
          return { data: { unrestricted: true, permissions: [] } };
        if (call.path.startsWith('me/tableSettings/')) {
          if (call.method === 'GET') return { data: null };
          return new Response(null, { status: 204 });
        }
        return answer(call);
      }),
    },
  );
}

function setViewport(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: width,
  });
  window.dispatchEvent(new Event('resize'));
}
beforeEach(() => {
  setViewport(1440);
  vi.stubGlobal('matchMedia', (query: string) => {
    const max = /max-width:\s*(\d+)/u.exec(query);
    const min = /min-width:\s*(\d+)(rem|px)/u.exec(query);
    const px = min ? Number(min[1]) * (min[2] === 'rem' ? 16 : 1) : 0;
    return {
      matches: max
        ? window.innerWidth <= Number(max[1])
        : min
          ? window.innerWidth >= px
          : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    };
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** Every route of a contribution, flattened, by name. */
function routeNamed(contribution: AppClientRouteContribution, name: string) {
  const walk = (
    list: readonly Record<string, unknown>[],
  ): Record<string, unknown> | undefined => {
    for (const item of list) {
      if (item.name === name) return item;
      const found = walk((item.children as Record<string, unknown>[]) ?? []);
      if (found) return found;
    }
    return undefined;
  };
  return walk(contribution.routes as unknown as Record<string, unknown>[]);
}

describe('the routes of the record drawers', () => {
  it('declares each record as a drawer at its address and keeps its permission', () => {
    // The unit drawer went with the table (organization-ui.md, T-C1): its address stays, for old links and stored
    // grants, and now opens the page at the unit; the edit dialog keeps the address and the update permission it had.
    expect(
      routeNamed(organizationRoutes, 'settingsOrganizationUnit'),
    ).toMatchObject({ path: 'units/:unitId' });
    expect(
      routeNamed(organizationRoutes, 'settingsOrganizationUnit'),
    ).not.toHaveProperty('presentation');
    expect(
      routeNamed(organizationRoutes, 'settingsOrganizationUnitDrawerEdit'),
    ).toMatchObject({
      path: 'edit',
      authz: {
        resource: { type: 'settings', id: 'org.units' },
        action: 'update',
      },
      presentation: { kind: 'dialog' },
    });
    expect(
      routeNamed(organizationRoutes, 'settingsOrganizationUnitEdit'),
    ).toMatchObject({ path: 'units/edit/:unitId' });
    expect(routeNamed(numberingRoutes, 'numberingSeries')).toMatchObject({
      path: ':seriesId',
      presentation: { kind: 'drawer' },
    });
    expect(
      routeNamed(numberingRoutes, 'numberingSeriesDrawerEdit'),
    ).toMatchObject({ path: 'edit', presentation: { kind: 'dialog' } });
    expect(routeNamed(processRoutes, 'processDefinition')).toMatchObject({
      path: ':type',
      presentation: { kind: 'drawer' },
    });
    expect(routeNamed(processRoutes, 'processDefinition')).not.toHaveProperty(
      'breadcrumb',
    );
    // The profile is a drawer over the page it opens from (owner, 2026-11-24, roles-page-ui.md, mục 4, "Biến thể"):
    // the Users list at the same address, Vai trò at its old person address (same id and permission) and Tổ chức.
    expect(routeNamed(settingsRoutes, 'settingsUser')).toMatchObject({
      path: ':userId',
      presentation: { kind: 'drawer' },
    });
    expect(routeNamed(settingsRoutes, 'settingsUser')).not.toHaveProperty(
      'breadcrumb',
    );
    expect(routeNamed(settingsRoutes, 'settingsPermissionUser')).toMatchObject({
      path: 'users/:userId',
      authz: { resource: { type: 'user', id: '*' }, action: 'read' },
      presentation: { kind: 'drawer' },
    });
    expect(
      routeNamed(organizationRoutes, 'settingsOrganizationUser'),
    ).toMatchObject({
      path: 'users/:userId',
      authz: { resource: { type: 'user', id: '*' }, action: 'read' },
      presentation: { kind: 'drawer' },
    });
  });
});

const unit = (
  id: string,
  parentId: string | null,
  overrides: Partial<OrgUnitRow> = {},
): OrgUnitRow => ({
  id,
  title: `Unit ${id}`,
  parentId,
  head: null,
  deputies: [],
  sortOrder: 0,
  active: true,
  effective: true,
  memberCount: 0,
  ...overrides,
});
const UNITS = [
  unit('p1', null, { head: { id: 'an', name: 'An' } }),
  unit('p2', 'p1', { head: { id: 'binh', name: 'Bình' } }),
];

const organization = (
  <Routes>
    <Route path='/settings/organization' element={<OrganizationPage />}>
      <Route path='units/edit/:unitId' element={<UnitEditDialog />} />
      <Route path='units/:unitId' element={<UnitDrawer />}>
        <Route path='edit' element={<UnitEditDialog />} />
      </Route>
    </Route>
  </Routes>
);
const answerOrganization = (call: ApiCall) => {
  if (call.path === 'org/units' && call.method === 'GET')
    return { data: UNITS };
  return { data: [] };
};

describe('a unit of Organisation', () => {
  it('opens an old unit address as the page at that unit, replacing it in history', async () => {
    await render(
      organization,
      '/settings/organization/units/p2?view=list&tab=members',
      answerOrganization,
    );
    expect(
      await screen.findByRole('heading', { name: 'Unit p2', level: 2 }, LOAD),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(location()).toBe('/settings/organization?u=p2&t=members'),
    );
    expect(
      document.querySelector('[data-presentation="drawer"]'),
    ).not.toBeInTheDocument();
  });

  it('opens the old edit address as the dialog over the page, and closing lands on the unit', async () => {
    const user = userEvent.setup();
    await render(
      organization,
      '/settings/organization/units/p2/edit',
      answerOrganization,
    );
    const edit = await screen.findByRole(
      'dialog',
      { name: /Edit unit\s*Unit p2$/u },
      LOAD,
    );
    await user.click(within(edit).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(location()).toBe('/settings/organization?u=p2'));
    expect(
      await screen.findByRole('heading', { name: 'Unit p2', level: 2 }, LOAD),
    ).toBeInTheDocument();
  });
});

const series = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  type: 'invoice',
  pattern: `${id.toUpperCase()}-{YYYY}-{####}`,
  conditions: [],
  sortOrder: 1,
  reset: 'year',
  active: true,
  isDefault: false,
  used: false,
  next: `${id.toUpperCase()}-2026-0001`,
  nextValue: 1,
  periodKey: '2026',
  ...overrides,
});
const answerNumbering = (call: ApiCall) => {
  if (call.path === 'numbering/types')
    return {
      data: [
        {
          type: 'invoice',
          kind: 'document',
          title: 'Invoice',
          subsystem: 'sales',
        },
      ],
    };
  if (call.path === 'numbering/types/invoice' && call.method === 'GET')
    return {
      data: {
        type: 'invoice',
        kind: 'document',
        title: 'Invoice',
        subsystem: 'sales',
        manualNumber: false,
        manualSetting: null,
        series: [
          series('hy', { used: true }),
          series('invoice:default', {
            pattern: 'INVOICE-{YYYY}-{#####}',
            isDefault: true,
          }),
        ],
      },
    };
  if (call.path === 'documents/invoice')
    return { data: { key: 'invoice', fields: [] } };
  return { data: [] };
};
const numbering = (
  <Routes>
    <Route path='/settings/numbering' element={<NumberingPage />}>
      <Route path='edit/:seriesId' element={<SeriesDialog />} />
      <Route path='next/:seriesId' element={<NextNumberDialog />} />
      <Route path=':seriesId' element={<SeriesDrawer />}>
        <Route path='edit' element={<SeriesDialog />} />
        <Route path='next' element={<NextNumberDialog />} />
      </Route>
    </Route>
  </Routes>
);

describe('a numbering pattern', () => {
  it('opens from a click on its row in a drawer, with Edit stacked on it and back', async () => {
    const user = userEvent.setup();
    await render(
      numbering,
      '/settings/numbering?type=invoice',
      answerNumbering,
    );
    const list = await screen.findByRole(
      'list',
      { name: 'Patterns of Invoice' },
      LOAD,
    );
    const row = within(list).getAllByRole('listitem')[0];
    // The pattern links to its drawer, for the keyboard and a new tab.
    expect(
      within(row).getByRole('link', { name: 'Open pattern HY-{YYYY}-{####}' }),
    ).toHaveAttribute('href', '/settings/numbering/hy?type=invoice');
    await user.click(within(row).getByText('Applies when', { exact: false }));
    expect(location()).toBe('/settings/numbering/hy?type=invoice');
    const drawer = await screen.findByRole('dialog', {
      name: 'HY-{YYYY}-{####}',
    });
    expect(drawer).toHaveAttribute('data-presentation', 'drawer');
    expect(within(drawer).getByText('HY-2026-0001')).toBeInTheDocument();
    await user.click(within(drawer).getByRole('button', { name: 'Edit' }));
    expect(location()).toBe('/settings/numbering/hy/edit?type=invoice');
    const edit = await screen.findByRole('dialog', { name: 'Edit pattern' });
    expect(drawer).toBeInTheDocument();
    await user.click(within(edit).getByRole('button', { name: 'Cancel' }));
    await waitFor(() =>
      expect(location()).toBe('/settings/numbering/hy?type=invoice'),
    );
  });

  it("opens Edit from a row's menu as the dialog alone", async () => {
    const user = userEvent.setup();
    await render(
      numbering,
      '/settings/numbering?type=invoice',
      answerNumbering,
    );
    await user.click(
      await screen.findByRole(
        'button',
        { name: 'Actions for HY-{YYYY}-{####}' },
        LOAD,
      ),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }));
    expect(location()).toBe('/settings/numbering/edit/hy?type=invoice');
    expect(
      await screen.findByRole('dialog', { name: 'Edit pattern' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('dialog', { name: 'HY-{YYYY}-{####}' }),
    ).toBeNull();
  });
});

describe('a process definition', () => {
  it('opens in a wide drawer over the list of types, its layout following the drawer', async () => {
    await render(
      <Routes>
        <Route
          path='/settings/process/definitions/:type'
          element={<ProcessDefinitionPage />}
        />
      </Routes>,
      '/settings/process/definitions/orders',
      () => new Response(null, { status: 404 }),
    );
    const drawer = await screen.findByRole(
      'dialog',
      { name: 'Document type' },
      LOAD,
    );
    expect(drawer).toHaveAttribute('data-presentation', 'drawer');
    expect(drawer).toHaveClass('xl:max-w-6xl');
    expect(
      within(drawer).getByRole('button', { name: enUS.drawer.expand }),
    ).toBeInTheDocument();
  });
});

describe("a person's profile", () => {
  // Behaviour inside the drawer (Trước, Sau, tabs, Nhật ký) is tested in tests/client/user-profile.test.tsx.
  it('opens in a wide drawer that keeps its head and tabs and remembers its width under one key', async () => {
    const user = userEvent.setup();
    await render(
      <Routes>
        <Route path='/settings/users/:userId' element={<UserDetail />} />
      </Routes>,
      '/settings/users/alice',
      (call) => {
        if (call.path === 'authorization/permissionSets/options')
          return { data: { sections: [] } };
        if (call.path === 'users/alice')
          return {
            data: {
              id: 'alice',
              name: 'Alice',
              email: 'alice@example.com',
              disabled: false,
              roles: [],
              roleScopes: {},
            },
          };
        return { data: [] };
      },
    );
    const drawer = await screen.findByRole('dialog', { name: 'Alice' }, LOAD);
    expect(drawer).toHaveAttribute('data-presentation', 'drawer');
    expect(drawer).toHaveClass('sm:max-w-3xl', 'xl:max-w-5xl');
    const profile = within(drawer).getByRole('region', { name: 'Alice' });
    expect(
      within(profile).getByRole('heading', { name: 'Alice' }),
    ).toBeVisible();
    expect(within(profile).getAllByRole('tab').length).toBeGreaterThan(1);
    await user.click(
      within(drawer).getByRole('button', { name: enUS.drawer.expand }),
    );
    await waitFor(() =>
      expect(
        calls.filter(
          (call) =>
            call.path.startsWith('me/tableSettings/') && call.method === 'PUT',
        ),
      ).toContainEqual(
        expect.objectContaining({
          path: 'me/tableSettings/drawer.userProfile',
        }),
      ),
    );
  });
});
