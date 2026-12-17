import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef, Row } from '@tanstack/react-table';
import { useCallback, useMemo, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { useReportFormat } from '#components/accounting-report/format';
import { DataTable, type DataTableLine } from '#components/data-table';

import { useVoucherOpener } from '../reports/voucher.js';
import type { FxBalance, FxBook, FxBookLine } from './model.js';

/** The balance brought forward stands as the first row (form: "- Số dư đầu kỳ"). */
type TableRow =
  | (FxBookLine & { readonly kind: 'line' })
  | {
      readonly kind: 'opening';
      readonly id: 'opening';
      readonly balance: FxBalance;
    };

const SIDES = ['debit', 'credit'] as const;
type Side = (typeof SIDES)[number];
const UNITS = ['fx', 'base'] as const;
type Unit = (typeof UNITS)[number];

const movedOf = (row: FxBookLine, side: Side, unit: Unit): number =>
  unit === 'fx' ? row[`${side}Fx`] : row[side];
const balanceOf = (balance: FxBalance, side: Side, unit: Unit): number => {
  const value = balance[unit];
  return side === 'debit' ? Math.max(value, 0) : Math.max(-value, 0);
};

/**
 * One book in the columns of its form (S32-DN, S33-DN, S13-DNN, S14-DNN): the movements and the balance after each line,
 * in the foreign currency and in the company's, on the Nợ and Có sides.
 */
export function FxBookTable({
  book,
  discount,
}: {
  readonly book: FxBook;
  readonly discount: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const format = useReportFormat();
  const opener = useVoucherOpener();
  const rate = useMemo(
    () => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 }),
    [i18n.language],
  );
  const rows = useMemo<TableRow[]>(
    () => [
      { kind: 'opening', id: 'opening', balance: book.opening },
      ...book.lines.map((line) => ({ ...line, kind: 'line' as const })),
    ],
    [book],
  );
  const figure = useCallback(
    (value: number): ReactNode =>
      value ? (
        <span className='tabular-nums whitespace-nowrap'>
          {format.money(value)}
        </span>
      ) : null,
    [format],
  );
  const unitName = useCallback(
    (unit: Unit) => t(`fxBooks.col.${unit === 'fx' ? 'fx' : 'base'}`),
    [t],
  );

  /** A voucher with no words of its own is told by its kind and number, as the day book does. */
  const remarksOf = useCallback(
    (line: FxBookLine): string =>
      line.remarks ||
      `${opener.typeName(line.voucherType)} ${line.voucherNumber}`,
    [opener],
  );

  /** Table cells do not wrap by themselves; the words would run into the next column. */
  const wrappedRemarks = useCallback(
    (line: FxBookLine): ReactNode => (
      <span className='block break-words whitespace-normal'>
        {remarksOf(line)}
      </span>
    ),
    [remarksOf],
  );

  const voucher = useCallback(
    (line: FxBookLine): ReactNode => {
      const href = opener.hrefOf({
        voucherType: line.voucherType,
        voucherNo: line.voucherNo,
      });
      return href ? (
        <Link
          to={href}
          data-slot='voucher-link'
          onClick={(event) => event.stopPropagation()}
          className='inline-flex items-start underline-offset-4 pointer-coarse:min-h-11 pointer-coarse:py-2.5 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring in-data-[slot=table-cell]:pointer-coarse:-my-2.5'
        >
          {line.voucherNumber}
        </Link>
      ) : (
        <span>{line.voucherNumber}</span>
      );
    },
    [opener],
  );

  const columns = useMemo<ColumnDef<TableRow>[]>(() => {
    const text = (
      id: string,
      label: string,
      value: (line: FxBookLine) => ReactNode,
      meta: { minWidth: number; fitWidth: number; align?: 'end' },
    ): ColumnDef<TableRow> => ({
      id,
      // A long heading takes two lines: the columns of money after it start within the screen.
      header: () => (
        <span className='block break-words whitespace-normal'>{label}</span>
      ),
      enableSorting: false,
      meta: { label, wrap: true, plain: true, ...meta },
      cell: ({ row }) =>
        row.original.kind === 'line'
          ? value(row.original)
          : id === 'remarks'
            ? t('fxBooks.opening')
            : null,
    });
    const figures = (group: 'moved' | 'balance'): ColumnDef<TableRow> => ({
      id: group,
      header: t(`fxBooks.col.${group}`),
      columns: SIDES.map((side) => ({
        id: `${group}-${side}`,
        header: t(`accountingReports.${side}`),
        columns: UNITS.map((unit) => ({
          id: `${group}-${side}-${unit}`,
          header: unitName(unit),
          enableSorting: false,
          meta: {
            label: `${t(`fxBooks.col.${group}`)} ${t(`accountingReports.${side}`)} ${unitName(unit)}`,
            align: 'end' as const,
            minWidth: unit === 'fx' ? 100 : 120,
            fitWidth: unit === 'fx' ? 110 : 130,
          },
          cell: ({ row }: { row: Row<TableRow> }) => {
            const own = row.original;
            if (group === 'balance')
              return figure(balanceOf(own.balance, side, unit));
            return own.kind === 'line'
              ? figure(movedOf(own, side, unit))
              : null;
          },
        })),
      })),
    });
    return [
      text(
        'postingDate',
        t('fxBooks.col.postingDate'),
        (line) => format.date(line.postingDate),
        { minWidth: 100, fitWidth: 110 },
      ),
      {
        id: 'voucher',
        header: t('fxBooks.col.voucher'),
        columns: [
          text('voucherNumber', t('fxBooks.col.voucherNumber'), voucher, {
            minWidth: 152,
            fitWidth: 160,
          }),
          text(
            'voucherDate',
            t('fxBooks.col.voucherDate'),
            (line) => format.date(line.voucherDate),
            { minWidth: 100, fitWidth: 110 },
          ),
        ],
      },
      text('remarks', t('fxBooks.col.remarks'), wrappedRemarks, {
        minWidth: 160,
        fitWidth: 240,
      }),
      text('counter', t('fxBooks.col.counter'), (line) => line.counter, {
        minWidth: 90,
        fitWidth: 100,
      }),
      text(
        'rate',
        t('fxBooks.col.rate'),
        (line) => (line.rate === null ? null : rate.format(line.rate)),
        { minWidth: 90, fitWidth: 100, align: 'end' },
      ),
      ...(discount
        ? [
            text(
              'discountDate',
              t('fxBooks.col.discountDate'),
              (line) =>
                line.discountDate ? format.date(line.discountDate) : null,
              { minWidth: 108, fitWidth: 112 },
            ),
          ]
        : []),
      figures('moved'),
      figures('balance'),
    ];
  }, [t, format, rate, discount, figure, unitName, voucher, wrappedRemarks]);

  const amounts = useCallback(
    (label: string, values: Partial<Record<Side, FxBalance>>): ReactNode => (
      <span className='flex flex-col gap-0.5 text-sm'>
        {SIDES.map((side) => {
          const value = values[side];
          return value && (value.fx || value.base) ? (
            <span key={side} className='flex justify-between gap-3'>
              <span className='text-muted-foreground'>
                {label} {t(`accountingReports.${side}`)}
              </span>
              <span className='tabular-nums'>
                {format.money(value.fx)} {book.currency},{' '}
                {format.money(value.base)}
              </span>
            </span>
          ) : null;
        })}
      </span>
    ),
    [t, format, book.currency],
  );
  const sides = (balance: FxBalance): Record<Side, FxBalance> => ({
    debit: {
      fx: balanceOf(balance, 'debit', 'fx'),
      base: balanceOf(balance, 'debit', 'base'),
    },
    credit: {
      fx: balanceOf(balance, 'credit', 'fx'),
      base: balanceOf(balance, 'credit', 'base'),
    },
  });

  const bottom: DataTableLine[] = [
    {
      key: 'total',
      tone: 'group',
      label: t('fxBooks.total'),
      cells: Object.fromEntries(
        SIDES.flatMap((side) =>
          UNITS.map((unit) => [
            `moved-${side}-${unit}`,
            figure(unit === 'fx' ? book.total[`${side}Fx`] : book.total[side]),
          ]),
        ),
      ),
      card: (
        <span className='flex flex-col gap-1'>
          <span className='font-semibold'>{t('fxBooks.total')}</span>
          {amounts(t('fxBooks.col.moved'), {
            debit: { fx: book.total.debitFx, base: book.total.debit },
            credit: { fx: book.total.creditFx, base: book.total.credit },
          })}
        </span>
      ),
      data: { line: 'total' },
    },
    {
      key: 'closing',
      tone: 'grand',
      label: t('fxBooks.closing'),
      cells: Object.fromEntries(
        SIDES.flatMap((side) =>
          UNITS.map((unit) => [
            `balance-${side}-${unit}`,
            figure(balanceOf(book.closing, side, unit)),
          ]),
        ),
      ),
      card: (
        <span data-slot='fx-closing' className='flex flex-col gap-1'>
          <span className='font-semibold'>{t('fxBooks.closing')}</span>
          {amounts(t('fxBooks.col.balance'), sides(book.closing))}
        </span>
      ),
      data: { line: 'closing' },
    },
  ];

  const renderCard = (tableRow: Row<TableRow>): ReactNode => {
    const row = tableRow.original;
    return (
      <div
        data-slot='fx-line'
        className='flex flex-col gap-1 rounded-lg border bg-card px-3 py-2 text-sm'
      >
        {row.kind === 'line' ? (
          <>
            <span className='flex justify-between gap-3'>
              {voucher(row)}
              <span className='text-muted-foreground'>
                {format.date(row.postingDate)}
              </span>
            </span>
            <span className='break-words text-muted-foreground'>
              {remarksOf(row)}
            </span>
            {amounts(t('fxBooks.col.moved'), {
              debit: { fx: row.debitFx, base: row.debit },
              credit: { fx: row.creditFx, base: row.credit },
            })}
          </>
        ) : (
          <span className='font-semibold'>{t('fxBooks.opening')}</span>
        )}
        {amounts(t('fxBooks.col.balance'), sides(row.balance))}
      </div>
    );
  };

  return (
    <div data-slot='fx-book'>
      <DataTable
        tableId={`accounting.reports.foreignBooks.${discount ? 'party' : 'payment'}`}
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        showSelectedCount={false}
        getColumnLabel={(column) => column.columnDef.meta?.label ?? column.id}
        bottomLines={bottom}
        renderCard={renderCard}
        actionsColumnId={null}
      />
    </div>
  );
}
