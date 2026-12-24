import { useTranslation } from '@nocobase/i18n/client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import type { ColumnDef, PaginationState, Row } from '@tanstack/react-table';
import {
  useCallback,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { DataTable, DataTableColumnHeader } from '#components/data-table';
import { initialsOf } from '#components/short-form/left';
import { TONE_CLASSES, toneOf } from '#components/tone';
import { cn } from 'cn';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';

import { formatAmount } from '../../pages/catalogs/form-model.js';

/** Who is owed (or owes), and how much of it is late: what the table reads of a line. */
export interface PartyRow {
  readonly id: string;
  readonly name: string;
  readonly currency: string;
  readonly overdue: number;
  readonly thisWeek: number;
  readonly debt: number;
  /** How late the oldest one is. */
  readonly days?: number;
  /** The line as it was read, set by the table. */
  readonly raw?: unknown;
}

export interface PartyWords {
  readonly party: string;
  readonly overdue: string;
  readonly thisWeek: string;
  readonly debt: string;
  readonly action: string;
  readonly actionOf: (name: string) => string;
  readonly longestLate: (days: number) => string;
  readonly tableLabel: string;
  /** Without the right to read the debts. */
  readonly choose: string;
  readonly nobody: string;
  readonly loadFailed: string;
}

const PAGE_SIZE = 20;

function Initials({
  id,
  name,
}: {
  readonly id: string;
  readonly name: string;
}): ReactElement {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-10 shrink-0 place-content-center rounded-[10px] text-13 font-bold',
        TONE_CLASSES[toneOf(id || name)].soft,
      )}
    >
      {initialsOf(name)}
    </span>
  );
}

/**
 * Who money is owed between, shown while nobody is chosen: the debts as the server sorts them, and a click chooses.
 * Someone who may not view them reads the plain sentence, and nothing is asked of the server. Shared by "Trả tiền"
 * and "Thu tiền".
 */
export function OwedParties<Raw>({
  path,
  report,
  scopes,
  tableId,
  words,
  rowOf,
  totalOf,
  rowsOf,
  companyCurrency,
  onlyDebt = false,
  framed = false,
  onChoose,
}: {
  /** The short form's look (mb-moi-luc-moi-mo): a picture of initials, a bordered button, a column for the settings. */
  readonly framed?: boolean;
  /** The read, without its page. */
  readonly path: string;
  /** The settings page whose view lets a person read the debts. */
  readonly report: string;
  readonly scopes: readonly string[];
  readonly tableId: string;
  readonly words: PartyWords;
  readonly rowOf: (raw: Raw) => PartyRow;
  readonly rowsOf: (data: never) => readonly Raw[];
  readonly totalOf: (data: never) => number;
  readonly companyCurrency: string;
  /** Only the whole sum of each: no late and due columns (money to pay back). */
  readonly onlyDebt?: boolean;
  readonly onChoose: (row: Raw) => void;
}): ReactElement | null {
  const { i18n } = useTranslation();
  const amount = (value: number): string =>
    formatAmount(String(Math.round(value * 100) / 100), i18n.language);
  const rights = useCan({
    resource: { type: 'settings', id: report },
    action: 'view',
  });
  const [page, setPage] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  });
  const read = useListData<{ data: never }>(
    `${path}&page=${page.pageIndex + 1}&${path.startsWith('sales/') ? 'limit' : 'pageSize'}=${page.pageSize}`,
    {
      active: rights.can,
      keepPreviousData: true,
      remember: true,
      scopes: [...scopes],
    },
  );
  const data = read.data?.data;
  const rows: PartyRow[] = data
    ? rowsOf(data).map((raw) => ({ ...rowOf(raw), raw }))
    : [];
  const total = data ? totalOf(data) : 0;

  const sentence = (words: string): ReactElement => (
    <p className='rounded-lg border border-dashed px-3 py-6 text-center text-13 text-muted-foreground'>
      {words}
    </p>
  );
  const figure = (value: number, currency: string): string =>
    currency === companyCurrency || !value
      ? amount(value)
      : `${amount(value)} ${currency}`;
  const overdue = (row: PartyRow): ReactElement =>
    row.overdue > 0 ? (
      <span className='grid font-semibold text-destructive tabular-nums'>
        <span>{figure(row.overdue, row.currency)}</span>
        <span className='text-12'>{words.longestLate(row.days ?? 0)}</span>
      </span>
    ) : (
      <span className='tabular-nums'>0</span>
    );
  const pay = (row: PartyRow): ReactElement => (
    <Button
      type='button'
      variant={framed ? 'outline' : 'link'}
      data-owed-pay={framed || undefined}
      className={
        framed
          ? 'h-9 px-4 font-semibold pointer-coarse:min-h-11'
          : 'h-auto p-0 font-medium pointer-coarse:min-h-11'
      }
      aria-label={words.actionOf(row.name)}
      onClick={(event) => {
        event.stopPropagation();
        onChoose(row.raw as Raw);
      }}
    >
      {words.action}
    </Button>
  );
  const column = (
    id: string,
    label: string,
    meta: Record<string, unknown>,
    cell: (row: PartyRow) => ReactNode,
  ): ColumnDef<PartyRow> => ({
    id,
    header: ({ column: held }) => (
      <DataTableColumnHeader column={held} title={label} />
    ),
    enableSorting: false,
    meta: { label, ...meta },
    cell: ({ row }) => cell(row.original),
  });
  const end = { fitWidth: 160, minWidth: 124, align: 'end' };
  const columns: ColumnDef<PartyRow>[] = [
    column(
      'name',
      words.party,
      { fitWidth: 320, minWidth: 180, wrap: true },
      (row) =>
        framed ? (
          <span className='flex w-full min-w-0 items-center gap-3'>
            <Initials id={row.id} name={row.name} />
            <span className='min-w-0 flex-1 font-semibold wrap-anywhere whitespace-normal'>
              {row.name}
            </span>
          </span>
        ) : (
          <span className='font-semibold'>{row.name}</span>
        ),
    ),
    ...(onlyDebt
      ? []
      : [
          column('overdue', words.overdue, end, overdue),
          column('thisWeek', words.thisWeek, end, (row) => (
            <span className='text-muted-foreground tabular-nums'>
              {figure(row.thisWeek, row.currency)}
            </span>
          )),
        ]),
    column('debt', words.debt, end, (row) => (
      <span className='font-semibold tabular-nums'>
        {figure(row.debt, row.currency)}
      </span>
    )),
    {
      id: 'pay',
      header: () => null,
      enableSorting: false,
      meta: { label: words.action, fitWidth: 104, minWidth: 88 },
      cell: ({ row }) => pay(row.original),
    },
    ...(framed
      ? [
          {
            id: 'actions',
            header: () => null,
            enableSorting: false,
            enableHiding: false,
            meta: {
              label: words.action,
              fitWidth: 48,
              minWidth: 48,
              tight: true,
            },
            cell: () => null,
          } satisfies ColumnDef<PartyRow>,
        ]
      : []),
  ];
  const renderCard = useCallback(
    (row: Row<PartyRow>, slots: { readonly actions: unknown }): ReactNode => {
      // The framed list's empty last column only carries the column settings: read, so the card keeps no room for it.
      void slots.actions;
      const one = row.original;
      const money = (value: number): string =>
        one.currency === companyCurrency || !value
          ? amount(value)
          : `${amount(value)} ${one.currency}`;
      return (
        <button
          type='button'
          data-slot='owed-card'
          className='bg-card grid min-h-11 w-full gap-1 rounded-lg border p-3 text-left text-13 active:bg-muted/60'
          onClick={() => onChoose(one.raw as Raw)}
        >
          <span className='flex items-start justify-between gap-3'>
            {framed ? <Initials id={one.id} name={one.name} /> : null}
            <span className='min-w-0 flex-1 text-sm font-semibold'>
              {one.name}
            </span>
            <span className='shrink-0 font-medium text-primary'>
              {words.action}
            </span>
          </span>
          <span className='flex justify-between gap-3'>
            <span className='text-muted-foreground'>{words.debt}</span>
            <span className='font-semibold tabular-nums'>
              {money(one.debt)}
            </span>
          </span>
          {one.overdue > 0 ? (
            <span className='flex justify-between gap-3 text-destructive'>
              <span>
                {words.overdue}, {words.longestLate(one.days ?? 0)}
              </span>
              <span className='tabular-nums'>{money(one.overdue)}</span>
            </span>
          ) : null}
          {onlyDebt ? null : (
            <span className='flex justify-between gap-3'>
              <span className='text-muted-foreground'>{words.thisWeek}</span>
              <span className='tabular-nums'>{money(one.thisWeek)}</span>
            </span>
          )}
        </button>
      );
    },
    // `amount` is new on every render and reads the language `t` follows.
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps
    [companyCurrency, framed, onChoose, words],
  );

  if (!rights.can) return rights.isPending ? null : sentence(words.choose);
  if (read.error)
    return (
      <p role='alert' className='text-13 text-destructive'>
        {words.loadFailed}
      </p>
    );
  if (data && !total) return sentence(words.nobody);
  return (
    <div data-slot='pay-owed' className='min-w-0'>
      <DataTable
        tableId={tableId}
        tableLabel={words.tableLabel}
        columns={columns}
        data={rows}
        loading={!data}
        getRowId={(row) => `${row.id}|${row.currency}`}
        manualPagination
        numberedPages
        rowCount={total}
        paginationState={page}
        onPaginationChange={setPage}
        renderCard={renderCard}
        onRowClick={(row) => onChoose(row.original.raw as Raw)}
      />
    </div>
  );
}
