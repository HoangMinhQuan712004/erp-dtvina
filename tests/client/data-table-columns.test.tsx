import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import type { ColumnDef, PaginationState } from '@tanstack/react-table';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  DataTable,
  DataTableColumnHeader,
} from '../../client/components/data-table/index.js';
import {
  resolveColumns,
  selectionRange,
  toSettings,
} from '../../client/components/data-table/column-settings.js';
import { clearTableSettingsCache } from '../../client/hooks/use-table-settings.js';
import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';

const namespace = '@nocobase/data-table-columns-test';
const namespaces = {
  [namespace]: {
    'en-US': async () => ({ default: enUS }),
    'vi-VN': async () => ({ default: viVN }),
  },
};
type Item = { id: string; amount: number; note: string };
const rows: Item[] = Array.from({ length: 12 }, (_, amount) => ({
  id: `row-${amount}`,
  amount,
  note: `note ${amount}`,
}));
const columns: ColumnDef<Item>[] = [
  { accessorKey: 'id', header: 'ID' },
  {
    accessorKey: 'amount',
    meta: { align: 'end', label: 'Amount' },
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title='Amount' />
    ),
  },
  { accessorKey: 'note', header: 'Note' },
];
const headers = () =>
  screen
    .getAllByRole('columnheader')
    .map((cell) => cell.textContent)
    .filter(Boolean);

afterEach(() => clearTableSettingsCache());

describe('column settings model', () => {
  it('ignores saved columns the code dropped and appends the ones it added', () => {
    const resolved = resolveColumns(['id', 'amount', 'note'], {
      order: ['amount', 'gone', 'id', 'amount'],
      widths: { amount: 20, gone: 300, note: 9000 },
      hidden: ['gone', 'note'],
      pinned: ['gone', 'id'],
    });
    expect(resolved.order).toEqual(['amount', 'id', 'note']);
    // A width below 64px or above the limit is brought back within it.
    expect(resolved.widths).toEqual({ amount: 64, note: 600 });
    expect([...resolved.hidden]).toEqual(['note']);
    expect([...resolved.pinned]).toEqual(['id']);
  });

  it('stores only what differs from the code', () => {
    const declared = ['id', 'amount'];
    expect(toSettings(declared, resolveColumns(declared, null))).toBeNull();
    expect(
      toSettings(
        declared,
        resolveColumns(declared, { order: ['id', 'amount'], hidden: [] }),
      ),
    ).toBeNull();
    expect(
      toSettings(declared, resolveColumns(declared, { order: ['amount'] })),
    ).toEqual({ order: ['amount', 'id'] });
  });

  it('keeps a Shift range inside the rows of the page', () => {
    const page = ['a', 'b', 'c', 'd'];
    expect(selectionRange(page, 'd', 'b')).toEqual(['b', 'c', 'd']);
    // An anchor on another page starts a new range at the clicked row.
    expect(selectionRange(page, 'x', 'c')).toEqual(['c']);
    expect(selectionRange(page, undefined, 'a')).toEqual(['a']);
  });
});

describe('DataTable columns', () => {
  it('applies the saved settings, ignoring a dropped column and appending a new one', async () => {
    const calls: ApiCall[] = [];
    await renderWithApp(
      <DataTable tableId='test.items' columns={columns} data={rows} />,
      {
        namespace,
        namespaces,
        fetch: answerApi((call) => {
          calls.push(call);
          // Saved before `note` existed, with a column the code has since dropped.
          return {
            data: {
              'test.items': {
                order: ['amount', 'gone', 'id'],
                hidden: ['gone'],
                widths: { amount: 180 },
              },
            },
          };
        }),
      },
    );
    await waitFor(() => expect(headers()).toEqual(['Amount', 'ID', 'Note']));
    expect(screen.getByRole('columnheader', { name: 'Amount' })).toHaveStyle({
      width: '180px',
    });
    // Numbers sit on the right; the first column is the record's name.
    const firstRow = screen.getAllByRole('row')[1]!;
    expect(within(firstRow).getByText('0')).toHaveClass('text-right');
    expect(within(firstRow).getByText('0')).toHaveAttribute('data-first');
    // Every saved setting comes in one read; no table asks for its own.
    expect(calls.map((call) => call.path)).toEqual(['me/savedTableSettings']);
  });

  it('reads the settings of a table once per page load', async () => {
    const calls: ApiCall[] = [];
    const fetch = answerApi((call) => {
      calls.push(call);
      return { data: {} };
    });
    const first = await renderWithApp(
      <DataTable tableId='test.once' columns={columns} data={rows} />,
      { namespace, namespaces, fetch },
    );
    await waitFor(() => expect(calls).toHaveLength(1));
    first.unmount();
    await renderWithApp(
      <DataTable tableId='test.once' columns={columns} data={rows} />,
      { namespace, namespaces, fetch },
    );
    expect(headers()).toEqual(['ID', 'Amount', 'Note']);
    expect(calls).toHaveLength(1);
  });

  it('changes columns in "Column settings", saves once after the burst and resets', async () => {
    const user = userEvent.setup();
    const calls: ApiCall[] = [];
    await renderWithApp(
      <DataTable tableId='test.dialog' columns={columns} data={rows} />,
      {
        namespace,
        namespaces,
        locale: 'vi-VN',
        fetch: answerApi((call) => {
          calls.push(call);
          return call.method === 'GET' ? { data: null } : undefined;
        }),
      },
    );
    await user.click(
      await screen.findByRole('button', { name: 'Cấu hình cột' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Cấu hình cột' });
    const items = within(dialog).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining('ID'),
      expect.stringContaining('Amount'),
      expect.stringContaining('Note'),
    ]);
    // Hide Note, pin ID, type a width for Amount.
    await user.click(
      within(items[2]!).getByRole('checkbox', { name: 'Hiện cột' }),
    );
    await user.click(within(items[0]!).getByRole('checkbox', { name: 'Dính' }));
    const width = within(items[1]!).getByRole('textbox', { name: 'Độ rộng' });
    await user.type(width, '30');
    expect(within(dialog).getByRole('alert')).toHaveTextContent('64');
    expect(
      within(dialog).getByRole('button', { name: 'Cập nhật' }),
    ).toBeDisabled();
    await user.clear(width);
    await user.type(width, '150');
    await user.click(within(dialog).getByRole('button', { name: 'Cập nhật' }));

    expect(headers()).toEqual(['ID', 'Amount']);
    expect(screen.getByRole('columnheader', { name: 'ID' })).toHaveAttribute(
      'data-pinned',
      'start-edge',
    );
    await waitFor(
      () =>
        expect(calls.filter((call) => call.method === 'PUT')).toEqual([
          expect.objectContaining({
            path: 'me/tableSettings/test.dialog',
            json: { widths: { amount: 150 }, hidden: ['note'], pinned: ['id'] },
          }),
        ]),
      { timeout: 2000 },
    );

    await user.click(screen.getByRole('button', { name: 'Cấu hình cột' }));
    await user.click(
      await screen.findByRole('button', { name: 'Về mặc định' }),
    );
    expect(headers()).toEqual(['ID', 'Amount', 'Note']);
    await waitFor(
      () => expect(calls.some((call) => call.method === 'DELETE')).toBe(true),
      { timeout: 2000 },
    );
  });
});

describe('DataTable selection', () => {
  function Selectable({ onArchive }: { readonly onArchive: () => void }) {
    const [page, setPage] = useState<PaginationState>({
      pageIndex: 0,
      pageSize: 5,
    });
    return (
      <DataTable
        tableId={null}
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        paginationState={page}
        onPaginationChange={setPage}
        bulkActions={() => [
          { key: 'archive', label: 'Archive', onSelect: onArchive },
          { key: 'tag', label: 'Tag', menu: true, onSelect: onArchive },
          {
            key: 'delete',
            label: 'Delete',
            menu: true,
            onSelect: onArchive,
            destructive: {
              title: 'Delete the selected rows?',
              confirmLabel: 'Delete',
            },
          },
        ]}
      />
    );
  }

  it('makes the checkbox element itself a 44px square under a finger, and its drawn box 20px (R4 step 0)', async () => {
    await renderWithApp(<Selectable onArchive={vi.fn()} />, {
      namespace,
      namespaces,
    });
    for (const box of screen.getAllByRole('checkbox')) {
      // jsdom has no pointer media: the classes are what styles.css and Tailwind turn into the sizes.
      expect(box.className).toContain('pointer-coarse:size-11');
      expect(box.className).toContain('pointer-coarse:before:size-5');
      expect(box.className).toContain('pointer-coarse:-m-3.5');
    }
  });

  it('selects a range with Shift, names the count and runs a bulk action', async () => {
    const user = userEvent.setup();
    const archive = vi.fn();
    await renderWithApp(<Selectable onArchive={archive} />, {
      namespace,
      namespaces,
    });
    const boxes = () => screen.getAllByRole('checkbox', { name: 'Select row' });
    await user.click(boxes()[0]!);
    await user.keyboard('{Shift>}');
    await user.click(boxes()[3]!);
    await user.keyboard('{/Shift}');
    expect(boxes().map((box) => box.getAttribute('aria-checked'))).toEqual([
      'true',
      'true',
      'true',
      'true',
      'false',
    ]);
    // The header row now reads the count, the only place it shows: the footer does not repeat it.
    expect(screen.getByText('4 selected')).toBeVisible();
    expect(screen.queryByText(/of 5 row/)).toBeNull();
    expect(
      screen.getByRole('checkbox', { name: 'Select all on this page' }),
    ).toHaveAttribute('data-indeterminate');
    // A frequent action is a button; one marked `menu` waits under ⋯, the destructive one last.
    const bar = screen.getByRole('toolbar', { name: 'Actions' });
    expect(within(bar).getByRole('button', { name: 'Archive' })).toBeVisible();
    await user.click(within(bar).getByRole('button', { name: 'More actions' }));
    const menu = await screen.findByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Tag', 'Delete']);
    // The destructive one asks first.
    await user.click(within(menu).getByRole('menuitem', { name: 'Delete' }));
    const confirm = await screen.findByRole('alertdialog');
    expect(archive).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(archive).toHaveBeenCalledTimes(1));
    expect(archive.mock.calls[0]![0]).toHaveLength(4);
    await waitFor(() =>
      expect(screen.queryByText('4 selected')).not.toBeInTheDocument(),
    );
  });

  it('never carries a selection to another page', async () => {
    const user = userEvent.setup();
    await renderWithApp(<Selectable onArchive={() => {}} />, {
      namespace,
      namespaces,
    });
    await user.click(
      screen.getAllByRole('checkbox', { name: 'Select row' })[4]!,
    );
    expect(screen.getByText('1 selected')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Go to next page' }));
    expect(screen.queryByText('1 selected')).not.toBeInTheDocument();
    // A Shift-click on the new page starts from the clicked row, not from the previous page's anchor.
    await user.keyboard('{Shift>}');
    await user.click(
      screen.getAllByRole('checkbox', { name: 'Select row' })[2]!,
    );
    await user.keyboard('{/Shift}');
    expect(screen.getByText('1 selected')).toBeVisible();
  });

  it('has no checkboxes without bulk actions', async () => {
    await renderWithApp(
      <DataTable tableId={null} columns={columns} data={rows} />,
      { namespace, namespaces },
    );
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
});
