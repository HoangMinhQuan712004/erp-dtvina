// Tree rows of DataTable (components.md, "Tree data is a DataTable"): the name column indents by depth and carries the
// arrow, a branch being read is a skeleton row, "Open all" and "Close all" stand on the toolbar, and a table that does
// not use the mode is left as it was.
import { renderWithApp } from '@nocobase/app-testing/client';
import type { ColumnDef } from '@tanstack/react-table';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  DataTable,
  type DataTableTree,
} from '../../client/components/data-table/index.js';
import enUS from '../../client/locales/en-US.js';
import zhCN from '../../client/locales/zh-CN.js';

const namespace = '@nocobase/datatable-tree-test';
const namespaces = {
  [namespace]: {
    'en-US': async () => ({ default: enUS }),
    'zh-CN': async () => ({ default: zhCN }),
  },
};

interface Node {
  readonly id: string;
  readonly name: string;
  readonly depth: number;
  readonly parent: boolean;
  readonly kind?: 'node' | 'skeleton' | 'status';
}

const columns: ColumnDef<Node>[] = [
  {
    id: 'name',
    header: 'Name',
    enableSorting: false,
    enableHiding: false,
    meta: { plain: true, wrap: true, fitWidth: 200, minWidth: 160 },
    cell: ({ row }) => <span>{row.original.name}</span>,
  },
  {
    id: 'kind',
    header: 'Kind',
    enableSorting: false,
    cell: ({ row }) => <span>kind of {row.original.name}</span>,
  },
];

const base: Node[] = [
  { id: 'a', name: 'Assets', depth: 0, parent: true },
  { id: 'a1', name: 'Cash', depth: 1, parent: true },
  { id: 'a11', name: 'Petty cash', depth: 2, parent: false },
  { id: 'l', name: 'Liabilities', depth: 0, parent: false },
];

function treeOf(
  open: ReadonlySet<string>,
  onToggle: (id: string) => void,
  extra: Partial<DataTableTree<Node>> = {},
): DataTableTree<Node> {
  return {
    column: 'name',
    label: 'Chart',
    row: (node) => ({
      kind: node.kind,
      depth: node.depth,
      hasChildren: node.parent,
      open: open.has(node.id),
      label: node.name,
    }),
    onToggle: (node) => onToggle(node.id),
    ...extra,
  };
}

function Harness({
  data = base,
  onToggle = () => {},
  extra,
}: {
  readonly data?: Node[];
  readonly onToggle?: (id: string) => void;
  readonly extra?: Partial<DataTableTree<Node>>;
}): ReactElement {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(['a']));
  return (
    <DataTable<Node>
      tableId={null}
      columns={columns}
      data={data}
      getRowId={(node) => node.id}
      pagination={false}
      tree={treeOf(
        open,
        (id) => {
          onToggle(id);
          setOpen((before) => {
            const next = new Set(before);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
          });
        },
        extra,
      )}
    />
  );
}

const render = (ui: ReactElement) =>
  renderWithApp(ui, { namespace, namespaces });

describe('DataTable tree rows', () => {
  it('indents the name column by depth and puts the arrow on rows with children', async () => {
    await render(<Harness />);
    const grid = screen.getByRole('treegrid', { name: 'Chart' });
    const rows = within(grid)
      .getAllByRole('row')
      .filter((row) => row.hasAttribute('data-tree-row'));
    expect(rows.map((row) => row.getAttribute('aria-level'))).toEqual([
      '1',
      '2',
      '3',
      '1',
    ]);
    // The indent is a spacer as wide as the depth: nothing indents a root, two levels the grandchild.
    const indent = (row: HTMLElement): string =>
      (
        row.querySelector(
          '[data-slot="data-table-tree-cell"] > span',
        ) as HTMLElement
      ).style.width;
    expect(indent(rows[0]!)).toBe('0rem');
    expect(indent(rows[2]!)).toBe('2.5rem');
    // The arrow is only on rows that have children; the row itself says whether it is open.
    expect(rows[0]).toHaveAttribute('aria-expanded', 'true');
    expect(rows[1]).toHaveAttribute('aria-expanded', 'false');
    expect(rows[2]).not.toHaveAttribute('aria-expanded');
    expect(rows[3]).not.toHaveAttribute('aria-expanded');
    expect(
      within(rows[0]!).getByRole('button', { name: 'Collapse Assets' }),
    ).toBeVisible();
    expect(
      within(rows[1]!).getByRole('button', { name: 'Expand Cash' }),
    ).toBeVisible();
    expect(
      within(rows[2]!).queryByRole('button', { name: /Expand|Collapse/u }),
    ).toBeNull();
  });

  it('opens and closes a row from its arrow and from the keyboard, and a click on the arrow is not a row click', async () => {
    const user = userEvent.setup();
    const toggled = vi.fn();
    const clicked = vi.fn();
    await render(
      <DataTable<Node>
        tableId={null}
        columns={columns}
        data={base}
        getRowId={(node) => node.id}
        pagination={false}
        onRowClick={(row) => clicked(row.original.id)}
        tree={treeOf(new Set(['a']), toggled)}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Expand Cash' }));
    expect(toggled).toHaveBeenCalledWith('a1');
    expect(clicked).not.toHaveBeenCalled();
    // ArrowRight opens a closed row, ArrowLeft closes an open one; Enter is the row's own click.
    const cash = screen
      .getAllByRole('row')
      .find((row) => row.getAttribute('data-tree-row') === 'a1')!;
    cash.focus();
    await user.keyboard('{ArrowRight}');
    expect(toggled).toHaveBeenCalledTimes(2);
    const assets = screen
      .getAllByRole('row')
      .find((row) => row.getAttribute('data-tree-row') === 'a')!;
    assets.focus();
    await user.keyboard('{ArrowLeft}');
    expect(toggled).toHaveBeenLastCalledWith('a');
    await user.keyboard('{Enter}');
    expect(clicked).toHaveBeenCalledWith('a');
    // ArrowDown moves the focus to the next row.
    await user.keyboard('{ArrowDown}');
    expect(cash).toHaveFocus();
  });

  it('draws a skeleton row for a branch being read and a status row in the name column only', async () => {
    const data: Node[] = [
      { id: 'a', name: 'Assets', depth: 0, parent: true },
      { id: 'a:s0', name: '', depth: 1, parent: false, kind: 'skeleton' },
      {
        id: 'a:err',
        name: 'Failed branch',
        depth: 1,
        parent: false,
        kind: 'status',
      },
    ];
    const clicked = vi.fn();
    await renderWithApp(
      <DataTable<Node>
        tableId={null}
        columns={columns}
        data={data}
        getRowId={(node) => node.id}
        pagination={false}
        onRowClick={(row) => clicked(row.original.id)}
        tree={treeOf(new Set(['a']), () => {})}
      />,
      { namespace, namespaces },
    );
    const skeleton = screen
      .getAllByRole('row')
      .find((row) => row.getAttribute('data-tree-row') === 'a:s0')!;
    expect(skeleton).toHaveAttribute('aria-busy', 'true');
    expect(skeleton).not.toHaveAttribute('tabindex');
    expect(skeleton.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    // Only the tree column is drawn: the other column's cell is not asked for placeholder rows.
    expect(screen.getAllByText(/^kind of /u)).toHaveLength(1);
    const status = screen
      .getAllByRole('row')
      .find((row) => row.getAttribute('data-tree-row') === 'a:err')!;
    expect(within(status).getByText('Failed branch')).toBeVisible();
    status.click();
    skeleton.click();
    expect(clicked).not.toHaveBeenCalled();
  });

  it('has "Open all" and "Close all" on the toolbar', async () => {
    const user = userEvent.setup();
    const openAll = vi.fn();
    const closeAll = vi.fn();
    await render(
      <DataTable<Node>
        tableId={null}
        columns={columns}
        data={base}
        getRowId={(node) => node.id}
        pagination={false}
        search={<span>search box</span>}
        tree={treeOf(new Set(), () => {}, {
          onOpenAll: openAll,
          onCloseAll: closeAll,
        })}
      />,
    );
    // On the toolbar, not in a heading where it would read as a sort arrow.
    const toolbar = document.querySelector<HTMLElement>(
      '[data-slot="data-table-toolbar"]',
    )!;
    expect(
      within(toolbar).getByRole('button', { name: 'Expand all' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('columnheader', { name: /Expand all/u }),
    ).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Expand all' }));
    await user.click(screen.getByRole('button', { name: 'Collapse all' }));
    expect(openAll).toHaveBeenCalledTimes(1);
    expect(closeAll).toHaveBeenCalledTimes(1);
  });

  it('shows "Open all" busy while it works and both buttons wait while disabled', async () => {
    await render(
      <DataTable<Node>
        tableId={null}
        columns={columns}
        data={base}
        getRowId={(node) => node.id}
        pagination={false}
        search={<span>search box</span>}
        tree={treeOf(new Set(), () => {}, {
          onOpenAll: () => {},
          onCloseAll: () => {},
          busy: true,
          disabled: true,
        })}
      />,
    );
    expect(screen.getByRole('button', { name: /Opening/u })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Collapse all' })).toBeDisabled();
  });

  it('scrolls to the row asked for once it is drawn', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const frames = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        callback(0);
        return 1;
      });
    await render(
      <Harness
        extra={{ scrollTo: { id: 'a1', nonce: 1 } }}
        data={base.map((node) => node)}
      />,
    );
    expect(scroll).toHaveBeenCalledTimes(1);
    frames.mockRestore();
  });

  it('leaves a table that does not use the mode as it was', async () => {
    await render(
      <DataTable<Node>
        tableId={null}
        columns={columns}
        data={base}
        getRowId={(node) => node.id}
        pagination={false}
      />,
    );
    expect(screen.queryByRole('treegrid')).toBeNull();
    expect(screen.getByRole('table')).toBeInTheDocument();
    for (const row of screen.getAllByRole('row')) {
      expect(row).not.toHaveAttribute('data-tree-row');
      expect(row).not.toHaveAttribute('aria-level');
      expect(row).not.toHaveAttribute('tabindex');
    }
    expect(
      screen.queryByRole('button', { name: /Expand|Collapse/u }),
    ).toBeNull();
    expect(
      document.querySelector('[data-slot="data-table-tree-cell"]'),
    ).toBeNull();
  });
});
