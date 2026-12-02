// perf-client.md C1 and C2: a DataTable row is drawn again only when what it shows changed. Opening a drawer
// re-renders the list page with new inline props, which must not draw any row again; selecting a row draws that row
// only; a re-read whose rows are unchanged keeps their references (useListData), so no row is drawn again either.
// Rows count their renders with React's Profiler around components inside each cell, as the audit trail's ActorMark
// or ToneChipList would be.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import type { ColumnDef, Row } from '@tanstack/react-table';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Profiler, useCallback, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DataTable } from '../../client/components/data-table/index.js';
import { useListData } from '../../client/hooks/use-list-data.js';
import enUS from '../../client/locales/en-US.js';
import zhCN from '../../client/locales/zh-CN.js';

const namespace = '@nocobase/datatable-row-memo-test';
const options = {
  namespace,
  namespaces: {
    [namespace]: {
      'en-US': async () => ({ default: enUS }),
      'zh-CN': async () => ({ default: zhCN }),
    },
  },
};

type Item = { id: string; name: string; amount: number };
const ROWS = 50;
const COLUMNS = 8;
/** Components inside each cell, as an audit row's actor, chips and links. */
const PER_CELL = 3;
const PER_ROW = COLUMNS * PER_CELL;

const items: Item[] = Array.from({ length: ROWS }, (_, index) => ({
  id: `row-${index}`,
  name: `Item ${index}`,
  amount: index,
}));

let renders = 0;
/** React's Profiler calls this once for each commit in which the piece below it was drawn. */
const countRender = () => {
  renders += 1;
};
/** One component in a cell; its Profiler counts how often it is drawn. */
function Piece({ value }: { readonly value: string | number }): ReactElement {
  return (
    <Profiler id='piece' onRender={countRender}>
      <span>{value}</span>
    </Profiler>
  );
}

function makeColumns(prefix = 'c'): ColumnDef<Item>[] {
  return Array.from({ length: COLUMNS }, (_, index) => ({
    id: `${prefix}${index}`,
    header: `Column ${index}`,
    cell: ({ row }) => (
      <>
        <Piece value={row.original.name} />
        <Piece value={row.original.amount} />
        <Piece value={index} />
      </>
    ),
  }));
}
const columns = makeColumns();

/** A list page as audit/events.tsx writes one: memoised columns, everything else new on every render. */
function Host({
  data,
  tick,
  columnsOverride,
  selectable = false,
  renderCard,
}: {
  readonly data: readonly Item[];
  readonly tick: number;
  readonly columnsOverride?: ColumnDef<Item>[];
  readonly selectable?: boolean;
  readonly renderCard?: (row: Row<Item>) => ReactElement;
}): ReactElement {
  return (
    <>
      <output aria-label='tick'>{tick}</output>
      <DataTable<Item>
        tableId={null}
        columns={columnsOverride ?? columns}
        data={data}
        getRowId={(item) => item.id}
        manualPagination
        rowCount={data.length}
        paginationState={{ pageIndex: 0, pageSize: 100 }}
        onPaginationChange={() => undefined}
        sortingState={[]}
        onSortingChange={() => undefined}
        onRowClick={() => undefined}
        toolbar={() => <span>{`toolbar ${tick}`}</span>}
        search={<input aria-label='search' readOnly value='' />}
        listState='ready'
        loading={false}
        {...(selectable
          ? {
              bulkActions: () => [
                { key: 'noop', label: 'Noop', onSelect: () => undefined },
              ],
            }
          : {})}
        {...(renderCard ? { renderCard } : {})}
      />
    </>
  );
}

beforeEach(() => {
  renders = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('DataTable rows (perf-client.md C1)', () => {
  it('draws no row again when the host re-renders with new inline props, as when a drawer opens', async () => {
    const view = await renderWithApp(<Host data={items} tick={0} />, options);
    expect(renders).toBe(ROWS * PER_ROW);
    renders = 0;
    view.rerender(<Host data={items} tick={1} />);
    expect(screen.getByLabelText('tick')).toHaveTextContent('1');
    expect(screen.getByText('toolbar 1')).toBeInTheDocument();
    expect(renders).toBe(0);
  });

  it('draws only the row whose selection changed, and none of its other cells', async () => {
    await renderWithApp(<Host data={items} tick={0} selectable />, options);
    renders = 0;
    const rows = screen.getAllByRole('row');
    // rows[0] is the header row.
    await userEvent.click(within(rows[3]).getByRole('checkbox'));
    expect(rows[3]).toHaveAttribute('data-state', 'selected');
    // The row's own cells are memoised (perf-client4a): only the selection column's checkbox changes.
    expect(renders).toBe(0);
  });

  it('selects every row at once without drawing the cells of any of them again, and joins the run', async () => {
    await renderWithApp(<Host data={items} tick={0} selectable />, options);
    renders = 0;
    await userEvent.click(screen.getAllByRole('checkbox')[0]);
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(ROWS);
    for (const row of rows) expect(row).toHaveAttribute('data-state', 'selected');
    // Every selected row but the last is followed by another one (styles.css joins the run through this mark).
    rows.forEach((row, index) => {
      if (index < ROWS - 1) expect(row).toHaveAttribute('data-next-selected');
      else expect(row).not.toHaveAttribute('data-next-selected');
    });
    expect(renders).toBe(0);
    await userEvent.click(screen.getAllByRole('checkbox')[0]);
    for (const row of screen.getAllByRole('row').slice(1)) {
      expect(row).not.toHaveAttribute('data-state');
      expect(row).not.toHaveAttribute('data-next-selected');
    }
    expect(renders).toBe(0);
  });

  it('draws every row again when the columns change, and shows the new cells', async () => {
    const view = await renderWithApp(<Host data={items} tick={0} />, options);
    renders = 0;
    const next = makeColumns('d').map((column, index) =>
      index === 0
        ? {
            ...column,
            cell: ({ row }) => <Piece value={`new ${row.original.name}`} />,
          }
        : column,
    ) as ColumnDef<Item>[];
    view.rerender(<Host data={items} tick={1} columnsOverride={next} />);
    expect(renders).toBe(ROWS * (PER_ROW - PER_CELL + 1));
    expect(screen.getByText('new Item 7')).toBeVisible();
  });

  it('draws only the changed row when one row of new data differs', async () => {
    const view = await renderWithApp(<Host data={items} tick={0} />, options);
    renders = 0;
    const next = items.map((item, index) =>
      index === 5 ? { ...item, name: 'Renamed' } : item,
    );
    view.rerender(<Host data={next} tick={1} />);
    expect(screen.getAllByText('Renamed', { selector: 'span' })).toHaveLength(
      COLUMNS,
    );
    expect(renders).toBe(PER_ROW);
  });

  it('keeps phone cards drawn while renderCard keeps its reference, and draws them again when it changes', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    function CardHost({
      tick,
      label,
    }: {
      readonly tick: number;
      readonly label: string;
    }) {
      const renderCard = useCallback(
        (row: Row<Item>) => <Piece value={`${label} ${row.original.name}`} />,
        [label],
      );
      return <Host data={items} tick={tick} renderCard={renderCard} />;
    }
    const view = await renderWithApp(<CardHost tick={0} label='a' />, options);
    expect(screen.getAllByText(/^a Item/u)).toHaveLength(ROWS);
    renders = 0;
    view.rerender(<CardHost tick={1} label='a' />);
    expect(renders).toBe(0);
    view.rerender(<CardHost tick={2} label='b' />);
    expect(renders).toBe(ROWS);
    expect(screen.getAllByText(/^b Item/u)).toHaveLength(ROWS);
  });
});

describe('useListData keeps unchanged rows (perf-client.md C2)', () => {
  function ListHost({
    onReload,
  }: {
    readonly onReload: (reload: () => void) => void;
  }) {
    const list = useListData<{ data: Item[] }>('items', {
      keepPreviousData: true,
    });
    onReload(list.reload);
    return (
      <>
        <output aria-label='loading'>{String(list.loading)}</output>
        <Host data={list.data?.data ?? []} tick={list.revision} />
      </>
    );
  }

  it('draws no row again when a re-read returns the same rows', async () => {
    let answer: Item[] = items;
    let reads = 0;
    const api = vi.fn(() => {
      reads += 1;
      // A new JSON body every time, as the server sends.
      return { data: structuredClone(answer) };
    });
    let reload: () => void = () => undefined;
    await renderWithApp(<ListHost onReload={(next) => (reload = next)} />, {
      ...options,
      fetch: answerApi(api),
    });
    await screen.findAllByText('Item 49', { selector: 'span' });
    renders = 0;
    act(() => reload());
    await waitFor(() => expect(reads).toBe(2));
    await waitFor(() =>
      expect(screen.getByLabelText('loading')).toHaveTextContent('false'),
    );
    expect(screen.getByLabelText('tick')).toHaveTextContent('1');
    expect(renders).toBe(0);

    answer = items.map((item, index) =>
      index === 9 ? { ...item, amount: 900 } : item,
    );
    act(() => reload());
    await screen.findAllByText('900');
    expect(renders).toBe(PER_ROW);
  });
});
