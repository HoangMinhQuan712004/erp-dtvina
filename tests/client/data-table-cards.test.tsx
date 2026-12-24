import { renderWithApp } from '@nocobase/app-testing/client';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { act } from 'react';
import { useTranslation } from '@nocobase/i18n/client';
import { useLocation } from 'react-router';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import {
  DataTable,
  DataTableColumnHeader,
  DataTableSearch,
  DataTableSortMenu,
  type DataTableConditions,
} from '../../client/components/data-table/index.js';
import { Checkbox } from '../../client/components/ui/checkbox.js';
import { useTableUrlState } from '../../client/hooks/use-table-url-state.js';
import enUS from '../../client/locales/en-US.js';
import zhCN from '../../client/locales/zh-CN.js';
import { chipTexts } from './filter-chips.js';

const namespace = '@nocobase/datatable-cards-test';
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
  { accessorKey: 'id', header: 'ID', enableSorting: false },
  {
    accessorKey: 'amount',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title='Amount' />
    ),
  },
];

function stubViewport(phone: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: phone,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

function List(): React.ReactElement {
  const [sorting, setSorting] = useState<SortingState>([]);
  return (
    <>
      <output aria-label='sorting'>{JSON.stringify(sorting)}</output>
      <DataTable
        tableId={null}
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        showSelectedCount={false}
        sortingState={sorting}
        onSortingChange={setSorting}
        toolbar={(table) => (
          <DataTableSortMenu
            table={table}
            compact
            getColumnLabel={(column) =>
              column.id === 'amount' ? 'Amount' : column.id
            }
          />
        )}
        renderCard={(row) => (
          <article aria-label={row.original.id}>{row.original.amount}</article>
        )}
      />
    </>
  );
}

/** A viewport whose width the test switches across the phone breakpoint. */
function switchableViewport(): (phone: boolean) => void {
  let phone = false;
  const listeners = new Set<() => void>();
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return phone;
    },
    media: query,
    addEventListener: (_: string, listener: () => void) =>
      listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) =>
      listeners.delete(listener),
  }));
  return (next) => {
    phone = next;
    act(() => {
      for (const listener of listeners) listener();
    });
  };
}

const selectableColumns: ColumnDef<Item>[] = [
  {
    id: 'select',
    header: ({ table }) => (
      <input
        type='checkbox'
        aria-label='Select all'
        checked={table.getIsAllPageRowsSelected()}
        ref={(input) => {
          if (input)
            input.indeterminate =
              table.getIsSomePageRowsSelected() &&
              !table.getIsAllPageRowsSelected();
        }}
        onChange={(event) =>
          table.toggleAllPageRowsSelected(event.target.checked)
        }
      />
    ),
    cell: ({ row }) => (
      <input
        type='checkbox'
        aria-label={`Select ${row.original.id}`}
        checked={row.getIsSelected()}
        onChange={(event) => row.toggleSelected(event.target.checked)}
      />
    ),
  },
  ...columns,
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('DataTable cards on phones', () => {
  it('renders cards with pagination on a phone and sorts from the sort menu', async () => {
    stubViewport(true);
    const user = userEvent.setup();
    await renderWithApp(<List />, { namespace, namespaces });

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const list = screen.getByRole('list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(10);
    expect(screen.getByText('Page 1 of 2')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Sort' }));
    await user.click(
      await screen.findByRole('menuitemradio', { name: 'Amount Desc' }),
    );
    expect(screen.getByLabelText('sorting')).toHaveTextContent(
      JSON.stringify([{ id: 'amount', desc: true }]),
    );
    expect(
      within(screen.getByRole('list')).getAllByRole('article')[0],
    ).toHaveAccessibleName('row-11');
  });

  it('keeps selection, page and sort when the width crosses the phone breakpoint', async () => {
    const setPhone = switchableViewport();
    const user = userEvent.setup();
    function Selectable(): React.ReactElement {
      const [sorting, setSorting] = useState<SortingState>([]);
      return (
        <DataTable
          tableId={null}
          columns={selectableColumns}
          data={rows}
          getRowId={(row) => row.id}
          showSelectedCount={false}
          sortingState={sorting}
          onSortingChange={setSorting}
          renderCard={(row) => (
            <article aria-label={row.original.id}>
              {row.getIsSelected() ? 'selected' : 'not selected'}
            </article>
          )}
        />
      );
    }
    await renderWithApp(<Selectable />, { namespace, namespaces });

    // Desktop: sort descending from the header (ascending, then descending), go to page 2, select a row there.
    const amount = screen.getByRole('button', { name: 'Amount', exact: true });
    await user.click(amount);
    await user.click(amount);
    await user.click(screen.getByRole('button', { name: 'Go to next page' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select row-0' }));

    setPhone(true);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText('Page 2 of 2')).toBeVisible();
    const cards = within(screen.getByRole('list')).getAllByRole('article');
    expect(cards.map((card) => card.getAttribute('aria-label'))).toEqual([
      'row-1',
      'row-0',
    ]);
    expect(cards[1]).toHaveTextContent(/^selected$/);

    setPhone(false);
    expect(screen.getByRole('table')).toBeVisible();
    expect(screen.getByText('Page 2 of 2')).toBeVisible();
    expect(
      screen.getByRole('checkbox', { name: 'Select row-0' }),
    ).toBeChecked();
  });

  it('keeps select all on this page above the cards, with partial selection', async () => {
    stubViewport(true);
    const user = userEvent.setup();
    await renderWithApp(
      <DataTable
        tableId={null}
        columns={selectableColumns}
        data={rows}
        getRowId={(row) => row.id}
        renderCard={(row) => (
          <article aria-label={row.original.id}>
            <input
              type='checkbox'
              aria-label={`Select card ${row.original.id}`}
              checked={row.getIsSelected()}
              onChange={(event) => row.toggleSelected(event.target.checked)}
            />
          </article>
        )}
      />,
      { namespace, namespaces },
    );
    // The row appears with the first selected card, not before.
    expect(
      screen.queryByText('Select all on this page'),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole('checkbox', { name: 'Select card row-0' }),
    );
    const all = screen.getByRole('checkbox', { name: 'Select all' });
    expect(screen.getByText('Select all on this page')).toBeVisible();
    expect(all).not.toBeChecked();
    expect(all).toHaveProperty('indeterminate', true);

    // The visible label is part of the control, a larger target for a finger.
    await user.click(screen.getByText('Select all on this page'));
    expect(all).toBeChecked();
    expect(screen.getByText('10 of 12 row(s) selected.')).toBeVisible();

    // Another page starts with nothing selected, so the row leaves with the selection.
    await user.click(screen.getByRole('button', { name: 'Go to next page' }));
    expect(
      screen.queryByText('Select all on this page'),
    ).not.toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Go to previous page' }),
    );
    expect(
      screen.getByRole('checkbox', { name: 'Select card row-0' }),
    ).not.toBeChecked();
  });

  it.each([
    ['en-US', ['Amount Asc', 'Amount Desc'], 'Amount Desc'],
    ['zh-CN', ['金额 升序', '金额 降序'], '金额 降序'],
  ] as const)(
    'offers only the sorts the URL accepts, with translated labels, in %s',
    async (locale, items, choice) => {
      stubViewport(true);
      const user = userEvent.setup();
      type Repair = { id: string; amount: number; status: string };
      const repairs: Repair[] = rows.map((row) => ({
        ...row,
        status: row.amount % 2 ? 'open' : 'done',
      }));
      // Every accessor column is sortable by default; the URL accepts only amount.
      const repairColumns: ColumnDef<Repair>[] = [
        { accessorKey: 'id', header: 'ID' },
        { accessorKey: 'amount', header: 'Amount' },
        { accessorKey: 'status', header: 'Status' },
      ];
      function Repairs(): React.ReactElement {
        const { i18n } = useTranslation();
        const location = useLocation();
        const tableState = useTableUrlState({ sortColumns: ['amount'] });
        const labels: Record<string, string> =
          i18n.language === 'zh-CN'
            ? { amount: '金额', status: '状态', id: '编号' }
            : { amount: 'Amount', status: 'Status', id: 'ID' };
        return (
          <>
            <output aria-label='search'>{location.search}</output>
            <DataTable
              tableId={null}
              columns={repairColumns}
              data={repairs}
              getRowId={(row) => row.id}
              {...tableState}
              toolbar={(table) => (
                <DataTableSortMenu
                  table={table}
                  compact
                  getColumnLabel={(column) => labels[column.id]}
                />
              )}
              renderCard={(row) => (
                <article aria-label={row.original.id}>
                  {row.original.id}
                </article>
              )}
            />
          </>
        );
      }
      await renderWithApp(<Repairs />, {
        namespace,
        namespaces,
        locale,
        route: '/repairs?page=1&pageSize=10',
      });
      await user.click(
        screen.getByRole('button', {
          name: locale === 'zh-CN' ? '排序' : 'Sort',
        }),
      );
      const options = await screen.findAllByRole('menuitemradio');
      expect(options.map((option) => option.textContent)).toEqual(items);
      await user.click(screen.getByRole('menuitemradio', { name: choice }));
      expect(screen.getByLabelText('search')).toHaveTextContent(
        '?pageSize=10&sort=amount&order=desc',
      );
    },
  );

  it('offers no header sort for a column the URL does not accept', async () => {
    stubViewport(false);
    function Desktop(): React.ReactElement {
      const tableState = useTableUrlState({ sortColumns: ['id'] });
      return (
        <DataTable
          tableId={null}
          columns={[
            {
              accessorKey: 'id',
              header: ({ column }) => (
                <DataTableColumnHeader column={column} title='ID' />
              ),
            },
            ...columns.slice(1),
          ]}
          data={rows}
          {...tableState}
        />
      );
    }
    await renderWithApp(<Desktop />, { namespace, namespaces });
    expect(screen.getByRole('button', { name: /^ID/u })).toBeVisible();
    expect(
      screen.queryByRole('button', { name: /^Amount/u }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Amount' })).toBeVisible();
  });

  it('names the phone select-all checkbox once, also when partly selected', async () => {
    stubViewport(true);
    const user = userEvent.setup();
    const baseColumns: ColumnDef<Item>[] = [
      {
        id: 'select',
        header: ({ table }) => (
          <Checkbox
            aria-label='Select all on this page'
            checked={table.getIsAllPageRowsSelected()}
            indeterminate={table.getIsSomePageRowsSelected()}
            onCheckedChange={(value) => table.toggleAllPageRowsSelected(value)}
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            aria-label={`Select ${row.original.id}`}
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(value)}
          />
        ),
      },
      ...columns,
    ];
    await renderWithApp(
      <DataTable
        tableId={null}
        columns={baseColumns}
        data={rows}
        getRowId={(row) => row.id}
        renderCard={(row) => (
          <article aria-label={row.original.id}>
            <Checkbox
              aria-label={`Select card ${row.original.id}`}
              checked={row.getIsSelected()}
              onCheckedChange={(value) => row.toggleSelected(value)}
            />
          </article>
        )}
      />,
      { namespace, namespaces },
    );
    await user.click(
      screen.getByRole('checkbox', { name: 'Select card row-0' }),
    );
    const all = screen.getByRole('checkbox', {
      name: 'Select all on this page',
    });
    expect(all).toHaveAttribute('aria-checked', 'mixed');
    expect(all).toHaveAccessibleName('Select all on this page');
    // The visible text stays a tap target.
    await user.click(screen.getByText('Select all on this page'));
    expect(all).toHaveAttribute('aria-checked', 'true');
  });

  it('keeps Clear filters beside the controls while filtered results show', async () => {
    stubViewport(true);
    const user = userEvent.setup();
    const clear = vi.fn();
    const view = await renderWithApp(
      <DataTable
        tableId={null}
        columns={columns}
        data={rows.slice(0, 3)}
        listState='ready'
        filtered
        onClearFilters={clear}
        toolbar={() => <input aria-label='Search' />}
        renderCard={(row) => <article aria-label={row.original.id} />}
      />,
      { namespace, namespaces },
    );
    expect(screen.getAllByRole('article')).toHaveLength(3);
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(clear).toHaveBeenCalledOnce();
    view.rerender(
      <DataTable
        tableId={null}
        columns={columns}
        data={rows.slice(0, 3)}
        listState='ready'
        filtered={false}
        onClearFilters={clear}
        toolbar={() => <input aria-label='Search' />}
        renderCard={(row) => <article aria-label={row.original.id} />}
      />,
    );
    expect(
      screen.queryByRole('button', { name: 'Clear filters' }),
    ).not.toBeInTheDocument();
  });

  it('keeps the table on wider screens', async () => {
    stubViewport(false);
    await renderWithApp(<List />, { namespace, namespaces });

    expect(screen.getByRole('table')).toBeVisible();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('shows the shared empty state in card mode', async () => {
    stubViewport(true);
    await renderWithApp(
      <DataTable
        tableId={null}
        columns={columns}
        data={[]}
        listState='empty'
        renderCard={(row) => <span>{row.id}</span>}
      />,
      { namespace, namespaces },
    );

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText('No data yet')).toBeVisible();
  });
});

describe('DataTable search, filters and sort on one row', () => {
  // Every filter is a condition: "Filter" on the toolbar adds one and each applied one is a chip under it
  // (docs/design/table.md, "Lọc nâng cao", redone 2026-11-22).
  function Toolbar({ count = 2 }: { readonly count?: number }) {
    return (
      <DataTable
        tableId={null}
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        search={<input aria-label='Search' />}
        conditions={{
          fields: [
            {
              name: 'status',
              label: 'Status',
              kind: 'string',
              options: [
                { value: 'open', label: 'Open' },
                { value: 'done', label: 'Done' },
              ],
            },
            { name: 'priority', label: 'Priority', kind: 'string' },
          ],
          value: [
            { field: 'status', op: 'in', value: ['open'] },
            { field: 'priority', op: 'contains', value: 'high' },
          ].slice(0, count) as DataTableConditions['value'],
          onChange: () => {},
        }}
        getColumnLabel={(column) =>
          column.id === 'amount' ? 'Amount' : column.id
        }
        renderCard={(row) => <article aria-label={row.original.id} />}
      />
    );
  }

  it('puts search, Filter and Sort on the phone row, and the conditions as chips under it', async () => {
    stubViewport(true);
    const { container } = await renderWithApp(<Toolbar />, {
      namespace,
      namespaces,
    });
    const row = container.querySelector('[data-slot="data-table-toolbar"]');
    expect(row).not.toBeNull();
    const toolbar = within(row as HTMLElement);
    expect(toolbar.getByRole('textbox', { name: 'Search' })).toBeVisible();
    expect(toolbar.getByRole('button', { name: 'Sort' })).toBeVisible();
    // No count on "Filter": the chips say what applies.
    expect(toolbar.getByRole('button', { name: 'Filter' })).toBeVisible();
    expect(toolbar.queryAllByRole('combobox')).toHaveLength(0);
    expect(chipTexts()).toEqual(['Status Open', 'Priority high']);
    // One clear for all of them.
    expect(
      screen.getAllByRole('button', { name: /^Clear filters/ }),
    ).toHaveLength(1);
  });

  it('has no chip row at all while no condition applies', async () => {
    stubViewport(true);
    await renderWithApp(<Toolbar count={0} />, { namespace, namespaces });
    expect(screen.getByRole('button', { name: 'Filter' })).toBeVisible();
    expect(
      document.querySelector('[data-slot="data-table-filter-chips"]'),
    ).toBeNull();
  });

  it('has only the search and the Filter button on wider screens, and sorts from headers', async () => {
    stubViewport(false);
    const { container } = await renderWithApp(<Toolbar />, {
      namespace,
      namespaces,
    });
    const toolbar = within(
      container.querySelector<HTMLElement>('[data-slot="data-table-toolbar"]')!,
    );
    expect(toolbar.queryAllByRole('combobox')).toHaveLength(0);
    expect(toolbar.getByRole('button', { name: 'Filter' })).toBeVisible();
    expect(chipTexts()).toHaveLength(2);
    expect(
      screen.queryByRole('button', { name: 'Sort' }),
    ).not.toBeInTheDocument();
  });

  it('opens a chip with the keyboard and returns to it on Escape', async () => {
    stubViewport(false);
    const user = userEvent.setup();
    await renderWithApp(<Toolbar />, { namespace, namespaces });
    const chip = screen.getByRole('button', {
      name: 'Change filter: Status: Open',
    });
    chip.focus();
    await user.keyboard('{Enter}');
    const editor = await screen.findByRole('dialog', {
      name: 'Filter by Status',
    });
    expect(within(editor).getByRole('option', { name: 'Open' })).toBeVisible();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(chip).toHaveFocus());
    // Tab moves on to the chip's ×, then the next chip.
    await user.tab();
    expect(
      screen.getByRole('button', { name: 'Remove filter: Status: Open' }),
    ).toHaveFocus();
    await user.tab();
    expect(
      screen.getByRole('button', { name: 'Change filter: Priority: high' }),
    ).toHaveFocus();
  });
});

describe('DataTable card actions', () => {
  const withActions: ColumnDef<Item>[] = [
    ...columns,
    {
      id: 'actions',
      cell: ({ row }) => (
        <button aria-label={`Actions for ${row.original.id}`} />
      ),
    },
  ];

  it('gives each card a checkbox with bulk actions and docks the bulk bar at the bottom of a phone', async () => {
    stubViewport(true);
    // jsdom lays nothing out: the docked bar measures 120px, its safe-area padding included.
    const offsetHeight = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'offsetHeight',
    );
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return this.dataset.slot === 'data-table-card-selection-bar' ? 120 : 0;
      },
    });
    onTestFinished(() => {
      if (offsetHeight)
        Object.defineProperty(
          HTMLElement.prototype,
          'offsetHeight',
          offsetHeight,
        );
    });
    const user = userEvent.setup();
    const archive = vi.fn();
    await renderWithApp(
      <DataTable
        tableId={null}
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        bulkActions={() => [
          { key: 'archive', label: 'Archive', onSelect: archive },
          { key: 'tag', label: 'Tag', menu: true, onSelect: archive },
        ]}
        renderCard={(row) => <article aria-label={row.original.id} />}
      />,
      { namespace, namespaces },
    );
    const cards = screen.getAllByRole('listitem');
    await user.click(
      within(cards[0]!).getByRole('checkbox', { name: 'Select row' }),
    );
    await user.click(
      within(cards[2]!).getByRole('checkbox', { name: 'Select row' }),
    );
    expect(cards[0]).toHaveAttribute('data-state', 'selected');
    const bar = document.querySelector(
      '[data-slot="data-table-card-selection-bar"]',
    );
    expect(bar).toHaveClass('fixed', 'bottom-0');
    expect(within(bar as HTMLElement).getByText('2 selected')).toBeVisible();
    // The bar is the one place the count shows.
    expect(screen.queryByText(/of 12 row/u)).toBeNull();
    // The list ends, after its pagination, with a spacer as tall as the bar and a gap, so the last card and the
    // pagination scroll up clear of the bar.
    const spacer = document.querySelector(
      '[data-slot="data-table-card-selection-spacer"]',
    ) as HTMLElement;
    expect(spacer).toHaveStyle({ height: '128px' });
    expect(spacer.nextElementSibling).toBeNull();
    const footer = document.querySelector('[data-slot="data-table-footer"]');
    expect(
      footer!.compareDocumentPosition(spacer) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const tools = within(bar as HTMLElement).getByRole('toolbar', {
      name: 'Actions',
    });
    expect(
      within(tools)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Archive', 'More actions']);
    await user.click(within(tools).getByRole('button', { name: 'Archive' }));
    expect(archive.mock.calls[0]![0]).toHaveLength(2);
    await waitFor(() => expect(screen.queryByText('2 selected')).toBeNull());
    expect(
      document.querySelector('[data-slot="data-table-card-selection-spacer"]'),
    ).toBeNull();
  });

  it('adds the row menu to a card that does not place it', async () => {
    stubViewport(true);
    await renderWithApp(
      <DataTable
        tableId={null}
        columns={withActions}
        data={rows.slice(0, 2)}
        getRowId={(row) => row.id}
        renderCard={(row) => <article aria-label={row.original.id} />}
      />,
      { namespace, namespaces },
    );
    const [first] = screen.getAllByRole('listitem');
    expect(
      within(first!).getByRole('button', { name: 'Actions for row-0' }),
    ).toBeVisible();
  });

  it('shows the menu once where the card places it', async () => {
    stubViewport(true);
    await renderWithApp(
      <DataTable
        tableId={null}
        columns={withActions}
        data={rows.slice(0, 2)}
        getRowId={(row) => row.id}
        renderCard={(row, card) => (
          <article aria-label={row.original.id}>{card.actions}</article>
        )}
      />,
      { namespace, namespaces },
    );
    const card = screen.getByRole('article', { name: 'row-0' });
    expect(
      within(card).getByRole('button', { name: 'Actions for row-0' }),
    ).toBeVisible();
    expect(
      screen.getAllByRole('button', { name: 'Actions for row-0' }),
    ).toHaveLength(1);
  });

  it('leaves the cards without actions when the list opts out', async () => {
    stubViewport(true);
    await renderWithApp(
      <DataTable
        tableId={null}
        columns={withActions}
        data={rows.slice(0, 2)}
        getRowId={(row) => row.id}
        actionsColumnId={null}
        renderCard={(row) => <article aria-label={row.original.id} />}
      />,
      { namespace, namespaces },
    );
    expect(
      screen.queryByRole('button', { name: /^Actions for/ }),
    ).not.toBeInTheDocument();
  });
});

describe('DataTable summary on wider screens and phones', () => {
  function List({ summary }: { readonly summary?: string }) {
    return (
      <DataTable
        tableId={null}
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        search={<input aria-label='Search' />}
        summary={summary}
        renderCard={(row) => <article aria-label={row.original.id} />}
      />
    );
  }

  it('ends the toolbar row with the summary on desktop and moves it below the cards on a phone', async () => {
    stubViewport(true);
    const { container } = await renderWithApp(<List summary='12 rows' />, {
      namespace,
      namespaces,
    });
    const toolbar = container.querySelector(
      '[data-slot="data-table-toolbar"]',
    )!;
    const inRow = toolbar.querySelector('[data-slot="data-table-summary"]');
    expect(inRow).toHaveClass('hidden', 'md:inline');
    const below = screen
      .getAllByText('12 rows')
      .find((element) => element !== inRow)!;
    expect(below).toHaveClass('md:hidden');
    expect(
      screen.getByRole('list').compareDocumentPosition(below) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe('DataTableSearch', () => {
  function Search({
    onSearch,
  }: {
    readonly onSearch: (value: string) => void;
  }) {
    const [value, setValue] = useState('');
    return (
      <DataTableSearch
        value={value}
        label='Search repairs'
        onSearch={(next) => {
          onSearch(next);
          setValue(next);
        }}
      />
    );
  }

  it('is one search field with no separate button, applied on Enter and after typing pauses', async () => {
    const onSearch = vi.fn();
    const user = userEvent.setup();
    await renderWithApp(<Search onSearch={onSearch} />, {
      namespace,
      namespaces,
    });
    const box = screen.getByRole('searchbox', { name: 'Search repairs' });
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    await user.type(box, 'pump{Enter}');
    expect(onSearch).toHaveBeenCalledWith('pump');
    onSearch.mockClear();
    await user.type(box, ' valve ');
    await vi.waitFor(() => expect(onSearch).toHaveBeenCalledWith('pump valve'));
    expect(box).toHaveValue('pump valve ');
  });

  it('waits for an IME composition to end', async () => {
    vi.useFakeTimers();
    try {
      const onSearch = vi.fn();
      await renderWithApp(<Search onSearch={onSearch} />, {
        namespace,
        namespaces,
      });
      const box = screen.getByRole('searchbox', { name: 'Search repairs' });
      fireEvent.compositionStart(box);
      fireEvent.change(box, { target: { value: 'weixiu' } });
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(onSearch).not.toHaveBeenCalled();
      fireEvent.change(box, { target: { value: '维修' } });
      fireEvent.compositionEnd(box);
      await act(async () => {
        vi.advanceTimersByTime(300);
      });
      expect(onSearch).toHaveBeenCalledExactlyOnceWith('维修');
    } finally {
      vi.useRealTimers();
    }
  });
});
