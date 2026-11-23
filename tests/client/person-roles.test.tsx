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
import {
  effectiveMatrix,
  effectiveSources,
} from '../../client/pages/settings/user-admin/effective-access.js';
import enUS from '../../client/locales/en-US.js';

/**
 * Hồ sơ › Quyền, "Vai trò đang có" (roles-page-ui.md, mục 4, "Người dùng theo khuôn"): one table of the roles with
 * how each is held, direct roles changed in place, "Add role" with units, every change saved at once with Undo.
 */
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
              { key: 'finance', unitScoped: false, unrestricted: false },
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
          return {
            data: {
              units: [{ id: 'u1', title: 'Unit 1' }],
              headOf: [],
              deputyOf: [],
            },
          };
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

const table = () => screen.findByRole('region', { name: 'Current roles' });

it('shows a direct role with its units and a role held through a unit with a link to change it there', async () => {
  await render();
  const roles = await table();
  expect(
    within(roles).getByRole('button', { name: 'Change the units of Sales' }),
  ).toHaveTextContent('Direct, at Unit 1');
  expect(
    within(roles).getByRole('link', { name: 'Through Unit 2' }),
  ).toHaveAttribute('href', '/settings/permissions?role=staff&sub=assignees');
  expect(
    within(roles).getByRole('button', { name: 'Remove Sales' }),
  ).toBeInTheDocument();
  expect(
    within(roles).queryByRole('button', { name: 'Remove Staff' }),
  ).not.toBeInTheDocument();
});

it('gives the roles picked in "Add role" at the chosen units and takes them back from Undo', async () => {
  const user = userEvent.setup();
  const onSaved = vi.fn();
  const calls = await render({ onSaved });
  await user.click(await screen.findByRole('button', { name: 'Add role' }));
  const dialog = await screen.findByRole('dialog', { name: 'Add roles: Lan' });
  // A role the person holds directly, or one that skips every check, is not offered.
  expect(
    within(dialog).queryByRole('checkbox', { name: 'Sales' }),
  ).not.toBeInTheDocument();
  expect(
    within(dialog).queryByRole('checkbox', { name: 'Root' }),
  ).not.toBeInTheDocument();
  await user.click(within(dialog).getByRole('checkbox', { name: 'Finance' }));
  await user.click(within(dialog).getByRole('checkbox', { name: 'Staff' }));
  // The person's own unit is offered first.
  await user.click(
    await within(dialog).findByRole('button', { name: 'Add Unit 1' }),
  );
  await user.click(within(dialog).getByRole('button', { name: 'Add 2 roles' }));
  await waitFor(() =>
    expect(
      calls.filter(
        (call) =>
          call.method === 'PUT' &&
          /^erp\/permissions\/roles\/(finance|staff)\/users\/lan$/u.test(
            call.path,
          ),
      ),
    ).toHaveLength(2),
  );
  // Units narrow only the role with a Same unit row.
  expect(
    calls.find((call) => call.path === 'erp/permissions/roles/staff/users/lan'),
  ).toMatchObject({ method: 'PUT', json: { units: ['u1'] } });
  expect(
    calls.find(
      (call) => call.path === 'erp/permissions/roles/finance/users/lan',
    ),
  ).toMatchObject({ method: 'PUT', json: { units: [] } });
  expect(onSaved).toHaveBeenCalled();
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  await user.click(await screen.findByRole('button', { name: 'Undo' }));
  await waitFor(() =>
    expect(
      calls
        .filter((call) => call.method === 'DELETE')
        .map((call) => call.path)
        .sort(),
    ).toEqual([
      'erp/permissions/roles/finance/users/lan',
      'erp/permissions/roles/staff/users/lan',
    ]),
  );
});

it('takes a direct role away and gives it back at the same units from Undo', async () => {
  const user = userEvent.setup();
  const calls = await render();
  const roles = await table();
  await user.click(within(roles).getByRole('button', { name: 'Remove Sales' }));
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
  const roles = await table();
  // "Tại …" of the assignment shows even without Roles view, and units cannot be changed without the unit list.
  expect(
    await within(roles).findByText('Direct, at Unit 1'),
  ).toBeInTheDocument();
  expect(
    within(roles).queryByRole('button', { name: 'Change the units of Sales' }),
  ).not.toBeInTheDocument();
  await user.click(within(roles).getByRole('button', { name: 'Remove Sales' }));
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
  const roles = await table();
  await user.click(
    within(roles).getByRole('button', { name: 'Change the units of Sales' }),
  );
  const dialog = await screen.findByRole('dialog');
  expect(
    await within(dialog).findByText(
      'This role has no Same unit row yet, so units have no effect.',
    ),
  ).toBeInTheDocument();
});

it('adds up effective access into one matrix and names the roles each module comes from', () => {
  const person = {
    documents: [
      {
        type: 'loan',
        actions: [
          { name: 'view', scope: 'erp.personal' as const, roles: ['staff'] },
          { name: 'update', scope: 'erp.unit' as const, roles: ['sales'] },
        ],
        groups: [{ key: 'price', level: 'edit' as const, roles: ['sales'] }],
      },
    ],
    admin: [
      {
        resource: { type: 'settings', id: 'org.units' },
        actions: [{ name: 'read', roles: ['staff'] }],
      },
    ],
  };
  expect(effectiveMatrix(person)).toEqual({
    documents: {
      loan: {
        actions: ['view', 'update'],
        scope: 'erp.unit',
        groups: { price: 'edit' },
      },
    },
    admin: [
      { resource: { type: 'settings', id: 'org.units' }, actions: ['read'] },
    ],
  });
  const sourceOf = effectiveSources(person);
  expect(sourceOf('doc:loan')).toEqual(['staff', 'sales']);
  expect(sourceOf('loan')).toEqual(['staff', 'sales']);
  expect(sourceOf('admin:settings:org.units')).toEqual(['staff']);
  expect(sourceOf('doc:other')).toEqual([]);
});
