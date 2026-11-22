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
    { ...SUMMARY, key: 'idle', title: 'Idle', assignments: 0 },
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
