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
import { describe, expect, it, vi } from 'vitest';

import { UnitLog } from '../../client/pages/settings/organization/overview/index.js';
import type { OverviewChange } from '../../client/pages/settings/organization/overview/model.js';
import enUS from '../../client/locales/en-US.js';

/**
 * A unit's Nhật ký tab (components.md, "A record's change log is its own Nhật ký tab"): one toolbar row (the shared
 * folding filter bar), the branch by
 * default for a unit with units below, kind chips and short change words, pages by cursor, and a line that opens the
 * shared "Chi tiết thao tác" drawer only for a viewer who may read the audit trail.
 */
const namespace = '@nocobase/org-unit-log-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

const line = (
  id: string,
  action: string,
  extra: Partial<OverviewChange> = {},
): OverviewChange => ({
  id,
  occurredAt: '2026-11-20T08:15:00.000Z',
  actorId: 'admin',
  actorName: 'Admin',
  action,
  objectType: 'orgUnit',
  objectId: 'retail',
  objectLabel: 'Retail',
  move: null,
  people: [],
  peopleCount: 0,
  fields: [],
  count: 1,
  unit: { id: 'retail', title: 'Retail' },
  ...extra,
});

const PEOPLE = Array.from({ length: 5 }, (_, index) => ({
  id: `p${index}`,
  name: `Person ${index}`,
}));
const FIRST = [
  line('a1', 'org.memberAdd', { people: PEOPLE, peopleCount: 5 }),
  line('a2', 'org.unitUpdate', { fields: ['headId'], count: 2 }),
  line('a3', 'org.memberTransfer', {
    objectType: 'user',
    objectId: 'u9',
    objectLabel: 'Lan',
    fields: ['unitId'],
    unit: null,
    move: {
      from: { id: 'retail', title: 'Retail' },
      to: { id: 'projects', title: 'Projects' },
    },
  }),
];

async function render(
  options: {
    readonly hasSubUnits?: boolean;
    readonly canReadTrail?: boolean;
    readonly params?: string;
  } = {},
) {
  const go = vi.fn<(patch: Record<string, string | null>) => void>();
  const onSelect = vi.fn();
  const calls: ApiCall[] = [];
  await renderWithApp(
    <UnitLog
      unitId='sales'
      hasSubUnits={options.hasSubUnits ?? true}
      params={new URLSearchParams(options.params ?? '')}
      go={go}
      onSelect={onSelect}
    />,
    {
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        calls.push(call);
        if (call.path === 'org/units/sales/log')
          return call.query?.cursor
            ? {
                data: [line('b1', 'org.intake')],
                meta: { nextCursor: null, partial: false },
              }
            : { data: FIRST, meta: { nextCursor: 'c2', partial: false } };
        if (call.path === 'authorization/permissions')
          return {
            data: {
              unrestricted: false,
              permissions: options.canReadTrail
                ? [
                    {
                      resource: { type: 'settings', id: 'audit.events' },
                      actions: ['read'],
                    },
                  ]
                : [],
            },
          };
        return new Response(null, { status: 404 });
      }),
    },
  );
  const table = await screen.findByRole('table');
  return { go, onSelect, calls, table };
}

const logCalls = (calls: readonly ApiCall[]) =>
  calls.filter((call) => call.path === 'org/units/sales/log');

describe('UnitLog', () => {
  it('reads the branch by default and shows when, who, the kind, the change and the unit', async () => {
    const { calls, table } = await render();
    expect(logCalls(calls)[0]?.query).toEqual({ subtree: 'true' });
    const rows = within(table).getAllByRole('row');
    expect(
      within(rows[0]!)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Time', 'Done by', 'Kind', 'Change', 'Unit']);
    const cells = (index: number) =>
      within(rows[index]!)
        .getAllByRole('cell')
        .map((cell) => cell.textContent);
    // The unit's name is its own column, so the words leave it out.
    expect(cells(1).slice(1)).toEqual([
      'Admin',
      'Members',
      'Added Person 0, Person 1, Person 2 and 2 moreAll 5 people',
      'Retail',
    ]);
    expect(cells(2).slice(1)).toEqual([
      'Admin',
      'Unit edits',
      'Edited head of unit2 times',
      'Retail',
    ]);
    expect(cells(3).slice(1)).toEqual([
      'Admin',
      'Moves',
      'Lan: Retail → Projects',
      'Projects',
    ]);
  });

  it('keeps one toolbar row: the time, "Filter" counting Kind and Done by, and the switch beside them', async () => {
    const user = userEvent.setup();
    const { go } = await render({
      params: 'logKind=members&logActor=u5&logActorName=Son',
    });
    const toolbar = document.querySelector<HTMLElement>(
      '[data-slot=tab-toolbar]',
    )!;
    // The switch stands on the line while it fits (the default without layout).
    const subtree = within(toolbar).getByRole('switch', {
      name: 'Include units below',
    });
    await user.click(subtree);
    expect(go).toHaveBeenLastCalledWith({ logOwn: '1' });
    // The folded filters: "Filter" counts the two on, and the panel names them.
    await user.click(
      within(toolbar).getByRole('button', { name: 'Filter, 2 on' }),
    );
    const panel = await screen.findByRole('dialog', { name: 'Filters' });
    expect(
      within(panel).getByRole('group', { name: 'Kind' }),
    ).toBeInTheDocument();
    expect(
      within(panel).getByRole('combobox', { name: 'Done by' }),
    ).toBeInTheDocument();
    expect(within(panel).queryByRole('switch')).toBeNull();
    await user.click(within(panel).getByRole('button', { name: 'Moves' }));
    expect(go).toHaveBeenLastCalledWith({ logKind: 'transfers' });
    await user.click(
      within(panel).getByRole('button', { name: 'Clear filters' }),
    );
    expect(go).toHaveBeenLastCalledWith({
      logKind: null,
      logActor: null,
      logActorName: null,
    });
  });

  it('moves the switch into the panel when the bar is too narrow for it, and counts it there while off', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        disconnect(): void {}
      },
    );
    const width = vi
      .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockReturnValue(358);
    try {
      const { go } = await render({ params: 'logOwn=1' });
      const toolbar = document.querySelector<HTMLElement>(
        '[data-slot=tab-toolbar]',
      )!;
      expect(within(toolbar).queryByRole('switch')).toBeNull();
      await user.click(
        within(toolbar).getByRole('button', { name: 'Filter, 1 on' }),
      );
      const panel = await screen.findByRole('dialog', { name: 'Filters' });
      const subtree = within(panel).getByRole('switch', {
        name: 'Include units below',
      });
      expect(subtree.getAttribute('aria-checked')).toBe('false');
      await user.click(
        within(panel).getByRole('button', { name: 'Clear filters' }),
      );
      expect(go).toHaveBeenCalledWith({ logOwn: null });
    } finally {
      width.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('reads the unit alone without the switch when nothing is below it, and with the filters of the address', async () => {
    const { calls, table } = await render({
      hasSubUnits: false,
      params: 'logKind=members&logActor=u5&logActorName=Son&from=2026-11-01',
    });
    expect(screen.queryByRole('switch')).toBeNull();
    const query = logCalls(calls)[0]?.query ?? {};
    expect(query).toMatchObject({ kind: 'members', actorId: 'u5' });
    expect(query.subtree).toBeUndefined();
    expect(query.from).toMatch(/^\d{4}-\d{2}-\d{2}T/u);
    expect(within(table).getAllByRole('columnheader')).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeTruthy();
  });

  it('opens a line about many people in place to name them all', async () => {
    const user = userEvent.setup();
    const { table } = await render();
    const toggle = within(table).getByRole('button', { name: 'All 5 people' });
    expect(within(table).queryByText('Person 4')).toBeNull();
    await user.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(within(table).getByText('Person 4')).toBeTruthy();
  });

  it("links a line to the change's detail over the page for a viewer who may read the trail", async () => {
    const user = userEvent.setup();
    const { table, onSelect } = await render({ canReadTrail: true });
    const links = await within(table).findAllByRole('link', {
      name: /^Open the details of the change by Admin at /u,
    });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/log/a1',
      '/log/a2',
      '/log/a3',
    ]);
    // A unit's button inside a line selects the unit, not the line.
    const [moveTo, unitColumn] = within(table).getAllByRole('button', {
      name: 'Projects',
    });
    await user.click(moveTo!);
    expect(onSelect).toHaveBeenCalledWith('projects');
    await user.click(unitColumn!);
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it('leaves the lines as text for a viewer without the trail', async () => {
    const { table } = await render();
    // The permission answer has arrived when the toggle renders; still no link.
    await within(table).findByRole('button', { name: 'All 5 people' });
    expect(within(table).queryByRole('link')).toBeNull();
  });

  it('loads the next page by cursor', async () => {
    const user = userEvent.setup();
    const { calls, table } = await render();
    await user.click(screen.getByRole('button', { name: 'Load more' }));
    await waitFor(() =>
      expect(within(table).getAllByRole('row')).toHaveLength(5),
    );
    expect(logCalls(calls).at(-1)?.query).toEqual({
      subtree: 'true',
      cursor: 'c2',
    });
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });
});
