import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  UnitChildren,
  type UnitChildrenProps,
} from '../../client/pages/settings/organization/overview/index.js';
import type { OrgUnitRow } from '../../client/pages/settings/organization/model.js';
import type { FlaggedUnit } from '../../client/pages/settings/organization/overview/children-model.js';
import enUS from '../../client/locales/en-US.js';

/** Tab Đơn vị con (organization-ui.md, mục 5): scope, chips, the server's flags, intake, bulk actions, read-only. */
const namespace = '@nocobase/org-children-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};

const unit = (
  id: string,
  parentId: string | null,
  options: Partial<FlaggedUnit> = {},
): FlaggedUnit => ({
  id,
  title: options.title ?? `Unit ${id}`,
  parentId,
  head: { id: `h-${id}`, name: `Head ${id}` },
  deputies: [],
  sortOrder: 0,
  active: true,
  effective: true,
  memberCount: 3,
  subtreeMemberCount: 3,
  tone: null,
  intake: { mode: 'dispatch', assigneeId: null, autoMode: null },
  ...options,
});

// sales has three direct sub-units: north (with a team below), south (no head) and old (archived, a team below it).
const units: FlaggedUnit[] = [
  unit('root', null, { title: 'An Phát' }),
  unit('sales', 'root', { title: 'Kinh doanh' }),
  unit('north', 'sales', {
    title: 'Miền Bắc',
    sortOrder: 1,
    intake: { mode: 'direct', assigneeId: 'u1', autoMode: null },
  }),
  unit('north.team', 'north', {
    title: 'Tổ Hà Nội',
    memberCount: 0,
    subtreeMemberCount: 0,
  }),
  unit('south', 'sales', { title: 'Miền Nam', sortOrder: 2, head: null }),
  unit('old', 'sales', {
    title: 'Kho cũ',
    sortOrder: 3,
    active: false,
    effective: false,
  }),
  unit('old.team', 'old', { title: 'Tổ kho cũ', effective: false }),
  // A unit whose only sub-unit is archived.
  unit('depot', 'root', { title: 'Kho' }),
  unit('depot.old', 'depot', {
    title: 'Kho tạm',
    active: false,
    effective: false,
  }),
];

// What `GET /org/units?issues=true` adds: north and its team have nobody to dispatch, the team's steps reach nobody,
// the archived depot still receives a step.
const FLAGS: Record<string, FlaggedUnit['issues']> = {
  north: ['noDisp'],
  'north.team': ['noDisp', 'noRecv'],
  old: ['archSteps'],
};

let calls: ApiCall[];
const api = (call: ApiCall) => {
  calls.push(call);
  if (call.path === 'org/units' && call.query?.issues === 'true')
    return {
      data: units.map((row) => ({ ...row, issues: FLAGS[row.id] ?? [] })),
    };
  if (call.path.startsWith('me/tableSettings')) return { data: null };
  return new Response(null, { status: 404 });
};
const flagReads = () =>
  calls.filter((call) => call.path === 'org/units' && call.query?.issues)
    .length;

beforeEach(() => {
  calls = [];
});

type Callbacks = Pick<
  UnitChildrenProps,
  'onSelect' | 'onMove' | 'onArchive' | 'onCreate'
>;

function Host({
  unitId = 'sales',
  initial = '',
  canEdit = true,
  callbacks,
}: {
  readonly unitId?: string;
  readonly initial?: string;
  readonly canEdit?: boolean;
  readonly callbacks: Callbacks;
}): ReactElement {
  const [params, setParams] = useState(() => new URLSearchParams(initial));
  // The page's list after a write: a new array the tab must read its flags again for.
  const [list, setList] = useState<readonly OrgUnitRow[]>(units);
  return (
    <>
      <UnitChildren
        unit={list.find((row) => row.id === unitId) as OrgUnitRow}
        units={list}
        canEdit={canEdit}
        params={params}
        go={(patch) =>
          setParams((before) => {
            const next = new URLSearchParams(before);
            for (const [key, value] of Object.entries(patch))
              if (value === null) next.delete(key);
              else next.set(key, value);
            return next;
          })
        }
        {...callbacks}
      />
      <output data-testid='params'>{params.toString()}</output>
      <button
        type='button'
        onClick={() =>
          setList((before) =>
            before.map((row) =>
              row.id === 'south' ? { ...row, memberCount: 4 } : row,
            ),
          )
        }
      >
        page reloaded
      </button>
    </>
  );
}

const callbacks = (): Callbacks => ({
  onSelect: vi.fn(),
  onMove: vi.fn(),
  onArchive: vi.fn(),
  onCreate: vi.fn(),
});

async function render(
  options: { unitId?: string; initial?: string; canEdit?: boolean } = {},
): Promise<Callbacks> {
  const handlers = callbacks();
  await renderWithApp(<Host {...options} callbacks={handlers} />, {
    namespace,
    namespaces,
    fetch: answerApi(api),
  });
  return handlers;
}

const names = () =>
  within(screen.getByRole('table'))
    .queryAllByRole('link')
    .map((link) => link.textContent);

describe('UnitChildren', () => {
  it('lists the direct sub-units in effect, then every level in tree order', async () => {
    await render();
    expect(names()).toEqual(['Miền Bắc', 'Miền Nam']);
    const scope = screen.getByRole('group', { name: 'Scope' });
    expect(
      within(scope).getByRole('button', { name: /^Direct\s*3$/u }),
    ).toBeInTheDocument();
    await userEvent.click(
      within(scope).getByRole('button', { name: /^All levels\s*5$/u }),
    );
    expect(screen.getByTestId('params')).toHaveTextContent('all=1');
    expect(names()).toEqual(['Miền Bắc', 'Tổ Hà Nội', 'Miền Nam']);
  });

  it('counts its chips, hides a chip at 0 and narrows the table to one', async () => {
    await render({ initial: 'all=1' });
    expect(
      screen.getByRole('button', { name: /^No head\s*1$/u }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /^Nobody\s*1$/u }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /^Archived\s*2$/u }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: /^No head\s*1$/u }),
    );
    expect(screen.getByTestId('params')).toHaveTextContent('f=noHead');
    expect(names()).toEqual(['Miền Nam']);

    await userEvent.click(
      screen.getByRole('button', { name: /^Archived\s*2$/u }),
    );
    expect(names()).toEqual(['Kho cũ', 'Tổ kho cũ']);
    expect(
      screen.getAllByText('Archived', { selector: '[data-slot=badge]' }),
    ).toHaveLength(1);
    expect(screen.getByText('Out of effect')).toBeInTheDocument();
  });

  it('counts and narrows to the three server chips from the flags, reading them once', async () => {
    const user = userEvent.setup();
    await render({ initial: 'all=1' });
    const noDisp = await screen.findByRole('button', {
      name: /^No dispatcher\s*2$/u,
    });
    expect(
      screen.getByRole('button', { name: /^Work sent, nobody receives\s*1$/u }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /^Archived, still sent work\s*1$/u }),
    ).toBeInTheDocument();
    await user.click(noDisp);
    expect(screen.getByTestId('params')).toHaveTextContent('f=noDisp');
    expect(names()).toEqual(['Miền Bắc', 'Tổ Hà Nội']);
    await user.click(
      screen.getByRole('button', { name: /^Archived, still sent work\s*1$/u }),
    );
    expect(names()).toEqual(['Kho cũ']);
    expect(flagReads()).toBe(1);
    expect(calls.some((call) => call.path.endsWith('/overview'))).toBe(false);
  });

  it('counts the server chips over the scope shown and hides those at 0', async () => {
    await render();
    expect(
      await screen.findByRole('button', { name: /^No dispatcher\s*1$/u }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /nobody receives/u }),
    ).toBeNull();
  });

  it("opens Tổng quan's chip at once and lists every flagged unit when the flags arrive", async () => {
    await render({ initial: 'all=1&f=noRecv' });
    expect(
      screen.getByRole('button', { name: 'Work sent, nobody receives' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(names()).toEqual(['Tổ Hà Nội']));
    expect(
      screen.getByRole('button', { name: /^Work sent, nobody receives\s*1$/u }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it("shows each unit's intake and reads the flags again when the page list changes", async () => {
    const user = userEvent.setup();
    await render();
    const table = screen.getByRole('table');
    expect(
      within(table).getByRole('columnheader', { name: /Work intake/u }),
    ).toBeInTheDocument();
    const north = within(table).getByRole('link', { name: 'Miền Bắc' });
    expect(north.closest('tr')).toHaveTextContent('Direct');
    const south = within(table).getByRole('link', { name: 'Miền Nam' });
    expect(south.closest('tr')).toHaveTextContent('Dispatch');
    await waitFor(() => expect(flagReads()).toBe(1));
    await user.click(screen.getByRole('button', { name: 'page reloaded' }));
    await waitFor(() => expect(flagReads()).toBe(2));
  });

  it('searches name and code without accents', async () => {
    await render({ initial: 'all=1' });
    await userEvent.type(
      screen.getByRole('searchbox', { name: 'Search sub-units' }),
      'ha noi',
    );
    await waitFor(() => expect(names()).toEqual(['Tổ Hà Nội']));
  });

  it('tells a search that matched nothing from a unit whose sub-units are all archived', async () => {
    const user = userEvent.setup();
    await render({ initial: 'f=noHead' });
    await user.type(
      screen.getByRole('searchbox', { name: 'Search sub-units' }),
      'zzz',
    );
    expect(await screen.findByText('No unit matches.')).toBeInTheDocument();
    await user.click(
      screen.getAllByRole('button', {
        name: 'Clear filters',
      })[0] as HTMLElement,
    );
    await waitFor(() => expect(names()).toEqual(['Miền Bắc', 'Miền Nam']));
  });

  it('offers the archived sub-units when they are all there is', async () => {
    const user = userEvent.setup();
    await render({ unitId: 'depot' });
    expect(screen.getByText('Every sub-unit is archived.')).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Show archived units' }),
    );
    expect(names()).toEqual(['Kho tạm']);
  });

  it('opens a unit, moves and archives several through the page dialogs, creates a sub-unit', async () => {
    const user = userEvent.setup();
    const handlers = await render({ initial: 'all=1' });
    await user.click(screen.getByRole('link', { name: 'Miền Nam' }));
    expect(handlers.onSelect).toHaveBeenCalledWith('south');

    const boxes = () => screen.getAllByRole('checkbox', { name: 'Select row' });
    await user.click(boxes()[0] as HTMLElement);
    await user.click(boxes()[2] as HTMLElement);
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    const menu = await screen.findByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Move 2 units under…', 'Archive 2 units…']);
    await user.click(
      within(menu).getByRole('menuitem', { name: 'Move 2 units under…' }),
    );
    expect(handlers.onMove).toHaveBeenCalledWith(['north', 'south']);

    await user.click(
      screen.getByRole('button', { name: 'Actions for Miền Bắc' }),
    );
    const rowMenu = await screen.findByRole('menu');
    await user.click(
      within(rowMenu).getByRole('menuitem', { name: 'Archive…' }),
    );
    expect(handlers.onArchive).toHaveBeenCalledWith(['north']);

    await user.click(screen.getByRole('button', { name: 'Sub-unit' }));
    expect(handlers.onCreate).toHaveBeenCalledWith('sales');
  });

  it('shows a read-only viewer no checkboxes, no row menu and a disabled create button that says why', async () => {
    await render({ canEdit: false });
    const table = screen.getByRole('table');
    expect(within(table).queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /^Actions for/u })).toBeNull();
    expect(screen.getByRole('button', { name: 'Sub-unit' })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Why you cannot edit' }),
    ).toBeInTheDocument();
  });
});
