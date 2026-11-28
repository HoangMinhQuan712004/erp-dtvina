import { renderWithApp } from '@nocobase/app-testing/client';
import type { ColumnDef } from '@tanstack/react-table';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import {
  DataTable,
  DataTableColumnHeader,
  type DataTableLine,
} from '../../client/components/data-table/index.js';
import {
  labelSpan,
  partitionByGroup,
} from '../../client/components/data-table/report-lines.js';
import enUS from '../../client/locales/en-US.js';
import zhCN from '../../client/locales/zh-CN.js';

const namespace = '@nocobase/datatable-lines-test';
const namespaces = {
  [namespace]: {
    'en-US': async () => ({ default: enUS }),
    'zh-CN': async () => ({ default: zhCN }),
  },
};

interface Entry {
  readonly id: string;
  readonly group: string;
  readonly name: string;
  readonly debit: number;
  readonly credit: number;
}
const data: Entry[] = [
  { id: 'a1', group: 'A', name: 'alpha', debit: 30, credit: 0 },
  { id: 'a2', group: 'A', name: 'bravo', debit: 10, credit: 5 },
  { id: 'b1', group: 'B', name: 'charlie', debit: 20, credit: 1 },
  { id: 'b2', group: 'B', name: 'delta', debit: 40, credit: 2 },
];

const header = (title: string): ColumnDef<Entry>['header'] =>
  function Head({ column }) {
    return <DataTableColumnHeader column={column} title={title} />;
  };

const columns: ColumnDef<Entry>[] = [
  { id: 'name', accessorKey: 'name', header: header('Name'), meta: { label: 'Name' } },
  {
    id: 'opening',
    header: 'Opening',
    columns: [
      {
        id: 'debit',
        accessorKey: 'debit',
        header: header('Debit'),
        meta: { label: 'Opening debit', align: 'end' },
      },
      {
        id: 'credit',
        accessorKey: 'credit',
        header: header('Credit'),
        meta: { label: 'Opening credit', align: 'end' },
      },
    ],
  },
];

const names = (): string[] =>
  screen
    .getAllByRole('row')
    .map((row) => row.getAttribute('data-line-key') ?? row.textContent ?? '');

describe('report lines of DataTable', () => {
  it('keeps top, group and bottom lines around sorted records, with a two-tier head', async () => {
    const user = userEvent.setup();
    const top: DataTableLine[] = [
      { key: 'opening', tone: 'plain', label: 'Opening balance', cells: { debit: '100' } },
    ];
    const bottom: DataTableLine[] = [
      { key: 'grand', tone: 'grand', label: 'Grand total', cells: { debit: '100', credit: '8' } },
    ];
    await renderWithApp(
      <DataTable
        tableId={null}
        columns={columns}
        data={data}
        pagination={false}
        getRowId={(row) => row.id}
        topLines={top}
        bottomLines={bottom}
        groups={{
          by: (row) => row.group,
          head: (key) => [{ key: `head:${key}`, tone: 'group', label: `Group ${key}` }],
          foot: (key, rows) => [
            {
              key: `foot:${key}`,
              tone: 'total',
              label: `Total ${key}`,
              cells: { debit: String(rows.reduce((sum, row) => sum + row.debit, 0)) },
            },
          ],
        }}
      />,
      { namespace, namespaces },
    );
    // Two heading rows: the group over its two columns, the plain column spanning both.
    const heads = screen.getAllByRole('columnheader');
    expect(heads.map((cell) => cell.textContent)).toEqual(
      expect.arrayContaining(['Opening', 'Name', 'Debit', 'Credit']),
    );
    expect(screen.getByRole('columnheader', { name: 'Name' })).toHaveAttribute('rowspan', '2');
    expect(screen.getByRole('columnheader', { name: 'Opening' })).toHaveAttribute('colspan', '2');
    expect(screen.getAllByRole('columnheader', { name: 'Name' })).toHaveLength(1);

    expect(names().slice(2)).toEqual([
      'opening',
      'head:A',
      'alpha300',
      'bravo105',
      'foot:A',
      'head:B',
      'charlie201',
      'delta402',
      'foot:B',
      'grand',
    ]);

    // Sort Debit descending: the records of each group reorder, the lines and the groups stay.
    const debit = screen.getByRole('button', { name: 'Debit', exact: true });
    await user.click(debit);
    await user.click(debit);
    const order = names().slice(2);
    expect(order[0]).toBe('opening');
    expect(order[1]).toBe('head:A');
    expect(order[2]).toMatch(/^alpha/u);
    expect(order[3]).toMatch(/^bravo/u);
    expect(order[4]).toBe('foot:A');
    expect(order[5]).toBe('head:B');
    expect(order[6]).toMatch(/^delta/u);
    expect(order[7]).toMatch(/^charlie/u);
    expect(order[8]).toBe('foot:B');
    expect(order[9]).toBe('grand');
    // A line's label spans the columns before its first amount; the total is a subtotal under its rows.
    const total = screen.getAllByRole('row').find((row) => row.getAttribute('data-line-key') === 'foot:A')!;
    expect(within(total).getByText('Total A')).toBeVisible();
    expect(within(total).getByText('40')).toBeVisible();
  });

  it('does not draw the records of a folded group, and keeps its head', async () => {
    await renderWithApp(
      <DataTable
        tableId={null}
        columns={columns}
        data={data}
        pagination={false}
        getRowId={(row) => row.id}
        groups={{
          by: (row) => row.group,
          head: (key) => [{ key: `head:${key}`, tone: 'group', label: `Group ${key}` }],
          collapsed: new Set(['A']),
        }}
      />,
      { namespace, namespaces },
    );
    expect(screen.getByText('Group A')).toBeVisible();
    expect(screen.queryByText('alpha')).toBeNull();
    expect(screen.getByText('charlie')).toBeVisible();
  });
});

describe('line helpers', () => {
  it('spans the label up to the first column that has an amount', () => {
    expect(labelSpan(['a', 'b', 'c', 'd'], { c: 'x' })).toBe(2);
    expect(labelSpan(['a', 'b'], { a: 'x' })).toBe(1);
    expect(labelSpan(['a', 'b'], undefined)).toBe(2);
  });
  it('partitions by first appearance', () => {
    const rows = [
      { g: 'b', i: 3 },
      { g: 'a', i: 1 },
      { g: 'b', i: 0 },
    ];
    const out = partitionByGroup(rows, (r) => r.g, (r) => r.i);
    expect(out.map((part) => part.key)).toEqual(['b', 'a']);
    expect(out[0]!.items).toHaveLength(2);
  });
});
