import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import type { ColumnDef } from '@tanstack/react-table';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DataTable } from '../../client/components/data-table/index.js';
import { ColumnSettingsDialog } from '../../client/components/data-table/column-settings-dialog.js';
import { resolveColumns } from '../../client/components/data-table/column-settings.js';
import { clearTableSettingsCache } from '../../client/hooks/use-table-settings.js';
import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';

// Owner's requests of 2026-11-21 (docs/design/table.md, items 1, 2 and 4): every column shows its width in "Column
// settings", and a sortable column sorts by clicking its name, with no sort menu beside it.
const namespace = '@nocobase/data-table-widths-test';
const namespaces = {
  [namespace]: {
    'en-US': async () => ({ default: enUS }),
    'vi-VN': async () => ({ default: viVN }),
  },
};
const noSettings = answerApi(() => ({ data: null }));

afterEach(() => clearTableSettingsCache());

describe('column widths in "Column settings"', () => {
  it('shows the measured width of every column and saves only the widths changed there', async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn();
    await renderWithApp(
      <ColumnSettingsDialog
        open
        onOpenChange={() => {}}
        resolved={resolveColumns(['name', 'email', 'status'], {
          widths: { status: 120 },
        })}
        measured={{ name: 157.4, email: 362, status: 137 }}
        labelOf={(id) => id}
        canHide={() => true}
        onUpdate={onUpdate}
        onReset={() => {}}
      />,
      { namespace, namespaces, locale: 'vi-VN', fetch: noSettings },
    );
    const dialog = await screen.findByRole('dialog');
    const inputs = within(dialog).getAllByRole('textbox', { name: 'Độ rộng' });
    // A saved width wins over the measured one; measured widths are rounded.
    expect(inputs.map((input) => (input as HTMLInputElement).value)).toEqual([
      '157',
      '362',
      '120',
    ]);
    await user.clear(inputs[1]!);
    await user.type(inputs[1]!, '200');
    await user.click(within(dialog).getByRole('button', { name: 'Cập nhật' }));
    expect(onUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ widths: { email: 200, status: 120 } }),
    );
  });

  it('never opens with a width error: a column measured under the minimum shows the minimum, and Update is not locked', async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn();
    await renderWithApp(
      <ColumnSettingsDialog
        open
        onOpenChange={() => {}}
        resolved={resolveColumns(['name', 'debit'], {})}
        measured={{ name: 200, debit: 53 }}
        labelOf={(id) => id}
        canHide={() => true}
        onUpdate={onUpdate}
        onReset={() => {}}
      />,
      { namespace, namespaces, locale: 'vi-VN', fetch: noSettings },
    );
    const dialog = await screen.findByRole('dialog');
    const inputs = within(dialog).getAllByRole('textbox', { name: 'Độ rộng' });
    expect(inputs.map((input) => (input as HTMLInputElement).value)).toEqual([
      '200',
      '64',
    ]);
    expect(within(dialog).queryByRole('alert')).toBeNull();
    const update = within(dialog).getByRole('button', { name: 'Cập nhật' });
    expect(update).toBeEnabled();
    // Nothing was touched: the width stays unsaved, so the column keeps following its content.
    await user.click(update);
    expect(onUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ widths: {} }),
    );
  });
});

describe('column sorting', () => {
  type Item = { id: string; amount: number; note: string };
  const rows: Item[] = [3, 1, 2].map((amount) => ({
    id: `row-${amount}`,
    amount,
    note: `note ${amount}`,
  }));
  const columns: ColumnDef<Item>[] = [
    { accessorKey: 'amount', header: 'Amount' },
    { accessorKey: 'note', header: 'Note', enableSorting: false },
  ];
  const amounts = () =>
    screen
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell')[0]!.textContent);

  it('has no sort menu beside the name; clicking the name cycles ascending, descending and back', async () => {
    const user = userEvent.setup();
    const { container } = await renderWithApp(
      <DataTable tableId='test.sortCycle' columns={columns} data={rows} />,
      { namespace, namespaces, locale: 'vi-VN', fetch: noSettings },
    );
    await waitFor(() => expect(amounts()).toEqual(['3', '1', '2']));
    // Owner's request (2026-11-21): the ▾ menu is gone.
    expect(
      container.querySelectorAll('[data-slot=data-table-sort-menu]'),
    ).toHaveLength(0);
    const sort = screen.getByRole('button', { name: 'Amount' });
    await user.click(sort);
    expect(amounts()).toEqual(['1', '2', '3']);
    await user.click(sort);
    expect(amounts()).toEqual(['3', '2', '1']);
    await user.click(sort);
    expect(amounts()).toEqual(['3', '1', '2']);
  });

  it('says a column cannot be sorted when it cannot', async () => {
    await renderWithApp(
      <DataTable tableId='test.notSortable' columns={columns} data={rows} />,
      { namespace, namespaces, locale: 'vi-VN', fetch: noSettings },
    );
    const note = await screen.findByRole('columnheader', { name: 'Note' });
    expect(
      within(note).getByTitle('Cột này không sắp xếp được'),
    ).not.toBeNull();
  });
});
