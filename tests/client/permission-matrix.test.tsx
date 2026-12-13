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
import { useCallback, useState, type ReactElement } from 'react';
import { Route, Routes, useLocation, useSearchParams } from 'react-router';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import type { Go } from '../../client/pages/settings/permissions/index.js';
import {
  RolePermissions,
  type PermissionLayout,
  type RolePermissionsProps,
} from '../../client/pages/settings/permissions/matrix/index.js';
import { LAYOUT_STORAGE_KEY } from '../../client/pages/settings/permissions/matrix/use-layout.js';
import type {
  Catalog,
  RoleDetail,
  RoleMatrix,
} from '../../client/pages/settings/permissions/model.js';
import enUS from '../../client/locales/en-US.js';
import {
  BIG_ADMIN_ITEMS,
  BIG_CATALOG,
  bigMatrix,
  EMPTY_CATALOG,
  FIXTURE_SUBSYSTEMS,
  FIXTURE_TEXTS,
} from '../fixtures/permission-catalog.js';

/** The Quyền tab of a role (docs/design/roles-page-ui.md, mục 6) on the 50-module fake catalog and on today's site. */
/** The save bar's two buttons write their key beside their name (Ctrl S, Esc), which is part of what they are called. */
const SAVE = /^Save(Ctrl S|⌘S)$/u;
const DISCARD = /^Discard changesEsc$/u;
const namespace = '@nocobase/permission-matrix-test';
const namespaces = {
  [namespace]: {
    'en-US': async () => ({
      default: {
        ...FIXTURE_TEXTS,
        ...enUS,
        docs: {
          ...enUS.docs,
          subsystems: { ...enUS.docs.subsystems, ...FIXTURE_SUBSYSTEMS },
        },
      },
    }),
  },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

const role = (matrix: RoleMatrix, revision = 'r1'): RoleDetail => ({
  key: 'sales',
  title: 'Sales',
  description: null,
  revision,
  assignments: 1,
  recipientCount: 1,
  unrestricted: false,
  editable: true,
  deletable: true,
  matrix,
});

interface Spies {
  readonly onSaved: Mock<(role: RoleDetail) => void>;
  readonly onReload: Mock<() => void>;
  readonly onLayoutChange: Mock<(layout: PermissionLayout) => void>;
  readonly onDirty: Mock<(dirty: boolean, busy: boolean) => void>;
}

function Host({
  catalog,
  initial,
  spies,
  canEdit,
}: {
  readonly catalog: Catalog;
  readonly initial: RoleDetail;
  readonly spies: Spies;
  readonly canEdit: boolean;
}): ReactElement {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const [current, setCurrent] = useState(initial);
  const safeGo = useCallback<Go>(
    (next, replace) =>
      setParams(
        (old) => {
          const result = new URLSearchParams(old);
          for (const [key, value] of Object.entries(next))
            if (value === undefined) result.delete(key);
            else result.set(key, value);
          return result;
        },
        { replace },
      ),
    [setParams],
  );
  const props: RolePermissionsProps = {
    catalog,
    adminItems: BIG_ADMIN_ITEMS,
    role: current,
    canEdit,
    params,
    safeGo,
    onLayoutChange: spies.onLayoutChange,
    onDirty: spies.onDirty,
    registerDiscard: () => {},
    onSaved: (next) => {
      spies.onSaved(next);
      setCurrent(next);
    },
    onReload: spies.onReload,
  };
  return (
    <div className='flex h-[800px] flex-col'>
      <output data-testid='search'>{location.search}</output>
      <RolePermissions {...props} />
    </div>
  );
}

async function renderTab({
  catalog = BIG_CATALOG,
  matrix = bigMatrix(),
  route = '/roles',
  canEdit = true,
  answer = () => new Response(null, { status: 404 }),
}: {
  readonly catalog?: Catalog;
  readonly matrix?: RoleMatrix;
  readonly route?: string;
  readonly canEdit?: boolean;
  readonly answer?: (call: ApiCall) => unknown;
} = {}) {
  const calls: ApiCall[] = [];
  const spies: Spies = {
    onSaved: vi.fn<(role: RoleDetail) => void>(),
    onReload: vi.fn<() => void>(),
    onLayoutChange: vi.fn<(layout: PermissionLayout) => void>(),
    onDirty: vi.fn<(dirty: boolean, busy: boolean) => void>(),
  };
  const rendered = await renderWithApp(
    <Routes>
      <Route
        path='/roles'
        element={
          <Host
            catalog={catalog}
            initial={role(matrix)}
            spies={spies}
            canEdit={canEdit}
          />
        }
      />
    </Routes>,
    {
      route,
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        calls.push(call);
        if (call.path === 'authorization/permissions')
          return { data: { unrestricted: true, permissions: [] } };
        if (call.path === 'erp/permissions/roles' && call.method === 'GET')
          return { data: [] };
        return answer(call);
      }),
    },
  );
  return { calls, spies, rendered };
}

const search = () => screen.getByTestId('search').textContent ?? '';

beforeEach(() => {
  window.localStorage.clear();
});

describe('the Quyền tab, viewing', () => {
  it('opens on Tổng quan with the granted modules only, read-only, and reports the layout', async () => {
    const user = userEvent.setup();
    const { spies } = await renderTab();
    // Reading is the table "Module / Mức / Được làm / Phạm vi", one row per subsystem; a row opens its modules below.
    const table = await screen.findByRole('table');
    expect(
      within(table).getByRole('columnheader', { name: 'Level' }),
    ).toBeVisible();
    expect(
      within(table).getByRole('columnheader', { name: 'Can do' }),
    ).toBeVisible();
    expect(
      within(table).getByRole('columnheader', { name: 'Scope' }),
    ).toBeVisible();
    await user.click(within(table).getByRole('button', { name: 'Sales' }));
    const sales = await screen.findByRole('region', { name: 'Sales' });
    expect(within(sales).getByText('Quotation')).toBeVisible();
    expect(
      within(table).getByRole('button', { name: 'Purchasing' }),
    ).toBeVisible();
    // "Granted" is the default for a role that has something: Inventory has nothing granted.
    expect(
      within(table).queryByRole('button', { name: 'Inventory' }),
    ).toBeNull();
    expect(screen.getByRole('button', { name: /Granted/u })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // 15 business modules and one administration item are granted.
    expect(screen.getByRole('button', { name: /Granted/u })).toHaveTextContent(
      '16',
    );
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(spies.onLayoutChange).toHaveBeenLastCalledWith('overview');
  });

  it('switches to Lưới, remembers it on this device, and shows cells as pictures until editing', async () => {
    const user = userEvent.setup();
    const { spies } = await renderTab();
    await user.click(await screen.findByRole('button', { name: 'Grid' }));
    expect(window.localStorage.getItem(LAYOUT_STORAGE_KEY)).toBe('grid');
    expect(spies.onLayoutChange).toHaveBeenLastCalledWith('grid');
    expect(
      screen.getByRole('img', { name: 'Sales order: Delete: granted' }),
    ).toBeVisible();
    expect(
      screen.getByRole('img', { name: 'Quotation: Delete: not granted' }),
    ).toBeVisible();
    expect(screen.queryByRole('checkbox', { name: /Quotation/u })).toBeNull();
  });

  it('starts in the remembered layout', async () => {
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, 'grid');
    await renderTab();
    expect(
      await screen.findByRole('img', { name: 'Quotation: View: granted' }),
    ).toBeVisible();
  });

  it('filters by search, all modules and risky actions, and keeps them in the address', async () => {
    const user = userEvent.setup();
    await renderTab();
    await user.click(await screen.findByRole('button', { name: /^All/u }));
    const table = screen.getByRole('table');
    expect(
      within(table).getByRole('button', { name: 'Inventory' }),
    ).toBeVisible();
    await user.type(
      screen.getByRole('searchbox', { name: 'Search modules' }),
      'payslip',
    );
    await waitFor(() =>
      expect(within(table).queryByRole('button', { name: 'Sales' })).toBeNull(),
    );
    // The one row left is the subsystem holding Payslip; opened, it lists the module.
    await user.click(within(table).getByRole('button', { name: 'People' }));
    expect(
      await screen.findByRole('button', { name: /Payslip/u }),
    ).toBeVisible();
    await waitFor(() => expect(search()).toContain('q=payslip'));
    expect(search()).toContain('granted=0');
    await user.clear(screen.getByRole('searchbox', { name: 'Search modules' }));
    await user.click(screen.getByRole('button', { name: /Risky/u }));
    // Only Sales order holds a risky action (Delete): the Sales row alone is left, and says so with a risk chip.
    await waitFor(() =>
      expect(
        within(table).queryByRole('button', { name: 'Purchasing' }),
      ).toBeNull(),
    );
    await user.click(within(table).getByRole('button', { name: 'Sales' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Quotation/u })).toBeNull(),
    );
    expect(screen.getByRole('button', { name: /Sales order/u })).toBeVisible();
    expect(search()).toContain('risk=1');
  });

  it("opens a module's DetailDrawer, read-only, with the way to every role on it", async () => {
    const user = userEvent.setup();
    await renderTab();
    await user.click(await screen.findByRole('button', { name: 'Sales' }));
    await user.click(await screen.findByRole('button', { name: /Quotation/u }));
    const drawer = await screen.findByRole('complementary', {
      name: 'Quotation',
    });
    expect(within(drawer).getByText('Document of Sales')).toBeVisible();
    expect(
      within(drawer).getByRole('button', { name: /^View/u }),
    ).toBeDisabled();
    expect(search()).toContain('m=doc%3Asales1');
    await user.click(
      within(drawer).getByRole('button', {
        name: 'See every role on this module',
      }),
    );
    expect(search()).toContain('tab=byModule');
    expect(search()).toContain('module=doc%3Asales1');
  });

  it("works on today's site: no document type, a line in the legend saying so, the administration items", async () => {
    const user = userEvent.setup();
    await renderTab({
      catalog: EMPTY_CATALOG,
      matrix: {
        documents: {},
        admin: [
          {
            resource: { type: 'settings', id: 'erp.audit' },
            actions: ['read'],
          },
        ],
      },
    });
    expect(
      await screen.findByRole('button', { name: 'Administration' }),
    ).toBeVisible();
    // No band of its own at the foot of the matrix (owner's review rule 10): the line is in the legend.
    expect(
      screen.queryByText(/There are no document types or catalogs yet/u),
    ).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Legend' }));
    expect(
      await screen.findByText(/There are no document types or catalogs yet/u),
    ).toBeVisible();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Grid' }));
    expect(
      screen.getByRole('img', { name: 'Audit trail: Read: granted' }),
    ).toBeVisible();
  });

  it('opens a role with nothing on All, and says so in one block only when Granted is chosen', async () => {
    const user = userEvent.setup();
    await renderTab({ matrix: { documents: {}, admin: [] } });
    // Nothing granted: "All" is the default, every module shows at "None" instead of an empty page.
    expect(
      await screen.findByRole('button', { name: 'Inventory' }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: /^All\s*\d/u })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByText('This role has no permissions yet')).toBeNull();
    // Granted chosen on purpose: one empty block, its own way out, and "Edit permissions" only in the toolbar.
    await user.click(screen.getByRole('button', { name: /^Granted\s*0/u }));
    expect(
      await screen.findByText('This role has no permissions yet'),
    ).toBeVisible();
    expect(
      screen.getAllByRole('button', { name: 'Edit permissions' }),
    ).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Show all modules' }));
    expect(
      await screen.findByRole('button', { name: 'Inventory' }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Edit permissions' }));
    expect(
      screen.getByRole('region', { name: 'Editing permissions' }),
    ).toBeVisible();
  });
});

describe('the Quyền tab, editing', () => {
  it('ticks cells, undoes and redoes, turns a column on and saves the draft with the revision', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, 'grid');
    const { calls, spies } = await renderTab({
      answer: (call) =>
        call.method === 'PUT' && call.path === 'erp/permissions/roles/sales'
          ? { data: role((call.json as { matrix: RoleMatrix }).matrix, 'r2') }
          : new Response(null, { status: 404 }),
    });
    await user.click(
      await screen.findByRole('button', { name: 'Edit permissions' }),
    );
    const bar = screen.getByRole('region', {
      name: 'Editing permissions',
    });
    expect(within(bar).getByText('No changes yet')).toBeVisible();

    await user.click(
      screen.getByRole('checkbox', { name: 'Quotation: Create' }),
    );
    expect(within(bar).getByText('1 module changed')).toBeVisible();
    await user.keyboard('{Control>}z{/Control}');
    expect(within(bar).getByText('No changes yet')).toBeVisible();
    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
    expect(within(bar).getByText('1 module changed')).toBeVisible();

    // Duplicate needs Create: locked on Purchase request, which has View only.
    expect(
      screen.getByRole('checkbox', {
        name: /^Purchase request: Duplicate\. Turn on Create first/u,
      }),
    ).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Print column' }));
    await user.click(
      await screen.findByRole('menuitem', { name: 'Turn on the whole column' }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole('checkbox', { name: 'Quotation: Print' }),
      ).toHaveAttribute('aria-checked', 'true'),
    );
    expect(within(bar).getByText(/modules changed/u)).toBeVisible();

    // The scope shows as a light trigger until used; the first click opens the real list.
    const scope = screen.getByRole('combobox', { name: 'Scope of Quotation' });
    expect(scope).toHaveTextContent('Same unit');
    await user.click(scope);
    await user.click(await screen.findByRole('option', { name: 'Personal' }));
    await waitFor(() =>
      expect(
        screen.getByRole('combobox', { name: 'Scope of Quotation' }),
      ).toHaveTextContent('Personal'),
    );

    await user.click(within(bar).getByRole('button', { name: SAVE }));
    await waitFor(() => expect(spies.onSaved).toHaveBeenCalled());
    const put = calls.find(
      (call) =>
        call.method === 'PUT' && call.path === 'erp/permissions/roles/sales',
    );
    expect(put?.json).toMatchObject({
      expectedRevision: 'r1',
      matrix: {
        documents: {
          sales1: {
            actions: ['view', 'print', 'create'],
            scope: 'erp.personal',
          },
          sales2: { actions: expect.arrayContaining(['delete', 'print']) },
        },
        admin: [
          {
            resource: { type: 'settings', id: 'erp.audit' },
            actions: ['read'],
          },
        ],
      },
    });
    // Saved: back to viewing, the draft is the saved role.
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: /Editing/u })).toBeNull(),
    );
    expect(
      screen.getByRole('img', { name: 'Quotation: Create: granted' }),
    ).toBeVisible();
  });

  it('reviews changes per module and reverts one', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, 'grid');
    await renderTab();
    await user.click(
      await screen.findByRole('button', { name: 'Edit permissions' }),
    );
    await user.click(
      screen.getByRole('checkbox', { name: 'Quotation: Create' }),
    );
    await user.click(screen.getByRole('checkbox', { name: 'Customer: Print' }));
    // The count in the SaveBar is the button that opens the review; there is no separate "Review changes" button.
    expect(screen.queryByRole('button', { name: 'Review changes' })).toBeNull();
    await user.click(screen.getByRole('button', { name: '2 modules changed' }));
    const dialog = await screen.findByRole('dialog', {
      name: /Review changes$/u,
    });
    expect(
      within(dialog).getAllByText('2 modules of Sales will change').at(-1),
    ).toBeVisible();
    expect(within(dialog).getByText('Added: Create')).toBeVisible();
    await user.click(
      within(dialog).getByRole('button', { name: 'Revert Customer' }),
    );
    expect(
      within(dialog).getByRole('button', { name: 'Save 1 module' }),
    ).toBeVisible();
  });

  it('sets a level for a whole subsystem from Tổng quan; column changes sit in the save bar', async () => {
    const user = userEvent.setup();
    const { rendered } = await renderTab();
    await user.click(
      await screen.findByRole('button', { name: 'Edit permissions' }),
    );
    await user.click(
      screen.getByRole('button', { name: 'Actions for Purchasing' }),
    );
    await user.click(
      await screen.findByRole('menuitem', { name: 'Data entry' }),
    );
    await waitFor(() =>
      expect(rendered.toasts().map((toast) => toast.title)).toContain(
        'Data entry set on 7 modules of Purchasing',
      ),
    );
    const bar = screen.getByRole('region', {
      name: 'Editing permissions',
    });
    // The two bulk tools are one "Quick edit" menu in the save bar.
    await user.click(within(bar).getByRole('button', { name: 'Quick edit' }));
    expect(
      await screen.findByRole('menuitem', { name: 'Copy from another role' }),
    ).toBeVisible();
    expect(
      screen.getByRole('menuitem', { name: 'Turn a whole column on or off' }),
    ).toBeVisible();
    await user.keyboard('{Escape}');
    expect(screen.getByText('7 modules changed')).toBeVisible();
  });

  it('reports a conflict and offers a reload, keeping the draft', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, 'grid');
    const { spies } = await renderTab({
      answer: (call) =>
        call.method === 'PUT'
          ? new Response(
              JSON.stringify({
                error: {
                  status: 'ABORTED',
                  reason: 'ROLE_CONFLICT',
                  domain: 'permissions',
                  message: 'conflict',
                },
              }),
              { status: 409, headers: { 'content-type': 'application/json' } },
            )
          : new Response(null, { status: 404 }),
    });
    await user.click(
      await screen.findByRole('button', { name: 'Edit permissions' }),
    );
    await user.click(
      screen.getByRole('checkbox', { name: 'Quotation: Create' }),
    );
    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(
      await screen.findByText('Someone else just saved this role'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: SAVE })).toBeDisabled();
    expect(screen.getByText('1 module changed')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    expect(spies.onReload).toHaveBeenCalled();
  });

  it('opens in edit mode from edit=1 and drops it from the address', async () => {
    await renderTab({ route: '/roles?edit=1' });
    expect(
      await screen.findByRole('region', {
        name: 'Editing permissions',
      }),
    ).toBeVisible();
    await waitFor(() => expect(search()).not.toContain('edit='));
  });

  it('cannot edit without the right', async () => {
    await renderTab({ canEdit: false });
    expect(
      await screen.findByRole('button', { name: 'Edit permissions' }),
    ).toBeDisabled();
  });

  it('discards at once and says so in a toast', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, 'grid');
    const { rendered } = await renderTab();
    await user.click(
      await screen.findByRole('button', { name: 'Edit permissions' }),
    );
    await user.click(
      screen.getByRole('checkbox', { name: 'Quotation: Create' }),
    );
    await user.click(screen.getByRole('button', { name: DISCARD }));
    expect(screen.queryByRole('region', { name: /Editing/u })).toBeNull();
    expect(rendered.toasts().map((item) => item.title)).toContain(
      'Discarded changes in 1 module',
    );
    expect(
      screen.getByRole('img', { name: 'Quotation: Create: not granted' }),
    ).toBeVisible();
  });
});
