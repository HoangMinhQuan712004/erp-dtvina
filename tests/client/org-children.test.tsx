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
import enUS from '../../client/locales/en-US.js';

/** Tab Đơn vị con (organization-ui.md, mục 5): scope, chips, the chips Tổng quan opens, bulk actions, read-only. */
const namespace = '@nocobase/org-children-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};

const unit = (
  id: string,
  parentId: string | null,
  options: Partial<OrgUnitRow> = {},
): OrgUnitRow => ({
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
  ...options,
});

// sales has three direct sub-units: north (with a team below), south (no head) and old (archived, a team below it).
const units: OrgUnitRow[] = [
  unit('root', null, { title: 'An Phát' }),
  unit('sales', 'root', { title: 'Kinh doanh' }),
  unit('north', 'sales', { title: 'Miền Bắc', sortOrder: 1 }),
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

let calls: ApiCall[];
const api = (call: ApiCall) => {
  calls.push(call);
  if (call.path === 'org/units/sales/overview')
    return {
      data: {
        unitId: 'sales',
        counts: {},
        issues: [
          {
            key: 'noHead',
            count: 1,
            samples: [{ id: 'south', title: 'Miền Nam' }],
          },
          { key: 'empty', count: 1, samples: [] },
          {
            key: 'noDispatcher',
            count: 5,
            samples: [
              { id: 'north', title: 'Miền Bắc' },
              { id: 'north.team', title: 'Tổ Hà Nội' },
            ],
          },
          { key: 'noReceiver', count: 0, samples: [] },
          { key: 'archivedSteps', count: 0, samples: [] },
          { key: 'disabledMembers', count: 0, samples: [] },
        ],
        lead: null,
        children: { total: 0, items: [] },
        recent: [],
      },
    };
  if (call.path.startsWith('me/tableSettings')) return { data: null };
  return new Response(null, { status: 404 });
};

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
  return (
    <>
      <UnitChildren
        unit={units.find((row) => row.id === unitId) as OrgUnitRow}
        units={units}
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
    // Tổng quan's chips are not offered here.
    expect(screen.queryByRole('button', { name: /No dispatcher/u })).toBeNull();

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

  it("opens Tổng quan's chip on the units the overview names, saying how many there are", async () => {
    await render({ initial: 'all=1&f=noDisp' });
    await waitFor(() => expect(names()).toEqual(['Miền Bắc', 'Tổ Hà Nội']));
    expect(
      screen.getByRole('button', { name: /^No dispatcher\s*5$/u }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByText('Showing the first 2 units of 5.'),
    ).toBeInTheDocument();
    expect(
      calls.filter((call) => call.path === 'org/units/sales/overview'),
    ).toHaveLength(1);
  });

  it('does not read the overview for the chips it counts itself', async () => {
    await render({ initial: 'f=noHead' });
    expect(names()).toEqual(['Miền Nam']);
    expect(calls.some((call) => call.path.endsWith('/overview'))).toBe(false);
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
