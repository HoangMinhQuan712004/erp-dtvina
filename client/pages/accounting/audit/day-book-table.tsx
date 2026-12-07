import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef, OnChangeFn, PaginationState, Row } from '@tanstack/react-table';
import { useCallback, useMemo, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { useReportFormat } from '#components/accounting-report/format';
import { DataTable, type DataTableLine } from '#components/data-table';
import { ledgerQuery } from '../financial/model.js';
import { REPORT_PAGE_SIZES } from '../reports/use-report-paging.js';
import type { VoucherOpener } from '../reports/voucher.js';

import type { DayBookLine, DayBookVoucher, DayFilters } from './audit-model.js';

/** A ledger line with the voucher it stands under: the unit of a table row. */
interface LineRow extends DayBookLine {
  readonly voucher: DayBookVoucher;
  readonly key: string;
}

const voucherKeyOf = (voucher: DayBookVoucher): string =>
  `${voucher.postingDate}|${voucher.voucherType}|${voucher.voucherNo}`;

/**
 * The Day Book (R9) as a `DataTable`: each voucher is a group whose head line carries its day, its name and its own Nợ and Có, and
 * its lines are the rows. The page is a page of whole vouchers; the numbered pager counts vouchers. A column that is empty on the
 * whole page (the party, the description) is not drawn, so a narrow place gives its width to the ones that say something.
 */
/** `get_main_leg` of day_book.py: the line of the party, else the one with the largest amount. */
function mainLeg(lines: readonly DayBookLine[]): readonly DayBookLine[] {
  const main =
    lines.find((line) => line.party) ??
    [...lines].sort((a, b) => Math.abs(b.debit - b.credit) - Math.abs(a.debit - a.credit))[0];
  return main ? [main] : [];
}

export function DayBookTable({
  vouchers,
  count,
  paging,
  opener,
  ledger,
  filters,
  names,
  typeName,
  hasNext,
  hasPrevious,
}: {
  readonly vouchers: readonly DayBookVoucher[];
  /** The vouchers of the whole filter, for the page numbers. */
  readonly count: number;
  readonly paging: {
    readonly page: number;
    readonly pageSize: number;
    readonly onChange: (next: { readonly page?: number; readonly pageSize?: number }) => void;
  };
  readonly opener: VoucherOpener;
  readonly ledger: string;
  readonly filters: DayFilters;
  readonly names: ReadonlyMap<string, string>;
  readonly typeName: (type: string) => string;
  readonly hasNext: boolean;
  readonly hasPrevious: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const rows = useMemo<LineRow[]>(
    () =>
      vouchers.flatMap((voucher) =>
        // day_book.py: without "Detailed" a voucher is one line, its main leg (`mainAccount`); with it, every leg.
        (filters.detailed ? voucher.lines : mainLeg(voucher.lines)).map((line) => ({ ...line, voucher, key: voucherKeyOf(voucher) })),
      ),
    [vouchers, filters.detailed],
  );
  const hasParty = rows.some((row) => row.party && names.get(row.party));
  // day_book.js `show_remarks`: the column is the user's choice, not what the lines happen to hold.
  const hasRemarks = filters.showRemarks;
  const accountText = (row: DayBookLine) => [row.accountNumber, row.accountName].filter(Boolean).join(' ');
  const accountLink = (row: DayBookLine): ReactNode => (
    <Link
      to={`${ledger}?${ledgerQuery({ accounts: [row.account], from: filters.from, to: filters.to })}`}
      onClick={(event) => event.stopPropagation()}
      className='inline-flex pointer-coarse:min-h-11 min-w-0 items-start pointer-coarse:py-2.5 in-data-[slot=table-cell]:pointer-coarse:-my-2.5 break-words whitespace-normal underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring'
    >
      {accountText(row)}
    </Link>
  );
  const remarksOf = (row: DayBookLine, withText = true): ReactNode => (
    <span className='line-clamp-2 min-w-0 break-words whitespace-normal'>
      {row.reversal ? (
        <span data-slot='daybook-reversal' className='me-1.5 rounded-sm bg-muted px-1.5 text-xs font-medium'>
          {t('auditBooks.reversal')}
        </span>
      ) : null}
      {withText ? (row.remarks ?? '') : ''}
    </span>
  );
  const money = (value: number) =>
    value ? <span className='tabular-nums whitespace-nowrap'>{format.money(value)}</span> : null;

  const columns = useMemo<ColumnDef<LineRow>[]>(
    () => [
      {
        id: 'account',
        accessorFn: (row) => accountText(row),
        header: t('auditBooks.col.account'),
        enableSorting: false,
        meta: { label: t('auditBooks.col.account'), wrap: true, plain: true, fitWidth: 260, minWidth: 180 },
        cell: ({ row }) => (
          <span className={cn('min-w-0', row.original.credit && !row.original.debit && 'ps-5')}>
            {accountLink(row.original)}
            {row.original.reversal && !hasRemarks ? (
              <span data-slot='daybook-reversal' className='ms-1.5 rounded-sm bg-muted px-1.5 text-xs font-medium'>
                {t('auditBooks.reversal')}
              </span>
            ) : null}
          </span>
        ),
      },
      ...(hasParty
        ? [
            {
              id: 'party',
              accessorFn: (row: LineRow) => (row.party ? (names.get(row.party) ?? '') : ''),
              header: t('auditBooks.col.party'),
              enableSorting: false,
              meta: { label: t('auditBooks.col.party'), wrap: true, plain: true, fitWidth: 200, minWidth: 140, autoHide: 2 },
              cell: ({ row }: { row: Row<LineRow> }) => (
                <span className='line-clamp-2 min-w-0 break-words whitespace-normal'>
                  {row.original.party ? (names.get(row.original.party) ?? '') : ''}
                </span>
              ),
            } satisfies ColumnDef<LineRow>,
          ]
        : []),
      ...(hasRemarks
        ? [
            {
              id: 'remarks',
              accessorFn: (row: LineRow) => row.remarks ?? '',
              header: t('auditBooks.col.remarks'),
              enableSorting: false,
              meta: { label: t('auditBooks.col.remarks'), wrap: true, plain: true, fitWidth: 240, minWidth: 160, autoHide: 1 },
              cell: ({ row }: { row: Row<LineRow> }) => remarksOf(row.original),
            } satisfies ColumnDef<LineRow>,
          ]
        : []),
      {
        id: 'debit',
        accessorFn: (row) => row.debit,
        header: t('auditBooks.col.debit'),
        enableSorting: false,
        meta: { label: t('auditBooks.col.debit'), align: 'end', fitWidth: 130, minWidth: 110 },
        cell: ({ row }) => money(row.original.debit),
      },
      {
        id: 'credit',
        accessorFn: (row) => row.credit,
        header: t('auditBooks.col.credit'),
        enableSorting: false,
        meta: { label: t('auditBooks.col.credit'), align: 'end', fitWidth: 130, minWidth: 110 },
        cell: ({ row }) => money(row.original.credit),
      },
    ],
    // eslint-disable-next-line @eslint-react/exhaustive-deps, react-hooks/exhaustive-deps -- the cell builders only read `t`, `format`, `names`, `ledger` and `filters`
    [t, format, names, ledger, filters, hasParty, hasRemarks],
  );

  const groups = useMemo(
    () => ({
      by: (row: LineRow) => row.key,
      head: (key: string, own: readonly LineRow[]): DataTableLine[] => {
        const voucher = own[0]?.voucher;
        if (!voucher) return [];
        const href = opener.hrefOf({ voucherType: voucher.voucherType, voucherNo: voucher.voucherNo });
        const title = `${typeName(voucher.voucherType)} ${voucher.voucherNumber ?? ''}`.trim();
        const label = (
          <span className='flex min-w-0 flex-wrap items-baseline gap-x-2'>
            <span className='tabular-nums text-muted-foreground'>{format.date(voucher.postingDate)}</span>
            {href ? (
              <Link
                to={href}
                data-slot='voucher-link'
                onClick={(event) => event.stopPropagation()}
                className='inline-flex pointer-coarse:min-h-11 items-start pointer-coarse:py-2.5 in-data-[slot=table-cell]:pointer-coarse:-my-2.5 font-semibold underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring'
              >
                {title}
              </Link>
            ) : (
              <span className='font-semibold'>{title}</span>
            )}
          </span>
        );
        return [
          {
            key: `voucher:${key}`,
            tone: 'group',
            label,
            cells: { debit: format.money(voucher.debit), credit: format.money(voucher.credit) },
            data: { line: 'voucher', voucher: voucher.voucherNo },
            card: (
              <span className='flex flex-col gap-1'>
                {label}
                <span className='flex justify-between gap-3 text-sm tabular-nums'>
                  <span>
                    <span className='me-1 text-xs text-muted-foreground'>{t('auditBooks.col.debit')}</span>
                    {format.money(voucher.debit)}
                  </span>
                  <span>
                    <span className='me-1 text-xs text-muted-foreground'>{t('auditBooks.col.credit')}</span>
                    {format.money(voucher.credit)}
                  </span>
                </span>
              </span>
            ),
          },
        ];
      },
    }),
    [t, format, opener, typeName],
  );

  const renderCard = useCallback(
    (tableRow: Row<LineRow>): ReactNode => {
      const row = tableRow.original;
      const party = row.party ? names.get(row.party) : undefined;
      return (
        <div
          data-slot='daybook-line'
          data-reversal={row.reversal || undefined}
          className='flex flex-col gap-0.5 rounded-lg border bg-card px-3 py-2 text-sm'
        >
          <span className='flex items-baseline justify-between gap-3'>
            {accountLink(row)}
            <span className='flex shrink-0 flex-col items-end'>
              {row.debit ? (
                <span>
                  <span className='me-1 text-xs text-muted-foreground'>{t('auditBooks.col.debit')}</span>
                  {money(row.debit)}
                </span>
              ) : null}
              {row.credit ? (
                <span>
                  <span className='me-1 text-xs text-muted-foreground'>{t('auditBooks.col.credit')}</span>
                  {money(row.credit)}
                </span>
              ) : null}
            </span>
          </span>
          {party ? <span className='text-xs text-muted-foreground'>{party}</span> : null}
          {row.reversal || (filters.showRemarks && row.remarks) ? (
            <span className='text-xs text-muted-foreground'>{remarksOf(row, filters.showRemarks)}</span>
          ) : null}
        </div>
      );
    },
    // eslint-disable-next-line @eslint-react/exhaustive-deps, react-hooks/exhaustive-deps -- the cell builders only read `t`, `format`, `names`, `ledger` and `filters`
    [t, format, names, ledger, filters],
  );

  const paginationState: PaginationState = { pageIndex: paging.page - 1, pageSize: paging.pageSize };
  const onPaginationChange = useCallback<OnChangeFn<PaginationState>>(
    (updater) => {
      const next = typeof updater === 'function' ? updater(paginationState) : updater;
      if (next.pageSize !== paging.pageSize) paging.onChange({ pageSize: next.pageSize });
      else paging.onChange({ page: next.pageIndex + 1 });
    },
    // eslint-disable-next-line @eslint-react/exhaustive-deps, react-hooks/exhaustive-deps -- `paginationState` is built from `paging`
    [paging],
  );

  return (
    <div data-slot='daybook-body'>
      <DataTable
        tableId='accounting.reports.dayBook'
        columns={columns}
        data={rows}
        manualPagination
        numberedPages
        rowCount={count}
        paginationState={paginationState}
        onPaginationChange={onPaginationChange}
        pageSizeOptions={REPORT_PAGE_SIZES}
        pageBounds={{ hasPrevious, hasNext }}
        showSelectedCount={false}
        getRowId={(row) => row.id}
        getColumnLabel={(column) => column.columnDef.meta?.label ?? column.id}
        groups={groups}
        renderCard={renderCard}
        actionsColumnId={null}
      />
    </div>
  );
}
