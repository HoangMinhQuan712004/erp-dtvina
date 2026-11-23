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
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { addFilter, chipTexts } from './filter-chips.js';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import OrganizationPage from '../../client/pages/settings/organization/index.js';
import {
  branchDeletable,
  buildTree,
  canDrop,
  CHART_CARD,
  chartLayout,
  codeProblemOf,
  dropPositionAt,
  orgFigures,
  subtreeOf,
  totalMembers,
  unitTone,
  visibleUnits,
  type OrgUnitRow,
} from '../../client/pages/settings/organization/model.js';
import { toneOf } from '../../client/components/tone.js';
import UnitEditDialog from '../../client/pages/settings/organization/unit-edit.js';
import UnitCreateDialog from '../../client/pages/settings/organization/unit-form.js';
import enUS from '../../client/locales/en-US.js';

const namespace = '@nocobase/organization-page-test';
const namespaces = {
  // Step and type titles are translation keys of the application.
  [namespace]: {
    'en-US': async () => ({
      default: { ...enUS, tests: { job: 'Make the job', quote: 'Quotation' } },
    }),
  },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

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
/** Phòng 1–5 of docs/design/organization.md, with Phòng 3 archived. */
const UNITS = [
  unit('p1', null, { head: { id: 'an', name: 'An' } }),
  unit('p2', 'p1', {
    head: { id: 'binh', name: 'Bình' },
    deputies: [{ id: 'bao', name: 'Bảo' }],
  }),
  unit('p3', 'p2', { active: false, effective: false }),
  unit('p4', 'p2'),
  unit('p5', 'p4', { memberCount: 1 }),
];

const permissions = (grants: readonly string[]) => ({
  data: {
    unrestricted: false,
    permissions: grants.map((grant) => {
      const [type, id, action] = grant.split(':');
      return { resource: { type, id }, actions: [action] };
    }),
  },
});

const failure = (reason: string, status = 400) =>
  new Response(
    JSON.stringify({
      error: {
        status: 'FAILED_PRECONDITION',
        reason,
        domain: 'organization',
        message: reason,
      },
    }),
    { status, headers: { 'content-type': 'application/json' } },
  );

async function renderPage(
  route: string,
  answer: (call: ApiCall) => unknown,
  grants?: readonly string[],
) {
  const calls: ApiCall[] = [];
  await renderWithApp(
    <Routes>
      <Route path='/settings/organization' element={<OrganizationPage />}>
        <Route path='units/new' element={<UnitCreateDialog />} />
        <Route path='units/:unitId/edit' element={<UnitEditDialog />} />
      </Route>
    </Routes>,
    {
      route,
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        calls.push(call);
        if (call.path === 'authorization/permissions')
          return grants
            ? permissions(grants)
            : { data: { unrestricted: true, permissions: [] } };
        if (call.path.startsWith('me/tableSettings/')) return { data: null };
        if (call.path === 'org/units' && call.method === 'GET')
          return { data: UNITS };
        return answer(call);
      }),
    },
  );
  return calls;
}

let width = 1280;
beforeEach(() => {
  width = 1280;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: width < 768,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal('innerWidth', width);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const treeItems = () =>
  within(screen.getByRole('tree', { name: 'Unit tree' }))
    .getAllByRole('treeitem')
    .map((item) => item.querySelector('[title]')?.getAttribute('title'));
const detail = () => screen.getByRole('region', { name: 'Selected unit' });

it('opens two levels, keeps the selected chain open, expands all and shows archived units only when asked', async () => {
  const user = userEvent.setup();
  await renderPage('/settings/organization?unit=p2', () => ({ data: [] }));
  await screen.findByRole('tree', { name: 'Unit tree' });
  // p2 has sub-units, so it starts folded; the selection is marked and opened beside the tree.
  expect(treeItems()).toEqual(['Unit p1', 'Unit p2']);
  const selected = within(screen.getByRole('tree')).getAllByRole('treeitem')[1];
  expect(selected).toHaveAttribute('aria-selected', 'true');
  expect(selected).toHaveAttribute('aria-expanded', 'false');
  expect(
    within(detail()).getByRole('heading', { name: 'Unit p2' }),
  ).toBeInTheDocument();
  // Head and deputy as people, not a form.
  expect(within(detail()).getByText('Bình')).toBeInTheDocument();
  expect(within(detail()).getByText('Bảo')).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Expand all' }));
  expect(treeItems()).toEqual(['Unit p1', 'Unit p2', 'Unit p4', 'Unit p5']);
  await user.click(screen.getByRole('switch', { name: 'Show archived (1)' }));
  expect(treeItems()).toEqual([
    'Unit p1',
    'Unit p2',
    'Unit p3',
    'Unit p4',
    'Unit p5',
  ]);
});

it('finds units without accents by name, code or head, and moves through the tree with the keyboard', async () => {
  const user = userEvent.setup();
  await renderPage('/settings/organization', () => ({ data: [] }));
  await screen.findByRole('tree');
  await user.type(
    screen.getByRole('searchbox', { name: 'Search name, code or head' }),
    'binh',
  );
  // Bình heads p2: p2 matches, p1 stays as the way to it.
  expect(treeItems()).toEqual(['Unit p1', 'Unit p2']);
  await user.clear(screen.getByRole('searchbox'));

  const first = within(screen.getByRole('tree')).getAllByRole('treeitem')[0];
  first.focus();
  await user.keyboard('{ArrowDown}');
  expect(document.activeElement?.querySelector('[title]')).toHaveAttribute(
    'title',
    'Unit p2',
  );
  await user.keyboard('{ArrowRight}');
  expect(treeItems()).toEqual(['Unit p1', 'Unit p2', 'Unit p4']);
  await user.keyboard('{Enter}');
  expect(
    await within(detail()).findByRole('heading', { name: 'Unit p2' }),
  ).toBeInTheDocument();
  // Shift+F10 opens the row's menu without the mouse.
  await user.keyboard('{Shift>}{F10}{/Shift}');
  expect(
    await screen.findByRole('menuitem', { name: 'Add sub-unit' }),
  ).toBeInTheDocument();
});

it('shows a phone one pane at a time: the picked unit in place of the tree, with a way back', async () => {
  const user = userEvent.setup();
  width = 390;
  vi.stubGlobal('innerWidth', width);
  await renderPage('/settings/organization?unit=p2&view=chart', () => ({
    data: [],
  }));
  // The chart is not offered on a phone; the address still asks for it and the tree view answers.
  expect(
    await screen.findByRole('heading', { name: 'Unit p2' }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('tree')).not.toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: 'Chart' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Unit tree' }));
  expect(await screen.findByRole('tree')).toBeInTheDocument();
});

it('has no figure tiles and filters the table by conditions, also from the tree', async () => {
  const user = userEvent.setup();
  await renderPage('/settings/organization', () => ({ data: [] }));
  await screen.findByRole('tree');
  // A working page: no figures over the views (docs/design/table.md, "Số liệu trên trang danh sách").
  expect(document.querySelector('[data-slot="stat-tile"]')).toBeNull();
  expect(document.querySelector('[data-slot="stat-strip"]')).toBeNull();
  // From the tree, a condition opens the table filtered by it.
  const head = await addFilter('Has a head', user);
  await user.click(within(head).getByRole('button', { name: 'No' }));
  const table = await screen.findByRole('table');
  const names = () =>
    within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('link')[0]?.textContent);
  expect(names()).toEqual(['Unit p4', 'Unit p5']);
  await user.keyboard('{Escape}');
  expect(chipTexts()).toEqual(['Has a head No']);
  // Archived units show only once "State" asks for them.
  await user.click(
    screen.getByRole('button', { name: 'Remove filter: Has a head: No' }),
  );
  const state = await addFilter('State', user);
  await user.click(within(state).getByRole('option', { name: 'Archived' }));
  await waitFor(() => expect(names()).toEqual(['Unit p3']));
});

it('lets a viewer with read only look, without adding, editing, dragging or the roles tab', async () => {
  await renderPage('/settings/organization?unit=p2', () => ({ data: [] }), [
    'settings:org.units:read',
  ]);
  await within(
    await screen.findByRole('region', { name: 'Selected unit' }),
  ).findByRole('heading', { name: 'Unit p2' });
  expect(
    screen.queryByRole('button', { name: 'Add unit' }),
  ).not.toBeInTheDocument();
  expect(
    within(detail()).queryByRole('button', { name: 'Edit' }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: 'Roles' })).not.toBeInTheDocument();
  expect(
    within(screen.getByRole('tree')).getAllByRole('treeitem')[0],
  ).toHaveAttribute('draggable', 'false');
});

it('never shows a unit Roles tab, even to a viewer who may assign roles', async () => {
  // Roles are given in Roles › Recipients; the unit only shows them in Overview.
  await renderPage('/settings/organization?unit=p2', () => ({ data: [] }), [
    'settings:org.units:read',
    'settings:authorization.permission-sets:read',
    'settings:authorization.permission-sets:assign',
  ]);
  await within(
    await screen.findByRole('region', { name: 'Selected unit' }),
  ).findByRole('heading', { name: 'Unit p2' });
  expect(screen.queryByRole('tab', { name: 'Roles' })).not.toBeInTheDocument();
});

const INTAKE = (dispatchers: { id: string; name: string }[] = []) => ({
  data: {
    unitId: 'p2',
    mode: 'dispatch',
    assignee: null,
    autoMode: null,
    dispatchers: [
      { id: 'binh', name: 'Bình', default: true },
      { id: 'bao', name: 'Bảo', default: true },
      ...dispatchers.map((person) => ({ ...person, default: false })),
    ],
    autoAssignees: [],
    members: [],
  },
});

it('has no Roles tab and shows the roles a unit gives read-only in Overview, each linking to Roles', async () => {
  const calls = await renderPage(
    '/settings/organization?unit=p2',
    (call) => {
      if (call.path === 'erp/permissions/units/p2/roles')
        return {
          data: {
            held: [{ key: 'm1', title: 'Members', tone: null, everyone: true }],
            assignable: [{ key: 'r1', title: 'Sales', tone: null }],
          },
        };
      if (call.path === 'work/units/p2/intake')
        return INTAKE([{ id: 'cuong', name: 'Cường' }]);
      return { data: [] };
    },
    [
      'settings:org.units:read',
      'user:*:assign-role',
      'settings:authorization.permission-sets:read',
    ],
  );
  expect(
    await screen.findByRole('link', { name: 'Open the recipients of Members' }),
  ).toHaveAttribute('href', '/settings/permissions?role=m1&sub=assignees');
  expect(screen.queryByRole('tab', { name: 'Roles' })).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Assign to unit' }),
  ).not.toBeInTheDocument();
  // Dispatchers added besides the head and deputies are listed, changed in Members.
  expect(await within(detail()).findByText('Cường')).toBeInTheDocument();
  expect(
    within(detail()).getByRole('button', { name: 'Change in Members' }),
  ).toBeInTheDocument();
  expect(calls.some((call) => call.method !== 'GET')).toBe(false);
});

it('lists heads, deputies and dispatchers who are not members with their position', async () => {
  await renderPage('/settings/organization?unit=p2&tab=members', (call) => {
    if (call.path === 'org/units/p2/members' && call.method === 'GET')
      return {
        data: [
          {
            id: 'bao',
            name: 'Bảo',
            email: 'bao@example.test',
            isPrimary: true,
            title: null,
            disabled: false,
          },
          {
            id: 'dat',
            name: 'Đạt',
            email: 'dat@example.test',
            isPrimary: true,
            title: 'Kế toán',
            disabled: false,
          },
        ],
      };
    if (call.path === 'work/units/p2/intake')
      return INTAKE([{ id: 'cuong', name: 'Cường' }]);
    return { data: [] };
  });
  const table = await screen.findByRole('table');
  await within(table).findByText('Cường');
  expect(
    within(table).getByRole('columnheader', { name: /Position/ }),
  ).toBeInTheDocument();
  const row = (name: string) =>
    within(table).getByText(name).closest('tr') as HTMLElement;
  expect(within(row('Bình')).getByText('Head')).toBeInTheDocument();
  expect(within(row('Bình')).getByText('not a member')).toBeInTheDocument();
  expect(within(row('Bảo')).getByText('Deputy')).toBeInTheDocument();
  expect(
    within(row('Bảo')).queryByText('not a member'),
  ).not.toBeInTheDocument();
  expect(within(row('Cường')).getByText('Dispatcher')).toBeInTheDocument();
  expect(within(row('Đạt')).getByText('Member')).toBeInTheDocument();
});

it('makes a member deputy at once and puts the old head and deputies back from Undo', async () => {
  const user = userEvent.setup();
  const view = await renderPage(
    '/settings/organization?unit=p2&tab=members',
    (call) => {
      if (call.path === 'org/units/p2/members' && call.method === 'GET')
        return {
          data: [
            {
              id: 'dat',
              name: 'Đạt',
              email: 'dat@example.test',
              isPrimary: true,
              title: null,
              disabled: false,
            },
          ],
        };
      if (call.path === 'work/units/p2/intake') return INTAKE();
      if (call.method === 'PATCH') return { data: {} };
      return { data: [] };
    },
  );
  const table = await screen.findByRole('table');
  await within(table).findByText('Đạt');
  await user.click(
    within(table).getByRole('button', { name: 'Actions for Đạt' }),
  );
  await user.click(
    await screen.findByRole('menuitem', { name: 'Add as deputy' }),
  );
  await waitFor(() =>
    expect(view.find((call) => call.method === 'PATCH')).toMatchObject({
      path: 'org/units/p2',
      json: { headId: 'binh', deputyIds: ['bao', 'dat'] },
    }),
  );
  await screen.findByText('Đạt is now a deputy of Unit p2');
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() =>
    expect(view.filter((call) => call.method === 'PATCH')[1]).toMatchObject({
      path: 'org/units/p2',
      json: { headId: 'binh', deputyIds: ['bao'] },
    }),
  );
  expect(await screen.findByText('Undone')).toBeInTheDocument();
});

it('asks before replacing the head and sends the new head without them as deputy', async () => {
  const user = userEvent.setup();
  const view = await renderPage(
    '/settings/organization?unit=p2&tab=members',
    (call) => {
      if (call.path === 'org/units/p2/members' && call.method === 'GET')
        return { data: [] };
      if (call.path === 'work/units/p2/intake') return INTAKE();
      if (call.method === 'PATCH') return { data: {} };
      return { data: [] };
    },
  );
  const table = await screen.findByRole('table');
  await within(table).findByText('Bảo');
  await user.click(
    within(table).getByRole('button', { name: 'Actions for Bảo' }),
  );
  await user.click(await screen.findByRole('menuitem', { name: 'Make head' }));
  const dialog = await screen.findByRole('alertdialog', {
    name: 'Change the head of Unit p2?',
  });
  expect(view.some((call) => call.method === 'PATCH')).toBe(false);
  await user.click(within(dialog).getByRole('button', { name: 'Make head' }));
  await waitFor(() =>
    expect(view.find((call) => call.method === 'PATCH')).toMatchObject({
      json: { headId: 'bao', deputyIds: [] },
    }),
  );
});

it('adds a dispatcher through the unit intake, keeping its mode', async () => {
  const user = userEvent.setup();
  const view = await renderPage(
    '/settings/organization?unit=p2&tab=members',
    (call) => {
      if (call.path === 'org/units/p2/members' && call.method === 'GET')
        return {
          data: [
            {
              id: 'dat',
              name: 'Đạt',
              email: 'dat@example.test',
              isPrimary: true,
              title: null,
              disabled: false,
            },
          ],
        };
      if (call.path === 'work/units/p2/intake' && call.method === 'GET')
        return INTAKE([{ id: 'cuong', name: 'Cường' }]);
      if (call.method === 'PUT') return { data: {} };
      return { data: [] };
    },
  );
  const table = await screen.findByRole('table');
  await within(table).findByText('Đạt');
  await user.click(
    within(table).getByRole('button', { name: 'Actions for Đạt' }),
  );
  await user.click(
    await screen.findByRole('menuitem', { name: 'Add as dispatcher' }),
  );
  await waitFor(() =>
    expect(view.find((call) => call.method === 'PUT')).toMatchObject({
      path: 'work/units/p2/intake',
      json: {
        mode: 'dispatch',
        dispatcherIds: ['cuong', 'dat'],
      },
    }),
  );
});

it('lists the steps that send work to the unit in Work intake, each linked to Processes', async () => {
  await renderPage('/settings/organization?unit=p2&tab=work', (call) => {
    if (call.path === 'work/units/p2/intake') return INTAKE();
    if (call.path === 'work/units/p2/steps')
      return {
        data: [
          {
            id: 'quote:main',
            sourceType: 'quote',
            partKey: 'main',
            targetType: 'job',
            title: 'tests.job',
            on: 'approved',
            splitLines: false,
            enabled: true,
            targetRule: 'fixed',
            targetUnitId: 'p2',
            targetUnitTitle: 'Unit p2',
            targetUnitIntake: 'dispatch',
            targetField: null,
            dispatchDueHours: null,
            workDueHours: null,
            version: 1,
            updatedAt: null,
            unitFields: [],
          },
        ],
      };
    if (call.path === 'process/types')
      return { data: [{ type: 'quote', title: 'tests.quote' }] };
    return { data: [] };
  });
  expect(
    await screen.findByText('Steps that send work here'),
  ).toBeInTheDocument();
  expect(await screen.findByText('Make the job')).toBeInTheDocument();
  expect(
    await screen.findByText('From Quotation, when Approved'),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: 'Open in Processes' }),
  ).toHaveAttribute('href', '/settings/process/definitions/quote');
});

it('shows dispatchers read-only in Work intake, changed in Members', async () => {
  const user = userEvent.setup();
  await renderPage('/settings/organization?unit=p2&tab=work', (call) => {
    if (call.path === 'work/units/p2/intake')
      return INTAKE([{ id: 'cuong', name: 'Cường' }]);
    return { data: [] };
  });
  const panel = await screen.findByRole('tabpanel');
  await within(panel).findByText('Cường');
  expect(within(panel).getByText('Added')).toBeInTheDocument();
  expect(
    within(panel).queryByRole('combobox', { name: 'Other dispatchers' }),
  ).not.toBeInTheDocument();
  await user.click(
    within(panel).getByRole('button', { name: 'Change in Members' }),
  );
  expect(
    await screen.findByRole('tab', { name: /^Members/, selected: true }),
  ).toBeInTheDocument();
});

it('suggests the code from the name, never rewrites a typed one, and goes on with the same parent', async () => {
  const user = userEvent.setup();
  const calls = await renderPage('/settings/organization?unit=p1', (call) => {
    if (call.path === 'erp/codes/suggest')
      return { data: { code: 'KT', rule: '' } };
    if (call.path === 'erp/codes/check')
      return {
        data: { valid: true, problem: null, characters: [], taken: false },
      };
    if (call.path === 'org/units' && call.method === 'POST')
      return new Response(JSON.stringify({ data: {} }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      });
    return { data: [] };
  });
  await screen.findByRole('tree');
  // The header's action (the page header also renders it for small screens).
  await user.click(screen.getAllByRole('button', { name: 'Add unit' })[0]!);
  const dialog = await screen.findByRole('dialog', { name: 'Add unit' });
  const name = within(dialog).getByLabelText('Name');
  const code = within(dialog).getByLabelText('Code');
  await user.type(name, 'Kế toán');
  await waitFor(() => expect(code).toHaveValue('KT'));
  await user.click(
    within(dialog).getByRole('button', { name: 'Create and add another' }),
  );
  await waitFor(() =>
    expect(
      calls.find((call) => call.method === 'POST' && call.path === 'org/units')
        ?.json,
    ).toEqual({ id: 'KT', title: 'Kế toán', parentId: 'p1' }),
  );
  // Still open, with the same parent and an empty name for the next sibling.
  await waitFor(() => expect(name).toHaveValue(''));
  expect(screen.getByRole('dialog', { name: 'Add unit' })).toBeInTheDocument();

  // A typed code is kept as typed, and the error names what is not accepted.
  await user.type(code, 'Kế toán');
  expect(code).toHaveValue('Kế toán');
  expect(await within(dialog).findByText(/^Not accepted: /u)).toHaveTextContent(
    '"ế", space, "á"',
  );
  await user.type(name, 'Nhân sự');
  expect(code).toHaveValue('Kế toán');
});

// The real check judges the requested set together, so the parent's own row can read deletable; both shapes must
// still delete the whole branch, never the parent alone.
it.each([false, true])(
  'deletes a never-used branch after listing every unit in it (parent row deletable: %s)',
  async (parentDeletable) => {
    const user = userEvent.setup();
    const calls = await renderPage('/settings/organization?unit=p4', (call) => {
      if (call.path === 'org/units/deletionCheck')
        return {
          data: [
            {
              id: 'p4',
              title: 'Unit p4',
              deletable: parentDeletable,
              reasons: parentDeletable ? [] : ['HAS_CHILDREN'],
              archivable: true,
            },
            {
              id: 'p5',
              title: 'Unit p5',
              deletable: true,
              reasons: [],
              archivable: true,
            },
          ],
        };
      if (call.path === 'org/units/delete')
        return {
          data: [
            {
              id: 'p5',
              title: 'Unit p5',
              deletable: true,
              reasons: [],
              archivable: true,
              deleted: true,
            },
            {
              id: 'p4',
              title: 'Unit p4',
              deletable: true,
              reasons: [],
              archivable: true,
              deleted: true,
            },
          ],
        };
      return { data: [] };
    });
    await within(
      await screen.findByRole('region', { name: 'Selected unit' }),
    ).findByRole('heading', { name: 'Unit p4' });
    await user.click(
      within(detail()).getByRole('button', { name: 'Actions for Unit p4' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Delete Unit p4 and 1 sub-unit?',
    });
    expect(within(dialog).getByText('Unit p5')).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole('button', { name: 'Delete 2 units' }),
    );
    await waitFor(() =>
      expect(
        calls.find((call) => call.path === 'org/units/delete')?.json,
      ).toEqual({ unitIds: ['p4', 'p5'] }),
    );
  },
);

it('explains why a used unit stays and offers to archive it instead', async () => {
  const user = userEvent.setup();
  const calls = await renderPage('/settings/organization?unit=p5', (call) => {
    if (call.path === 'org/units/deletionCheck')
      return {
        data: [
          {
            id: 'p5',
            title: 'Unit p5',
            deletable: false,
            reasons: ['HAS_PEOPLE', 'HAD_PEOPLE'],
            archivable: true,
          },
        ],
      };
    return new Response(null, { status: 204 });
  });
  await within(
    await screen.findByRole('region', { name: 'Selected unit' }),
  ).findByRole('heading', { name: 'Unit p5' });
  await user.click(
    within(detail()).getByRole('button', { name: 'Actions for Unit p5' }),
  );
  await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
  const dialog = await screen.findByRole('alertdialog', {
    name: 'Unit p5 cannot be deleted',
  });
  expect(within(dialog).getByText('Had members before')).toBeInTheDocument();
  expect(calls.some((call) => call.path === 'org/units/delete')).toBe(false);
  await user.click(
    within(dialog).getByRole('button', { name: 'Archive instead' }),
  );
  // The button says what happens; archiving loses nothing and can be restored.
  await waitFor(() =>
    expect(
      calls.find((call) => call.path === 'org/units/p5/active'),
    ).toMatchObject({ method: 'PUT', json: { active: false } }),
  );
});

it('says whose primary unit moves before making this unit primary', async () => {
  const user = userEvent.setup();
  const calls = await renderPage(
    '/settings/organization?unit=p5&tab=members',
    (call) => {
      if (call.path === 'org/units/p5/members' && call.method === 'GET')
        return {
          data: [
            {
              id: 'dat',
              name: 'Đạt',
              email: 'dat@example.test',
              isPrimary: false,
              title: 'Kế toán',
              disabled: false,
            },
          ],
        };
      if (call.path === 'org/primaryUnits')
        return { data: [{ userId: 'dat', unitId: 'p1', title: 'Unit p1' }] };
      if (call.path === 'org/units/p5/members/dat/primary')
        return {
          data: {
            replacedPrimary: [
              { userId: 'dat', unitId: 'p1', title: 'Unit p1' },
            ],
          },
        };
      return { data: [] };
    },
  );
  const table = await screen.findByRole('table');
  await within(table).findByText('Kế toán');
  await user.click(
    within(table).getByRole('button', { name: 'Actions for Đạt' }),
  );
  await user.click(
    await screen.findByRole('menuitem', { name: 'Make primary unit' }),
  );
  const dialog = await screen.findByRole('alertdialog', {
    name: "Change 1 person's primary unit?",
  });
  expect(
    within(dialog).getByText('Đạt: from Unit p1 to Unit p5'),
  ).toBeInTheDocument();
  expect(calls.some((call) => call.method === 'PUT')).toBe(false);
  await user.click(
    within(dialog).getByRole('button', { name: 'Change primary unit' }),
  );
  await waitFor(() =>
    expect(
      calls.some(
        (call) =>
          call.method === 'PUT' &&
          call.path === 'org/units/p5/members/dat/primary',
      ),
    ).toBe(true),
  );
});

it('edits a unit without head or deputy fields and still explains a refused head and deputy pair', async () => {
  const user = userEvent.setup();
  await renderPage('/settings/organization/units/p2/edit?unit=p2', (call) => {
    if (call.method === 'PATCH') return failure('HEAD_IS_DEPUTY');
    return { data: [] };
  });
  const dialog = await screen.findByRole('dialog', { name: 'Edit Unit p2' });
  const name = within(dialog).getByLabelText('Name');
  expect(within(dialog).getByLabelText('Code')).toHaveAttribute('readonly');
  // Heads and deputies are set in the unit's Members.
  expect(within(dialog).queryByLabelText('Head')).not.toBeInTheDocument();
  expect(within(dialog).queryByLabelText('Deputies')).not.toBeInTheDocument();
  await user.clear(name);
  await user.type(name, 'Phòng 2 mới');
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  expect(
    await within(dialog).findByText(
      'The head of a unit cannot also be one of its deputies.',
    ),
  ).toBeInTheDocument();
});

it('moves a dragged unit beside or into another, asking only when the parent changes', async () => {
  const user = userEvent.setup();
  const calls = await renderPage(
    '/settings/organization',
    () => new Response(null, { status: 204 }),
  );
  await screen.findByRole('tree');
  await user.click(screen.getByRole('button', { name: 'Expand all' }));
  const item = (name: string) =>
    within(screen.getByRole('tree'))
      .getAllByRole('treeitem')
      .find((row) => row.querySelector(`[title="${name}"]`)) as HTMLElement;
  const data = new Map<string, string>();
  const dataTransfer = {
    types: [] as string[],
    setData: (type: string, value: string) => {
      data.set(type, value);
      dataTransfer.types = [...data.keys()];
    },
    getData: (type: string) => data.get(type) ?? '',
    dropEffect: 'none',
    effectAllowed: 'all',
  };
  const box = (element: HTMLElement) =>
    (element.getBoundingClientRect = () =>
      ({
        top: 0,
        height: 40,
        bottom: 40,
        left: 0,
        right: 300,
        width: 300,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect);
  for (const name of ['Unit p1', 'Unit p2', 'Unit p4', 'Unit p5'])
    box(item(name));

  // p5 sits below p2: hovering it in the middle offers nothing.
  fireEvent.dragStart(item('Unit p2'), { dataTransfer });
  fireEvent.dragOver(item('Unit p5'), { dataTransfer, clientY: 20 });
  expect(item('Unit p5')).not.toHaveAttribute('data-drop');
  fireEvent.dragEnd(item('Unit p2'), { dataTransfer });

  // Into p1 changes the parent: confirmed first.
  fireEvent.dragStart(item('Unit p4'), { dataTransfer });
  fireEvent.dragOver(item('Unit p1'), { dataTransfer, clientY: 20 });
  expect(item('Unit p1')).toHaveAttribute('data-drop', 'into');
  fireEvent.drop(item('Unit p1'), { dataTransfer });
  const dialog = await screen.findByRole('alertdialog', {
    name: 'Move Unit p4 under Unit p1?',
  });
  expect(calls.some((call) => call.path.endsWith('/move'))).toBe(false);
  await user.click(within(dialog).getByRole('button', { name: 'Move' }));
  await waitFor(() =>
    expect(
      calls.find((call) => call.path === 'org/units/p4/move'),
    ).toMatchObject({
      method: 'POST',
      json: { targetId: 'p1', position: 'into' },
    }),
  );
});

describe('model', () => {
  const tree = buildTree(UNITS);

  it('computes subtrees, the visible set and the figures', () => {
    expect([...subtreeOf(tree, 'p2')].sort()).toEqual(['p2', 'p3', 'p4', 'p5']);
    expect(visibleUnits(tree, '', true)).toBeUndefined();
    // The selected unit stays visible even when archived.
    expect(visibleUnits(tree, '', false, 'p3')?.has('p3')).toBe(true);
    expect(visibleUnits(tree, '', false)?.has('p3')).toBe(false);
    expect(orgFigures(tree)).toMatchObject({
      units: 4,
      blocks: 1,
      noHead: 2,
      empty: 0,
      archived: 1,
    });
  });

  it('tells before, inside and after apart and never offers a cycle', () => {
    expect(dropPositionAt(5, 40)).toBe('before');
    expect(dropPositionAt(20, 40)).toBe('into');
    expect(dropPositionAt(35, 40)).toBe('after');
    expect(canDrop(tree, 'p2', 'p5', 'into')).toBe(false);
    expect(canDrop(tree, 'p2', 'p5', 'before')).toBe(false);
    expect(canDrop(tree, 'p4', 'p2', 'into')).toBe(false);
    expect(canDrop(tree, 'p4', 'p1', 'into')).toBe(true);
    expect(canDrop(tree, 'p4', 'p2', 'before')).toBe(true);
    expect(canDrop(tree, 'p1', null, 'into')).toBe(false);
    expect(canDrop(tree, 'p4', null, 'into')).toBe(true);
  });

  it('centres each parent over its children in the chart', () => {
    const wide = buildTree([
      unit('r', null),
      unit('a', 'r'),
      unit('b', 'r'),
      unit('c', 'r'),
    ]);
    const layout = chartLayout(wide, () => true, new Set());
    const at = (id: string) => layout.nodes.find((node) => node.id === id)!;
    expect(at('r').x).toBe(at('b').x);
    expect(at('a').y).toBe(CHART_CARD.height + CHART_CARD.gapY);
    expect(layout.edges).toHaveLength(3);
    const folded = chartLayout(wide, () => true, new Set(['r']));
    expect(folded.nodes).toHaveLength(1);
    expect(folded.nodes[0]?.hiddenChildren).toBe(3);
  });

  it('colours a branch by the tone picked for its top-level unit, else by the hash', () => {
    const picked = buildTree([
      unit('r', null, { tone: 'violet' }),
      unit('a', 'r', { tone: 'amber' }),
      unit('q', null, { tone: null }),
    ]);
    expect(unitTone(picked, 'r')).toBe('violet');
    // A sub-unit's own stored tone is not shown: the branch reads as one block.
    expect(unitTone(picked, 'a')).toBe('violet');
    expect(unitTone(picked, 'q')).toBe(toneOf('q'));
  });

  it('counts a branch by the people the server counted once, summing only without it', () => {
    const counted = buildTree([
      unit('r', null, { memberCount: 1, subtreeMemberCount: 2 }),
      unit('a', 'r', { memberCount: 2 }),
    ]);
    expect(totalMembers(counted, 'r')).toBe(2);
    expect(totalMembers(counted, 'a')).toBe(2);
    expect(
      totalMembers(
        buildTree([
          unit('r', null, { memberCount: 1 }),
          unit('a', 'r', { memberCount: 2 }),
        ]),
        'r',
      ),
    ).toBe(3);
  });

  it('deletes a branch only when nothing in it was used', () => {
    const row = (id: string, reasons: string[]) => ({
      id,
      title: id,
      deletable: reasons.length === 0,
      reasons,
      archivable: true,
    });
    expect(branchDeletable([row('a', ['HAS_CHILDREN']), row('b', [])])).toBe(
      true,
    );
    expect(
      branchDeletable([row('a', ['HAS_CHILDREN']), row('b', ['HAD_PEOPLE'])]),
    ).toBe(false);
    expect(
      branchDeletable([
        row('a', ['HAS_CHILDREN', 'HAS_ROLE_ASSIGNMENTS']),
        row('b', []),
      ]),
    ).toBe(false);
  });

  it('checks a code without rewriting it', () => {
    expect(codeProblemOf('FIN.AP')).toEqual({ problem: null, characters: [] });
    expect(codeProblemOf('Kế toán')).toEqual({
      problem: 'BAD_CHARACTERS',
      characters: ['ế', ' ', 'á'],
    });
    expect(codeProblemOf('.FIN').problem).toBe('BAD_START');
    expect(codeProblemOf('A'.repeat(65)).problem).toBe('TOO_LONG');
    expect(codeProblemOf('').problem).toBe('EMPTY');
  });
});
