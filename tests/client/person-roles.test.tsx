import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import {
  PersonRoles,
  type HeldRole,
} from '../../client/pages/settings/user-admin/person-roles.js';
import type { ErpUser } from '../../client/pages/settings/user-admin/model.js';
import enUS from '../../client/locales/en-US.js';

/** Hồ sơ › Quyền, "Vai trò đang có" (access-redesign.md): direct roles with their units, saved at once with Undo. */
const namespace = '@nocobase/person-roles-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

const LAN = {
  id: 'lan',
  name: 'Lan',
  username: 'lan',
  email: 'lan@example.test',
  disabledAt: null,
  roleScopes: { app: ['sales'] },
} as unknown as ErpUser;
const UNIT_1 = { id: 'u1', title: 'Unit 1', active: true };
const HELD: HeldRole[] = [
  {
    key: 'sales',
    title: 'Sales',
    via: [{ kind: 'direct', units: [UNIT_1] }],
    unitLimit: [UNIT_1],
  },
  {
    key: 'staff',
    title: 'Staff',
    via: [{ kind: 'unit', unitId: 'u2', unitTitle: 'Unit 2' }],
    unitLimit: null,
  },
];

/** `grants` as `type:id:action`; without them the viewer is unrestricted. */
async function render({
  onSaved = vi.fn(),
  held = HELD as readonly HeldRole[] | undefined,
  grants,
}: {
  onSaved?: () => void;
  held?: readonly HeldRole[];
  grants?: readonly string[];
} = {}) {
  const calls: ApiCall[] = [];
  // Sales is held directly at Unit 1 on the server until it is removed.
  let salesUnits: (typeof UNIT_1)[] | null = [UNIT_1];
  await renderWithApp(
    <PersonRoles user={LAN} held={held} onSaved={onSaved} />,
    {
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        calls.push(call);
        if (call.path === 'authorization/permissions')
          return grants
            ? {
                data: {
                  unrestricted: false,
                  permissions: grants.map((grant) => {
                    const [type, id, action] = grant.split(':');
                    return { resource: { type, id }, actions: [action] };
                  }),
                },
              }
            : { data: { unrestricted: true, permissions: [] } };
        if (call.path === 'erp/permissions/roles')
          return {
            data: [
              { key: 'sales', unitScoped: false, unrestricted: false },
              { key: 'staff', unitScoped: true, unrestricted: false },
            ],
          };
        if (call.path === 'erp/permissions/roles/sales/users/lan') {
          if (call.method === 'DELETE') salesUnits = null;
          if (call.method === 'PUT')
            salesUnits = (call.json as { units: string[] }).units.map((id) => ({
              id,
              title: `Unit ${id.slice(1)}`,
              active: true,
            }));
          return {
            data: {
              role: 'sales',
              userId: 'lan',
              assigned: salesUnits !== null,
              units: salesUnits ?? [],
            },
          };
        }
        if (call.path === 'users/options')
          return {
            data: {
              roleScopes: [
                {
                  key: 'app',
                  label: 'Roles',
                  selection: 'multiple',
                  requiredOnCreate: false,
                  options: [
                    { value: 'sales', label: 'Sales' },
                    { value: 'staff', label: 'Staff' },
                    { value: 'finance', label: 'Finance' },
                    {
                      value: 'root',
                      label: 'Root',
                      assignable: false,
                      removable: false,
                    },
                  ],
                },
              ],
            },
          };
        if (call.path === 'erp/permissions/units')
          return { data: [{ id: 'u1', title: 'Unit 1', path: 'Unit 1' }] };
        if (call.path === 'org/users/lan')
          return { data: { units: [], headOf: [], deputyOf: [] } };
        if (call.path.startsWith('erp/permissions/roles/'))
          return {
            data: { role: 'x', userId: 'lan', assigned: true, units: [] },
          };
        return { data: [] };
      }),
    },
  );
  return calls;
}

it('shows a direct role with its units and a role held through a unit with a link to change it there', async () => {
  await render();
  const list = await screen.findByRole('list', { name: 'Current roles' });
  expect(within(list).getByText('At Unit 1')).toBeInTheDocument();
  expect(
    within(list).getByRole('link', { name: 'Through unit Unit 2' }),
  ).toHaveAttribute('href', '/settings/permissions?role=staff&sub=assignees');
  expect(
    within(list).queryByRole('button', { name: 'Remove Staff' }),
  ).not.toBeInTheDocument();
});

it('gives a role at once through the role route and takes it back from Undo', async () => {
  const user = userEvent.setup();
  const onSaved = vi.fn();
  const calls = await render({ onSaved });
  await user.click(await screen.findByRole('combobox', { name: 'Add a role' }));
  await user.click(await screen.findByRole('option', { name: 'Finance' }));
  await waitFor(() =>
    expect(
      calls.find(
        (call) =>
          call.method === 'PUT' &&
          call.path === 'erp/permissions/roles/finance/users/lan',
      ),
    ).toMatchObject({ json: { units: [] } }),
  );
  expect(onSaved).toHaveBeenCalled();
  await user.click(await screen.findByRole('button', { name: 'Undo' }));
  await waitFor(() =>
    expect(
      calls.some(
        (call) =>
          call.method === 'DELETE' &&
          call.path === 'erp/permissions/roles/finance/users/lan',
      ),
    ).toBe(true),
  );
  // A role that skips every check is not offered.
  await user.click(screen.getByRole('combobox', { name: 'Add a role' }));
  expect(
    screen.queryByRole('option', { name: 'Root' }),
  ).not.toBeInTheDocument();
});

it('takes a direct role away and gives it back at the same units from Undo', async () => {
  const user = userEvent.setup();
  const calls = await render();
  const list = await screen.findByRole('list', { name: 'Current roles' });
  await user.click(within(list).getByRole('button', { name: 'Remove Sales' }));
  await waitFor(() =>
    expect(
      calls.some(
        (call) =>
          call.method === 'DELETE' &&
          call.path === 'erp/permissions/roles/sales/users/lan',
      ),
    ).toBe(true),
  );
  await user.click(await screen.findByRole('button', { name: 'Undo' }));
  await waitFor(() =>
    expect(
      calls.find(
        (call) =>
          call.method === 'PUT' &&
          call.path === 'erp/permissions/roles/sales/users/lan',
      ),
    ).toMatchObject({ json: { units: ['u1'] } }),
  );
});

it('reads the units at the role route when the effective permissions are not readable, and Undo restores them', async () => {
  const user = userEvent.setup();
  const calls = await render({
    held: undefined,
    grants: ['user:*:read', 'user:*:assign-role'],
  });
  const list = await screen.findByRole('list', { name: 'Current roles' });
  // "Tại …" of the assignment shows even without Roles view.
  expect(await within(list).findByText('At Unit 1')).toBeInTheDocument();
  // Units cannot be changed without the unit list (Roles view).
  expect(
    within(list).queryByRole('button', { name: 'Change the units of Sales' }),
  ).not.toBeInTheDocument();
  await user.click(within(list).getByRole('button', { name: 'Remove Sales' }));
  await waitFor(() =>
    expect(
      calls.some(
        (call) =>
          call.method === 'DELETE' &&
          call.path === 'erp/permissions/roles/sales/users/lan',
      ),
    ).toBe(true),
  );
  // The units were read just before the removal, not taken as "every unit".
  const del = calls.findIndex((call) => call.method === 'DELETE');
  expect(
    calls
      .slice(0, del)
      .some(
        (call) =>
          call.method === 'GET' &&
          call.path === 'erp/permissions/roles/sales/users/lan',
      ),
  ).toBe(true);
  await user.click(await screen.findByRole('button', { name: 'Undo' }));
  await waitFor(() =>
    expect(
      calls.find(
        (call) =>
          call.method === 'PUT' &&
          call.path === 'erp/permissions/roles/sales/users/lan',
      ),
    ).toMatchObject({ json: { units: ['u1'] } }),
  );
});

it("says in the profile's units dialog that units do nothing for a role without a Same unit row", async () => {
  const user = userEvent.setup();
  await render();
  const list = await screen.findByRole('list', { name: 'Current roles' });
  await user.click(
    within(list).getByRole('button', { name: 'Change the units of Sales' }),
  );
  const dialog = await screen.findByRole('dialog');
  expect(
    await within(dialog).findByText(
      'This role has no Same unit row yet, so units have no effect.',
    ),
  ).toBeInTheDocument();
});
