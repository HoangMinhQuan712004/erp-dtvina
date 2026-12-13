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
import { useCallback, type ReactElement } from 'react';
import { Route, Routes, useLocation, useSearchParams } from 'react-router';
import { beforeAll, describe, expect, it, vi, type Mock } from 'vitest';

import type { Go } from '../../client/pages/settings/permissions/index.js';
import { ModuleAccess } from '../../client/pages/settings/permissions/matrix/index.js';
import enUS from '../../client/locales/en-US.js';
import {
  BIG_ADMIN_ITEMS,
  BIG_CATALOG,
  FIXTURE_SUBSYSTEMS,
  FIXTURE_TEXTS,
} from '../fixtures/permission-catalog.js';

/** "Theo module" (docs/design/roles-page-ui.md, mục 7): every role on one module, edited and saved together. */
/** The save bar's Save button writes its key beside its name (Ctrl S), which is part of what it is called. */
const SAVE = /^Save(Ctrl S|⌘S)$/u;
const namespace = '@nocobase/permission-module-access-test';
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

const row = (
  key: string,
  title: string,
  access: unknown,
  extra: Record<string, unknown> = {},
) => ({
  key,
  title,
  tone: null,
  revision: `${key}-r1`,
  recipientCount: 3,
  unrestricted: false,
  editable: true,
  access,
  ...extra,
});

const QUOTATION_ROLES = [
  row(
    'root',
    'Administrators',
    { actions: [], scope: null, groups: {} },
    {
      unrestricted: true,
      editable: false,
      recipientCount: 1,
    },
  ),
  row('sales', 'Sales', {
    actions: ['view', 'create'],
    scope: 'erp.unit',
    groups: { prices: 'view' },
  }),
  row('clerk', 'Clerk', {
    actions: ['view'],
    scope: 'erp.personal',
    groups: {},
  }),
  row('stock', 'Stock keeper', { actions: [], scope: null, groups: {} }),
];

function Host({
  onOpenRole,
  canEdit,
}: {
  readonly onOpenRole: Mock<(role: string, module: string) => void>;
  readonly canEdit: boolean;
}): ReactElement {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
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
  return (
    <div className='flex h-[800px] flex-col'>
      <output data-testid='search'>{location.search}</output>
      <ModuleAccess
        catalog={BIG_CATALOG}
        adminItems={BIG_ADMIN_ITEMS}
        canEdit={canEdit}
        params={params}
        safeGo={safeGo}
        onOpenRole={onOpenRole}
        onDirty={() => {}}
        registerDiscard={() => {}}
      />
    </div>
  );
}

async function renderView(
  route: string,
  answer: (call: ApiCall) => unknown,
  canEdit = true,
) {
  const calls: ApiCall[] = [];
  const onOpenRole = vi.fn<(role: string, module: string) => void>();
  const rendered = await renderWithApp(
    <Routes>
      <Route
        path='/roles'
        element={<Host onOpenRole={onOpenRole} canEdit={canEdit} />}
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
        return answer(call);
      }),
    },
  );
  return { calls, onOpenRole, rendered };
}

const search = () => screen.getByTestId('search').textContent ?? '';

beforeAll(() => {
  // cmdk keeps the selected row in view and measures its list; jsdom has no layout.
  Element.prototype.scrollIntoView ??= () => undefined;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
});

describe('Theo module', () => {
  it('lists the roles with access on one module, the unrestricted one as a label, and opens a role', async () => {
    const user = userEvent.setup();
    const { calls, onOpenRole } = await renderView(
      '/roles?tab=byModule&module=doc%3Asales1',
      (call) =>
        call.path === 'erp/permissions/moduleAccess'
          ? { data: { module: { type: 'sales1' }, roles: QUOTATION_ROLES } }
          : new Response(null, { status: 404 }),
      false,
    );
    expect(
      await screen.findByRole('heading', { name: 'Quotation' }),
    ).toBeVisible();
    // Someone who may only read has no button to edit and no cell to press.
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(
      screen.getByText(
        'By module: Sales, Document, 12 actions, 3 scopes, 2 information groups',
      ),
    ).toBeVisible();
    expect(
      calls.find((call) => call.path === 'erp/permissions/moduleAccess')?.query,
    ).toEqual({ type: 'sales1' });
    expect(await screen.findByText('Full system access')).toBeVisible();
    // "With access" by default: Stock keeper has nothing. The number counts the granted roles, as the number beside the
    // module in the list does, so the full-access role (shown as a label) is not in it (kc4).
    expect(
      screen.getByRole('button', { name: /With access/u }),
    ).toHaveTextContent('2');
    expect(screen.queryByText('Stock keeper')).toBeNull();
    expect(screen.getByText('Full system access')).toBeVisible();
    expect(
      screen.getByRole('img', { name: 'Sales: Create: granted' }),
    ).toBeVisible();
    expect(
      screen.getByRole('img', { name: 'Clerk: Create: not granted' }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: /All roles/u }));
    expect(screen.getByText('Stock keeper')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Sales' }));
    expect(onOpenRole).toHaveBeenCalledWith('sales', 'doc:sales1');
  });

  it('edits two roles and saves them in one request with their revisions', async () => {
    const user = userEvent.setup();
    const { calls } = await renderView('/roles?module=doc%3Asales1', (call) => {
      if (call.path !== 'erp/permissions/moduleAccess')
        return new Response(null, { status: 404 });
      if (call.method === 'GET')
        return { data: { module: { type: 'sales1' }, roles: QUOTATION_ROLES } };
      return {
        data: {
          module: { type: 'sales1' },
          roles: QUOTATION_ROLES.map((item) =>
            item.key === 'clerk'
              ? {
                  ...item,
                  revision: 'clerk-r2',
                  access: {
                    actions: ['view', 'print'],
                    scope: 'erp.personal',
                    groups: {},
                  },
                }
              : item.key === 'sales'
                ? {
                    ...item,
                    revision: 'sales-r2',
                    access: {
                      actions: ['view'],
                      scope: 'erp.unit',
                      groups: { prices: 'view' },
                    },
                  }
                : item,
          ),
        },
      };
    });
    // The cells are there to press at once; the bar waits for the first change.
    expect(
      await screen.findByRole('checkbox', { name: 'Clerk: Print' }),
    ).toBeEnabled();
    expect(screen.queryByRole('region', { name: /Editing/u })).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: 'Clerk: Print' }));
    await user.click(screen.getByRole('checkbox', { name: 'Sales: Create' }));
    const bar = screen.getByRole('region', {
      name: 'Editing Quotation on every role',
    });
    expect(within(bar).getByText('2 roles changed')).toBeVisible();
    // The unrestricted role has no cells to edit.
    expect(
      screen.queryByRole('checkbox', { name: /^Administrators/u }),
    ).toBeNull();

    await user.click(
      within(bar).getByRole('button', { name: '2 roles changed' }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: /Review changes$/u,
    });
    expect(within(dialog).getByText('Added: Print')).toBeVisible();
    expect(within(dialog).getByText('Removed: Create')).toBeVisible();
    await user.click(
      within(dialog).getByRole('button', { name: 'Save 2 roles' }),
    );

    await waitFor(() =>
      expect(calls.find((call) => call.method === 'PUT')?.json).toEqual({
        type: 'sales1',
        changes: [
          {
            role: 'sales',
            expectedRevision: 'sales-r1',
            access: {
              actions: ['view'],
              scope: 'erp.unit',
              groups: { prices: 'view' },
            },
          },
          {
            role: 'clerk',
            expectedRevision: 'clerk-r1',
            access: {
              actions: ['view', 'print'],
              scope: 'erp.personal',
              groups: {},
            },
          },
        ],
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: /Editing/u })).toBeNull(),
    );
    expect(
      screen.getByRole('checkbox', { name: 'Clerk: Print' }),
    ).toBeChecked();
  });

  it('names the role someone else saved meanwhile and reloads', async () => {
    const user = userEvent.setup();
    let reads = 0;
    await renderView('/roles?module=doc%3Asales1', (call) => {
      if (call.path !== 'erp/permissions/moduleAccess')
        return new Response(null, { status: 404 });
      if (call.method === 'GET') {
        reads += 1;
        return { data: { module: { type: 'sales1' }, roles: QUOTATION_ROLES } };
      }
      return new Response(
        JSON.stringify({
          error: {
            status: 'ABORTED',
            reason: 'ROLE_CONFLICT',
            domain: 'permissions',
            message: 'conflict',
            metadata: { roles: ['clerk'] },
          },
        }),
        { status: 409, headers: { 'content-type': 'application/json' } },
      );
    });
    await user.click(
      await screen.findByRole('checkbox', { name: 'Clerk: Print' }),
    );
    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(
      await screen.findByText('Just saved by someone else: Clerk'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(reads).toBe(2));
  });

  it("works on an administration item: asked by resource, saved as actions, keeping another plugin's", async () => {
    const user = userEvent.setup();
    const { calls } = await renderView(
      '/roles?module=admin%3Asettings%3Aerp.audit',
      (call) =>
        call.path === 'erp/permissions/moduleAccess'
          ? {
              data: {
                module: { resource: { type: 'settings', id: 'erp.audit' } },
                // `pluginOnly` is held but not listed by the item: it must survive the save.
                roles: [
                  row('auditor', 'Auditor', {
                    actions: ['read', 'pluginOnly'],
                  }),
                ],
              },
            }
          : new Response(null, { status: 404 }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Audit trail' }),
    ).toBeVisible();
    expect(
      calls.find((call) => call.path === 'erp/permissions/moduleAccess')?.query,
    ).toEqual({ resourceType: 'settings', resourceId: 'erp.audit' });
    await user.click(
      await screen.findByRole('checkbox', { name: 'Auditor: Export' }),
    );
    await user.click(screen.getByRole('button', { name: SAVE }));
    await waitFor(() =>
      expect(calls.find((call) => call.method === 'PUT')?.json).toEqual({
        resource: { type: 'settings', id: 'erp.audit' },
        changes: [
          {
            role: 'auditor',
            expectedRevision: 'auditor-r1',
            access: {
              actions: ['read', 'export', 'pluginOnly'],
              listed: ['read', 'export'],
            },
          },
        ],
      }),
    );
  });

  it('picks another module from the searchable list and goes back to the roles', async () => {
    const user = userEvent.setup();
    await renderView('/roles?tab=byModule', (call) =>
      call.path === 'erp/permissions/moduleAccess'
        ? { data: { module: { type: 'sales1' }, roles: [] } }
        : new Response(null, { status: 404 }),
    );
    // Opens on the catalog's first module.
    expect(
      await screen.findByRole('heading', { name: 'Quotation' }),
    ).toBeVisible();
    expect(
      await screen.findByText('No role has access to this module yet.'),
    ).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: 'Choose another module: Quotation' }),
    );
    await user.type(
      await screen.findByPlaceholderText('Search modules'),
      'payslip',
    );
    await user.click(await screen.findByRole('option', { name: /Payslip/u }));
    await waitFor(() => expect(search()).toContain('module=doc%3Apeople3'));
    await user.click(screen.getByRole('button', { name: 'Roles' }));
    expect(search()).not.toContain('tab=');
  });
});

describe('Theo module on a phone', () => {
  it('shows a card per role with labelled switches that change the draft at once', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('matchMedia', (query: string) => ({
      // A phone: the narrow query holds, the two-pane one does not.
      matches: /max-width/u.test(query),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    try {
      await renderView('/roles?tab=byModule&module=doc%3Asales1', (call) =>
        call.path === 'erp/permissions/moduleAccess'
          ? { data: { module: { type: 'sales1' }, roles: QUOTATION_ROLES } }
          : new Response(null, { status: 404 }),
      );
      expect(await screen.findByText('Full system access')).toBeVisible();
      expect(screen.queryByRole('table')).toBeNull();
      // The switches are there at once on a phone too.
      expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
      const switches = await screen.findAllByRole('switch', {
        name: /^Clerk: /u,
      });
      // Every action is a switch of its own, labelled, inside a row of its own; one more is turned on.
      expect(switches.length).toBeGreaterThan(1);
      expect(switches[0].closest('label')).not.toBeNull();
      const off = switches.find(
        (item) =>
          item.getAttribute('aria-checked') === 'false' &&
          !item.hasAttribute('data-disabled'),
      );
      expect(off).toBeDefined();
      await user.click(off!);
      await waitFor(() => expect(off).toHaveAttribute('aria-checked', 'true'));
      expect(await screen.findByText('1 role changed')).toBeVisible();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
