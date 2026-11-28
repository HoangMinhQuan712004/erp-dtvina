import { renderWithApp } from '@nocobase/app-testing/client';
import type { ColumnDef, PaginationState } from '@tanstack/react-table';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { useState } from 'react';
import { describe, it, expect } from 'vitest';
import {
  DataTable,
  DataTableColumnHeader,
  DataTableViewOptions,
} from '../../client/components/data-table/index.js';
import enUS from '../../client/locales/en-US.js';
import zhCN from '../../client/locales/zh-CN.js';
const namespace = '@nocobase/datatable-test';
const namespaces = {
  [namespace]: {
    'en-US': async () => ({ default: enUS }),
    'zh-CN': async () => ({ default: zhCN }),
  },
};
type Item = { id: string; amount: number };
const rows: Item[] = Array.from({ length: 12 }, (_, amount) => ({
  id: `row-${amount}`,
  amount,
}));
const columns: ColumnDef<Item>[] = [
  { accessorKey: 'id', header: 'ID', enableHiding: false },
  {
    accessorKey: 'amount',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title='Amount' />
    ),
  },
];
describe('standard DataTable', () => {
  it('uses real TanStack sorting, pagination and column visibility with restoration', async () => {
    const user = userEvent.setup();
    await renderWithApp(
      <DataTable
        tableId={null}
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        showSelectedCount={false}
        toolbar={(table) => (
          <DataTableViewOptions table={table} getColumnLabel={() => 'Amount'} />
        )}
      />,
      { namespace, namespaces },
    );
    expect(screen.getByText('Page 1 of 2')).toBeVisible();
    // The foot gives no number of rows (docs/design/table.md, "Số liệu trên trang danh sách", 2026-11-22).
    expect(screen.queryByText(/\d+ rows?$/u)).toBeNull();
    expect(screen.queryByText('row-10')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Go to next page' }));
    expect(screen.getByText('row-10')).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: 'Go to previous page' }),
    );
    // A header click cycles ascending, descending and unsorted (docs/design/table.md).
    const amount = screen.getByRole('button', { name: 'Amount', exact: true });
    await user.click(amount);
    expect(
      screen.getByRole('columnheader', { name: 'Amount' }),
    ).toHaveAttribute('aria-sort', 'ascending');
    await user.click(amount);
    expect(
      within(screen.getAllByRole('row')[1]!).getByText('row-11'),
    ).toBeVisible();
    await user.click(amount);
    expect(
      screen.getByRole('columnheader', { name: 'Amount' }),
    ).toHaveAttribute('aria-sort', 'none');
    expect(
      within(screen.getAllByRole('row')[1]!).getByText('row-0'),
    ).toBeVisible();
    await user.click(amount);
    await user.click(amount);
    await user.click(screen.getByRole('button', { name: 'View', exact: true }));
    await user.click(
      await screen.findByRole('menuitemcheckbox', {
        name: 'Amount',
        exact: true,
      }),
    );
    // Only ID: the gear has no header cell of its own, it sits over the last one (accounting-ui.md, "Làm lại 3").
    expect(screen.getAllByRole('columnheader', { hidden: true })).toHaveLength(
      1,
    );
    await user.click(
      await screen.findByRole('menuitemcheckbox', {
        name: 'Amount',
        exact: true,
      }),
    );
    expect(screen.getByRole('columnheader', { name: 'Amount' })).toBeVisible();
  });
  it('preserves the server page and sort instead of applying client paging or sorting again', async () => {
    const user = userEvent.setup();
    const pageRows = rows.slice(0, 2);
    function ServerPage() {
      const [page, setPage] = useState<PaginationState>({
        pageIndex: 2,
        pageSize: 2,
      });
      return (
        <DataTable
          tableId={null}
          columns={columns}
          data={pageRows}
          manualPagination
          rowCount={12}
          paginationState={page}
          onPaginationChange={setPage}
          manualSorting
          sortingState={[{ id: 'amount', desc: true }]}
          showSelectedCount={false}
          pageSizeOptions={[2]}
        />
      );
    }
    await renderWithApp(<ServerPage />, { namespace, namespaces });
    expect(screen.getByText('Page 3 of 6')).toBeVisible();
    expect(screen.getByText('row-0')).toBeVisible();
    expect(
      within(screen.getAllByRole('row')[1]!).getByText('row-0'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Go to next page' }));
    expect(screen.getByText('Page 4 of 6')).toBeVisible();
    expect(screen.getByText('row-0')).toBeVisible();
  });
  it('localizes successful emptiness without column heads or paging controls', async () => {
    await renderWithApp(
      <DataTable
        tableId={null}
        columns={columns}
        data={[]}
        showSelectedCount={false}
      />,
      { namespace, namespaces, locale: 'zh-CN' },
    );
    expect(screen.getByText(zhCN.listFeedback.empty)).toBeVisible();
    // An empty list shows its feedback alone (docs/design/table.md, "Bảng không có dòng", 2026-11-22).
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(
      screen.queryByText(zhCN.dataTable.noResults),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: zhCN.dataTable.nextPage }),
    ).not.toBeInTheDocument();
  });

  // Column lines (owner, 2026-11-28): every cell carries the data-slot the shared rule in client/styles.css draws the
  // 1px --column-line (--border at 60%) line from; a table never switches it off.
  it('gives every head and cell the slot the shared column-line rule draws from', async () => {
    await renderWithApp(
      <DataTable
        tableId={null}
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        showSelectedCount={false}
      />,
      { namespace, namespaces },
    );
    const table = screen.getByRole('table');
    const heads = table.querySelectorAll('th');
    expect(heads.length).toBeGreaterThan(1);
    for (const head of heads) {
      expect(head).toHaveAttribute('data-slot', 'table-head');
    }
    const cells = table.querySelectorAll('tbody td');
    expect(cells.length).toBeGreaterThan(1);
    for (const cell of cells) {
      expect(cell).toHaveAttribute('data-slot', 'table-cell');
    }
    const css = readFileSync(
      new URL('../../client/styles.css', import.meta.url),
      'utf8',
    );
    expect(css).toMatch(
      /\[data-slot='table-head'\],\s*\[data-slot='table-cell'\][^{]*\):not\(:last-child\)::after \{[^}]*var\(--column-line\)/u,
    );
  });
});
