import { useTranslation } from '@nocobase/i18n/client';
import { useReportsBase } from './reports-base.js';
import type {
  ColumnDef,
  OnChangeFn,
  PaginationState,
  Row,
} from '@tanstack/react-table';
import { CheckIcon } from 'lucide-react';
import { useCallback, useMemo, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import {
  useReportFormat,
  type ReportFormat,
} from '#components/accounting-report/format';
import { DataTable, type DataTableLine } from '#components/data-table';
import { useFeatureOff, useTypeClosed } from '#lib/features';

import {
  rangeLabels,
  type AgingKind,
  type AgingRow,
  type OriginalAmount,
  type AgingSummaryRow,
  type AgingTotals,
} from './aging-model.js';
import { REPORT_PAGE_SIZES } from './use-report-paging.js';
import type { AgingPageGroup } from './aging-model.js';
import { useVoucherOpener, type VoucherOpener } from './voucher.js';

/**
 * The rows of the ageing reports (docs/design/accounting-ui.md 8.3): the invoices (Chi tiết) or the parties (Tổng hợp)
 * as a `DataTable` (sort by the heading, widths, order and "Cấu hình cột" saved per person, sticky heads), with the
 * report's total as a line at the foot, and cards on a phone. Every column of 8.3 is a real column, the amounts that
 * make "Còn nợ" included: "Chưa đến hạn" and each age range, so a row adds up across the table.
 *
 * All rows are on the screen (the report reads them a thousand at a time), so the table sorts them itself.
 */

export interface AgingViewProps {
  readonly kind: AgingKind;
  readonly ranges: readonly number[];
  /** The age range the table is cut to, to light its column. */
  readonly slice: 'notDue' | number | null;
  readonly totals: AgingTotals | undefined;
  readonly showRemarks: boolean;
  readonly showGlBalance: boolean;
  /** "Show Future Payments": the columns of what payments dated after the report day settle. */
  readonly showFuturePayments: boolean;
  /** "In Party Currency" or a party account picked: a column says the currency each row is in. */
  readonly currencyColumn: boolean;
  /** Detail rows grouped under their party (`groupByParty`). */
  readonly groupByParty: boolean;
  /** The page of the report on the URL, the rows the range has and the pages there are. */
  readonly paging: {
    readonly page: number;
    readonly pageSize: number;
    readonly total: number;
    readonly pageCount: number;
    readonly onChange: (next: { page?: number; pageSize?: number }) => void;
  };
  /** The groups of the page (with `groupBy=party`): the head of each carries the figures of the whole group. */
  readonly groups: readonly AgingPageGroup[];
}

/** The manual pagination props of the table: the page is the server's, the table only asks for another. */
function pagingProps(paging: AgingViewProps['paging']) {
  const paginationState: PaginationState = {
    pageIndex: paging.page - 1,
    pageSize: paging.pageSize,
  };
  return {
    manualPagination: true as const,
    numberedPages: true as const,
    rowCount: paging.total,
    paginationState,
    onPaginationChange: ((updater) => {
      const next =
        typeof updater === 'function' ? updater(paginationState) : updater;
      if (next.pageSize !== paging.pageSize)
        paging.onChange({ pageSize: next.pageSize });
      else paging.onChange({ page: next.pageIndex + 1 });
    }) as OnChangeFn<PaginationState>,
    pageSizeOptions: REPORT_PAGE_SIZES,
    showSelectedCount: false as const,
  };
}

function DocumentNumber({
  row,
  opener,
  stretched,
}: {
  readonly row: AgingRow;
  readonly opener: VoucherOpener;
  readonly stretched?: boolean;
}): ReactElement {
  const label = row.voucherNumber ?? row.voucherNo;
  const href = opener.hrefOf(row);
  const stretch =
    stretched && 'after:absolute after:inset-0 after:content-[""]';
  if (href)
    return (
      <Link
        to={href}
        data-slot='voucher-link'
        // The row's own click opens the same drawer; the link must not open it twice.
        onClick={(event) => event.stopPropagation()}
        className={cn(
          'pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-start pointer-coarse:py-2.5 in-data-[slot=table-cell]:pointer-coarse:-my-2.5 font-medium whitespace-nowrap underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          stretch,
        )}
      >
        {label}
      </Link>
    );
  if (opener.access(row) === 'denied')
    return (
      <button
        type='button'
        className={cn(
          'font-medium whitespace-nowrap underline-offset-4 hover:underline',
          stretch,
        )}
        onClick={(event) => {
          event.stopPropagation();
          opener.open(row);
        }}
      >
        {label}
      </button>
    );
  return <span className='font-medium'>{label}</span>;
}

type Translate = ReturnType<typeof useTranslation>['t'];

/** How old an invoice is, in words: "45 ngày" or "Chưa đến hạn, còn 12 ngày". */
function ageText(row: AgingRow, t: Translate): string {
  return row.notDue !== 0
    ? t('accountingReports.aging.cols.notDueIn', { days: Math.abs(row.age) })
    : t('accountingReports.aging.cols.ageDays', { days: row.age });
}

function Remarks({
  row,
  show,
}: {
  readonly row: AgingRow;
  readonly show: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!row.billNo && !(show && row.remarks)) return null;
  return (
    <span className='flex flex-col text-xs text-muted-foreground'>
      {row.billNo ? (
        // Adds nothing to the column's width: the voucher column is as wide as the number, and this wraps in it.
        <span className='w-0 min-w-full break-words whitespace-normal'>
          {t('accountingReports.columns.billNo', { number: row.billNo })}
        </span>
      ) : null}
      {show && row.remarks ? (
        <span className='min-w-0 break-words whitespace-normal'>
          {row.remarks}
        </span>
      ) : null}
    </span>
  );
}

const Money = ({
  value,
  format,
  strong,
  lit,
}: {
  readonly value: number;
  readonly format: ReportFormat;
  readonly strong?: boolean;
  /** The column of the age range the table is cut to. */
  readonly lit?: boolean;
}): ReactElement => (
  <span
    className={cn(
      'tabular-nums',
      strong && 'font-medium',
      lit && '-mx-1 rounded-sm bg-accent px-1',
    )}
  >
    {format.moneyOrDash(value)}
  </span>
);

/** The one range an invoice sits in, "31–60 ngày", or "Chưa đến hạn". */
function sliceNote(
  row: { readonly notDue: number; readonly buckets: readonly number[] },
  labels: readonly string[],
  t: Translate,
): string {
  if (row.notDue !== 0) return t('accountingReports.aging.notDue');
  const index = row.buckets.findIndex((value) => value !== 0);
  return index < 0
    ? ''
    : t('accountingReports.aging.daysRange', { range: labels[index] ?? '' });
}

interface AmountFields {
  readonly notDue: number;
  readonly buckets: readonly number[];
}

/**
 * "Chưa đến hạn" and the age ranges, in this order, as columns. They sit together so a row's amounts add up to "Còn nợ";
 * the one the table is cut to is lit in its head and its cells.
 */
function sliceColumns<R extends AmountFields>(
  props: Pick<AgingViewProps, 'ranges' | 'slice'>,
  t: Translate,
  format: ReportFormat,
  amountId: (key: string) => string,
): ColumnDef<R>[] {
  const labels = rangeLabels(props.ranges);
  const column = (
    id: string,
    slice: 'notDue' | number,
    text: string,
    read: (row: R) => number,
  ): ColumnDef<R> => ({
    id,
    accessorFn: read,
    header: () => (
      <span
        data-slice-head={slice}
        className={cn(
          props.slice === slice && 'rounded-sm bg-accent ring-4 ring-accent',
        )}
      >
        {text}
      </span>
    ),
    // The heading is a whole word group ("91–120 ngày", "Chưa đến hạn") with the sort arrow: the column is at least as
    // wide as it needs, or the table cuts it with "…" while it still has room (owner, 2026-11-28).
    meta: {
      label: text,
      align: 'end',
      autoHide: 1,
      fitWidth: Math.max(110, 44 + text.length * 8),
      minWidth: Math.max(90, 44 + text.length * 8),
    },
    cell: ({ row }) => (
      <Money
        value={read(row.original)}
        format={format}
        lit={props.slice === slice}
      />
    ),
  });
  return [
    column(
      amountId('notDue'),
      'notDue',
      t('accountingReports.aging.notDue'),
      (row) => row.notDue,
    ),
    ...labels.map((label, index) =>
      column(
        amountId(`range${index}`),
        index,
        t('accountingReports.aging.daysRange', { range: label }),
        (row) => row.buckets[index] ?? 0,
      ),
    ),
  ];
}

function totalLine(
  totals: AgingTotals,
  format: ReportFormat,
  label: string,
  ids: {
    readonly invoiced?: string;
    readonly paid?: string;
    readonly creditNote?: string;
    readonly outstanding: string;
    readonly slice: (key: string) => string;
  },
  card: ReactNode,
): DataTableLine {
  const money = (value: number) => (
    <span className='font-medium tabular-nums'>
      {format.moneyOrDash(value)}
    </span>
  );
  const cells: Record<string, ReactNode> = {
    [ids.outstanding]: money(totals.outstanding),
    [ids.slice('notDue')]: money(totals.notDue),
  };
  if (ids.invoiced) cells[ids.invoiced] = money(totals.invoiced);
  if (ids.paid) cells[ids.paid] = money(totals.paid);
  if (ids.creditNote) cells[ids.creditNote] = money(totals.creditNote);
  totals.buckets.forEach((value, index) => {
    cells[ids.slice(`range${index}`)] = money(value);
  });
  return {
    key: 'total',
    tone: 'grand',
    label,
    cells,
    card,
    data: { line: 'total' },
  };
}

function totalCard(
  totals: AgingTotals,
  format: ReportFormat,
  label: string,
): ReactNode {
  return (
    <div
      data-slot='aging-total'
      className='flex items-baseline justify-between gap-3'
    >
      <span>{label}</span>
      <span className='tabular-nums'>{format.money(totals.outstanding)}</span>
    </div>
  );
}

// ---- Chi tiết ----

/** The amounts in their own currencies, one line each: they are not added up. */
function Originals({
  items,
  format,
}: {
  readonly items: readonly OriginalAmount[];
  readonly format: ReportFormat;
}): ReactElement {
  return (
    <span data-slot='aging-original' className='flex flex-col items-end'>
      {items.map((item) => (
        <span key={item.currency} className='tabular-nums whitespace-nowrap'>
          {format.money(item.amount)} {item.currency}
        </span>
      ))}
    </span>
  );
}

/** "Nguyên tệ" beside the outstanding in the company's currency, only where a row has one. */
function originalColumn<R>(
  any: boolean,
  label: string,
  of: (row: R) => readonly OriginalAmount[],
  format: ReportFormat,
): ColumnDef<R>[] {
  return any
    ? [
        {
          id: 'original',
          accessorFn: (row) => of(row)[0]?.amount ?? 0,
          header: label,
          enableSorting: false,
          meta: { label, align: 'end', fitWidth: 140, minWidth: 110 },
          cell: ({ row }) => (
            <Originals items={of(row.original)} format={format} />
          ),
        },
      ]
    : [];
}

export function AgingDetail({
  rows,
  props,
}: {
  readonly rows: readonly AgingRow[];
  readonly props: AgingViewProps;
}): ReactElement {
  const sellerReports = useReportsBase() === 'sales';
  const { t } = useTranslation();
  const format = useReportFormat();
  const noForeign = useFeatureOff('foreignCurrency');
  const opener = useVoucherOpener();
  const labels = rangeLabels(props.ranges);
  const { totals } = props;
  const head = (key: string) => t(`accountingReports.aging.cols.${key}`);

  const columns = useMemo<ColumnDef<AgingRow>[]>(() => {
    const amount = (
      id: 'invoiced' | 'paid' | 'creditNote',
    ): ColumnDef<AgingRow> => ({
      id,
      accessorFn: (row) => row[id],
      header: head(id),
      meta: {
        label: head(id),
        align: 'end',
        autoHide: 6,
        fitWidth: 120,
        minWidth: 100,
      },
      cell: ({ row }) => <Money value={row.original[id]} format={format} />,
    });
    return [
      {
        id: 'date',
        accessorFn: (row) => row.postingDate ?? '',
        header: head('date'),
        meta: { label: head('date'), autoHide: 3, fitWidth: 104, plain: true },
        cell: ({ row }) => (
          <span className='tabular-nums'>
            {row.original.postingDate
              ? format.date(row.original.postingDate)
              : ''}
          </span>
        ),
      },
      {
        id: 'party',
        accessorFn: (row) => row.partyName ?? row.party,
        header: head('party'),
        meta: {
          label: head('party'),
          wrap: true,
          fitWidth: 180,
          minWidth: 130,
          plain: true,
        },
        cell: ({ row }) => (
          <span className='min-w-0 break-words whitespace-normal'>
            {row.original.partyName ?? row.original.party}
          </span>
        ),
      },
      {
        id: 'type',
        accessorFn: (row) => opener.typeName(row.voucherType),
        header: head('type'),
        meta: { label: head('type'), autoHide: 5, fitWidth: 130, plain: true },
        cell: ({ row }) => (
          <span>{opener.typeName(row.original.voucherType)}</span>
        ),
      },
      {
        id: 'voucher',
        accessorFn: (row) => row.voucherNumber ?? row.voucherNo,
        header: head('voucher'),
        meta: {
          label: head('voucher'),
          fitWidth: 150,
          plain: true,
          tight: true,
        },
        cell: ({ row }) => (
          <span className='flex flex-col'>
            <DocumentNumber row={row.original} opener={opener} />
            <Remarks row={row.original} show={props.showRemarks} />
          </span>
        ),
      },
      {
        id: 'due',
        accessorFn: (row) => row.dueDate ?? '',
        header: head('due'),
        meta: { label: head('due'), autoHide: 2, fitWidth: 104, plain: true },
        cell: ({ row }) => (
          <span className='tabular-nums'>
            {row.original.dueDate ? format.date(row.original.dueDate) : ''}
          </span>
        ),
      },
      amount('invoiced'),
      amount('paid'),
      amount('creditNote'),
      {
        id: 'outstanding',
        accessorFn: (row) => row.outstanding,
        header: head('outstanding'),
        meta: {
          label: head('outstanding'),
          align: 'end',
          fitWidth: 130,
          minWidth: 100,
        },
        cell: ({ row }) => (
          <Money value={row.original.outstanding} format={format} strong />
        ),
      },
      ...originalColumn<AgingRow>(
        !noForeign && rows.some((row) => row.original),
        head('original'),
        (row) => (row.original ? [row.original] : []),
        format,
      ),
      ...sliceColumns<AgingRow>(props, t, format, (key) => key),
      {
        id: 'age',
        accessorFn: (row) => row.age,
        header: head('age'),
        meta: {
          label: head('age'),
          align: 'end',
          autoHide: 4,
          fitWidth: 150,
          minWidth: 110,
        },
        cell: ({ row }) => (
          <span
            className={cn(
              'tabular-nums',
              row.original.notDue !== 0 && 'text-muted-foreground',
            )}
          >
            {ageText(row.original, t)}
          </span>
        ),
      },
      ...(props.showFuturePayments
        ? ([
            {
              id: 'futureRef',
              accessorFn: (row) => row.futureRef ?? '',
              header: t('addE2.aging.futureRef'),
              meta: {
                label: t('addE2.aging.futureRef'),
                wrap: true,
                autoHide: 8,
                fitWidth: 160,
                minWidth: 110,
                plain: true,
              },
              cell: ({ row }) => (
                <span className='break-words whitespace-normal'>
                  {row.original.futureRef ?? ''}
                </span>
              ),
            },
            {
              id: 'futureAmount',
              accessorFn: (row) => row.futureAmount ?? 0,
              header: t('addE2.aging.futureAmount'),
              meta: {
                label: t('addE2.aging.futureAmount'),
                align: 'end',
                autoHide: 8,
                fitWidth: 130,
                minWidth: 100,
              },
              cell: ({ row }) => (
                <Money value={row.original.futureAmount ?? 0} format={format} />
              ),
            },
            {
              id: 'remainingBalance',
              accessorFn: (row) => row.remainingBalance ?? 0,
              header: t('addE2.aging.remainingBalance'),
              meta: {
                label: t('addE2.aging.remainingBalance'),
                align: 'end',
                autoHide: 8,
                fitWidth: 130,
                minWidth: 100,
              },
              cell: ({ row }) => (
                <Money
                  value={row.original.remainingBalance ?? 0}
                  format={format}
                />
              ),
            },
          ] satisfies ColumnDef<AgingRow>[])
        : []),
      ...(props.currencyColumn
        ? ([
            {
              id: 'currency',
              accessorFn: (row) => row.currency,
              header: t('addE2.aging.currency'),
              meta: {
                label: t('addE2.aging.currency'),
                fitWidth: 90,
                minWidth: 70,
              },
              cell: ({ row }) => <span>{row.original.currency}</span>,
            },
          ] satisfies ColumnDef<AgingRow>[])
        : []),
      {
        id: 'costCenter',
        accessorFn: (row) => row.costCenter ?? '',
        header: head('costCenter'),
        meta: {
          label: head('costCenter'),
          wrap: true,
          autoHide: 7,
          fitWidth: 140,
          minWidth: 100,
          plain: true,
        },
        cell: ({ row }) => <span>{row.original.costCenter ?? ''}</span>,
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `head` only reads `t`
  }, [
    t,
    format,
    opener,
    props.ranges,
    props.slice,
    props.showRemarks,
    props.showFuturePayments,
    props.currencyColumn,
    rows,
    noForeign,
  ]);

  const bottom = useMemo<DataTableLine[]>(
    () =>
      totals
        ? [
            totalLine(
              totals,
              format,
              head('total'),
              {
                invoiced: 'invoiced',
                paid: 'paid',
                creditNote: 'creditNote',
                outstanding: 'outstanding',
                slice: (key) => key,
              },
              totalCard(totals, format, head('total')),
            ),
          ]
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `head` only reads `t`
    [totals, format, t],
  );

  const groups = useMemo(
    () =>
      props.groupByParty
        ? {
            by: (row: AgingRow) => `${row.partyType}:${row.party}`,
            head: (key: string, own: readonly AgingRow[]): DataTableLine[] => {
              const first = own[0];
              const whole = props.groups.find((group) => group.key === key);
              const sum =
                whole?.outstanding ??
                Math.round(
                  own.reduce((total, row) => total + row.outstanding, 0) * 100,
                ) / 100;
              const name = first?.partyName ?? first?.party ?? '';
              const count =
                t('accountingReports.aging.groupInvoices', {
                  count: whole?.rows ?? own.length,
                }) +
                (whole?.continued
                  ? ` ${t('accountingReports.group.continued')}`
                  : '');
              return [
                {
                  key: `group:${key}`,
                  tone: 'group',
                  label: (
                    <span>
                      {name}
                      <span className='ml-2 text-xs font-normal text-muted-foreground'>
                        {count}
                      </span>
                    </span>
                  ),
                  cells: {
                    outstanding: (
                      <span className='font-medium tabular-nums'>
                        {format.money(sum)}
                      </span>
                    ),
                  },
                  card: (
                    <div className='flex items-baseline justify-between gap-3'>
                      <span className='min-w-0 break-words'>{name}</span>
                      <span className='tabular-nums'>{format.money(sum)}</span>
                    </div>
                  ),
                  data: { line: 'group' },
                },
              ];
            },
          }
        : undefined,
    [props.groupByParty, props.groups, t, format],
  );

  const renderCard = useCallback(
    (tableRow: Row<AgingRow>): ReactNode => {
      const row = tableRow.original;
      return (
        <div
          data-slot='aging-row'
          data-voucher-type={row.voucherType}
          className={cn(
            'relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 rounded-lg border bg-card p-3 text-sm',
            opener.access(row) !== 'none' && 'hover:bg-muted/40',
          )}
        >
          <span className='flex min-w-0 flex-col gap-0.5'>
            <span className='flex flex-wrap items-baseline gap-x-2'>
              <DocumentNumber row={row} opener={opener} stretched />
              <span className='text-xs text-muted-foreground'>
                {opener.typeName(row.voucherType)}
              </span>
            </span>
            <span className='break-words'>{row.partyName ?? row.party}</span>
            <span className='flex flex-wrap gap-x-3 text-xs text-muted-foreground'>
              {row.postingDate ? (
                <span className='tabular-nums'>
                  {format.date(row.postingDate)}
                </span>
              ) : null}
              {row.dueDate ? (
                <span className='tabular-nums'>
                  {t('accountingReports.columns.dueOn', {
                    date: format.date(row.dueDate),
                  })}
                </span>
              ) : null}
            </span>
            <Remarks row={row} show={props.showRemarks} />
            {props.showFuturePayments && row.futureAmount ? (
              <span className='text-xs text-muted-foreground'>
                {t('addE2.aging.futureCard', {
                  ref: row.futureRef ?? '',
                  amount: format.money(row.futureAmount),
                  left: format.money(row.remainingBalance ?? 0),
                })}
              </span>
            ) : null}
          </span>
          <span className='flex min-w-28 flex-col items-end gap-0.5'>
            <span className='font-medium tabular-nums'>
              {format.money(row.outstanding)}
              {/* The table's "Tiền tệ" column has no place on a card: the code follows the amount. */}
              {props.currencyColumn && row.currency ? ` ${row.currency}` : ''}
            </span>
            {row.original && !noForeign ? (
              <Originals items={[row.original]} format={format} />
            ) : null}
            <span className='text-xs text-muted-foreground'>
              {ageText(row, t)}
            </span>
            <span className='rounded-md bg-accent px-1.5 text-xs leading-5'>
              {sliceNote(row, labels, t)}
            </span>
          </span>
        </div>
      );
    },
    [
      opener,
      format,
      t,
      labels,
      props.showRemarks,
      props.showFuturePayments,
      props.currencyColumn,
      noForeign,
    ],
  );

  return (
    <div data-slot='aging-result' className='flex flex-col gap-3'>
      <DataTable
        tableId={`accounting.reports.aging${props.kind === 'receivable' ? 'Receivable' : 'Payable'}Detail`}
        columns={columns}
        data={rows}
        {...pagingProps(props.paging)}
        getRowId={(row, index) =>
          `${row.voucherType}:${row.voucherNo}:${row.account}:${row.party}:${index}`
        }
        getColumnLabel={(column) => column.columnDef.meta?.label ?? column.id}
        noPhoneSort={sellerReports}
        bottomLines={bottom}
        groups={groups}
        renderCard={renderCard}
        actionsColumnId={null}
        rowClickable={(row) => opener.access(row.original) !== 'none'}
        onRowClick={(row) => opener.open(row.original)}
      />
    </div>
  );
}

// ---- Tổng hợp ----

function PartyButton({
  row,
  onOpen,
  stretched,
}: {
  readonly row: AgingSummaryRow;
  readonly onOpen: (party: string) => void;
  readonly stretched?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const name = row.partyName ?? row.party;
  return (
    <button
      type='button'
      data-slot='aging-party'
      aria-label={t('accountingReports.aging.openParty', { name })}
      className={cn(
        'min-w-0 break-words whitespace-normal text-left font-medium underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        stretched && 'after:absolute after:inset-0 after:content-[""]',
      )}
      onClick={(event) => {
        // The row's own click opens the same party.
        event.stopPropagation();
        onOpen(row.party);
      }}
    >
      {name}
    </button>
  );
}

export function AgingSummary({
  rows,
  props,
  onOpen,
}: {
  readonly rows: readonly AgingSummaryRow[];
  readonly props: AgingViewProps;
  readonly onOpen: (party: string) => void;
}): ReactElement {
  const sellerReports = useReportsBase() === 'sales';
  const { t } = useTranslation();
  const format = useReportFormat();
  const noForeign = useFeatureOff('foreignCurrency');
  const noTerritory = useTypeClosed('territory');
  const labels = rangeLabels(props.ranges);
  const receivable = props.kind === 'receivable';
  const { totals } = props;
  const head = (key: string) => t(`accountingReports.aging.cols.${key}`);

  const columns = useMemo<ColumnDef<AgingSummaryRow>[]>(() => {
    const amount = (
      id: 'advance' | 'invoiced' | 'paid' | 'creditNote',
      autoHide: number,
    ): ColumnDef<AgingSummaryRow> => ({
      id,
      accessorFn: (row) => row[id],
      header: head(id),
      meta: {
        label: head(id),
        align: 'end',
        autoHide,
        fitWidth: 120,
        minWidth: 100,
      },
      cell: ({ row }) => <Money value={row.original[id]} format={format} />,
    });
    const list: ColumnDef<AgingSummaryRow>[] = [
      {
        id: 'party',
        accessorFn: (row) => row.partyName ?? row.party,
        header: head('party'),
        meta: {
          label: head('party'),
          wrap: true,
          fitWidth: 200,
          minWidth: 140,
          plain: true,
        },
        cell: ({ row }) => <PartyButton row={row.original} onOpen={onOpen} />,
      },
      amount('advance', 5),
      amount('invoiced', 6),
      amount('paid', 6),
      amount('creditNote', 6),
      {
        id: 'outstanding',
        accessorFn: (row) => row.outstanding,
        header: head('outstanding'),
        meta: {
          label: head('outstanding'),
          align: 'end',
          fitWidth: 130,
          minWidth: 100,
        },
        cell: ({ row }) => (
          <Money value={row.original.outstanding} format={format} strong />
        ),
      },
      ...originalColumn<AgingSummaryRow>(
        !noForeign && rows.some((row) => row.originals),
        head('original'),
        (row) => row.originals ?? [],
        format,
      ),
      ...sliceColumns<AgingSummaryRow>(props, t, format, (key) => key),
      ...(props.currencyColumn
        ? ([
            {
              id: 'currency',
              accessorFn: (row) => row.currency,
              header: t('addE2.aging.currency'),
              meta: {
                label: t('addE2.aging.currency'),
                fitWidth: 90,
                minWidth: 70,
              },
              cell: ({ row }) => <span>{row.original.currency}</span>,
            },
          ] satisfies ColumnDef<AgingSummaryRow>[])
        : []),
      ...(props.showFuturePayments
        ? ([
            {
              id: 'futureAmount',
              accessorFn: (row) => row.futureAmount ?? 0,
              header: t('addE2.aging.futureAmount'),
              meta: {
                label: t('addE2.aging.futureAmount'),
                align: 'end',
                autoHide: 6,
                fitWidth: 130,
                minWidth: 100,
              },
              cell: ({ row }) => (
                <Money value={row.original.futureAmount ?? 0} format={format} />
              ),
            },
            {
              id: 'remainingBalance',
              accessorFn: (row) => row.remainingBalance ?? 0,
              header: t('addE2.aging.remainingBalance'),
              meta: {
                label: t('addE2.aging.remainingBalance'),
                align: 'end',
                autoHide: 6,
                fitWidth: 130,
                minWidth: 100,
              },
              cell: ({ row }) => (
                <Money
                  value={row.original.remainingBalance ?? 0}
                  format={format}
                />
              ),
            },
          ] satisfies ColumnDef<AgingSummaryRow>[])
        : []),
    ];
    if (receivable)
      list.push({
        id: 'creditLimit',
        accessorFn: (row) => row.creditLimit ?? -1,
        header: head('creditLimit'),
        meta: {
          label: head('creditLimit'),
          align: 'end',
          autoHide: 4,
          fitWidth: 130,
          minWidth: 100,
        },
        cell: ({ row }) =>
          row.original.creditLimit === null ? null : (
            <Money value={row.original.creditLimit} format={format} />
          ),
      });
    list.push({
      id: 'group',
      accessorFn: (row) => row.groupName ?? '',
      header: head('group'),
      meta: {
        label: head('group'),
        wrap: true,
        autoHide: 7,
        fitWidth: 140,
        minWidth: 100,
        plain: true,
      },
      cell: ({ row }) => <span>{row.original.groupName ?? ''}</span>,
    });
    if (receivable && !noTerritory)
      list.push({
        id: 'territory',
        accessorFn: (row) => row.territoryName ?? '',
        header: head('territory'),
        meta: {
          label: head('territory'),
          wrap: true,
          autoHide: 8,
          fitWidth: 140,
          minWidth: 100,
          plain: true,
        },
        cell: ({ row }) => <span>{row.original.territoryName ?? ''}</span>,
      });
    if (props.showGlBalance)
      list.push(
        {
          id: 'glBalance',
          accessorFn: (row) => row.glBalance,
          header: head('glBalance'),
          meta: {
            label: head('glBalance'),
            align: 'end',
            fitWidth: 130,
            minWidth: 100,
          },
          cell: ({ row }) => (
            <Money value={row.original.glBalance} format={format} />
          ),
        },
        {
          id: 'difference',
          accessorFn: (row) => row.difference,
          header: head('difference'),
          meta: {
            label: head('difference'),
            align: 'end',
            fitWidth: 130,
            minWidth: 100,
          },
          cell: ({ row }) => (
            <span
              className={cn(
                'tabular-nums',
                Math.abs(row.original.difference) >= 0.5 &&
                  'font-medium text-destructive',
              )}
            >
              {format.moneyOrDash(row.original.difference)}
            </span>
          ),
        },
      );
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `head` only reads `t`
  }, [
    t,
    format,
    onOpen,
    props.ranges,
    props.slice,
    props.showGlBalance,
    props.showFuturePayments,
    props.currencyColumn,
    receivable,
    rows,
    noForeign,
    noTerritory,
  ]);

  const bottom = useMemo<DataTableLine[]>(
    () =>
      totals
        ? [
            totalLine(
              totals,
              format,
              head('total'),
              {
                invoiced: 'invoiced',
                paid: 'paid',
                creditNote: 'creditNote',
                outstanding: 'outstanding',
                slice: (key) => key,
              },
              totalCard(totals, format, head('total')),
            ),
          ]
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `head` only reads `t`
    [totals, format, t],
  );

  const renderCard = useCallback(
    (tableRow: Row<AgingSummaryRow>): ReactNode => {
      const row = tableRow.original;
      const shown = row.buckets
        .map((value, index) => ({ value, label: labels[index] ?? '' }))
        .filter((slice) => slice.value !== 0);
      return (
        <div
          data-slot='aging-row'
          className='relative flex flex-col gap-1.5 rounded-lg border bg-card p-3 text-sm hover:bg-muted/40'
        >
          <span className='flex items-baseline justify-between gap-3'>
            <PartyButton row={row} onOpen={onOpen} stretched />
            <span className='flex flex-col items-end'>
              <span className='font-medium tabular-nums'>
                {format.money(row.outstanding)}
              </span>
              {row.originals && !noForeign ? (
                <Originals items={row.originals} format={format} />
              ) : null}
            </span>
          </span>
          {row.notDue !== 0 || shown.length ? (
            <span className='flex flex-wrap gap-1.5'>
              {row.notDue !== 0 ? (
                <span className='rounded-md bg-accent px-1.5 text-xs leading-5 tabular-nums'>
                  {t('accountingReports.aging.notDue')}{' '}
                  {format.money(row.notDue)}
                </span>
              ) : null}
              {shown.map((slice) => (
                <span
                  key={slice.label}
                  className='rounded-md bg-accent px-1.5 text-xs leading-5 tabular-nums'
                >
                  {t('accountingReports.aging.daysRange', {
                    range: slice.label,
                  })}{' '}
                  {format.money(slice.value)}
                </span>
              ))}
            </span>
          ) : null}
          {props.showGlBalance ? (
            <span className='flex flex-wrap gap-x-4 text-xs text-muted-foreground'>
              <span>
                {t('accountingReports.aging.cols.glBalance')}{' '}
                {format.money(row.glBalance)}
              </span>
              <span
                className={cn(
                  Math.abs(row.difference) >= 0.5 &&
                    'font-medium text-destructive',
                )}
              >
                {t('accountingReports.aging.cols.difference')}{' '}
                {format.money(row.difference)}
              </span>
            </span>
          ) : null}
          {row.groupName || row.territoryName ? (
            <span className='flex flex-wrap gap-x-3 text-xs text-muted-foreground'>
              {row.groupName ? <span>{row.groupName}</span> : null}
              {row.territoryName ? <span>{row.territoryName}</span> : null}
            </span>
          ) : null}
        </div>
      );
    },
    [labels, format, t, onOpen, props.showGlBalance, noForeign],
  );

  return (
    <div data-slot='aging-result' className='flex flex-col gap-3'>
      <DataTable
        tableId={`accounting.reports.aging${receivable ? 'Receivable' : 'Payable'}Summary`}
        columns={columns}
        data={rows}
        {...pagingProps(props.paging)}
        getRowId={(row) => `${row.partyType}:${row.party}:${row.currency}`}
        getColumnLabel={(column) => column.columnDef.meta?.label ?? column.id}
        noPhoneSort={sellerReports}
        bottomLines={bottom}
        renderCard={renderCard}
        actionsColumnId={null}
        onRowClick={(row) => onOpen(row.original.party)}
      />
    </div>
  );
}

/** The chip that says the table is cut to one age range, with the way to let it go. */
export function SliceChip({
  label,
  onClear,
}: {
  readonly label: string;
  readonly onClear: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <span
      data-slot='aging-slice-chip'
      className='inline-flex min-h-8 items-center gap-2 rounded-lg bg-accent px-2.5 text-sm pointer-coarse:min-h-11'
    >
      <CheckIcon aria-hidden className='size-3.5 text-primary' />
      {t('accountingReports.aging.slice', { label })}
      <button
        type='button'
        className='rounded-md px-1.5 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring'
        onClick={onClear}
      >
        {t('accountingReports.aging.clearSlice')}
      </button>
    </span>
  );
}
