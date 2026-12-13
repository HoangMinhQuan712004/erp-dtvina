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
import { useEffect } from 'react';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { addFilter, chipTexts } from './filter-chips.js';
import { Route, Routes, useLocation, useNavigate } from 'react-router';
import { afterEach, expect, it } from 'vitest';

import PermissionsPage from '../../client/pages/settings/permissions/index.js';
import enUS from '../../client/locales/en-US.js';

/**
 * System settings → Vai trò (roles-page-ui.md, mục 4 and 5): the role list, a role's tabs Quyền, Người nhận and Lịch sử,
 * and Lịch sử chung, against a recorded API.
 */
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
  lastEdit: { at: '2026-11-28T08:00:00Z', byId: 'u1', byName: 'Bùi Đức Anh' },
  matrix: {
    documents: {
      A: { actions: ['view'], scope: 'erp.personal', groups: {} },
    },
    admin: [],
  },
};

interface Grant {
  readonly resource: { readonly type: string; readonly id: string };
  readonly actions: readonly string[];
}

const permissions = (
  actions: readonly string[],
  extra: readonly Grant[] = [],
) => ({
  data: {
    unrestricted: false,
    permissions: [
      {
        resource: { type: 'settings', id: 'authorization.permission-sets' },
        actions,
      },
      ...extra,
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

/** The role the page reads at `roles/sales`; a test swaps it and `afterEach` puts it back. */
const served = { detail: DETAIL as object };

// The permission layout is remembered per device; each test starts from the default.
afterEach(() => {
  window.localStorage.removeItem('erp2.roles.permissionLayout');
  served.detail = DETAIL;
});

/** Shows the router's search and lends its `navigate`, so a test sees what the address holds and presses Back. */
const probe: { navigate?: ReturnType<typeof useNavigate> } = {};
function AddressProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    probe.navigate = navigate;
  }, [navigate]);
  return <output data-testid='address'>{location.search}</output>;
}

async function renderPage(
  answer: (call: ApiCall) => unknown = () => ({ data: [] }),
  actions: readonly string[] = ['read', 'update', 'create', 'delete', 'assign'],
  roles: readonly object[] = [SUMMARY],
  extra: readonly Grant[] = [],
  route = '/settings/permissions?view=actions',
) {
  const calls: ApiCall[] = [];
  await renderWithApp(
    <>
      <Routes>
        <Route path='/settings/permissions' element={<PermissionsPage />} />
      </Routes>
      <AddressProbe />
    </>,
    {
      route,
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        calls.push(call);
        if (call.path === 'authorization/permissions')
          return permissions(actions, extra);
        if (call.path.startsWith('me/tableSettings/')) return { data: null };
        if (call.path === 'erp/permissions/roles' && call.method === 'GET')
          return { data: roles };
        if (call.path === 'erp/permissions/catalog') return { data: CATALOG };
        if (call.path === 'erp/permissions/adminItems')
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
          return { data: served.detail };
        return answer(call);
      }),
    },
  );
  return calls;
}

/** The open module's DetailDrawer: a pane beside the tab, or a sheet on a narrow screen. */
async function openModule(user: ReturnType<typeof userEvent.setup>) {
  // Tổng quan is one card per subsystem with a line per module (owner 2026-12-13): the module's line opens its drawer.
  await user.click(await screen.findByRole('button', { name: /Order A/u }));
  return (await screen.findByText('Document of General')).closest(
    '[data-slot="detail-drawer"]',
  ) as HTMLElement;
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
  const drawer = await openModule(user);
  const edit = within(drawer).getByRole('button', { name: /^Edit/u });
  // The chips of the drawer press at once, and the bar is not there before the first change.
  await waitFor(() => expect(edit).toBeEnabled());
  expect(edit).toHaveAttribute('aria-pressed', 'false');
  expect(screen.queryByText('No changes yet')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: /^Save(?:Ctrl S|⌘S)?$/u }),
  ).not.toBeInTheDocument();
  await user.click(edit);
  expect(screen.getByText('1 module changed')).toBeVisible();
  await user.click(
    screen.getByRole('button', { name: /^Save(?:Ctrl S|⌘S)?$/u }),
  );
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
  // The saved role replaces the draft: nothing is left to save, and viewing shows it.
  await waitFor(() =>
    expect(screen.queryByText('1 module changed')).not.toBeInTheDocument(),
  );
  expect(
    within(await openModule(user)).getByRole('button', { name: /^Edit/u }),
  ).toHaveAttribute('aria-pressed', 'true');
});

it('explains a role someone else saved meanwhile and offers a reload', async () => {
  const user = userEvent.setup();
  await renderPage((call) =>
    call.method === 'PUT' ? conflict() : { data: [] },
  );
  const drawer = await openModule(user);
  const del = within(drawer).getByRole('button', { name: /^Delete/u });
  await waitFor(() => expect(del).toBeEnabled());
  await user.click(del);
  await user.click(
    screen.getByRole('button', { name: /^Save(?:Ctrl S|⌘S)?$/u }),
  );
  const alert = await screen.findByText('Someone else just saved this role');
  expect(alert).toBeVisible();
  expect(
    within(alert.closest('[role="alert"]') ?? document.body).getByRole(
      'button',
      { name: 'Reload' },
    ),
  ).toBeVisible();
  // The draft stays on screen until the user reloads.
  expect(screen.getByText('1 module changed')).toBeVisible();
});

it('shows a viewer without the update permission everything read-only', async () => {
  const user = userEvent.setup();
  await renderPage(undefined, ['read']);
  const drawer = await openModule(user);
  // Nothing to press and nothing telling the viewer to edit: the chips are there, off for them.
  expect(
    screen.queryByRole('button', { name: 'Edit permissions' }),
  ).not.toBeInTheDocument();
  expect(within(drawer).getByRole('button', { name: /^View/u })).toBeDisabled();
  expect(within(drawer).getByRole('button', { name: /^Edit/u })).toBeDisabled();
  expect(
    screen.queryByRole('button', { name: 'New role' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: /^Save(?:Ctrl S|⌘S)?$/u }),
  ).not.toBeInTheDocument();
});

it('narrows the role list by Số người nhận and keeps every role on one line', async () => {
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
  // The role list beside the detail (jsdom has no matchMedia, so the page lays out as on a wide screen).
  const list = () =>
    within(
      screen.getByRole('navigation', {
        name: enUS.permissionAdmin.role.listLabel,
      }),
    );
  // The roles are the list items; "Theo module" and "Lịch sử chung" sit below them, outside the list.
  const names = () =>
    list()
      .queryAllByRole('listitem')
      .map((item) => item.textContent);
  await screen.findAllByText('Sales');
  await waitFor(() => expect(names()).toHaveLength(3));
  // A working page: no figures (docs/design/table.md, "Số liệu trên trang danh sách").
  expect(document.querySelector('[data-slot="stat-tile"]')).toBeNull();
  // The full access role says so by its tile, not by a word in the list (roles-page-ui.md mục 5).
  expect(
    list().getByRole('img', { name: enUS.permissionAdmin.role.privileged }),
  ).toBeInTheDocument();
  // "Unassigned" is "People holding it" equal to 0 now (owner dropped presets, 2026-11-22).
  const words = enUS.permissionAdmin.filters;
  const holders = await addFilter(words.holders, user);
  await user.type(
    within(holders).getByRole('textbox', {
      name: `Value of ${words.holders}`,
    }),
    '0{Enter}',
  );
  await waitFor(() =>
    expect(names()).toEqual([expect.stringContaining('Idle')]),
  );
  await user.click(within(holders).getByRole('button', { name: 'Done' }));
  expect(chipTexts()).toEqual([`${words.holders} 0`]);
  await user.click(
    screen.getByRole('button', {
      name: `Remove filter: ${words.holders}: 0`,
    }),
  );
  await waitFor(() => expect(names()).toHaveLength(3));
});

it('gives a role that skips every check no Permissions tab', async () => {
  await renderPage(
    (call) =>
      call.path === 'erp/permissions/roles/root' && call.method === 'GET'
        ? {
            data: {
              ...DETAIL,
              key: 'root',
              title: 'Root',
              unrestricted: true,
            },
          }
        : { data: [] },
    undefined,
    [{ ...SUMMARY, key: 'root', title: 'Root', unrestricted: true }],
  );
  const tabs = await screen.findAllByRole('tab');
  expect(tabs.map((tab) => tab.textContent)).toEqual([
    expect.stringMatching(/^Recipients/u),
    'Log',
  ]);
  expect(
    screen.getAllByText(enUS.permissionAdmin.role.privilegedHint)[0],
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('checkbox', { name: /^View Order A/u }),
  ).not.toBeInTheDocument();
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
const LAN = {
  userId: 'lan',
  name: 'Lan',
  email: 'lan@example.test',
  via: [{ kind: 'direct', units: [UNIT_1] }],
};
const BINH = {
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
};
const recipientsAnswer = (call: ApiCall, everyone: object) => {
  if (call.path === 'erp/permissions/roles/sales/assignments')
    return { data: ASSIGNMENTS };
  if (call.path === 'erp/permissions/roles/sales/everyone')
    return { data: everyone };
  if (call.path === 'erp/permissions/roles/sales/recipients') {
    // The server filters by how the role is received and counts each way before that filter.
    const via = call.query?.via;
    const items = [LAN, BINH].filter(
      (person) =>
        !via ||
        person.via.some((item) =>
          via === 'position'
            ? item.kind === 'head' || item.kind === 'deputy'
            : item.kind === via,
        ),
    );
    return {
      data: {
        items,
        total: items.length,
        page: 1,
        pageSize: 50,
        counts: { all: 2, direct: 1, unit: 0, position: 1, everyone: 1 },
      },
    };
  }
  if (call.path === 'erp/permissions/units')
    return {
      data: [
        { id: 'u1', title: 'Unit 1', path: 'Unit 1' },
        { id: 'u2', title: 'Unit 2', path: 'Unit 1 / Unit 2' },
      ],
    };
  if (call.path === 'erp/permissions/userOptions')
    return {
      data: [
        { id: 'lan', name: 'Lan', email: 'lan@example.test' },
        { id: 'chi', name: 'Chi', email: 'chi@example.test' },
        { id: 'dung', name: 'Dũng', email: 'dung@example.test' },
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
const LOCKED_EVERYONE = { enabled: false, recipientCount: 40, editable: false };
const words = enUS.permissionAdmin;

it('lists every recipient once with how they receive the role, changes units at once and undoes it', async () => {
  const user = userEvent.setup();
  const calls = await renderPage((call) =>
    recipientsAnswer(call, LOCKED_EVERYONE),
  );
  await user.click(await screen.findByRole('tab', { name: /^Recipients/ }));
  // Ai thực sự nhận: one table, one row per person, a chip for every way they receive the role.
  expect(await screen.findByText('Direct, at Unit 1')).toBeInTheDocument();
  expect(screen.getByText('Head of Unit 2')).toBeInTheDocument();
  expect(
    screen.getByText(words.recipients.via.everyone, { selector: 'span' }),
  ).toBeInTheDocument();
  // Only a direct recipient has ✕; a head receives the role from the organisation.
  expect(
    screen.getByRole('button', { name: 'Remove Lan' }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Remove Bình' }),
  ).not.toBeInTheDocument();
  // Only a system administrator turns "everyone signed in" on or off.
  expect(
    screen.getByRole('switch', { name: words.assignees.everyoneTitle }),
  ).toHaveAttribute('aria-disabled', 'true');
  await user.click(
    screen.getByRole('button', { name: words.recipients.groupInfo }),
  );
  expect(
    (
      await screen.findAllByText(
        /Only a system administrator can change this\./u,
      )
    )[0],
  ).toBeInTheDocument();

  await user.click(
    screen.getByRole('button', { name: 'Change the units of Lan' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: /Units of the role\s*Lan$/u,
  });
  await user.click(
    within(dialog).getByRole('button', { name: 'Remove Unit 1' }),
  );
  expect(within(dialog).getByText('Every unit')).toBeInTheDocument();
  await user.click(
    within(dialog).getByRole('button', { name: /^Save(?:Ctrl S|⌘S)?$/u }),
  );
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

it('filters the recipients by how they receive the role and counts each way', async () => {
  const user = userEvent.setup();
  const calls = await renderPage((call) =>
    recipientsAnswer(call, LOCKED_EVERYONE),
  );
  await user.click(await screen.findByRole('tab', { name: /^Recipients/ }));
  const group = await screen.findByRole('group', {
    name: words.recipients.filterLabel,
  });
  // Every button carries its count; "Through a unit" shows even at 0, "Everyone" only when someone receives it so.
  await waitFor(() =>
    expect(
      within(group)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([
      'All2',
      'Direct1',
      'Through a unit0',
      'Heads and deputies1',
      'Everyone1',
    ]),
  );
  await user.click(
    within(group).getByRole('button', { name: /^Heads and deputies/u }),
  );
  await waitFor(() =>
    expect(
      calls.some(
        (call) =>
          call.path === 'erp/permissions/roles/sales/recipients' &&
          call.query?.via === 'position',
      ),
    ).toBe(true),
  );
  await waitFor(() =>
    expect(screen.queryByText('Direct, at Unit 1')).not.toBeInTheDocument(),
  );
  expect(screen.getByText('Head of Unit 2')).toBeInTheDocument();
});

it('adds several people at chosen units in one save, and Undo takes them all back', async () => {
  const user = userEvent.setup();
  const calls = await renderPage((call) =>
    recipientsAnswer(call, LOCKED_EVERYONE),
  );
  await user.click(await screen.findByRole('tab', { name: /^Recipients/ }));
  const add = await screen.findByRole('button', { name: words.recipients.add });
  await waitFor(() => expect(add).toBeEnabled());
  await user.click(add);
  const dialog = await screen.findByRole('dialog', {
    name: /Add recipients\s*Sales$/u,
  });
  await user.click(
    within(dialog).getByRole('combobox', { name: words.recipients.people }),
  );
  // Lan already holds the role directly, so only the others are offered.
  await user.click(await screen.findByRole('option', { name: /^Chi/u }));
  await user.click(screen.getByRole('option', { name: /^Dũng/u }));
  expect(
    screen.queryByRole('option', { name: /^Lan/u }),
  ).not.toBeInTheDocument();
  await user.keyboard('{Escape}');
  await user.click(
    within(dialog).getByRole('combobox', { name: words.units.pick }),
  );
  await user.click(
    await screen.findByRole('option', { name: 'Unit 1 / Unit 2' }),
  );
  await user.click(
    within(dialog).getByRole('button', { name: 'Add 2 people' }),
  );
  const posts = () =>
    calls.filter(
      (call) =>
        call.method === 'POST' &&
        call.path === 'erp/permissions/roles/sales/users',
    );
  await waitFor(() => expect(posts()).toHaveLength(1));
  expect(posts()[0].json).toEqual({
    add: [
      { userId: 'chi', units: ['u2'] },
      { userId: 'dung', units: ['u2'] },
    ],
  });
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  await user.click(await screen.findByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(posts()).toHaveLength(2));
  expect(posts()[1].json).toEqual({ remove: ['chi', 'dung'] });
});

it('takes back only the people the save added when someone gave the role to one of them meanwhile', async () => {
  const user = userEvent.setup();
  const calls = await renderPage((call) =>
    call.method === 'POST' &&
    call.path === 'erp/permissions/roles/sales/users' &&
    (call.json as { add?: unknown }).add
      ? // Chi was given the role from another tab after this page read its list: the server leaves Chi as is.
        { data: { ...ASSIGNMENTS, alreadyHeld: ['chi'] } }
      : recipientsAnswer(call, LOCKED_EVERYONE),
  );
  await user.click(await screen.findByRole('tab', { name: /^Recipients/ }));
  const add = await screen.findByRole('button', { name: words.recipients.add });
  await waitFor(() => expect(add).toBeEnabled());
  await user.click(add);
  const dialog = await screen.findByRole('dialog', {
    name: /Add recipients\s*Sales$/u,
  });
  await user.click(
    within(dialog).getByRole('combobox', { name: words.recipients.people }),
  );
  await user.click(await screen.findByRole('option', { name: /^Chi/u }));
  await user.click(screen.getByRole('option', { name: /^Dũng/u }));
  await user.keyboard('{Escape}');
  await user.click(
    within(dialog).getByRole('button', { name: 'Add 2 people' }),
  );
  expect(await screen.findByText('Gave Sales to Dũng')).toBeInTheDocument();
  expect(
    screen.getByText(
      'Chi already held Sales; left as they were, with their units.',
    ),
  ).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  const posts = () =>
    calls.filter(
      (call) =>
        call.method === 'POST' &&
        call.path === 'erp/permissions/roles/sales/users',
    );
  await waitFor(() => expect(posts()).toHaveLength(2));
  expect(posts()[1].json).toEqual({ remove: ['dung'] });
});

it('takes a person off the role and gives it back at the same units from Undo', async () => {
  const user = userEvent.setup();
  const calls = await renderPage((call) =>
    recipientsAnswer(call, LOCKED_EVERYONE),
  );
  await user.click(await screen.findByRole('tab', { name: /^Recipients/ }));
  await user.click(await screen.findByRole('button', { name: 'Remove Lan' }));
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
    recipientsAnswer(call, { ...LOCKED_EVERYONE, editable: true }),
  );
  await user.click(await screen.findByRole('tab', { name: /^Recipients/ }));
  const everyone = await screen.findByRole('switch', {
    name: words.assignees.everyoneTitle,
  });
  await waitFor(() =>
    expect(everyone).not.toHaveAttribute('aria-disabled', 'true'),
  );
  await user.click(
    screen.getByRole('button', { name: words.recipients.groupInfo }),
  );
  expect(
    (
      await screen.findAllByText(
        'When on, every active account, 40 people now, receives this role, including accounts created later.',
      )
    )[0],
  ).toBeInTheDocument();
  await user.keyboard('{Escape}');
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

it('shows the grid with its module column and information groups, dimming groups without View', async () => {
  window.localStorage.setItem('erp2.roles.permissionLayout', 'grid');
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
  // A role with nothing opens on "All", every module shown at "None".
  expect(
    await screen.findByRole('columnheader', { name: /1 module/u }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('columnheader', { name: 'Information groups' }),
  ).toBeInTheDocument();
  // Without View the group stays, dimmed, and says why instead of disappearing.
  expect(screen.getByTitle('Needs View first')).toHaveTextContent('Prices');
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
    return recipientsAnswer(call, LOCKED_EVERYONE);
  });
  await user.click(await screen.findByRole('tab', { name: /^Recipients/ }));
  // "Cấp cho nhóm": the units, every head, every deputy and everyone signed in, each saved at once.
  await screen.findByText(words.recipients.group);
  await user.click(
    await screen.findByRole('switch', { name: words.recipients.deputies }),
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
  await user.click(
    screen.getByRole('combobox', { name: words.recipients.addUnit }),
  );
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
    return recipientsAnswer(call, LOCKED_EVERYONE);
  });
  await user.click(await screen.findByRole('tab', { name: /^Recipients/ }));
  const heads = await screen.findByRole('switch', {
    name: words.recipients.heads,
  });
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
    return recipientsAnswer(call, LOCKED_EVERYONE);
  });
  await user.click(await screen.findByRole('tab', { name: /^Recipients/ }));
  await user.click(await screen.findByRole('button', { name: 'Remove Lan' }));
  expect(
    await screen.findByText(
      'Only a system administrator can give a role to, or take one from, a system administrator.',
    ),
  ).toBeInTheDocument();
});

it('opens Lịch sử chung from the foot of the list and filters it by kind', async () => {
  const user = userEvent.setup();
  const calls = await renderPage(
    (call) =>
      call.path === 'erp/permissions/log'
        ? {
            data: [
              {
                id: 'e1',
                occurredAt: '2026-11-24T08:00:00.000Z',
                actorId: 'hoa',
                actorName: 'Hoa',
                action: 'permission.roleUpdate',
                objectType: 'role',
                objectId: 'sales',
                objectLabel: 'Sales',
                changes: null,
              },
            ],
            meta: { nextCursor: null },
          }
        : { data: [] },
    undefined,
    undefined,
    [
      {
        resource: { type: 'settings', id: 'erp.permissionLog' },
        actions: ['read'],
      },
    ],
  );
  await user.click(
    await screen.findByRole('button', { name: words.page.logLink }),
  );
  expect(
    await screen.findByRole('heading', { name: words.page.log }),
  ).toBeInTheDocument();
  const kinds = await screen.findByRole('group', { name: words.history.kind });
  await user.click(
    within(kinds).getByRole('button', {
      name: words.history.kinds.roleUpdate,
    }),
  );
  await waitFor(() =>
    expect(
      calls.some(
        (call) =>
          call.path === 'erp/permissions/log' &&
          call.query?.kind === 'roleUpdate',
      ),
    ).toBe(true),
  );
  // Lịch sử chung names the role of every row; the kind has its own chip.
  expect(
    (await screen.findAllByText(words.history.kinds.roleUpdate)).length,
  ).toBeGreaterThan(1);
  // A narrow toolbar folds Loại, Người làm and Vai trò behind one "Filter" button that counts the filters on.
  const filter = screen.getByRole('button', {
    name: enUS.filterBar.filterOn.replace('{{count}}', '1'),
  });
  await user.click(filter);
  const panel = await screen.findByRole('dialog', {
    name: enUS.filterBar.filters,
  });
  expect(
    within(panel).getByRole('group', { name: words.history.kind }),
  ).toBeInTheDocument();
  expect(
    within(panel).getByRole('combobox', { name: words.trail.filterActor }),
  ).toBeInTheDocument();
  expect(
    within(panel).getByRole('combobox', { name: words.trail.filterRole }),
  ).toBeInTheDocument();
  await user.click(
    within(panel).getByRole('button', { name: words.trail.clear }),
  );
  await waitFor(() =>
    expect(filter).toHaveAccessibleName(enUS.filterBar.filter),
  );
  await user.click(
    within(panel).getByRole('button', { name: enUS.filterBar.done }),
  );
  await waitFor(() =>
    expect(
      screen.queryByRole('dialog', { name: enUS.filterBar.filters }),
    ).not.toBeInTheDocument(),
  );
});

it("opens a log line's details over Vai trò only for a reader of the audit", async () => {
  const user = userEvent.setup();
  const row = {
    id: 'e1',
    occurredAt: '2026-11-24T08:00:00.000Z',
    actorId: 'hoa',
    actorName: 'Hoa',
    action: 'permission.roleDelete',
    objectType: 'role',
    objectId: 'sales',
    objectLabel: 'Sales',
    changes: null,
  };
  const answer = (call: ApiCall) =>
    call.path === 'erp/permissions/log'
      ? { data: [row], meta: { nextCursor: null } }
      : { data: [] };
  const log = {
    resource: { type: 'settings', id: 'erp.permissionLog' },
    actions: ['read'],
  };
  await renderPage(answer, undefined, undefined, [
    log,
    { resource: { type: 'settings', id: 'audit.events' }, actions: ['read'] },
  ]);
  await user.click(
    await screen.findByRole('button', { name: words.page.logLink }),
  );
  // The change words open "Chi tiết thao tác" under this page, the address kept, so the drawer covers this view.
  // jsdom renders the phone list and the table both; either holds the same link.
  const [link] = await screen.findAllByRole('link', { name: /Sales/u });
  expect(link.getAttribute('href')).toMatch(
    /^\/settings\/permissions\/log\/e1\?.*tab=log/u,
  );
});

it('keeps log lines plain for a reader without the audit', async () => {
  const user = userEvent.setup();
  await renderPage(
    (call) =>
      call.path === 'erp/permissions/log'
        ? {
            data: [
              {
                id: 'e1',
                occurredAt: '2026-11-24T08:00:00.000Z',
                actorId: 'hoa',
                actorName: 'Hoa',
                action: 'permission.roleDelete',
                objectType: 'role',
                objectId: 'sales',
                objectLabel: 'Sales',
                changes: null,
              },
            ],
            meta: { nextCursor: null },
          }
        : { data: [] },
    undefined,
    undefined,
    [
      {
        resource: { type: 'settings', id: 'erp.permissionLog' },
        actions: ['read'],
      },
    ],
  );
  await user.click(
    await screen.findByRole('button', { name: words.page.logLink }),
  );
  expect((await screen.findAllByText(/Sales/u)).length).toBeGreaterThan(0);
  expect(
    screen.queryByRole('link', { name: /Sales/u }),
  ).not.toBeInTheDocument();
});

it('lists units one per line in the group picker and finds them by name or path without accents', async () => {
  const user = userEvent.setup();
  await renderPage((call) =>
    call.path === 'erp/permissions/units'
      ? {
          data: [
            { id: 'u1', title: 'Unit 1', path: 'Unit 1' },
            { id: 'dn', title: 'Chi nhánh Đà Nẵng', path: 'Chi nhánh Đà Nẵng' },
            {
              id: 'kdn',
              title: 'Kho Đà Nẵng',
              path: 'Chi nhánh Đà Nẵng / Kho Đà Nẵng',
            },
          ],
        }
      : recipientsAnswer(call, LOCKED_EVERYONE),
  );
  await user.click(await screen.findByRole('tab', { name: /^Recipients/ }));
  const trigger = await screen.findByRole('combobox', {
    name: words.recipients.addUnit,
  });
  await waitFor(() => expect(trigger).toBeEnabled());
  await user.click(trigger);
  // In tree order every unit is one option, named by its own title, its full path in the tooltip.
  const store = await screen.findByRole('option', { name: /Kho Đà Nẵng/u });
  expect(store).toHaveAttribute('title', 'Chi nhánh Đà Nẵng / Kho Đà Nẵng');
  // The parent's name finds its sub-unit too, without accents; the parent path then follows the name.
  await user.type(
    screen.getByPlaceholderText(words.assignees.searchUnits),
    'da nang',
  );
  await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(2));
  expect(
    within(screen.getByRole('option', { name: /Kho Đà Nẵng/u })).getByText(
      'Chi nhánh Đà Nẵng',
    ),
  ).toBeInTheDocument();
  await user.type(
    screen.getByPlaceholderText(words.assignees.searchUnits),
    ' zzz',
  );
  expect(
    await screen.findByText(words.assignees.noUnitMatch),
  ).toBeInTheDocument();
});

/** One bulk change: Super Admin gave Sales to people a fraction of a second apart, one request each. */
const bulkRow = (name: string, index: number) => ({
  id: `b${index}`,
  occurredAt: new Date(
    Date.UTC(2026, 10, 23, 8, 56, 40) - index * 200,
  ).toISOString(),
  actorId: 'admin',
  actorName: 'Super Admin',
  action: 'permission.userRoles',
  objectType: 'user',
  objectId: `p${index}`,
  objectLabel: name,
  changes: { details: { added: ['sales'], removed: [], roleScopes: {} } },
  requestId: `r${index}`,
});
const logAnswer = (call: ApiCall) => {
  if (call.path !== 'erp/permissions/log') return { data: [] };
  if (call.query?.cursor === 'c2')
    return { data: [bulkRow('Dũng', 3)], meta: { nextCursor: null } };
  // The next page continues the same run.
  return {
    data: ['Kiều Thị Phương', 'Lan', 'Bình'].map(bulkRow),
    meta: { nextCursor: 'c2' },
  };
};

it("reads a bulk change as one line in a role's history, opens it to the names and continues it on the next page", async () => {
  const user = userEvent.setup();
  const calls = await renderPage(logAnswer);
  await user.click(await screen.findByRole('tab', { name: 'Log' }));
  // Phones get cards and wider screens a table; both are in the document here.
  const lines = await screen.findAllByRole('button', {
    name: words.trail.group.add.replace('{{count}}', '3'),
  });
  expect(lines[0]).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText('Kiều Thị Phương')).not.toBeInTheDocument();
  await user.click(lines[0]);
  expect(lines[0]).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getAllByText('Kiều Thị Phương').length).toBeGreaterThan(0);
  // Inside the role's own history no line repeats the role, and "Load more" spans the trail.
  expect(screen.queryByText(/to Sales/u)).not.toBeInTheDocument();
  const more = screen.getByRole('button', { name: words.trail.loadMore });
  expect(more).toHaveClass('w-full');
  await user.click(more);
  expect(
    (
      await screen.findAllByRole('button', {
        name: words.trail.group.add.replace('{{count}}', '4'),
      })
    ).length,
  ).toBeGreaterThan(0);
  expect(
    calls.some(
      (call) =>
        call.path === 'erp/permissions/log' &&
        call.query?.role === 'sales' &&
        call.query?.cursor === 'c2',
    ),
  ).toBe(true);
});

it('names the role of a bulk change in Lịch sử chung and keeps a single change of recipients on one short line', async () => {
  const user = userEvent.setup();
  await renderPage(
    (call) =>
      call.path === 'erp/permissions/log'
        ? {
            data: [
              ...['Kiều Thị Phương', 'Lan'].map(bulkRow),
              {
                ...bulkRow('Chi', 9),
                occurredAt: '2026-11-22T08:00:00.000Z',
              },
            ],
            meta: { nextCursor: null },
          }
        : { data: [] },
    undefined,
    undefined,
    [
      {
        resource: { type: 'settings', id: 'erp.permissionLog' },
        actions: ['read'],
      },
    ],
  );
  await user.click(
    await screen.findByRole('button', { name: words.page.logLink }),
  );
  expect(
    (
      await screen.findAllByRole('button', {
        name: 'Added 2 people to Sales',
      })
    ).length,
  ).toBeGreaterThan(0);
  expect(screen.getAllByText('Chi: added Sales').length).toBeGreaterThan(0);
});

it('says in the head who edited the role last, from the permission trail', async () => {
  await renderPage();
  expect(await screen.findByText('Edited')).toBeVisible();
  expect(screen.getByText(/by Bùi Đức Anh$/u)).toBeVisible();
});

it('marks a role that holds risky actions in the list, and not one that does not', async () => {
  await renderPage(undefined, undefined, [
    { ...SUMMARY, riskyActions: 2 },
    { ...SUMMARY, key: 'calm', title: 'Calm', riskyActions: 0 },
  ]);
  const list = within(
    await screen.findByRole('navigation', {
      name: enUS.permissionAdmin.role.listLabel,
    }),
  );
  await list.findByRole('button', { name: /Sales/u });
  expect(
    list.getAllByRole('img', { name: 'Holds risky permissions' }),
  ).toHaveLength(1);
  expect(
    within(list.getByRole('button', { name: /Calm/u })).queryByRole('img', {
      name: 'Holds risky permissions',
    }),
  ).toBeNull();
});

it('shows a role with nothing granted the hint to make one role per kind of work, in one line', async () => {
  const user = userEvent.setup();
  served.detail = { ...DETAIL, matrix: { documents: {}, admin: [] } };
  await renderPage();
  const hint = await screen.findByRole('region', { name: 'Suggestion' });
  expect(within(hint).getByText('Only 1 role so far')).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Edit permissions' }),
  ).not.toBeInTheDocument();
  await user.click(within(hint).getByRole('button', { name: 'Create role' }));
  await waitFor(() =>
    expect(
      screen.queryByRole('region', { name: 'Suggestion' }),
    ).not.toBeInTheDocument(),
  );
});

it('lists the modules on the left of "Theo module", each with how many roles hold it', async () => {
  const user = userEvent.setup();
  await renderPage(
    (call) =>
      call.path === 'erp/permissions/moduleAccess/holders'
        ? { data: { 'doc:A': { roles: ['sales', 'other'], people: 5 } } }
        : { data: [] },
    undefined,
    undefined,
    undefined,
    '/settings/permissions?tab=byModule',
  );
  const list = within(
    await screen.findByRole('navigation', {
      name: enUS.permissionAdmin.page.moduleListLabel,
    }),
  );
  const row = await list.findByRole('button', { name: /Order A/u });
  expect(await within(row).findByText('2')).toBeVisible();
  await user.type(
    screen.getAllByRole('searchbox', { name: 'Search modules' })[0],
    'zzz',
  );
  expect(await list.findByText('No module matches.')).toBeVisible();
});

it('tells before a delete who loses the role and who is left with only Member', async () => {
  const user = userEvent.setup();
  await renderPage((call) => {
    if (call.path === 'erp/permissions/roles/sales/assignments')
      return {
        data: {
          users: [{ id: 'u1', name: 'An', disabled: false, units: [] }],
          units: [],
          heads: false,
          deputies: false,
          everyone: false,
          recipients: [],
          recipientCount: 2,
          unitScoped: false,
          unrestricted: false,
          revision: 'a1',
        },
      };
    if (call.path === 'erp/permissions/roles/sales/deleteImpact')
      return {
        data: {
          recipientCount: 2,
          onlyMemberCount: 1,
          people: [
            { userId: 'u1', name: 'An', onlyMember: true },
            { userId: 'u2', name: 'Binh', onlyMember: false },
          ],
        },
      };
    return { data: [] };
  });
  await user.click(
    await screen.findByRole('button', { name: /^Actions for Sales/u }),
  );
  await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
  const impact = await screen.findByText(
    '2 people will lose what this role grants.',
  );
  const box = impact.closest('[data-slot="delete-impact"]') as HTMLElement;
  expect(
    within(box).getByText('1 people are left with only the Member role:'),
  ).toBeVisible();
  // Only the person with nothing else is named; Binh keeps another role.
  expect(within(box).getByText('An')).toBeVisible();
  expect(within(box).queryByText('Binh')).toBeNull();
});

it('opens without the plugin options: it reads the administration items from its own route (owner 2026-12-13, performance)', async () => {
  const calls = await renderPage();
  await screen.findByRole('button', { name: /Order A/u });
  const paths = calls.map((call) => call.path);
  // The plugin's `permissionSets/options` described every collection and took 3.4 s on PostgreSQL.
  expect(paths).toContain('erp/permissions/adminItems');
  expect(
    paths.filter((path) => path.startsWith('authorization/permissionSets/')),
  ).toEqual([]);
});

it('switches the role at once, writes the address 250 ms later, keeps the detail mounted, and Back and Forward follow the router (owner 2026-12-13, performance)', async () => {
  const user = userEvent.setup();
  await renderPage(
    (call) =>
      call.path === 'erp/permissions/roles/idle'
        ? { data: { ...DETAIL, key: 'idle', title: 'Idle' } }
        : { data: [] },
    undefined,
    [SUMMARY, { ...SUMMARY, key: 'idle', title: 'Idle' }],
    [],
    '/settings/permissions?role=sales',
  );
  const nav = () =>
    within(
      screen.getByRole('navigation', {
        name: enUS.permissionAdmin.role.listLabel,
      }),
    );
  const address = () => screen.getByTestId('address').textContent;
  const head = await screen.findByRole('heading', { name: 'Sales' });
  const pane = head.closest('[data-detail-pane]');
  expect(pane).not.toBeNull();

  await user.click(await nav().findByRole('button', { name: /Idle/u }));
  // The page shows the new role in the same frame; the address still holds the old one.
  expect(nav().getByRole('button', { name: /Idle/u })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(address()).toBe('?role=sales');
  await waitFor(() => expect(address()).toBe('?role=idle'));
  // The detail pane is the same element: the role did not unmount the whole detail.
  expect(
    (await screen.findByRole('heading', { name: 'Idle' })).closest(
      '[data-detail-pane]',
    ),
  ).toBe(pane);

  // Back and Forward are the router's own, and an unwritten change does not come back after them.
  await act(async () => void probe.navigate?.(-1));
  await waitFor(() => expect(address()).toBe('?role=sales'));
  expect(nav().getByRole('button', { name: /Sales/u })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await act(async () => void probe.navigate?.(1));
  await waitFor(() => expect(address()).toBe('?role=idle'));

  // Two quick picks make one write: the last one.
  await user.click(nav().getByRole('button', { name: /Sales/u }));
  await user.click(nav().getByRole('button', { name: /Idle/u }));
  await waitFor(() => expect(address()).toBe('?role=idle'));
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(address()).toBe('?role=idle');
});

it('asks before leaving a role with unsaved changes and keeps the draft when the person stays (owner 2026-12-13, performance)', async () => {
  const user = userEvent.setup();
  await renderPage(
    (call) =>
      call.path === 'erp/permissions/roles/idle'
        ? { data: { ...DETAIL, key: 'idle', title: 'Idle' } }
        : { data: [] },
    undefined,
    [SUMMARY, { ...SUMMARY, key: 'idle', title: 'Idle' }],
    [],
    '/settings/permissions?role=sales',
  );
  const drawer = await openModule(user);
  const edit = within(drawer).getByRole('button', { name: /^Edit/u });
  await waitFor(() => expect(edit).toBeEnabled());
  await user.click(edit);
  expect(screen.getByText('1 module changed')).toBeVisible();
  const nav = within(
    screen.getByRole('navigation', {
      name: enUS.permissionAdmin.role.listLabel,
    }),
  );
  await user.click(nav.getByRole('button', { name: /Idle/u }));
  // The guard asks at once, and nothing moved: the address, the role and the draft stay.
  const dialog = await screen.findByRole('alertdialog');
  expect(screen.getByTestId('address').textContent).toContain('role=sales');
  expect(
    nav.getByRole('button', { name: /Sales/u, hidden: true }),
  ).toHaveAttribute('aria-current', 'page');
  await user.click(
    within(dialog).getByRole('button', { name: /^(Keep|Stay|Cancel)/u }),
  );
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(screen.getByText('1 module changed')).toBeVisible();
  expect(screen.getByTestId('address').textContent).toContain('role=sales');
});

it('leaves the history when the Permissions tab is picked again: one tab body at a time', async () => {
  const user = userEvent.setup();
  await renderPage(
    (call) =>
      call.path === 'erp/permissions/log'
        ? { data: [], meta: { nextCursor: null } }
        : { data: [] },
    undefined,
    undefined,
    [],
    '/settings/permissions?role=sales&sub=log',
  );
  const history = () => screen.queryByText(/Time range/u);
  await user.click(await screen.findByRole('tab', { name: /^Permissions/u }));
  await waitFor(() =>
    expect(screen.getByTestId('address').textContent).not.toContain('sub=log'),
  );
  await screen.findByRole('button', { name: /^Grid$/u });
  expect(history()).toBeNull();
});
