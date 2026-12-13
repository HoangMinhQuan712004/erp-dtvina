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
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  UnitOverview,
  type OverviewGo,
} from '../../client/pages/settings/organization/overview/index.js';
import type { UnitOverviewData } from '../../client/pages/settings/organization/overview/model.js';
import enUS from '../../client/locales/en-US.js';

/**
 * Tab Tổng quan (organization-ui.md, mục 5; components.md, owner's review rule 11): a strip of figures, seven issues with
 * the zeros hidden, each line leading where it is fixed, the structure or the members, three changes and "Open Log".
 */
const namespace = '@nocobase/org-overview-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

const person = (id: string, name: string) => ({ id, name, disabled: false });

function overview(overrides: Partial<UnitOverviewData> = {}): UnitOverviewData {
  return {
    unitId: 'sales',
    counts: {
      people: 120,
      direct: 8,
      secondary: 2,
      units: 14,
      depth: 3,
      archived: 1,
    },
    issues: [
      {
        key: 'noHead',
        count: 5,
        samples: [
          { id: 'n', title: 'North' },
          { id: 's', title: 'South' },
          { id: 'e', title: 'East' },
        ],
      },
      { key: 'empty', count: 0, samples: [] },
      { key: 'noDispatcher', count: 1, samples: [{ id: 's', title: 'South' }] },
      { key: 'noReceiver', count: 0, samples: [] },
      { key: 'archivedSteps', count: 0, samples: [] },
      {
        key: 'disabledMembers',
        count: 2,
        samples: [
          { userId: 'u1', name: 'Lan' },
          { userId: 'u2', name: 'Minh' },
        ],
      },
      { key: 'noUnit', count: 3, samples: [{ userId: 'u3', name: 'Hoa' }] },
    ],
    lead: {
      head: { ...person('h', 'Head Person'), isMember: false, jobTitle: null },
      deputies: [
        { ...person('d1', 'Deputy 1'), isMember: true },
        { ...person('d2', 'Deputy 2'), isMember: true },
        { ...person('d3', 'Deputy 3'), isMember: true },
        { ...person('d4', 'Deputy 4'), isMember: true },
        { ...person('d5', 'Deputy 5'), isMember: true },
      ],
      dispatchers: [person('x', 'Added Dispatcher')],
      intake: { mode: 'dispatch', assignee: null, autoMode: null },
      steps: 2,
    },
    children: {
      total: 14,
      items: Array.from({ length: 12 }, (_, index) => ({
        id: `c${index}`,
        title: `Child ${index}`,
        tone: null,
        active: true,
        effective: true,
        head: index === 0 ? null : person(`ch${index}`, `Chief ${index}`),
        subtreeMemberCount: 10 + index,
        childCount: 0,
      })),
    },
    recent: [
      {
        id: 'a1',
        occurredAt: '2026-11-20T08:15:00.000Z',
        actorId: 'admin',
        actorName: 'Admin',
        action: 'org.unitUpdate',
        objectType: 'unit',
        objectId: 'sales',
        objectLabel: 'Sales',
        move: null,
        people: [],
        peopleCount: 0,
        fields: ['title'],
        count: 1,
      },
    ],
    ...overrides,
  };
}

const member = (
  id: string,
  name: string,
  extra: { positions?: ('head' | 'deputy')[]; disabled?: boolean } = {},
) => ({
  id,
  name,
  username: id,
  email: null,
  disabled: extra.disabled ?? false,
  unitId: 'sales',
  unitTitle: 'Sales',
  isMember: true,
  isPrimary: true,
  title: `${name} title`,
  positions: extra.positions ?? [],
  primaryUnit: { id: 'sales', title: 'Sales' },
});
const MEMBERS = [
  member('h', 'Head Person', { positions: ['head'] }),
  member('d1', 'Deputy 1', { positions: ['deputy'] }),
  member('m1', 'Lan', { disabled: true }),
  member('m2', 'Minh'),
];

async function render(
  data: UnitOverviewData,
  stuck?: { answer: unknown; branch: string[] },
) {
  const onEdit = vi.fn();
  const onGo = vi.fn<(go: OverviewGo) => void>();
  const onSelect = vi.fn();
  const onPerson = vi.fn();
  const calls: ApiCall[] = [];
  await renderWithApp(
    <UnitOverview
      unitId='sales'
      canEdit
      onGo={onGo}
      onSelect={onSelect}
      onPerson={onPerson}
      branch={stuck ? new Set(stuck.branch) : undefined}
      onEdit={stuck ? onEdit : undefined}
    />,
    {
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        calls.push(call);
        if (call.path === 'org/units/sales/overview') return { data };
        if (call.path === 'org/units/sales/members')
          return {
            data: MEMBERS,
            meta: { limit: 8, offset: 0, hasMore: false },
          };
        if (call.path === 'erp/settingsFigures/stuck')
          return stuck
            ? { data: stuck.answer }
            : new Response(null, { status: 404 });
        if (call.path === 'authorization/permissions')
          return { data: { unrestricted: false, permissions: [] } };
        return new Response(null, { status: 404 });
      }),
    },
  );
  await screen.findByRole('region', { name: 'Needs attention' });
  return { onGo, onSelect, onPerson, onEdit, calls };
}

const issueLines = () =>
  within(screen.getByRole('region', { name: 'Needs attention' })).getAllByRole(
    'listitem',
  );

const stuckAnswer = {
  documents: 5,
  units: 2,
  capped: false,
  items: [
    {
      unitId: 'care',
      title: 'Care team',
      workItems: 0,
      approvals: 3,
      documents: 3,
      reasons: ['noHead'],
    },
    {
      unitId: 'retail',
      title: 'Retail team',
      workItems: 2,
      approvals: 0,
      documents: 2,
      reasons: ['noReceiver'],
    },
    // Stuck documents of a unit outside the branch are not this branch's to fix.
    {
      unitId: 'elsewhere',
      title: 'Elsewhere',
      workItems: 0,
      approvals: 9,
      documents: 9,
      reasons: ['noHead'],
    },
  ],
};

describe('UnitOverview', () => {
  it('puts the unit with the most stuck documents of the branch first, with its cost and one button', async () => {
    const user = userEvent.setup();
    const { onEdit } = await render(overview(), {
      answer: stuckAnswer,
      branch: ['sales', 'care', 'retail'],
    });
    const hint = await screen.findByRole('region', { name: 'Do this first' });
    expect(hint).toHaveTextContent('Care team has no head');
    expect(hint).toHaveTextContent('3 documents of the unit are waiting');
    expect(hint).toHaveTextContent('1 other item');
    await user.click(
      within(hint).getByRole('button', { name: 'Set unit head' }),
    );
    expect(onEdit).toHaveBeenCalledWith('care');
    await user.click(within(hint).getByRole('button', { name: 'Later' }));
    expect(
      screen.queryByRole('region', { name: 'Do this first' }),
    ).not.toBeInTheDocument();
  });

  it('shows no hint when nothing of the branch is stuck', async () => {
    await render(overview(), {
      answer: stuckAnswer,
      branch: ['sales', 'other'],
    });
    expect(
      screen.queryByRole('region', { name: 'Do this first' }),
    ).not.toBeInTheDocument();
  });

  it('reads the branch and its first members, and shows its figures in one strip', async () => {
    const { calls } = await render(overview());
    const reads = calls.filter((call) => call.path.startsWith('org/'));
    expect(new Set(reads.map((call) => call.path))).toEqual(
      new Set(['org/units/sales/overview', 'org/units/sales/members']),
    );
    expect(
      reads.find((call) => call.path === 'org/units/sales/members')?.query,
    ).toMatchObject({ limit: '8', offset: '0' });
    const figures = screen.getByRole('group', {
      name: 'Figures of the branch',
    });
    // Numbers in a strip, no tiles; the members have their own tab, so no figure for them (soat-phien-truoc-lam.md).
    expect(figures.querySelector('[data-slot=stat-tile]')).toBeNull();
    expect([...figures.children].map((figure) => figure.textContent)).toEqual([
      '120People in the branch',
      '14Units below (3 levels deep, 1 archived)',
      '2Steps sending work here',
    ]);
  });

  it('hides the issues at 0 and names three samples with how many more', async () => {
    await render(overview());
    const lines = issueLines();
    expect(lines.map((line) => line.textContent)).toEqual([
      'Units without a headNorth, South, East, +25',
      expect.stringMatching(/^.+South1$/u),
      'Disabled accounts still membersLan, Minh2',
      expect.stringMatching(/^.+Hoa, \+23$/u),
    ]);
  });

  it('leads each line where it is fixed, and the two unit issues to the chart', async () => {
    const user = userEvent.setup();
    const { onGo } = await render(overview());
    const [noHead, noDispatcher, disabled, noUnit] = issueLines();
    await user.click(within(noHead!).getAllByRole('button')[0]!);
    await user.click(within(noDispatcher!).getAllByRole('button')[0]!);
    await user.click(within(disabled!).getAllByRole('button')[0]!);
    await user.click(within(noUnit!).getAllByRole('button')[0]!);
    await user.click(
      within(noHead!).getByRole('button', {
        name: 'Highlight on the chart: Units without a head',
      }),
    );
    expect(onGo.mock.calls.map(([go]) => go)).toEqual([
      { tab: 'children', filter: 'noHead' },
      { tab: 'children', filter: 'noDisp' },
      { tab: 'members', position: 'disabled', subtree: true },
      { noUnit: true },
      { chart: 'noHead' },
    ]);
    // Only the two issues the chart can show have its button.
    expect(within(noDispatcher!).getAllByRole('button')).toHaveLength(1);
  });

  it('opens the seats of a unit with nothing below rather than an empty table', async () => {
    const user = userEvent.setup();
    const { onGo } = await render(
      overview({
        counts: {
          people: 4,
          direct: 4,
          secondary: 0,
          units: 0,
          depth: 0,
          archived: 0,
        },
        children: { total: 0, items: [] },
      }),
    );
    const figures = screen.getByLabelText('Figures of the branch');
    expect([...figures.children].map((figure) => figure.textContent)).toEqual([
      '2Steps sending work here',
    ]);
    await user.click(within(issueLines()[0]!).getAllByRole('button')[0]!);
    expect(onGo).toHaveBeenCalledWith({
      tab: 'members',
      position: 'lead',
      subtree: false,
    });
    expect(
      screen.queryByRole('region', { name: 'Direct sub-units' }),
    ).toBeNull();
    expect(screen.queryByRole('region', { name: 'Direct members' })).toBeNull();
  });

  it("lists the members of a unit with nothing below in the structure's place", async () => {
    const user = userEvent.setup();
    const { onGo, onPerson } = await render(
      overview({
        counts: {
          people: 4,
          direct: 4,
          secondary: 0,
          units: 0,
          depth: 0,
          archived: 0,
        },
        children: { total: 0, items: [] },
      }),
    );
    const members = screen.getByRole('region', { name: 'Members' });
    const lines = await within(members).findAllByRole('listitem');
    // The avatar's initials, the name, the seat or state, then the job title, on every line.
    expect(lines.map((line) => line.textContent)).toEqual([
      'PHead PersonHeadHead Person title',
      '1Deputy 1DeputyDeputy 1 title',
      'LLanDisabledLan title',
      'MMinhMinh title',
    ]);
    await user.click(within(lines[3]!).getByRole('button'));
    expect(onPerson).toHaveBeenCalledWith('m2');
    await user.click(
      within(members).getByRole('button', { name: 'Open Members' }),
    );
    expect(onGo).toHaveBeenLastCalledWith({ open: 'members' });
  });

  it('says so when nothing needs attention', async () => {
    await render(
      overview({
        issues: overview().issues.map((issue) => ({
          ...issue,
          count: 0,
          samples: [],
        })),
      }),
    );
    expect(
      screen.getByText('Nothing needs attention in this branch.'),
    ).toBeTruthy();
  });

  it('shows who is in charge, four people a line and the rest in Members', async () => {
    const user = userEvent.setup();
    const { onGo, onPerson } = await render(overview());
    const lead = screen.getByRole('region', { name: 'People in charge' });
    expect(within(lead).getByText('not a member')).toBeTruthy();
    expect(within(lead).queryByText('Deputy 5')).toBeNull();
    await user.click(within(lead).getByRole('button', { name: '+1' }));
    expect(onGo).toHaveBeenCalledWith({
      tab: 'members',
      position: 'lead',
      subtree: false,
    });
    await user.click(within(lead).getByRole('button', { name: 'Head Person' }));
    expect(onPerson).toHaveBeenCalledWith('h');
    // How work comes in is its own section, "Change" opening its tab.
    const intake = screen.getByRole('region', { name: 'Work intake' });
    expect(within(intake).getByText('2 steps send work here')).toBeTruthy();
    await user.click(within(intake).getByRole('button', { name: 'Change' }));
    expect(onGo).toHaveBeenLastCalledWith({ open: 'work' });
  });

  it('shows the direct members of a unit with units below as faces', async () => {
    const user = userEvent.setup();
    const { onGo } = await render(overview());
    const direct = screen.getByRole('region', { name: 'Direct members' });
    const faces = await within(direct).findByRole('group', {
      name: 'Direct members',
    });
    expect(faces.querySelectorAll('[data-slot=avatar]')).toHaveLength(4);
    await user.click(within(direct).getByRole('button', { name: 'View' }));
    expect(onGo).toHaveBeenLastCalledWith({ open: 'members' });
  });

  it('lists twelve direct sub-units, opens one, and points to the tab for the rest', async () => {
    const user = userEvent.setup();
    const { onGo, onSelect } = await render(overview());
    const children = screen.getByRole('region', { name: 'Direct sub-units' });
    expect(within(children).getAllByRole('listitem')).toHaveLength(12);
    expect(within(children).getByLabelText('No head')).toBeTruthy();
    expect(
      within(children).getByText('2 more units, see the Sub-units tab.'),
    ).toBeTruthy();
    // Each line names the sub-unit's head under it.
    const chief = within(children).getByRole('button', { name: /Child 3/u });
    expect(chief).toHaveTextContent('Head: Chief 3');
    await user.click(chief);
    expect(onSelect).toHaveBeenCalledWith('c3');
    await user.click(
      within(children).getByRole('button', { name: 'Open Sub-units' }),
    );
    expect(onGo).toHaveBeenLastCalledWith({ open: 'children' });
  });

  it("opens the unit's Log tab from the recent changes, never the shared trail", async () => {
    const user = userEvent.setup();
    const { onGo } = await render(overview());
    const recent = screen.getByRole('region', { name: 'Recent changes' });
    const [line] = within(recent).getAllByRole('listitem');
    expect(within(line!).getAllByRole('paragraph')[1]).toHaveTextContent(
      /^Admin, /u,
    );
    // The relative time shows the exact one on hover.
    expect(line!.querySelector('time')?.getAttribute('title')).toBeTruthy();
    expect(within(recent).queryByRole('link')).toBeNull();
    await user.click(within(recent).getByRole('button', { name: 'Open Log' }));
    expect(onGo).toHaveBeenLastCalledWith({ open: 'log' });
  });

  it('says where a move of members and its undo went, each unit selectable', async () => {
    const user = userEvent.setup();
    const row = (id: string, action: string, from: string, to: string) => ({
      id,
      occurredAt: '2026-11-20T08:15:00.000Z',
      actorId: 'admin',
      actorName: 'Admin',
      action,
      objectType: 'user',
      objectId: 'u9',
      objectLabel: 'Lan',
      move: {
        from: { id: from, title: from === 'sales' ? 'Sales' : 'North' },
        to: { id: to, title: to === 'sales' ? 'Sales' : 'North' },
      },
      people: [],
      peopleCount: 0,
      fields: ['unitId'],
      count: 1,
    });
    const { onSelect } = await render(
      overview({
        recent: [
          row('m1', 'org.memberTransferUndo', 'n', 'sales'),
          row('m2', 'org.memberTransfer', 'sales', 'n'),
        ],
      }),
    );
    const recent = screen.getByRole('region', { name: 'Recent changes' });
    const [undo, moved] = within(recent).getAllByRole('listitem');
    // A short line saying who went where, the undo marked; who did it and when below, quieter.
    expect(within(undo!).getAllByRole('paragraph')[0]).toHaveTextContent(
      'UndoneLan: North → Sales',
    );
    expect(within(moved!).getAllByRole('paragraph')[0]).toHaveTextContent(
      /^Lan: Sales → North$/u,
    );
    expect(within(moved!).getAllByRole('paragraph')[1]).toHaveTextContent(
      /^Admin, /u,
    );
    await user.click(within(moved!).getByRole('button', { name: 'North' }));
    expect(onSelect).toHaveBeenCalledWith('n');
    await user.click(within(undo!).getByRole('button', { name: 'Sales' }));
    expect(onSelect).toHaveBeenLastCalledWith('sales');
  });

  it('names who was added or removed and what was edited, one line for an edit saved twice', async () => {
    const row = (
      id: string,
      action: string,
      extra: {
        people?: { id: string; name: string }[];
        peopleCount?: number;
        fields?: string[];
        count?: number;
      },
    ) => ({
      id,
      occurredAt: '2026-11-20T08:15:00.000Z',
      actorId: 'admin',
      actorName: 'Admin',
      action,
      objectType: 'orgUnit',
      objectId: 'sales',
      objectLabel: 'Sales',
      move: null,
      people: extra.people ?? [],
      peopleCount: extra.peopleCount ?? extra.people?.length ?? 0,
      fields: extra.fields ?? [],
      count: extra.count ?? 1,
    });
    await render(
      overview({
        recent: [
          row('r1', 'org.memberAdd', {
            people: [{ id: 'u1', name: 'Son' }],
          }),
          row('r2', 'org.memberRemove', {
            people: [
              { id: 'u2', name: 'Lan' },
              { id: 'u3', name: 'Minh' },
              { id: 'u4', name: 'Hoa' },
            ],
            peopleCount: 5,
          }),
          row('r3', 'org.unitUpdate', {
            fields: ['title', 'headId', 'updatedAt'],
            count: 2,
          }),
          row('r4', 'org.unitUpdate', {
            people: [{ id: 'u5', name: 'Quan' }],
            fields: ['memberTitle'],
          }),
          row('r5', 'org.memberAdd', { peopleCount: 1 }),
          row('r6', 'org.unitUpdate', {
            fields: ['title', 'parentId', 'headId', 'deputies'],
          }),
        ],
      }),
    );
    const recent = screen.getByRole('region', { name: 'Recent changes' });
    expect(
      within(recent)
        .getAllByRole('listitem')
        .map((item) => within(item).getAllByRole('paragraph')[0]!.textContent),
    ).toEqual([
      'Added Son to Sales',
      'Removed Lan, Minh, Hoa and 2 more from Sales',
      'Changed name and head of unit: Sales2 times',
      'Changed the job title of Quan in Sales',
      // The person is no longer listed: the plain action label stands in.
      'Add members: Sales',
      // Two fields by name, the rest counted, still one short line.
      'Changed name, parent unit and 2 other fields: Sales',
    ]);
    // The mark beside a line is its kind, not an avatar of whoever made it.
    expect(recent.querySelector('[data-slot=avatar]')).toBeNull();
  });
});
