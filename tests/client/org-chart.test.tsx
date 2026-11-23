import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OrgChart } from '../../client/pages/settings/organization/chart/index.js';
import type { OrgUnitRow } from '../../client/pages/settings/organization/model.js';
import enUS from '../../client/locales/en-US.js';

/** Sơ đồ toàn cây (organization-ui.md, mục 5): search, the two highlights, ↑ ↓ and the phone's list. */
const namespace = '@nocobase/org-chart-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};

function unit(
  id: string,
  title: string,
  parentId: string | null,
  options: {
    readonly head?: boolean;
    readonly members?: number;
    readonly archived?: boolean;
  } = {},
): OrgUnitRow {
  const members = options.members ?? 3;
  return {
    id,
    title,
    parentId,
    head: options.head ? { id: `h-${id}`, name: `Head of ${title}` } : null,
    deputies: [],
    sortOrder: 0,
    active: !options.archived,
    effective: !options.archived,
    memberCount: members,
    subtreeMemberCount: members,
    tone: null,
  };
}

// The root has no head: "No head" counts it too.
const units: readonly OrgUnitRow[] = [
  unit('root', 'Công ty An Phát', null, { members: 2 }),
  unit('sales', 'Phòng Kinh doanh', 'root'),
  unit('north', 'Tổ Giao nhận Miền Bắc', 'sales', { head: true, members: 0 }),
  unit('south', 'Tổ Giao nhận Miền Nam', 'sales'),
  unit('tech', 'Phòng Công nghệ', 'root', { head: true }),
  unit('old', 'Phòng Giao nhận cũ', 'root', { archived: true }),
];

function Host({
  onGo,
  onSelect,
  onOpen,
}: {
  readonly onGo: (patch: Record<string, string | null>) => void;
  readonly onSelect: (id: string) => void;
  readonly onOpen: (id: string, tab: string) => void;
}): ReactElement {
  const [params, setParams] = useState(() => new URLSearchParams('u=root'));
  const go = (patch: Record<string, string | null>) => {
    onGo(patch);
    setParams((before) => {
      const next = new URLSearchParams(before);
      for (const [key, value] of Object.entries(patch)) {
        if (value === null) next.delete(key);
        else next.set(key, value);
      }
      return next;
    });
  };
  return (
    <div style={{ height: 800 }}>
      <OrgChart
        units={units}
        selectedId={params.get('u')}
        params={params}
        go={go}
        showArchived={false}
        listShown={false}
        onToggleList={() => {}}
        onSelect={(id) => {
          onSelect(id);
          go({ u: id });
        }}
        onOpen={onOpen}
        onClose={() => {}}
      />
    </div>
  );
}

async function render() {
  const onGo = vi.fn<(patch: Record<string, string | null>) => void>();
  const onSelect = vi.fn<(id: string) => void>();
  const onOpen = vi.fn<(id: string, tab: string) => void>();
  await renderWithApp(
    <Host onGo={onGo} onSelect={onSelect} onOpen={onOpen} />,
    {
      namespace,
      namespaces,
      fetch: answerApi(() => new Response(null, { status: 404 })),
    },
  );
  await screen.findByRole('region', { name: 'Whole-tree chart' });
  return { onGo, onSelect, onOpen };
}

function phone(matches: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: matches && query.includes('max-width'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('OrgChart', () => {
  it('counts the root among the units without a head, and leaves the archived out', async () => {
    phone(false);
    await render();
    expect(screen.getByRole('button', { name: /^No head\s*3$/u })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /^Nobody in it\s*1$/u }),
    ).toBeTruthy();
  });

  it('finds a unit without accents, selects the first and writes search and unit in one go', async () => {
    phone(false);
    const user = userEvent.setup();
    const { onGo } = await render();
    await user.type(
      screen.getByRole('searchbox', { name: 'Find a unit on the chart' }),
      'giao nhan',
    );
    // "Phòng Giao nhận cũ" is archived and not shown, so two match.
    expect((await screen.findByRole('status')).textContent).toMatch(
      /^1 of 2 units matching/u,
    );
    expect(onGo).toHaveBeenLastCalledWith({ q: 'giao nhan', u: 'north' });
  });

  it('steps through a highlight with ↑ ↓, each step selecting its unit', async () => {
    phone(false);
    const user = userEvent.setup();
    const { onGo, onSelect } = await render();
    await user.click(screen.getByRole('button', { name: /^No head\s*3$/u }));
    // The root is already selected, so the first hit writes only the highlight.
    expect(onGo).toHaveBeenLastCalledWith({ hl: 'noHead', q: null });
    expect(screen.getByRole('status').textContent).toMatch(
      /^1 of 3 units without a head/u,
    );
    await user.click(screen.getByRole('button', { name: 'Next result' }));
    expect(onSelect).toHaveBeenLastCalledWith('sales');
    await user.click(screen.getByRole('button', { name: 'Next result' }));
    expect(onSelect).toHaveBeenLastCalledWith('south');
    await user.click(screen.getByRole('button', { name: 'Previous result' }));
    expect(onSelect).toHaveBeenLastCalledWith('sales');
    expect(screen.getByRole('status').textContent).toMatch(/^2 of 3 /u);
  });

  it('reads the tree level by level on a phone and opens a unit from it', async () => {
    phone(true);
    const user = userEvent.setup();
    const { onOpen } = await render();
    const view = screen.getByRole('group', { name: 'How to show the chart' });
    expect(within(view).getByRole('button', { name: 'List' })).toBeTruthy();
    expect(screen.getByText('Units below (2)')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Phòng Kinh doanh/u }));
    expect(screen.getByText('Units below (2)')).toBeTruthy();
    const path = screen.getByRole('navigation', { name: 'Units above' });
    expect(
      within(path)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Công ty An Phát', 'Phòng Kinh doanh']);
    await user.click(screen.getByRole('button', { name: 'Open the unit' }));
    expect(onOpen).toHaveBeenCalledWith('sales', 'overview');
  });

  it('lists the matches on a phone instead of the level', async () => {
    phone(true);
    const user = userEvent.setup();
    await render();
    await user.type(
      screen.getByRole('searchbox', { name: 'Find a unit on the chart' }),
      'mien nam',
    );
    expect((await screen.findByText('1 matching unit')).textContent).toBe(
      '1 matching unit',
    );
    expect(
      screen.getByRole('button', { name: /Tổ Giao nhận Miền Nam/u }),
    ).toBeTruthy();
    expect(screen.queryByText(/^Units below/u)).toBeNull();
  });
});
