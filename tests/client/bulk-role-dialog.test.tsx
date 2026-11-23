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
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';

import { BulkRoleDialog } from '../../client/pages/settings/user-admin/bulk.js';
import type { BulkPerson } from '../../client/pages/settings/user-admin/hooks.js';
import enUS from '../../client/locales/en-US.js';

/** Người dùng › chọn nhiều › Gỡ vai trò (access-redesign.md): Undo gives each person the role back at their own units. */
const namespace = '@nocobase/bulk-role-dialog-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

/** Closes the dialog when it says so, as the Users list does, so the Undo toast is reachable. */
function Harness({
  people,
  mode,
}: {
  readonly people: readonly BulkPerson[];
  readonly mode: 'add' | 'remove';
}) {
  const [open, setOpen] = useState(true);
  return (
    <BulkRoleDialog
      mode={mode}
      people={open ? people : undefined}
      onClose={() => setOpen(false)}
    />
  );
}

async function render(
  refuse?: string,
  mode: 'add' | 'remove' = 'remove',
  alreadyHeld: readonly string[] = [],
) {
  const calls: ApiCall[] = [];
  await renderWithApp(
    <Harness
      mode={mode}
      people={[
        { id: 'lan', name: 'Lan' },
        { id: 'minh', name: 'Minh' },
        { id: 'hoa', name: 'Hoa' },
        ...(mode === 'add' ? [{ id: 'tuan', name: 'Tuấn' }] : []),
      ]}
    />,
    {
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        calls.push(call);
        if (refuse && call.method === 'POST')
          return Response.json(
            { error: { code: 403, reason: refuse, message: refuse } },
            { status: 403 },
          );
        if (call.path === 'authorization/permissions')
          return { data: { unrestricted: true, permissions: [] } };
        if (call.path === 'users/options')
          return {
            data: {
              roleScopes: [
                {
                  key: 'app',
                  label: 'Roles',
                  selection: 'multiple',
                  requiredOnCreate: false,
                  options: [{ value: 'sales', label: 'Sales' }],
                },
              ],
            },
          };
        if (call.path === 'erp/permissions/roles')
          return { data: [{ key: 'sales', unitScoped: true }] };
        if (call.path === 'erp/permissions/roles/sales/assignments')
          // Lan holds it at Unit A, Minh at every unit, Hoa not at all.
          return {
            data: {
              users: [
                { id: 'lan', units: [{ id: 'ua', title: 'Unit A' }] },
                { id: 'minh', units: [] },
              ],
              units: [],
              heads: false,
              deputies: false,
            },
          };
        if (call.path === 'erp/permissions/units') return { data: [] };
        if (call.method === 'POST' && (call.json as { add?: unknown }).add)
          return { data: { alreadyHeld } };
        return { data: {} };
      }),
    },
  );
  return calls;
}

it('gives a removed role back at the units each person held it at, not at every unit', async () => {
  const user = userEvent.setup();
  const calls = await render();
  await user.click(await screen.findByRole('combobox', { name: 'Role' }));
  await user.click(await screen.findByRole('option', { name: 'Sales' }));
  await user.click(
    screen.getByRole('button', { name: 'Remove from 3 people' }),
  );
  const posts = () =>
    calls.filter(
      (call) =>
        call.method === 'POST' &&
        call.path === 'erp/permissions/roles/sales/users',
    );
  await waitFor(() => expect(posts()).toHaveLength(1));
  // Only the people holding the role are removed.
  expect(posts()[0]).toMatchObject({ json: { remove: ['lan', 'minh'] } });
  await user.click(await screen.findByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(posts()).toHaveLength(2));
  expect(posts()[1]).toMatchObject({
    json: {
      add: [
        { userId: 'lan', units: ['ua'] },
        { userId: 'minh', units: [] },
      ],
    },
  });
});

it('explains a refusal to take a role from a system administrator', async () => {
  const user = userEvent.setup();
  await render('PROTECTED_ACCOUNT');
  await user.click(await screen.findByRole('combobox', { name: 'Role' }));
  await user.click(await screen.findByRole('option', { name: 'Sales' }));
  await user.click(
    screen.getByRole('button', { name: 'Remove from 3 people' }),
  );
  expect(
    await screen.findByText(
      'Only a system administrator can change a system administrator account.',
    ),
  ).toBeInTheDocument();
});

it('takes back on Undo only the people an add gave the role to, not one given it meanwhile', async () => {
  const user = userEvent.setup();
  // Hoa and Tuấn lacked the role when the dialog read it; Hoa was given it from another tab before the save.
  const calls = await render(undefined, 'add', ['hoa']);
  await user.click(await screen.findByRole('combobox', { name: 'Role' }));
  await user.click(await screen.findByRole('option', { name: 'Sales' }));
  await user.click(screen.getByRole('button', { name: 'Assign to 4 people' }));
  const posts = () =>
    calls.filter(
      (call) =>
        call.method === 'POST' &&
        call.path === 'erp/permissions/roles/sales/users',
    );
  await waitFor(() => expect(posts()).toHaveLength(1));
  expect(posts()[0]).toMatchObject({
    json: {
      add: [
        { userId: 'hoa', units: [] },
        { userId: 'tuan', units: [] },
      ],
    },
  });
  await user.click(await screen.findByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(posts()).toHaveLength(2));
  expect(posts()[1]).toMatchObject({ json: { remove: ['tuan'] } });
});
