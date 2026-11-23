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
import { addFilter, chipTexts } from './filter-chips.js';
import { Route, Routes } from 'react-router';
import { expect, it } from 'vitest';

import PermissionsPage from '../../client/pages/settings/permissions/index.js';
import enUS from '../../client/locales/en-US.js';

/** System settings → Phân quyền, Vai trò tab (design.md D1–D30): the matrix editor against a recorded API. */
const namespace = '@nocobase/permissions-page-test';
const namespaces = {
  [namespace]: {
    // Document type and group titles are translation keys of the application.
    'en-US': async () => ({
      default: { ...enUS, tests: { orderA: 'Order A', prices: 'Prices' } },
    }),
  },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

const standard = (name: string) => ({ name, standard: true, highRisk: false });
const CATALOG = {
  types: [
    {
      key: 'A',
      title: 'tests.orderA',
      kind: 'document',
      subsystem: 'general',
      actions: ['view', 'create', 'update', 'delete'].map(standard),
      groups: [{ key: 'N1', title: 'tests.prices', highRisk: false }],
      scopes: ['erp.all', 'erp.unit', 'erp.personal'],
    },
  ],
  highRiskActions: [],
};
const SUMMARY = {
  key: 'sales',
  title: 'Sales',
  description: 'Creates orders',
  revision: 'r1',
  assignments: 2,
  recipientCount: 2,
  unrestricted: false,
  editable: true,
  deletable: true,
};
const DETAIL = {
  ...SUMMARY,
  matrix: {
    documents: {
      A: { actions: ['view'], scope: 'erp.personal', groups: {} },
    },
    admin: [],
  },
};

const permissions = (actions: readonly string[]) => ({
  data: {
    unrestricted: false,
    permissions: [
      {
        resource: { type: 'settings', id: 'authorization.permission-sets' },
        actions,
      },
    ],
  },
});

const conflict = () =>
  new Response(
    JSON.stringify({
      error: {
        status: 'ABORTED',
        reason: 'ROLE_CONFLICT',
        domain: 'permissions',
        message: 'conflict',
      },
    }),
    { status: 409, headers: { 'content-type': 'application/json' } },
  );

async function renderPage(
  answer: (call: ApiCall) => unknown = () => ({ data: [] }),
  actions: readonly string[] = ['read', 'update', 'create', 'delete', 'assign'],
  roles: readonly object[] = [SUMMARY],
) {
  const calls: ApiCall[] = [];
  await renderWithApp(
    <Routes>
      <Route path='/settings/permissions' element={<PermissionsPage />} />
    </Routes>,
    {
      route: '/settings/permissions?view=actions',
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        calls.push(call);
        if (call.path === 'authorization/permissions')
          return permissions(actions);
        if (call.path.startsWith('me/tableSettings/')) return { data: null };
        if (call.path === 'erp/permissions/roles' && call.method === 'GET')
          return { data: roles };
        if (call.path === 'erp/permissions/catalog') return { data: CATALOG };
        if (call.path === 'authorization/permissionSets/options')
          return {
            data: {
              sections: [],
              subjectTypes: [],
              recordAccess: [],
              collections: [],
            },
          };
        if (
          call.path === 'erp/permissions/roles/sales' &&
          call.method === 'GET'
        )
          return { data: DETAIL };
        return answer(call);
      }),
    },
  );
  return calls;
}

it('opens the first role, marks a change in words and saves it with the loaded revision', async () => {
  const user = userEvent.setup();
  const calls = await renderPage((call) =>
    call.method === 'PUT' && call.path === 'erp/permissions/roles/sales'
      ? {
          data: {
            ...DETAIL,
            revision: 'r2',
            matrix: {
              ...DETAIL.matrix,
              documents: {
                A: {
                  actions: ['view', 'update'],
                  scope: 'erp.personal',
                  groups: {},
                },
              },
            },
          },
        }
      : { data: [] },
  );
  // The description shows in the role list and in the role's header.
  expect((await screen.findAllByText('Creates orders'))[0]).toBeVisible();
  const edit = await screen.findByRole('checkbox', { name: /^Edit Order A/u });
  expect(edit).not.toBeChecked();
  // Editable once the viewer's permissions are known.
  await waitFor(() => expect(edit).not.toHaveAttribute('aria-disabled'));
  expect(screen.queryByText('Changed, not saved')).not.toBeInTheDocument();
  await user.click(edit);
  expect((await screen.findAllByText('Changed, not saved'))[0]).toBeVisible();
  expect(screen.getByText('1 changes')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(
      calls.find(
        (call) =>
          call.method === 'PUT' && call.path === 'erp/permissions/roles/sales',
      )?.json,
    ).toMatchObject({
      expectedRevision: 'r1',
      matrix: {
        documents: {
          A: { actions: ['view', 'update'], scope: 'erp.personal' },
        },
      },
    }),
  );
  // The saved role replaces the draft: nothing is left to save.
  await waitFor(() =>
    expect(screen.queryByText('1 changes')).not.toBeInTheDocument(),
  );
  expect(
    await screen.findByRole('checkbox', { name: /^Edit Order A/u }),
  ).toBeChecked();
});

it('explains a role someone else saved meanwhile and offers a reload', async () => {
  const user = userEvent.setup();
  await renderPage((call) =>
    call.method === 'PUT' ? conflict() : { data: [] },
  );
  const remove = await screen.findByRole('checkbox', {
    name: /^Delete Order A/u,
  });
  await waitFor(() => expect(remove).not.toHaveAttribute('aria-disabled'));
  await user.click(remove);
  await user.click(screen.getByRole('button', { name: 'Save' }));
  const alert = await screen.findByText('Someone else just saved this role');
  expect(alert).toBeVisible();
  expect(
    within(alert.closest('[role="alert"]') ?? document.body).getByRole(
      'button',
      { name: 'Reload' },
    ),
  ).toBeVisible();
  // The draft stays on screen until the user reloads.
  expect(screen.getAllByText('Changed, not saved')[0]).toBeVisible();
});

it('shows a viewer without the update permission everything read-only', async () => {
  await renderPage(undefined, ['read']);
  expect(await screen.findByText('You can only view roles.')).toBeVisible();
  expect(
    await screen.findByRole('checkbox', { name: /^View Order A/u }),
  ).toHaveAttribute('aria-disabled', 'true');
  expect(
    screen.queryByRole('button', { name: 'New role' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Save' }),
  ).not.toBeInTheDocument();
});

it('has no figure tiles and narrows the roles by conditions', async () => {
  const user = userEvent.setup();
  await renderPage(undefined, undefined, [
    SUMMARY,
    {
      ...SUMMARY,
      key: 'idle',
      title: 'Idle',
      assignments: 0,
      recipientCount: 0,
    },
    { ...SUMMARY, key: 'root', title: 'Root', unrestricted: true },
  ]);
  // The role list beside the detail (shown from 1280px; jsdom renders it at every width).
  const nav = () =>
    [...document.querySelectorAll('aside nav li button')].map(
      (button) => button.textContent,
    );
  await screen.findAllByText('Sales');
  await waitFor(() => expect(nav()).toHaveLength(3));
  // A working page: no figures (docs/design/table.md, "Số liệu trên trang danh sách").
  expect(document.querySelector('[data-slot="stat-tile"]')).toBeNull();
  // "Unassigned" is "People holding it" equal to 0 now (owner dropped presets, 2026-11-22).
  const words = enUS.permissionAdmin.filters;
  const holders = await addFilter(words.holders, user);
  await user.type(
    within(holders).getByRole('textbox', {
      name: `Value of ${words.holders}`,
    }),
    '0{Enter}',
  );
  await waitFor(() => expect(nav()).toEqual([expect.stringContaining('Idle')]));
  await user.click(within(holders).getByRole('button', { name: 'Done' }));
  // Two conditions join with AND: no role is both unassigned and full access.
  const privileged = await addFilter(words.privileged, user);
  await user.click(within(privileged).getByRole('button', { name: 'Yes' }));
  await waitFor(() => expect(nav()).toHaveLength(0));
  expect(
    screen.getByText(enUS.permissionAdmin.role.filteredEmpty),
  ).toBeInTheDocument();
  await user.keyboard('{Escape}');
  expect(chipTexts()).toEqual([
    `${words.holders} 0`,
    `${words.privileged} Yes`,
  ]);
  await user.click(
    screen.getByRole('button', {
      name: `Remove filter: ${words.holders}: 0`,
    }),
  );
  await waitFor(() => expect(nav()).toEqual([expect.stringContaining('Root')]));
});

const UNIT_1 = { id: 'u1', title: 'Unit 1', active: true };
const ASSIGNMENTS = {
  users: [{ id: 'lan', name: 'Lan', disabled: false, units: [UNIT_1] }],
  units: [],
  heads: true,
  deputies: false,
  everyone: false,
  recipients: [],
  recipientCount: 2,
  unitScoped: true,
  unrestricted: false,
};
const recipientsAnswer = (call: ApiCall, everyone: object) => {
  if (call.path === 'erp/permissions/roles/sales/assignments')
    return { data: ASSIGNMENTS };
  if (call.path === 'erp/permissions/roles/sales/everyone')
    return { data: everyone };
  if (call.path === 'erp/permissions/roles/sales/recipients')
    return {
      data: {
        items: [
          {
            userId: 'lan',
            name: 'Lan',
            email: 'lan@example.test',
            via: [{ kind: 'direct', units: [UNIT_1] }],
          },
          {
            userId: 'binh',
            // No email: the caller has no `user:*` read.
            name: 'Bình',
            via: [
              {
                kind: 'head',
                units: [{ id: 'u2', title: 'Unit 2', active: true }],
              },
              { kind: 'everyone' },
            ],
          },
        ],
        total: 2,
        page: 1,
        pageSize: 50,
      },
    };
  if (call.path === 'erp/permissions/units')
    return {
      data: [
        { id: 'u1', title: 'Unit 1', path: 'Unit 1' },
        { id: 'u2', title: 'Unit 2', path: 'Unit 1 / Unit 2' },
      ],
    };
  if (
    call.method === 'PUT' ||
    call.method === 'POST' ||
    call.method === 'DELETE'
  )
    return { data: {} };
  return { data: [] };
};

it('shows where each person holds the role, changes it at once and undoes it', async () => {
  const user = userEvent.setup();
  const calls = await renderPage((call) =>
    recipientsAnswer(call, {
      enabled: false,
      recipientCount: 40,
      editable: false,
    }),
  );
  await user.click(await screen.findByRole('tab', { name: /^Recipients/ }));
  const people = await screen.findByRole('list', { name: 'People' });
  expect(within(people).getByText('At Unit 1')).toBeInTheDocument();
  // Ai thực sự nhận: one row per person, with every way they receive the role.
  expect(await screen.findByText('Directly at Unit 1')).toBeInTheDocument();
  expect(screen.getByText('As head of Unit 2')).toBeInTheDocument();
  expect(screen.getByText('Everyone')).toBeInTheDocument();
  // Only a system administrator turns "everyone signed in" on or off.
  expect(
    screen.getByRole('switch', {
      name: 'Everyone signed in receives this role',
    }),
  ).toHaveAttribute('aria-disabled', 'true');
  expect(
    screen.getByText('Only a system administrator can change this.'),
  ).toBeInTheDocument();

  await user.click(
    within(people).getByRole('button', { name: 'Change the units of Lan' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Units of Sales for Lan',
  });
  await user.click(
    within(dialog).getByRole('button', { name: 'Remove Unit 1' }),
  );
  expect(within(dialog).getByText('Every unit')).toBeInTheDocument();
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(
      calls.find(
        (call) =>
          call.method === 'PUT' &&
          call.path === 'erp/permissions/roles/sales/users/lan',
      ),
    ).toMatchObject({ json: { units: [] } }),
  );
  expect(
    await screen.findByText('Changed the units of Sales for Lan'),
  ).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() =>
    expect(
      calls.filter(
        (call) =>
          call.method === 'PUT' &&
          call.path === 'erp/permissions/roles/sales/users/lan',
      )[1],
    ).toMatchObject({ json: { units: ['u1'] } }),
  );
});

it('takes a person off the role and gives it back at the same units from Undo', async () => {
  const user = userEvent.setup();
  const calls = await renderPage((call) =>
    recipientsAnswer(call, {
      enabled: false,
      recipientCount: 40,
      editable: false,
    }),
  );
  await user.click(await screen.findByRole('tab', { name: /^Recipients/ }));
  const people = await screen.findByRole('list', { name: 'People' });
  await user.click(within(people).getByRole('button', { name: 'Remove Lan' }));
  await waitFor(() =>
    expect(
      calls.find(
        (call) =>
          call.method === 'POST' &&
          call.path === 'erp/permissions/roles/sales/users',
      ),
    ).toMatchObject({ json: { remove: ['lan'] } }),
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

it('lets a system administrator give the role to everyone signed in', async () => {
  const user = userEvent.setup();
  const calls = await renderPage((call) =>
    recipientsAnswer(call, {
      enabled: false,
      recipientCount: 40,
      editable: true,
    }),
  );
  await user.click(await screen.findByRole('tab', { name: /^Recipients/ }));
  const everyone = await screen.findByRole('switch', {
    name: 'Everyone signed in receives this role',
  });
  await waitFor(() =>
    expect(everyone).not.toHaveAttribute('aria-disabled', 'true'),
  );
  expect(
    screen.getByText(
      'When on, every active account, 40 people now, receives this role, including accounts created later.',
    ),
  ).toBeInTheDocument();
  await user.click(everyone);
  await waitFor(() =>
    expect(
      calls.find(
        (call) =>
          call.method === 'PUT' &&
          call.path === 'erp/permissions/roles/sales/everyone',
      ),
    ).toMatchObject({ json: { enabled: true } }),
  );
  expect(
    await screen.findByText('Everyone signed in now receives Sales'),
  ).toBeInTheDocument();
});

it('names the first column by kind, keeps the information groups column and dims groups without View', async () => {
  await renderPage(
    (call) =>
      call.path === 'erp/permissions/roles/plain' && call.method === 'GET'
        ? {
            data: {
              ...DETAIL,
              key: 'plain',
              title: 'Plain',
              matrix: {
                documents: { A: { actions: [], scope: null, groups: {} } },
                admin: [],
              },
            },
          }
        : { data: [] },
    undefined,
    [{ ...SUMMARY, key: 'plain', title: 'Plain' }],
  );
  expect(
    await screen.findByRole('columnheader', { name: 'Document type' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('columnheader', { name: 'Information groups' }),
  ).toBeInTheDocument();
  // Without View the group stays, dimmed, and says why instead of disappearing.
  const chip = await screen.findByLabelText('Prices: Needs View');
  expect(chip).toHaveAttribute('title', 'Needs View');
  expect(
    screen.queryByRole('button', { name: /Prices/ }),
  ).not.toBeInTheDocument();
});

/** A refusal as the server writes it. */
const refusal = (status: number, reason: string) =>
  Response.json(
    { error: { code: status, reason, message: reason } },
    { status },
  );

it('sends only the field changed with the revision read, and Undo sends the revision of the answer', async () => {
  const user = userEvent.setup();
  // The stored holders: each write moves the revision on, as the server's digest does.
  let stored = { ...ASSIGNMENTS, revision: 'r1' };
  const calls = await renderPage((call) => {
    if (
      call.path === 'erp/permissions/roles/sales/assignments' &&
      call.method === 'PUT'
    ) {
      const json = call.json as { deputies?: boolean; units?: string[] };
      stored = {
        ...stored,
        ...(json.deputies === undefined ? {} : { deputies: json.deputies }),
        ...(json.units
          ? { units: json.units.map((id) => ({ id, title: id, active: true })) }
          : {}),
        revision: `r${Number(stored.revision.slice(1)) + 1}`,
      };
      return { data: stored };
    }
    if (call.path === 'erp/permissions/roles/sales/assignments')
      return { data: stored };
    return recipientsAnswer(call, {
      enabled: false,
      recipientCount: 40,
      editable: false,
    });
  });
  await user.click(await screen.findByRole('tab', { name: /^Recipients/ }));
  await user.click(
    await screen.findByRole('switch', { name: 'Every unit deputy' }),
  );
  const puts = () =>
    calls.filter(
      (call) =>
        call.method === 'PUT' &&
        call.path === 'erp/permissions/roles/sales/assignments',
    );
  await waitFor(() => expect(puts()).toHaveLength(1));
  // Neither the people nor the units read earlier are written back.
  expect(puts()[0].json).toEqual({ deputies: true, expectedRevision: 'r1' });
  await user.click(await screen.findByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(puts()).toHaveLength(2));
  expect(puts()[1].json).toEqual({ deputies: false, expectedRevision: 'r2' });

  // A unit added sends the units alone.
  await user.click(screen.getByRole('combobox', { name: 'Choose units' }));
  await user.click(
    await screen.findByRole('option', { name: 'Unit 1 / Unit 2' }),
  );
  await waitFor(() => expect(puts()).toHaveLength(3));
  expect(Object.keys(puts()[2].json as object).sort()).toEqual([
    'expectedRevision',
    'units',
  ]);
  expect(puts()[2].json).toEqual({ units: ['u2'], expectedRevision: 'r3' });
});

it('says when someone else changed the holders meanwhile, reads them again and writes nothing more', async () => {
  const user = userEvent.setup();
  const calls = await renderPage((call) => {
    if (
      call.path === 'erp/permissions/roles/sales/assignments' &&
      call.method === 'PUT'
    )
      return refusal(409, 'ASSIGNMENTS_CHANGED');
    if (call.path === 'erp/permissions/roles/sales/assignments')
      return { data: { ...ASSIGNMENTS, revision: 'r1' } };
    return recipientsAnswer(call, {
      enabled: false,
      recipientCount: 40,
      editable: false,
    });
  });
  await user.click(await screen.findByRole('tab', { name: /^Recipients/ }));
  const heads = await screen.findByRole('switch', { name: 'Every unit head' });
  const reads = () =>
    calls.filter(
      (call) =>
        call.method === 'GET' &&
        call.path === 'erp/permissions/roles/sales/assignments',
    ).length;
  await waitFor(() =>
    expect(heads).not.toHaveAttribute('aria-disabled', 'true'),
  );
  const before = reads();
  await user.click(heads);
  expect(
    await screen.findByText(
      'Someone else changed who holds this role. The list has been reloaded; make your change again.',
    ),
  ).toBeInTheDocument();
  await waitFor(() => expect(reads()).toBeGreaterThan(before));
  expect(
    calls.filter(
      (call) =>
        call.method === 'PUT' &&
        call.path === 'erp/permissions/roles/sales/assignments',
    ),
  ).toHaveLength(1);
});

it('explains that only a system administrator changes the roles of a system administrator', async () => {
  const user = userEvent.setup();
  await renderPage((call) => {
    if (
      call.path === 'erp/permissions/roles/sales/users' &&
      call.method === 'POST'
    )
      return refusal(403, 'PROTECTED_ACCOUNT');
    return recipientsAnswer(call, {
      enabled: false,
      recipientCount: 40,
      editable: false,
    });
  });
  await user.click(await screen.findByRole('tab', { name: /^Recipients/ }));
  const people = await screen.findByRole('list', { name: 'People' });
  await user.click(within(people).getByRole('button', { name: 'Remove Lan' }));
  expect(
    await screen.findByText(
      'Only a system administrator can give a role to, or take one from, a system administrator.',
    ),
  ).toBeInTheDocument();
});
