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
  type MemberRow,
  type OrgUnitRow,
} from '../../client/pages/settings/organization/model.js';
import { toneOf } from '../../client/components/tone.js';
import UnitEditDialog from '../../client/pages/settings/organization/unit-edit.js';
import UnitCreateDialog from '../../client/pages/settings/organization/unit-form.js';
import enUS from '../../client/locales/en-US.js';

/**
 * System settings › Tổ chức on the list-and-detail pattern (docs/design/organization-ui.md, session T-C1): the tree,
 * the unit header and its menu, Thành viên by page, the dialogs, the phone's two screens and old links.
 */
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

/** A row of `GET /org/units/:unitId/members` in page mode. */
const member = (
  id: string,
  name: string,
  overrides: Partial<MemberRow> = {},
): MemberRow => ({
  id,
  name,
  username: id,
  email: `${id}@example.test`,
  disabled: false,
  unitId: 'p2',
  unitTitle: 'Unit p2',
  isMember: true,
  isPrimary: true,
  title: null,
  positions: [],
  primaryUnit: { id: 'p2', title: 'Unit p2' },
  ...overrides,
});
const membersPage = (rows: readonly MemberRow[]) => ({
  data: rows,
  meta: {
    limit: 50,
    offset: 0,
    hasMore: false,
    counts: {
      all: rows.length,
      head: rows.filter((row) => row.positions.includes('head')).length,
      deputy: rows.filter((row) => row.positions.includes('deputy')).length,
      dispatcher: rows.filter((row) => row.positions.includes('dispatcher'))
        .length,
      lead: rows.filter((row) => row.positions.length).length,
      secondary: 0,
      nonMember: rows.filter((row) => !row.isMember).length,
      disabled: 0,
    },
  },
});
/** Bình heads Unit p2 without being a member, Bảo deputises and is one, Cường dispatches, Đạt is a member. */
const P2_PEOPLE = [
  member('binh', 'Bình', {
    isMember: false,
    isPrimary: false,
    positions: ['head'],
    primaryUnit: { id: 'p1', title: 'Unit p1' },
  }),
  member('bao', 'Bảo', { positions: ['deputy'] }),
  member('cuong', 'Cường', {
    isMember: false,
    isPrimary: false,
    positions: ['dispatcher'],
    primaryUnit: null,
  }),
  member('dat', 'Đạt', { title: 'Kế toán' }),
];

async function renderPage(
  route: string,
  answer: (call: ApiCall) => unknown,
  grants?: readonly string[],
  /** The people in no unit, as `GET /org/people?noUnit=true` lists them. */
  noUnit: readonly unknown[] = [],
) {
  const calls: ApiCall[] = [];
  await renderWithApp(
    <Routes>
      <Route path='/settings/organization' element={<OrganizationPage />}>
        <Route path='units/new' element={<UnitCreateDialog />} />
        <Route path='units/edit/:unitId' element={<UnitEditDialog />} />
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
        if (call.path === 'org/people' && call.query.noUnit === 'true')
          return {
            data: noUnit,
            meta: { limit: 50, offset: 0, hasMore: false },
          };
        return answer(call);
      }),
    },
  );
  return calls;
}

/** Makes `matchMedia` answer for a screen of this width, with a mouse unless `touch`. */
function screenWidth(width: number, touch = false) {
  vi.stubGlobal('matchMedia', (query: string) => {
    const min = /min-width:\s*(\d+)px/u.exec(query);
    const max = /max-width:\s*(\d+)px/u.exec(query);
    const pointer = /pointer:\s*(fine|coarse)/u.exec(query);
    const matches =
      (!min || width >= Number(min[1])) &&
      (!max || width <= Number(max[1])) &&
      (!pointer || (pointer[1] === 'coarse') === touch);
    return {
      matches,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  });
  vi.stubGlobal('innerWidth', width);
}

beforeEach(() => screenWidth(1440));
afterEach(() => {
  vi.unstubAllGlobals();
});

const tree = () => screen.getByRole('tree', { name: 'Unit tree' });
const treeItems = () =>
  within(tree())
    .getAllByRole('treeitem')
    .map((item) => item.getAttribute('title'));
const treeItem = (name: string): HTMLElement => {
  const row = within(tree())
    .getAllByRole('treeitem')
    .find((item) => item.getAttribute('title') === name);
  if (!row) throw new Error(`No tree row named ${name}`);
  return row;
};
const unitHeading = (name: string) =>
  screen.findByRole('heading', { name, level: 2 });

it('lands an old link on the current address, opens the first two levels with the chain to the unit and keeps the tab across units', async () => {
  const user = userEvent.setup();
  await renderPage('/settings/organization?unit=p4&tab=members', (call) => {
    if (
      call.path === 'org/units/p4/members' ||
      call.path === 'org/units/p2/members'
    )
      return membersPage([]);
    return { data: [] };
  });
  await unitHeading('Unit p4');
  // p1 opens by default, p2 because p4 is selected; p3 is archived and hidden until the filter shows it.
  await waitFor(() =>
    expect(treeItems()).toEqual(['Unit p1', 'Unit p2', 'Unit p4']),
  );
  expect(treeItem('Unit p4')).toHaveAttribute('aria-selected', 'true');
  expect(
    screen.getByRole('tab', { name: /^Members/, selected: true }),
  ).toBeInTheDocument();
  await user.click(treeItem('Unit p2'));
  await unitHeading('Unit p2');
  expect(
    screen.getByRole('tab', { name: /^Members/, selected: true }),
  ).toBeInTheDocument();
  // The header names the code and the chain above it, each level a link.
  expect(screen.getByText('p2', { selector: 'code' })).toBeInTheDocument();
  expect(
    within(screen.getByRole('navigation', { name: 'Belongs to' })).getByRole(
      'button',
      { name: 'Unit p1' },
    ),
  ).toBeInTheDocument();
});

it('opens the first top-level unit on a wide screen and filters the tree to units without a head, jumping between them', async () => {
  const user = userEvent.setup();
  await renderPage('/settings/organization', () => ({ data: [] }));
  await unitHeading('Unit p1');
  await user.click(screen.getByRole('button', { name: 'Filter' }));
  await user.click(
    await screen.findByRole('menuitemcheckbox', { name: /Without a head/ }),
  );
  await user.keyboard('{Escape}');
  // p4 and p5 have no head: their branches open, the rest of the tree stays as the way to them.
  await waitFor(() => expect(treeItems()).toContain('Unit p5'));
  expect(screen.getByText('1/2 units without a head')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next result' }));
  expect(screen.getByText('2/2 units without a head')).toBeInTheDocument();
  await unitHeading('Unit p5');
});

it('finds a person from the tree search and opens their sheet with their units and the seats they hold elsewhere', async () => {
  const user = userEvent.setup();
  await renderPage('/settings/organization?u=p1', (call) => {
    if (call.path === 'org/people')
      return {
        data: [
          {
            id: 'binh',
            name: 'Bình',
            username: 'binh',
            email: 'binh@example.test',
            disabled: false,
            primaryUnit: { id: 'p1', title: 'Unit p1' },
            units: [
              {
                id: 'p1',
                title: 'Unit p1',
                isPrimary: true,
                effective: true,
                jobTitle: null,
              },
            ],
            positions: [
              {
                unitId: 'p2',
                unitTitle: 'Unit p2',
                position: 'head',
                effective: true,
              },
            ],
          },
        ],
        meta: { limit: 20, offset: 0, hasMore: false },
      };
    if (call.path === 'org/users/binh')
      return {
        data: {
          position: 'head',
          primaryUnitId: 'p1',
          units: [
            {
              id: 'p1',
              title: 'Unit p1',
              isPrimary: true,
              effective: true,
              jobTitle: 'Trưởng phòng',
            },
          ],
          headOf: [{ id: 'p2', title: 'Unit p2' }],
          deputyOf: [],
          dispatcherOf: [],
        },
      };
    return { data: [] };
  });
  await unitHeading('Unit p1');
  await user.type(
    screen.getByRole('searchbox', { name: 'Search units or people' }),
    'binh',
  );
  const person = await screen.findByRole('button', { name: /Bình/ });
  expect(screen.getByText('People (1)')).toBeInTheDocument();
  await user.click(person);
  const sheet = await screen.findByRole('dialog', { name: /Bình/ });
  expect(await within(sheet).findByText('Trưởng phòng')).toBeInTheDocument();
  expect(within(sheet).getByText('binh@example.test')).toBeInTheDocument();
  expect(
    within(sheet).getByRole('radio', { name: 'Make Unit p1 the primary unit' }),
  ).toBeChecked();
  // Head of Unit p2 without being a member there.
  expect(within(sheet).getByText('Holds a position in')).toBeInTheDocument();
  expect(
    within(sheet).getByRole('link', { name: /Open profile/ }),
  ).toHaveAttribute(
    'href',
    // The profile drawer opens over this page, its unit kept (owner, 2026-11-24).
    expect.stringMatching(/^\/settings\/organization\/users\/binh(\?|$)/u),
  );
  await user.click(within(sheet).getByRole('button', { name: 'Unit p2' }));
  await unitHeading('Unit p2');
});

it('shows a phone the tree and the unit as two screens, with a way back', async () => {
  const user = userEvent.setup();
  screenWidth(390, true);
  await renderPage('/settings/organization', () => ({ data: [] }));
  await screen.findByRole('tree', { name: 'Unit tree' });
  expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
  // No dragging under a finger.
  expect(treeItem('Unit p1')).toHaveAttribute('draggable', 'false');
  await user.click(treeItem('Unit p2'));
  await unitHeading('Unit p2');
  expect(screen.queryByRole('tree')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Unit tree' }));
  expect(
    await screen.findByRole('tree', { name: 'Unit tree' }),
  ).toBeInTheDocument();
});

it('lists the people of a unit by page with their positions, those holding a seat without being members marked', async () => {
  const calls = await renderPage(
    '/settings/organization?u=p2&t=members',
    (call) => {
      if (call.path === 'org/units/p2/members') return membersPage(P2_PEOPLE);
      return { data: [] };
    },
  );
  const table = await screen.findByRole('table');
  await within(table).findByText('Cường');
  const row = (name: string) =>
    within(table).getByText(name).closest('tr') as HTMLElement;
  expect(within(row('Bình')).getByText('Head')).toBeInTheDocument();
  expect(within(row('Bình')).getByText('not a member')).toBeInTheDocument();
  expect(within(row('Bảo')).getByText('Deputy')).toBeInTheDocument();
  expect(
    within(row('Bảo')).queryByText('not a member'),
  ).not.toBeInTheDocument();
  expect(within(row('Cường')).getByText('Dispatcher')).toBeInTheDocument();
  expect(within(row('Đạt')).getByText('Kế toán')).toBeInTheDocument();
  // One page of 50, with the counts of each position.
  expect(
    calls.find((call) => call.path === 'org/units/p2/members')?.query,
  ).toMatchObject({ limit: '50', offset: '0' });
  expect(
    screen.getByRole('button', { name: /Holding a position/, pressed: false }),
  ).toBeInTheDocument();
});

it('makes a member deputy at once and puts the old head and deputies back from Undo', async () => {
  const user = userEvent.setup();
  const calls = await renderPage(
    '/settings/organization?u=p2&t=members',
    (call) => {
      if (call.path === 'org/units/p2/members' && call.method === 'GET')
        return membersPage(P2_PEOPLE);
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
    expect(calls.find((call) => call.method === 'PATCH')).toMatchObject({
      path: 'org/units/p2',
      json: { headId: 'binh', deputyIds: ['bao', 'dat'] },
    }),
  );
  await screen.findByText('Đạt is now a deputy of Unit p2');
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() =>
    expect(calls.filter((call) => call.method === 'PATCH')[1]).toMatchObject({
      path: 'org/units/p2',
      json: { headId: 'binh', deputyIds: ['bao'] },
    }),
  );
});

it('asks before replacing the head and sends the new head without them as deputy', async () => {
  const user = userEvent.setup();
  const calls = await renderPage(
    '/settings/organization?u=p2&t=members',
    (call) => {
      if (call.path === 'org/units/p2/members' && call.method === 'GET')
        return membersPage(P2_PEOPLE);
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
  expect(calls.some((call) => call.method === 'PATCH')).toBe(false);
  await user.click(within(dialog).getByRole('button', { name: 'Change head' }));
  await waitFor(() =>
    expect(calls.find((call) => call.method === 'PATCH')).toMatchObject({
      json: { headId: 'bao', deputyIds: [] },
    }),
  );
});

it('adds a dispatcher through the unit intake, keeping its mode', async () => {
  const user = userEvent.setup();
  const calls = await renderPage(
    '/settings/organization?u=p2&t=members',
    (call) => {
      if (call.path === 'org/units/p2/members' && call.method === 'GET')
        return membersPage(P2_PEOPLE);
      if (call.path === 'work/units/p2/intake' && call.method === 'GET')
        return {
          data: {
            unitId: 'p2',
            mode: 'dispatch',
            assignee: null,
            autoMode: null,
            dispatchers: [
              { id: 'binh', name: 'Bình', default: true },
              { id: 'bao', name: 'Bảo', default: true },
              { id: 'cuong', name: 'Cường', default: false },
            ],
            autoAssignees: [],
            members: [],
          },
        };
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
    expect(calls.find((call) => call.method === 'PUT')).toMatchObject({
      path: 'work/units/p2/intake',
      json: { mode: 'dispatch', dispatcherIds: ['cuong', 'dat'] },
    }),
  );
});

it('moves members to another unit in one call, naming where they go', async () => {
  const user = userEvent.setup();
  const calls = await renderPage(
    '/settings/organization?u=p2&t=members',
    (call) => {
      if (call.path === 'org/units/p2/members' && call.method === 'GET')
        return membersPage(P2_PEOPLE);
      if (call.path === 'org/unitOptions')
        return {
          data: [
            {
              id: 'p4',
              title: 'Unit p4',
              parentId: 'p2',
              path: 'Unit p1 / Unit p2 / Unit p4',
              active: true,
              effective: true,
            },
          ],
        };
      if (call.path === 'org/units/p2/members/transfer')
        return { data: { moved: ['dat'], replacedPrimary: [] } };
      return { data: [] };
    },
  );
  const table = await screen.findByRole('table');
  await within(table).findByText('Đạt');
  await user.click(
    within(table).getByRole('button', { name: 'Actions for Đạt' }),
  );
  await user.click(
    await screen.findByRole('menuitem', { name: 'Move to another unit' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: /Put in a unit$/u,
  });
  await user.click(within(dialog).getByRole('combobox', { name: 'New unit' }));
  await user.click(await screen.findByRole('option', { name: /Unit p4/ }));
  expect(
    within(dialog).getByText(
      /Đạt move from Unit p2 to Unit p4, keeping their job title/,
    ),
  ).toBeInTheDocument();
  await user.click(within(dialog).getByRole('button', { name: 'Move' }));
  await waitFor(() =>
    expect(
      calls.find((call) => call.path === 'org/units/p2/members/transfer'),
    ).toMatchObject({
      method: 'POST',
      json: { userIds: ['dat'], targetId: 'p4' },
    }),
  );
});

it('adds members to the other unit and keeps them here when "Leave" is unticked', async () => {
  const user = userEvent.setup();
  const calls = await renderPage(
    '/settings/organization?u=p2&t=members',
    (call) => {
      if (call.path === 'org/units/p2/members' && call.method === 'GET')
        return membersPage(P2_PEOPLE);
      if (call.path === 'org/unitOptions')
        return {
          data: [
            {
              id: 'p4',
              title: 'Unit p4',
              parentId: 'p2',
              path: 'Unit p1 / Unit p2 / Unit p4',
              active: true,
              effective: true,
            },
          ],
        };
      if (call.path === 'org/units/p2/members/transfer')
        return { data: { moved: ['dat'], replacedPrimary: [] } };
      return { data: [] };
    },
  );
  const table = await screen.findByRole('table');
  await within(table).findByText('Đạt');
  await user.click(
    within(table).getByRole('button', { name: 'Actions for Đạt' }),
  );
  await user.click(
    await screen.findByRole('menuitem', { name: 'Move to another unit' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: /Put in a unit$/u,
  });
  await user.click(within(dialog).getByRole('combobox', { name: 'New unit' }));
  await user.click(await screen.findByRole('option', { name: /Unit p4/ }));
  expect(
    within(dialog).getByText(
      /Đạt move from Unit p2 to Unit p4, keeping their job title/,
    ),
  ).toBeInTheDocument();
  await user.click(
    within(dialog).getByRole('checkbox', { name: 'Leave Unit p2' }),
  );
  expect(
    within(dialog).getByText(/Đạt join Unit p4 and stay in Unit p2/),
  ).toBeInTheDocument();
  await user.click(within(dialog).getByRole('button', { name: 'Add to unit' }));
  await waitFor(() =>
    expect(
      calls.find((call) => call.path === 'org/units/p4/members'),
    ).toMatchObject({ method: 'POST', json: { userIds: ['dat'] } }),
  );
  expect(calls.some((call) => call.path.endsWith('/transfer'))).toBe(false);
});

it('moves members with a seat, a job title and the primary unit in the one call', async () => {
  const user = userEvent.setup();
  const calls = await renderPage(
    '/settings/organization?u=p2&t=members',
    (call) => {
      if (call.path === 'org/units/p2/members' && call.method === 'GET')
        return membersPage(P2_PEOPLE);
      if (call.path === 'org/unitOptions')
        return {
          data: [
            {
              id: 'p4',
              title: 'Unit p4',
              parentId: 'p2',
              path: 'Unit p1 / Unit p2 / Unit p4',
              active: true,
              effective: true,
            },
          ],
        };
      if (call.path === 'org/units/p2/members/transfer')
        return { data: { moved: ['dat'], replacedPrimary: [] } };
      return { data: [] };
    },
  );
  const table = await screen.findByRole('table');
  await within(table).findByText('Đạt');
  await user.click(
    within(table).getByRole('button', { name: 'Actions for Đạt' }),
  );
  await user.click(
    await screen.findByRole('menuitem', { name: 'Move to another unit' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: /Put in a unit$/u,
  });
  await user.click(within(dialog).getByRole('combobox', { name: 'New unit' }));
  await user.click(await screen.findByRole('option', { name: /Unit p4/ }));
  await user.click(within(dialog).getByRole('button', { name: 'Head' }));
  await user.type(
    within(dialog).getByRole('textbox', { name: 'Job title in the new unit' }),
    'Trưởng nhóm',
  );
  // Ticked from the start, as in the reference; Đạt's primary unit is elsewhere, so the box can still be cleared.
  const primary = within(dialog).getByRole('checkbox', {
    name: 'Make it their primary unit',
  });
  expect(primary).toBeChecked();
  expect(primary).toBeEnabled();
  expect(
    within(dialog).getByText(
      /Đạt move from Unit p2 to Unit p4, job title “Trưởng nhóm”, as head, as their primary unit/i,
    ),
  ).toBeInTheDocument();
  await user.click(within(dialog).getByRole('button', { name: 'Move' }));
  await waitFor(() =>
    expect(
      calls.find((call) => call.path === 'org/units/p2/members/transfer')?.json,
    ).toEqual({
      userIds: ['dat'],
      targetId: 'p4',
      position: 'head',
      title: 'Trưởng nhóm',
      primary: true,
    }),
  );
});

it('says what archiving stops, in figures, before archiving', async () => {
  const user = userEvent.setup();
  const calls = await renderPage('/settings/organization?u=p4', (call) => {
    if (call.path === 'org/units/p4/archiveImpact')
      return {
        data: {
          unitId: 'p4',
          archived: false,
          units: 1,
          people: 3,
          noUnit: 2,
          roleLosses: { people: 2, roles: [{ key: 'seller', people: 2 }] },
          steps: {
            count: 1,
            units: 1,
            // Translation keys, as the server sends them; no document type declares a work step yet, so two keys of the
            // page's own locale stand in for the step and its type.
            items: [
              {
                id: 'sales.invoice',
                title: 'org.positions.names.dispatcher',
                typeTitle: 'org.positions.names.head',
              },
            ],
            more: 0,
          },
          roleUnitLimits: { assignments: 0, people: 0, roles: 0 },
        },
      };
    if (call.path === 'org/units/p4/active')
      return new Response(null, { status: 204 });
    return { data: [] };
  });
  await unitHeading('Unit p4');
  await user.click(screen.getByRole('button', { name: 'Actions for Unit p4' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Archive' }));
  const dialog = await screen.findByRole('alertdialog', {
    name: /Archive Unit p4\?$/u,
  });
  expect(
    await within(dialog).findByText(/1 unit below stops being in effect too/),
  ).toBeInTheDocument();
  expect(
    within(dialog).getByText(/3 people no longer belong to Unit p4\./),
  ).toBeInTheDocument();
  expect(
    within(dialog).getByText(
      /2 have no other unit and move to "People in no unit"/,
    ),
  ).toBeInTheDocument();
  expect(
    within(dialog).getByText(/seller: 2 people lose the role/),
  ).toBeInTheDocument();
  // The step is named: its document type, then the step.
  expect(
    within(dialog).getByText(
      /1 step that sends work here will have nobody to receive it: Head › Dispatcher\./,
    ),
  ).toBeInTheDocument();
  await user.click(within(dialog).getByRole('button', { name: 'Archive' }));
  await waitFor(() =>
    expect(
      calls.find((call) => call.path === 'org/units/p4/active'),
    ).toMatchObject({ method: 'PUT', json: { active: false } }),
  );
});

it('suggests the code from the name, never rewrites a typed one, and goes on with the same parent', async () => {
  const user = userEvent.setup();
  const calls = await renderPage('/settings/organization?u=p1', (call) => {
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
  await unitHeading('Unit p1');
  // The tree's + adds a unit under the selected one.
  await user.click(screen.getByRole('button', { name: 'Add unit' }));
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
  await waitFor(() => expect(name).toHaveValue(''));
  await user.type(code, 'Kế toán');
  expect(code).toHaveValue('Kế toán');
  expect(await within(dialog).findByText(/^Not accepted: /u)).toHaveTextContent(
    '"ế", space, "á"',
  );
});

// The real check judges the requested set together, so the parent's own row can read deletable; both shapes must
// still delete the whole branch, never the parent alone.
it.each([false, true])(
  'deletes a never-used branch after listing every unit in it (parent row deletable: %s)',
  async (parentDeletable) => {
    const user = userEvent.setup();
    const calls = await renderPage('/settings/organization?u=p4', (call) => {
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
    await unitHeading('Unit p4');
    await user.click(
      screen.getByRole('button', { name: 'Actions for Unit p4' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: /Delete Unit p4 and 1 sub-unit\?$/u,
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
  const calls = await renderPage('/settings/organization?u=p5', (call) => {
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
    if (call.path === 'org/units/p5/archiveImpact') return { data: null };
    return new Response(null, { status: 204 });
  });
  await unitHeading('Unit p5');
  await user.click(screen.getByRole('button', { name: 'Actions for Unit p5' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
  const dialog = await screen.findByRole('alertdialog', {
    name: /Unit p5 cannot be deleted$/u,
  });
  expect(within(dialog).getByText('Had members before')).toBeInTheDocument();
  expect(calls.some((call) => call.path === 'org/units/delete')).toBe(false);
  await user.click(
    within(dialog).getByRole('button', { name: 'Archive instead' }),
  );
  await waitFor(() =>
    expect(
      calls.find((call) => call.path === 'org/units/p5/active'),
    ).toMatchObject({ method: 'PUT', json: { active: false } }),
  );
});

it('says whose primary unit moves before making this unit primary', async () => {
  const user = userEvent.setup();
  const calls = await renderPage(
    '/settings/organization?u=p5&t=members',
    (call) => {
      if (call.path === 'org/units/p5/members' && call.method === 'GET')
        return membersPage([
          member('dat', 'Đạt', {
            unitId: 'p5',
            unitTitle: 'Unit p5',
            isPrimary: false,
            title: 'Kế toán',
            primaryUnit: { id: 'p1', title: 'Unit p1' },
          }),
        ]);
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
    name: /Change 1 person's primary unit\?$/u,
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
  await renderPage('/settings/organization/units/edit/p2?u=p2', (call) => {
    if (call.method === 'PATCH') return failure('HEAD_IS_DEPUTY');
    return { data: [] };
  });
  const dialog = await screen.findByRole('dialog', {
    name: /Edit unit\s*Unit p2$/u,
  });
  const name = within(dialog).getByLabelText('Name');
  expect(within(dialog).getByLabelText('Code')).toHaveAttribute('readonly');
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
    '/settings/organization?u=p1',
    () => new Response(null, { status: 204 }),
  );
  await unitHeading('Unit p1');
  await user.click(screen.getByRole('button', { name: 'Tree actions' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Expand all' }));
  await waitFor(() => expect(treeItems()).toContain('Unit p5'));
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
    box(treeItem(name));

  // p5 sits below p2: hovering it in the middle offers nothing.
  fireEvent.dragStart(treeItem('Unit p2'), { dataTransfer });
  fireEvent.dragOver(treeItem('Unit p5'), { dataTransfer, clientY: 20 });
  expect(treeItem('Unit p5')).not.toHaveAttribute('data-drop');
  fireEvent.dragEnd(treeItem('Unit p2'), { dataTransfer });

  // Into p1 changes the parent: confirmed first.
  fireEvent.dragStart(treeItem('Unit p4'), { dataTransfer });
  fireEvent.dragOver(treeItem('Unit p1'), { dataTransfer, clientY: 20 });
  expect(treeItem('Unit p1')).toHaveAttribute('data-drop', 'into');
  fireEvent.drop(treeItem('Unit p1'), { dataTransfer });
  const dialog = await screen.findByRole('alertdialog', {
    name: /Move Unit p4 under Unit p1\?$/u,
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

it('lists the people in no unit from the tree foot and puts the selected ones in a unit', async () => {
  const user = userEvent.setup();
  const calls = await renderPage(
    '/settings/organization?v=nounit',
    (call) => {
      if (call.path === 'org/unitOptions')
        return {
          data: [
            {
              id: 'p4',
              title: 'Unit p4',
              parentId: 'p2',
              path: 'Unit p1 / Unit p2 / Unit p4',
              active: true,
              effective: true,
            },
          ],
        };
      if (call.path === 'org/units/p4/members' && call.method === 'POST')
        return { data: { replacedPrimary: [] } };
      return { data: [] };
    },
    undefined,
    [
      {
        id: 'em',
        name: 'Em',
        username: 'em',
        email: 'em@example.test',
        disabled: false,
        // The roles by their full names and the day the account was made, as the server sends them.
        createdAt: '2026-11-28T08:30:00.000Z',
        roles: [
          { key: 'sales', title: 'Nhân viên kinh doanh khu vực miền Trung' },
          { key: 'stock', title: 'Thủ kho' },
        ],
        primaryUnit: null,
        units: [],
        positions: [],
      },
    ],
  );
  await unitHeading('People in no unit');
  const table = await screen.findByRole('table');
  await within(table).findByText('Em');
  expect(
    within(table).getByRole('columnheader', { name: /Roles/ }),
  ).toBeInTheDocument();
  expect(
    within(table).getByRole('columnheader', { name: /Created/ }),
  ).toBeInTheDocument();
  expect(
    within(table).getByText('Nhân viên kinh doanh khu vực miền Trung, Thủ kho'),
  ).toBeInTheDocument();
  expect(within(table).getByText('11/28/26')).toBeInTheDocument();
  await user.click(within(table).getAllByRole('checkbox')[1]!);
  // The only bulk action is a button in the bar, not a menu item.
  await user.click(screen.getByRole('button', { name: 'Add to a unit' }));
  const dialog = await screen.findByRole('dialog', {
    name: /Add 1 person to a unit$/u,
  });
  await user.click(within(dialog).getByRole('combobox', { name: 'Unit' }));
  await user.click(await screen.findByRole('option', { name: /Unit p4/ }));
  await user.click(
    within(dialog).getByRole('button', { name: 'Add 1 person' }),
  );
  await waitFor(() =>
    expect(
      calls.find(
        (call) =>
          call.path === 'org/units/p4/members' && call.method === 'POST',
      )?.json,
    ).toEqual({ userIds: ['em'], primary: true }),
  );
});

it('has a button on each row of the people in no unit that adds that one person, besides the bulk button', async () => {
  const user = userEvent.setup();
  await renderPage(
    '/settings/organization?v=nounit',
    (call) => {
      if (call.path === 'org/unitOptions') return { data: [] };
      return { data: [] };
    },
    undefined,
    [
      {
        id: 'em',
        name: 'Em',
        username: 'em',
        email: 'em@example.test',
        disabled: false,
        createdAt: '2026-11-28T08:30:00.000Z',
        roles: [],
        primaryUnit: null,
        units: [],
        positions: [],
      },
    ],
  );
  await unitHeading('People in no unit');
  const table = await screen.findByRole('table');
  await within(table).findByText('Em');
  // No row selected: only the row's own button exists, named after the person.
  await user.click(
    within(table).getByRole('button', { name: 'Add Em to a unit' }),
  );
  await screen.findByRole('dialog', { name: /Add 1 person to a unit$/u });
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

it('shows the people in no unit as cards at 390, with the tick, the details and the whole button, and no table', async () => {
  screenWidth(390, true);
  const user = userEvent.setup();
  await renderPage(
    '/settings/organization?v=nounit',
    (call) => {
      if (call.path === 'org/unitOptions') return { data: [] };
      return { data: [] };
    },
    undefined,
    [
      {
        id: 'em',
        name: 'Em',
        username: 'em',
        email: 'em@example.test',
        disabled: false,
        createdAt: '2026-11-28T08:30:00.000Z',
        roles: [{ key: 'stock', title: 'Thủ kho' }],
        primaryUnit: null,
        units: [],
        positions: [],
      },
    ],
  );
  const card = await waitFor(() => {
    const found = document.querySelector<HTMLElement>(
      '[data-slot="data-table-card"]',
    );
    expect(found).not.toBeNull();
    return found!;
  });
  expect(screen.queryByRole('table')).toBeNull();
  expect(within(card).getByText('Em')).toBeVisible();
  expect(within(card).getByText('Thủ kho')).toBeVisible();
  // Cards carry no tick until a person asks for several ("Select several" on the table's toolbar, beside the search).
  expect(within(card).queryByRole('checkbox')).toBeNull();
  expect(
    screen.getByRole('searchbox', { name: 'Search by name or username' }),
  ).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Select several' }));
  await waitFor(() =>
    expect(
      document
        .querySelector('[data-slot="data-table-card"]')
        ?.querySelector('[role="checkbox"], input[type="checkbox"]'),
    ).not.toBeNull(),
  );
  // The button keeps its whole name and opens the same dialog as on the table.
  const button = within(card).getByRole('button', { name: 'Add Em to a unit' });
  expect(button).toHaveTextContent(/\S/u);
  await user.click(button);
  await screen.findByRole('dialog', { name: /Add 1 person to a unit$/u });
});
