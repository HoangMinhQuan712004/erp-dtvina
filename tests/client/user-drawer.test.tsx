import { renderSettingsClient as renderWithApp } from '../helpers/settings-client.js';
import { answerApi } from '@nocobase/app-testing/client';
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Routes, Route, useLocation } from 'react-router';
import { expect, it, vi } from 'vitest';
import UsersPage from '../../client/pages/settings/users.js';
import UserForm from '../../client/pages/settings/user-form.js';
import enUS from '../../client/locales/en-US.js';
import zhCN from '../../client/locales/zh-CN.js';
import { addFilter, chipTexts } from './filter-chips.js';

const namespace = '@nocobase/user-drawer-test';
const namespaces = {
  [namespace]: {
    'en-US': async () => ({ default: enUS }),
    'zh-CN': async () => ({ default: zhCN }),
  },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );
const original = {
  id: 'alice',
  name: 'Alice',
  username: 'alice',
  email: 'alice@example.test',
  disabledAt: null,
  roleScopes: {},
};
const search = '?q=Ali&status=enabled&page=2&pageSize=20&order=desc';
function Location() {
  const location = useLocation();
  return (
    <output data-testid='location'>
      {location.pathname}
      {location.search}
    </output>
  );
}
function Pages({ base }: { readonly base: string }) {
  return (
    <>
      <Routes>
        <Route path={base} element={<UsersPage />}>
          <Route path='create' element={<UserForm />} />
          <Route path=':userId/edit' element={<UserForm />} />
        </Route>
        <Route path='*' element={<h1>Fallback home</h1>} />
      </Routes>
      <Location />
    </>
  );
}
async function renderUsers(
  base: string,
  child = '',
  unrestricted = true,
  withRole = false,
  actions: string[] = [],
  initialRoles: Record<string, string[]> = {},
  requiredRole = false,
  defaultRole = false,
) {
  let current = { ...original, roleScopes: initialRoles };
  let roleFailure = false;
  const calls = vi.fn(
    ({
      path,
      method,
      json,
    }: {
      path: string;
      method: string;
      json?: {
        name?: string;
        username?: string;
        email?: string;
        roleScopes?: Record<string, string[]>;
      };
    }) => {
      if (path === 'authorization/permissions')
        return {
          data: {
            unrestricted,
            permissions: actions.length
              ? [{ resource: { type: 'user', id: 'alice' }, actions }]
              : [],
          },
        };
      if (path === 'users/options')
        return {
          data: {
            roleScopes: withRole
              ? [
                  {
                    key: 'app',
                    label: 'Application',
                    selection: 'multiple',
                    requiredOnCreate: requiredRole,
                    ...(defaultRole ? { defaultValue: ['member'] } : {}),
                    options: [
                      { value: 'member', label: 'Member' },
                      { value: 'sales', label: 'Sales team' },
                      { value: 'finance', label: 'Finance team' },
                      {
                        value: 'root',
                        label: 'System administrator',
                        assignable: false,
                        removable: false,
                      },
                    ],
                  },
                ]
              : [],
          },
        };
      // Writes go through the application's account routes (erp/users), reads through the plugin's.
      if (path === 'users/alice' || path === 'erp/users/alice') {
        if (method === 'PATCH') {
          if (roleFailure)
            return Response.json(
              {
                error: {
                  code: 'INTERNAL_SERVER_ERROR',
                  message: 'Unavailable',
                },
              },
              { status: 500 },
            );
          current = {
            ...current,
            ...json,
            roleScopes: { ...current.roleScopes, ...json?.roleScopes },
          };
        }
        return { data: current };
      }
      return { data: [current], meta: { total: 41 } };
    },
  );
  const view = await renderWithApp(<Pages base={base} />, {
    route: `${base}${child}${search}`,
    namespace,
    namespaces,
    services,
    fetch: answerApi(calls),
  });
  return {
    ...view,
    calls,
    failRole: () => {
      roleFailure = true;
    },
  };
}

it.each(['/users', '/settings/users'])(
  'links the name to the profile, edits from the row menu and cancels to the same list at %s',
  async (base) => {
    const user = userEvent.setup();
    await renderUsers(base);
    // One profile per person (redo 2026-11-21, F5): the name opens it; editing is the row menu's dialog.
    const profile = await screen.findByRole('link', {
      name: 'Alice',
      exact: true,
    });
    expect(profile).toHaveAttribute('href', `${base}/alice${search}`);
    // Account actions sit in the row's "⋮" menu, not as buttons on the row (T1.5).
    expect(
      screen.queryByRole('button', { name: 'Disable', exact: true }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Edit Alice' }),
    ).not.toBeInTheDocument();
    const menu = await screen.findByRole('button', {
      name: 'Actions for Alice',
      expanded: false,
    });
    await user.click(menu);
    expect(
      (await screen.findAllByRole('menuitem')).map((item) => item.textContent),
    ).toEqual([
      enUS.userAdmin.actions.edit,
      enUS.userAdmin.actions.resetPassword,
      enUS.settings.revokeSessions,
      enUS.userAdmin.actions.disable,
      enUS.userAdmin.actions.delete,
    ]);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(menu).toHaveFocus());
    await user.click(menu);
    await user.click(
      await screen.findByRole('menuitem', {
        name: enUS.userAdmin.actions.edit,
      }),
    );
    const panel = await screen.findByRole('dialog', { name: 'Edit user' });
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(panel).toHaveAttribute('data-presentation', 'dialog');
    const name = await within(panel).findByRole('textbox', { name: 'Name *' });
    await waitFor(() => expect(name).toHaveFocus());
    await user.click(
      within(panel).getByRole('button', { name: 'Cancel', exact: true }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(screen.getByTestId('location')).toHaveTextContent(
      `${base}${search}`,
    );
    expect(screen.queryByText('Fallback home')).not.toBeInTheDocument();
  },
);

it.each(['/users', '/settings/users'])(
  'validates and saves profile fields from the sole fixed-footer Save at %s',
  async (base) => {
    const user = userEvent.setup();
    const view = await renderUsers(base, '/alice/edit');
    const name = await screen.findByRole('textbox', { name: 'Name *' });
    await waitFor(() => expect(name).toHaveValue('Alice'));
    const save = screen.getByRole('button', { name: 'Save', exact: true });
    expect(
      save.closest('[data-slot="route-overlay-footer"]'),
    ).toBeInTheDocument();
    await user.clear(name);
    await user.click(save);
    expect(await screen.findByText(enUS.settings.required)).toBeVisible();
    expect(
      view.calls.mock.calls.filter(([call]) => call.method === 'PATCH'),
    ).toHaveLength(0);
    await user.type(name, 'Alice updated');
    const form = name.closest('form')!;
    expect(save).toHaveProperty('form', form);
    fireEvent.submit(form);
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(view.toasts()).toHaveLength(1);
    expect(view.calls).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'erp/users/alice',
        method: 'PATCH',
        json: {
          name: 'Alice updated',
          username: 'alice',
          email: 'alice@example.test',
        },
      }),
    );
    // Refreshing remounts cells; permission loading can replace the name span with a link.
    await waitFor(() => {
      const table = screen.getByRole('table');
      expect(table).toHaveAttribute('aria-busy', 'false');
      const row = within(table).getByRole('row', {
        name: /alice@example\.test/u,
      });
      const updated = within(row).getByRole('link', {
        name: 'Alice updated',
        exact: true,
      });
      expect(updated).toBeVisible();
      expect(updated).toHaveAttribute('href', `${base}/alice${search}`);
    });
    expect(screen.getByTestId('location')).toHaveTextContent(
      `${base}${search}`,
    );
  },
);

// The profile now lives at `/users/:userId` (redo 2026-11-21); the editor is the dialog at `:userId/edit`. Roles of an
// existing account are changed in the profile's Roles tab (acceptance review 2026-11-21), so the dialog has no role
// picker and never sends roleScopes: protected and unknown assignments are left exactly as they are.
it('edits the account fields only and leaves every role assignment untouched', async () => {
  const user = userEvent.setup();
  const view = await renderUsers('/users', '/alice/edit', true, true, [], {
    app: ['root', 'sales', 'legacy-role'],
    external: ['retained'],
  });
  const name = await screen.findByRole('textbox', { name: 'Name *' });
  await waitFor(() => expect(name).toHaveValue('Alice'));
  expect(screen.getByTestId('location')).toHaveTextContent(
    `/users/alice/edit${search}`,
  );
  expect(
    screen.queryByRole('combobox', { name: 'Application', exact: true }),
  ).not.toBeInTheDocument();
  expect(
    screen.getAllByRole('button', { name: 'Save', exact: true }),
  ).toHaveLength(1);
  await user.type(name, ' updated');
  await user.click(screen.getByRole('button', { name: 'Save', exact: true }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(view.calls).toHaveBeenCalledWith(
    expect.objectContaining({
      path: 'erp/users/alice',
      method: 'PATCH',
      json: {
        name: 'Alice updated',
        username: 'alice',
        email: 'alice@example.test',
      },
    }),
  );
  expect(
    view.calls.mock.calls.filter(([call]) =>
      ['PATCH', 'PUT'].includes(call.method),
    ),
  ).toHaveLength(1);
});

it('retains the draft on a failed save and keeps one discard guard', async () => {
  const user = userEvent.setup();
  const view = await renderUsers('/users', '/alice/edit', true, true);
  view.failRole();
  const name = await screen.findByRole('textbox', { name: 'Name *' });
  await waitFor(() => expect(name).toHaveValue('Alice'));
  await user.type(name, ' draft');
  await user.click(screen.getByRole('button', { name: 'Save', exact: true }));
  expect(await screen.findByText(enUS.settings.failed)).toBeVisible();
  expect(name).toHaveValue('Alice draft');
  expect(view.toasts()).toHaveLength(0);
  await user.click(screen.getByRole('button', { name: 'Close', exact: true }));
  const confirm = await screen.findByRole('alertdialog');
  await user.click(
    within(confirm).getByRole('button', { name: 'Cancel', exact: true }),
  );
  expect(name).toHaveValue('Alice draft');
  await user.click(screen.getByRole('button', { name: 'Close', exact: true }));
  await user.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', {
      name: 'Confirm',
      exact: true,
    }),
  );
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
});

it('links readers to the profile and hides account actions for read-only users', async () => {
  await renderUsers('/users', '', false, true, ['read']);
  // Reading is enough for the profile (F5); every account action stays hidden.
  expect(
    await screen.findByRole('link', { name: 'Alice', exact: true }),
  ).toHaveAttribute('href', `/users/alice${search}`);
  expect(
    screen.queryByRole('button', { name: 'Actions for Alice' }),
  ).not.toBeInTheDocument();
  for (const name of ['Disable', 'Enable', 'Revoke sessions'])
    expect(
      screen.queryByRole('button', { name, exact: true }),
    ).not.toBeInTheDocument();
});

it('keeps the editor read-only without management permission', async () => {
  await renderUsers('/users', '/alice/edit', false, true);
  expect(await screen.findByRole('textbox', { name: 'Name *' })).toBeDisabled();
  expect(
    screen.queryByRole('combobox', { name: 'Application', exact: true }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Save', exact: true }),
  ).not.toBeInTheDocument();
});

it('gives role-only managers no account editor: their roles live in the profile', async () => {
  const view = await renderUsers('/users', '/alice/edit', false, true, [
    'read',
    'assign-role',
  ]);
  expect(await screen.findByRole('textbox', { name: 'Name *' })).toBeDisabled();
  expect(
    screen.queryByRole('combobox', { name: 'Application', exact: true }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Save', exact: true }),
  ).not.toBeInTheDocument();
  expect(
    view.calls.mock.calls.filter(([call]) => call.method === 'PATCH'),
  ).toHaveLength(0);
});

it('blocks closing and duplicate submission until the unified save completes', async () => {
  const user = userEvent.setup();
  let current = { ...original };
  let complete!: (value: unknown) => void;
  const pending = new Promise((resolve) => {
    complete = resolve;
  });
  const calls = vi.fn(({ path, method }: { path: string; method: string }) => {
    if (path === 'authorization/permissions')
      return { data: { unrestricted: true, permissions: [] } };
    if (path === 'users/options') return { data: { roleScopes: [] } };
    if (path === 'erp/users/alice' && method === 'PATCH') return pending;
    if (path === 'users/alice') return { data: current };
    return { data: [current], meta: { total: 41 } };
  });
  const view = await renderWithApp(<Pages base='/users' />, {
    route: `/users/alice/edit${search}`,
    namespace,
    namespaces,
    services,
    fetch: answerApi(calls),
  });
  const name = await screen.findByRole('textbox', { name: 'Name *' });
  await waitFor(() => expect(name).toHaveValue('Alice'));
  await user.type(name, ' changed');
  await user.click(screen.getByRole('button', { name: 'Save', exact: true }));
  await waitFor(() => expect(name).toBeDisabled());
  expect(
    await screen.findByRole('button', { name: enUS.settings.saving }),
  ).toBeDisabled();
  expect(
    screen.getByRole('button', { name: 'Cancel', exact: true }),
  ).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Close', exact: true }));
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  expect(view.toasts()).toHaveLength(0);
  current = { ...original, name: 'Alice changed' };
  complete({ data: current });
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(
    calls.mock.calls.filter(([call]) => call.method === 'PATCH'),
  ).toHaveLength(1);
});

it('focuses and describes the required role dropdown when creating without a role', async () => {
  const user = userEvent.setup();
  const view = await renderUsers('/users', '/create', true, true, [], {}, true);
  await user.type(
    await screen.findByRole('textbox', { name: 'Name *' }),
    'New user',
  );
  await user.type(
    screen.getByRole('textbox', { name: 'Email *' }),
    'new@example.test',
  );
  await user.type(
    screen.getByLabelText(`${enUS.settings.password} *`),
    'long-enough-password',
  );
  await user.click(screen.getByRole('button', { name: 'Create', exact: true }));
  const roles = screen.getByRole('combobox', {
    name: 'Application',
    exact: true,
  });
  await waitFor(() => expect(roles).toHaveFocus());
  expect(roles).toHaveAttribute('aria-invalid', 'true');
  expect(roles).toHaveAccessibleDescription(enUS.settings.required);
  expect(
    view.calls.mock.calls.filter(([call]) => call.method === 'POST'),
  ).toHaveLength(0);
});

it('uses Member only as a creation default and respects explicitly cleared selection', async () => {
  const user = userEvent.setup();
  const view = await renderUsers(
    '/users',
    '/create',
    true,
    true,
    [],
    {},
    false,
    true,
  );
  const roles = await screen.findByRole('combobox', {
    name: 'Application',
    exact: true,
  });
  expect(roles).toHaveTextContent('Member');
  await user.click(roles);
  await user.click(
    await screen.findByRole('option', { name: 'Member', exact: true }),
  );
  await user.keyboard('{Escape}');
  expect(roles).not.toHaveTextContent('Member');
  expect(screen.getByText(enUS.settings.noRoleAccess)).toBeVisible();
  await user.type(screen.getByRole('textbox', { name: 'Name *' }), 'Roleless');
  await user.type(
    screen.getByRole('textbox', { name: 'Email *' }),
    'roleless@example.test',
  );
  await user.type(
    screen.getByLabelText(`${enUS.settings.password} *`),
    'Roleless-test-123!',
  );
  await user.click(screen.getByRole('button', { name: 'Create', exact: true }));
  await waitFor(() =>
    expect(view.calls).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        path: 'erp/users',
        json: expect.objectContaining({ roleScopes: { app: [] } }),
      }),
    ),
  );
});

it('has no figure tiles and narrows the users list by conditions, one chip each', async () => {
  const user = userEvent.setup();
  const view = await renderUsers('/settings/users');
  await screen.findByRole('link', { name: 'Alice', exact: true });
  // A working list: no figures and no summary request (docs/design/table.md, "Số liệu trên trang danh sách").
  expect(document.querySelector('[data-slot="stat-tile"]')).toBeNull();
  const paths = () =>
    view.calls.mock.calls.map(([call]) => call.path as string);
  expect(paths()).not.toContain('erp/users/summary');
  const lastList = () =>
    view.calls.mock.calls
      .map(([call]) => call as { path: string; query?: Record<string, string> })
      .filter((call) => call.path === 'erp/users')
      .at(-1)?.query ?? {};
  // Without a status condition the list keeps to active accounts.
  await waitFor(() => expect(lastList().status).toBe('enabled'));

  // The old presets are fields now (owner, 2026-11-22): "No unit" is a value of "Unit".
  const words = enUS.userAdmin.filters;
  const unit = await addFilter(words.unit, user);
  await user.click(within(unit).getByRole('option', { name: words.noUnit }));
  await waitFor(() => expect(lastList().unit).toBe('none'));
  expect(
    decodeURIComponent(screen.getByTestId('location').textContent ?? ''),
  ).toContain('"field":"unit"');
  await user.click(within(unit).getByRole('button', { name: 'Done' }));
  // Both statuses: every account; one: that one.
  const status = await addFilter(words.status, user);
  await user.click(within(status).getByRole('option', { name: words.enabled }));
  await user.click(
    within(status).getByRole('option', { name: words.disabled }),
  );
  await waitFor(() => expect(lastList().status).toBeUndefined());
  expect(lastList().unit).toBe('none');
  await user.click(within(status).getByRole('option', { name: words.enabled }));
  await waitFor(() => expect(lastList().status).toBe('disabled'));
  await user.keyboard('{Escape}');
  expect(chipTexts()).toEqual([
    `${words.unit} ${words.noUnit}`,
    `${words.status} ${words.disabled}`,
  ]);
  await user.click(
    screen.getByRole('button', {
      name: `Remove filter: ${words.unit}: ${words.noUnit}`,
    }),
  );
  await waitFor(() => expect(lastList().unit).toBeUndefined());
});

it('filters the users list by one role from the Filter menu, kept on the URL as roleScope and role', async () => {
  const user = userEvent.setup();
  const view = await renderUsers('/settings/users', '', true, true);
  await screen.findByRole('link', { name: 'Alice', exact: true });
  const lastList = () =>
    view.calls.mock.calls
      .map(([call]) => call as { path: string; query?: Record<string, string> })
      .filter((call) => call.path === 'erp/users')
      .at(-1)?.query ?? {};
  // The toolbar has no role picker of its own (docs/design/table.md, "Lọc nâng cao", 2026-11-22).
  const toolbar = document.querySelector<HTMLElement>(
    '[data-slot="data-table-toolbar"]',
  )!;
  expect(within(toolbar).queryAllByRole('combobox')).toHaveLength(0);

  const editor = await addFilter('Role', user);
  await user.click(within(editor).getByRole('option', { name: 'Sales team' }));
  await waitFor(() =>
    expect(lastList()).toMatchObject({ roleScope: 'app', role: 'sales' }),
  );
  expect(screen.getByTestId('location')).toHaveTextContent('roleScope=app');
  // One role at a time, as the endpoint takes one.
  await user.click(
    within(editor).getByRole('option', { name: 'Finance team' }),
  );
  await waitFor(() =>
    expect(lastList()).toMatchObject({ roleScope: 'app', role: 'finance' }),
  );
  await user.keyboard('{Escape}');
  expect(chipTexts()).toEqual(['Role Finance team']);
  // One condition: its × clears it, and no "Clear filters" follows the chip.
  expect(
    screen.queryByRole('button', { name: 'Clear filters' }),
  ).not.toBeInTheDocument();
  await user.click(
    screen.getByRole('button', { name: 'Remove filter: Role: Finance team' }),
  );
  await waitFor(() => expect(lastList().role).toBeUndefined());
});
