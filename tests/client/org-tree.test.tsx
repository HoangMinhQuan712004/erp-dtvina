import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import {
  buildTree,
  NO_FILTERS,
  openToDepth,
  pastedLines,
  treeView,
  upgradeParams,
  withChainOpen,
  type OrgUnitRow,
  type TreeFilters,
} from '../../client/pages/settings/organization/model.js';
import { UnitTreePane } from '../../client/pages/settings/organization/unit-tree.js';

/** The unit tree of Tổ chức (organization-ui.md, mục 5 "Cây"): what it shows, how it searches and filters, old links. */
const unit = (
  id: string,
  parentId: string | null,
  overrides: Partial<OrgUnitRow> = {},
): OrgUnitRow => ({
  id,
  title: `Unit ${id}`,
  parentId,
  head: { id: `head-${id}`, name: `Head ${id}` },
  deputies: [],
  sortOrder: 0,
  active: true,
  effective: true,
  memberCount: 1,
  ...overrides,
});
/** Công ty › Khối KD (Phòng Bán hàng, no head; Phòng Cũ, archived) › Khối Kỹ thuật › Tổ Lắp đặt (nobody). */
const UNITS = [
  unit('cty', null, { title: 'Công ty' }),
  unit('kd', 'cty', { title: 'Khối Kinh doanh' }),
  unit('bh', 'kd', { title: 'Phòng Bán hàng', head: null }),
  unit('cu', 'kd', { title: 'Phòng Cũ', active: false, effective: false }),
  unit('kt', 'cty', { title: 'Khối Kỹ thuật' }),
  unit('ld', 'kt', { title: 'Tổ Lắp đặt', memberCount: 0 }),
];
const tree = buildTree(UNITS);
const titles = (filters: TreeFilters, search = '', open = new Set<string>()) =>
  treeView(tree, { search, filters, open }).lines.map(
    (line) => `${'  '.repeat(line.depth)}${line.unit.title}`,
  );

describe('the tree model', () => {
  it('opens one level, two, all or none', () => {
    expect([...openToDepth(tree, 0)]).toEqual([]);
    expect([...openToDepth(tree, 1)]).toEqual(['cty']);
    expect([...openToDepth(tree, 2)].sort()).toEqual(['cty', 'kd', 'kt']);
    expect([...openToDepth(tree, Infinity)].sort()).toEqual([
      'cty',
      'kd',
      'kt',
    ]);
    // The chain down to a unit opens without closing what was open.
    expect([...withChainOpen(tree, new Set(['kt']), 'bh')].sort()).toEqual([
      'cty',
      'kd',
      'kt',
    ]);
  });

  it('shows the open branches, archived units only with the filter', () => {
    expect(titles(NO_FILTERS, '', openToDepth(tree, 2))).toEqual([
      'Công ty',
      '  Khối Kinh doanh',
      '    Phòng Bán hàng',
      '  Khối Kỹ thuật',
      '    Tổ Lắp đặt',
    ]);
    expect(
      titles({ ...NO_FILTERS, archived: true }, '', openToDepth(tree, 2)),
    ).toContain('    Phòng Cũ');
  });

  it('searches without accents, keeps the chain above each match open, and lists the matches in tree order', () => {
    const view = treeView(tree, {
      search: 'phong',
      filters: NO_FILTERS,
      open: new Set(),
    });
    expect(view.mode).toBe('search');
    // An archived unit is found too, so it can be restored from there.
    expect(view.hits).toEqual(['bh', 'cu']);
    expect(view.lines.map((line) => [line.unit.id, line.match])).toEqual([
      ['cty', false],
      ['kd', false],
      ['bh', true],
      ['cu', true],
    ]);
    // By code as well.
    expect(
      treeView(tree, { search: 'LD', filters: NO_FILTERS, open: new Set() })
        .hits,
    ).toEqual(['ld']);
  });

  it('filters to units in effect without a head or without people, the same way', () => {
    const noHead = treeView(tree, {
      search: '',
      filters: { ...NO_FILTERS, noHead: true },
      open: new Set(),
    });
    expect(noHead.mode).toBe('filter');
    // Phòng Cũ has no head either, but it is archived.
    expect(noHead.hits).toEqual(['bh']);
    expect(
      treeView(tree, {
        search: '',
        filters: { ...NO_FILTERS, empty: true },
        open: new Set(),
      }).hits,
    ).toEqual(['ld']);
  });

  it('rewrites an old address to the current keys and leaves a current one alone', () => {
    expect(
      upgradeParams(
        new URLSearchParams('unit=kd&tab=members&view=chart&archived=1'),
      )?.toString(),
    ).toBe('u=kd&t=members&v=chart');
    expect(
      upgradeParams(new URLSearchParams('view=list&filter=x'))?.toString(),
    ).toBe('');
    expect(upgradeParams(new URLSearchParams('u=kd&t=work'))).toBeNull();
  });

  it('reads a pasted list by line, comma or semicolon, keeping repeats for the server to name', () => {
    expect(pastedLines(' an\nbinh@x.vn, cuong ;\n\nan ')).toEqual([
      'an',
      'binh@x.vn',
      'cuong',
      'an',
    ]);
  });
});

const namespace = '@nocobase/org-tree-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

/** The tree pane as the page holds it: search, filters and open branches in state. */
function Harness({ onSelect }: { readonly onSelect: (id: string) => void }) {
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<TreeFilters>(NO_FILTERS);
  const [open, setOpen] = useState<ReadonlySet<string>>(() =>
    openToDepth(tree, 1),
  );
  const [selected, setSelected] = useState<string | null>('cty');
  return (
    <UnitTreePane
      tree={tree}
      selectedId={selected}
      search={search}
      onSearch={setSearch}
      filters={filters}
      onFilters={setFilters}
      open={open}
      onOpen={setOpen}
      canEdit
      canDrag={false}
      onSelect={(id) => {
        setSelected(id);
        onSelect(id);
      }}
      onCreate={() => {}}
      onChart={() => {}}
      onPerson={() => {}}
      onMove={() => {}}
      noUnitSelected={false}
      onNoUnit={() => {}}
    />
  );
}

it('jumps between search results with the arrow keys and opens the current one with Enter', async () => {
  const user = userEvent.setup();
  const onSelect = vi.fn();
  await renderWithApp(<Harness onSelect={onSelect} />, {
    namespace,
    namespaces,
    services,
    fetch: answerApi((call) => {
      if (call.path === 'authorization/permissions')
        return { data: { unrestricted: true, permissions: [] } };
      if (call.path === 'org/people')
        return {
          data: [],
          meta: { limit: 20, offset: 0, hasMore: false },
        };
      return { data: [] };
    }),
  });
  const box = await screen.findByRole('searchbox', {
    name: 'Search units or people',
  });
  await user.type(box, 'phong');
  expect(await screen.findByText('1/2 units match')).toBeInTheDocument();
  await user.keyboard('{ArrowDown}');
  expect(screen.getByText('2/2 units match')).toBeInTheDocument();
  await user.keyboard('{Enter}');
  expect(onSelect).toHaveBeenLastCalledWith('cu');
  // The tree marks the match the arrows point at and the selected unit.
  const rows = within(screen.getByRole('tree', { name: 'Unit tree' }))
    .getAllByRole('treeitem')
    .map((row) => row.getAttribute('title'));
  expect(rows).toEqual([
    'Công ty',
    'Khối Kinh doanh',
    'Phòng Bán hàng',
    'Phòng Cũ (archived)',
  ]);
  // Nobody matched, and the group says so.
  expect(await screen.findByText('Nobody matches.')).toBeInTheDocument();
});
