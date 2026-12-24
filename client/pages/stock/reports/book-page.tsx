import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef, Row as TableRow } from '@tanstack/react-table';
import { BookText } from 'lucide-react';
import { useCallback, useMemo, type ReactElement } from 'react';
import { useNavigate } from 'react-router';
import { cn } from 'cn';

import { DataTable, type DataTableLine } from '#components/data-table';
import { dayText } from '#lib/day-text';

import { PrintButton } from './print-button.js';
import {
  ReportCard,
  ReportFrame,
  ReportPicker,
  ReportRange,
  ReportState,
} from './report-bar.js';
import {
  figure,
  monthStart,
  today,
  useReportParams,
  useStockReport,
  useVoucherPath,
} from './model.js';
import { useFeatureOff } from '#lib/features';

/**
 * Sổ chi tiết vật liệu, dụng cụ, sản phẩm, hàng hoá (S10-DN of TT99, S06-DNN of TT133; docs/design/kho-ui.md, mục 5): one item in one
 * warehouse, the columns of the circular, the month totals between the vouchers. A company that counts stock by periodic inventory sees the
 * value issued as "chờ chốt kỳ" until the period is closed.
 */
interface Line {
  readonly kind: 'voucher' | 'monthTotal';
  readonly voucherType: string | null;
  readonly voucherNo: string | null;
  readonly number: string | null;
  readonly date: string | null;
  readonly description: string | null;
  readonly counterAccounts: string;
  readonly rate: number | null;
  readonly inQty: number;
  readonly inValue: number;
  readonly outQty: number;
  readonly outValue: number | null;
  readonly qtyAfter: number | null;
  readonly valueAfter: number | null;
  readonly month: string | null;
  readonly pending: boolean;
}

interface Book {
  readonly framework: string;
  readonly perpetual: boolean;
  /** The viewer lacks the cost group: the server sends no money. */
  readonly withheld?: boolean;
  readonly item: {
    readonly code: string | null;
    readonly name: string | null;
    readonly uomName: string | null;
  };
  readonly warehouse: { readonly name: string | null };
  readonly account: {
    readonly number: string | null;
    readonly name: string | null;
  } | null;
  readonly opening: { readonly qty: number; readonly value: number };
  readonly lines: readonly Line[];
  readonly totals: {
    readonly inQty: number;
    readonly inValue: number;
    readonly outQty: number;
    readonly outValue: number | null;
    readonly closingQty: number;
    readonly closingValue: number | null;
  };
  readonly truncated: boolean;
}

export function StockBookPage(): ReactElement {
  const { t, i18n } = useTranslation();
  // Kế toán off: no contra account, no account lines, no check against the ledger (tat-phan-he-kiem-ke 2.24, 2.25, 2.27).
  const noAccounting = useFeatureOff('accounting');
  const navigate = useNavigate();
  const pathOf = useVoucherPath();
  const language = i18n.language;
  const defaults = useMemo(
    () => ({ from: monthStart(), to: today(), item: '', warehouse: '' }),
    [],
  );
  const { params, set } = useReportParams(defaults);
  const ready = params.item !== '' && params.warehouse !== '';
  const report = useStockReport<Book>('book', params, { active: ready });
  const data = ready ? report.data : undefined;
  // No cost group: the server sends quantities only; no price, value column or value line.
  const costed = !data?.withheld;

  const columns = useMemo<ColumnDef<Line>[]>(() => {
    const head = (key: string): string => t(`stockReports.book.${key}`);
    const num = (
      id: string,
      value: (line: Line) => number | null,
      options: { readonly digits?: number; readonly pending?: boolean } = {},
    ): ColumnDef<Line> => ({
      id,
      accessorFn: (line) => value(line) ?? 0,
      header: head(id),
      meta: {
        label: head(id),
        align: 'end',
        fitWidth: id === 'rate' ? 85 : options.digits === 6 ? 88 : 102,
        minWidth: 70,
      },
      cell: ({ row }) => {
        const line = row.original;
        const number = value(line);
        if (number === null)
          return options.pending && line.pending ? (
            <span className='block text-right text-xs text-muted-foreground'>
              {head('pending')}
            </span>
          ) : null;
        // A voucher that moves only the other side leaves the cell empty, as the circular's book does.
        if (
          line.kind === 'voucher' &&
          number === 0 &&
          id !== 'qty' &&
          id !== 'value' &&
          id !== 'rate'
        )
          return null;
        return (
          <span
            className={cn(
              'block text-right tabular-nums',
              line.kind === 'monthTotal' && 'font-medium',
            )}
          >
            {figure(number, language, options.digits ?? 0)}
          </span>
        );
      },
    });
    const all: ColumnDef<Line>[] = [
      {
        id: 'voucherNo',
        accessorFn: (line) => line.number ?? line.voucherNo ?? '',
        header: head('voucherNo'),
        meta: { label: head('voucherNo'), fitWidth: 125, minWidth: 105 },
        cell: ({ row }) => row.original.number ?? '',
      },
      {
        id: 'voucherDate',
        accessorFn: (line) => line.date ?? '',
        header: head('voucherDate'),
        meta: { label: head('voucherDate'), fitWidth: 92, minWidth: 88 },
        cell: ({ row }) =>
          row.original.date ? dayText(row.original.date) : '',
      },
      {
        id: 'description',
        accessorFn: (line) => line.description ?? '',
        header: head('description'),
        meta: {
          label: head('description'),
          fitWidth: 110,
          minWidth: 100,
          wrap: true,
        },
        cell: ({ row }) => (
          <span
            className={cn(
              'min-w-0 break-words whitespace-normal',
              row.original.kind === 'monthTotal' && 'font-medium',
            )}
          >
            {row.original.kind === 'monthTotal'
              ? t('stockReports.book.monthTotal', {
                  month: row.original.month ?? '',
                })
              : row.original.description}
          </span>
        ),
      },
      ...(noAccounting
        ? []
        : [
            {
              id: 'counter',
              accessorFn: (line: Line) => line.counterAccounts,
              header: head('counter'),
              meta: { label: head('counter'), fitWidth: 72, minWidth: 60 },
              cell: ({ row }: { row: { original: Line } }) =>
                row.original.counterAccounts,
            },
          ]),
      num('rate', (line) => line.rate),
      num('inQty', (line) => line.inQty, { digits: 6 }),
      num('inValue', (line) => line.inValue),
      num('outQty', (line) => line.outQty, { digits: 6 }),
      num('outValue', (line) => line.outValue, { pending: true }),
      num('qty', (line) => line.qtyAfter, { digits: 6 }),
      num('value', (line) => line.valueAfter, { pending: true }),
    ];
    return costed
      ? all
      : all.filter(
          (column) =>
            !['rate', 'inValue', 'outValue', 'value'].includes(column.id ?? ''),
        );
  }, [t, language, noAccounting, costed, pathOf]);

  const renderCard = useCallback(
    (tableRow: TableRow<Line>) => {
      const line = tableRow.original;
      const pending = t('stockReports.book.pending');
      const fields = [
        ...(line.inQty
          ? [
              {
                label: t('stockReports.book.inQty'),
                value: figure(line.inQty, language, 6),
              },
              ...(costed
                ? [
                    {
                      label: t('stockReports.book.inValue'),
                      value: figure(line.inValue, language),
                    },
                  ]
                : []),
            ]
          : []),
        ...(line.outQty
          ? [
              {
                label: t('stockReports.book.outQty'),
                value: figure(line.outQty, language, 6),
              },
              ...(costed
                ? [
                    {
                      label: t('stockReports.book.outValue'),
                      value:
                        line.outValue === null
                          ? pending
                          : figure(line.outValue, language),
                    },
                  ]
                : []),
            ]
          : []),
        ...(line.qtyAfter !== null
          ? [
              {
                label: t('stockReports.book.qty'),
                value: figure(line.qtyAfter, language, 6),
              },
            ]
          : []),
        ...(costed
          ? [
              {
                label: t('stockReports.book.value'),
                value:
                  line.valueAfter === null
                    ? pending
                    : figure(line.valueAfter, language),
              },
            ]
          : []),
      ];
      return (
        <ReportCard
          slot='stock-book-row'
          title={
            line.kind === 'monthTotal'
              ? t('stockReports.book.monthTotal', { month: line.month ?? '' })
              : (line.number ?? line.voucherNo ?? '')
          }
          aside={line.date ? dayText(line.date) : undefined}
          note={
            line.kind === 'voucher'
              ? [line.description, noAccounting ? '' : line.counterAccounts]
                  .filter(Boolean)
                  .join(', ')
              : undefined
          }
          fields={fields}
          to={
            line.kind === 'voucher'
              ? pathOf(line.voucherType ?? '', line.voucherNo ?? '')
              : undefined
          }
        />
      );
    },
    [t, language, noAccounting, costed, pathOf],
  );

  const top = useMemo<DataTableLine[]>(
    () =>
      data
        ? [
            {
              key: 'opening',
              tone: 'plain',
              label: t('stockReports.common.opening'),
              cells: {
                qty: figure(data.opening.qty, language, 6),
                ...(costed
                  ? { value: figure(data.opening.value, language) }
                  : {}),
              },
            },
          ]
        : [],
    [data, t, language, costed],
  );
  const bottom = useMemo<DataTableLine[]>(
    () =>
      data
        ? [
            {
              key: 'total',
              tone: 'grand',
              label: t('stockReports.common.total'),
              cells: {
                inQty: figure(data.totals.inQty, language, 6),
                outQty: figure(data.totals.outQty, language, 6),
                qty: figure(data.totals.closingQty, language, 6),
                ...(costed
                  ? {
                      inValue: figure(data.totals.inValue, language),
                      outValue:
                        data.totals.outValue === null
                          ? t('stockReports.book.pending')
                          : figure(data.totals.outValue, language),
                      value:
                        data.totals.closingValue === null
                          ? t('stockReports.book.pending')
                          : figure(data.totals.closingValue, language),
                    }
                  : {}),
              },
            },
          ]
        : [],
    [data, t, language, costed],
  );

  return (
    <ReportFrame
      title={t('stockReports.book.title')}
      icon={BookText}
      reportKey='book'
      params={params}
      actions={
        costed ? (
          <PrintButton
            report='book'
            framework={data?.framework}
            params={params}
            label={t('stockReports.print.bookTitle')}
          />
        ) : null
      }
      filters={
        <>
          <ReportRange
            from={params.from}
            to={params.to}
            onChange={(from, to) => set({ from, to })}
          />
          <ReportPicker
            kind='warehouse'
            value={params.warehouse}
            onChange={(warehouse) => set({ warehouse })}
          />
          <ReportPicker
            kind='item'
            value={params.item}
            onChange={(item) => set({ item })}
          />
        </>
      }
    >
      {!ready ? (
        <p className='text-sm text-muted-foreground'>
          {t('stockReports.book.pickText')}
        </p>
      ) : (
        <ReportState
          loading={report.loading && !data}
          error={report.error}
          retry={report.retry}
        >
          {data ? (
            <>
              <p
                className='text-sm text-muted-foreground'
                data-slot='stock-book-facts'
              >
                {[
                  data.item.name,
                  data.item.uomName,
                  data.warehouse.name,
                  data.account?.number && !noAccounting
                    ? t('stockReports.ledger.valuation', {
                        account: data.account.number,
                      })
                    : '',
                ]
                  .filter(Boolean)
                  .join(', ')}
              </p>
              {!data.perpetual ? (
                <p className='text-sm text-muted-foreground'>
                  {t('stockReports.book.periodicNote')}
                </p>
              ) : null}
              {data.truncated ? (
                <p className='text-sm text-muted-foreground'>
                  {t('stockReports.common.truncated')}
                </p>
              ) : null}
              <DataTable
                tableId='stock.reports.book'
                columns={columns}
                data={data.lines}
                pagination={false}
                showSelectedCount={false}
                getRowId={(line, index) =>
                  `${line.voucherNo ?? line.month}-${index}`
                }
                getColumnLabel={(column) =>
                  column.columnDef.meta?.label ?? column.id
                }
                actionsColumnId={null}
                topLines={top}
                bottomLines={bottom}
                renderCard={renderCard}
                cardsBelow='xl'
                rowClickable={(row) =>
                  row.original.kind === 'voucher' &&
                  pathOf(
                    row.original.voucherType ?? '',
                    row.original.voucherNo ?? '',
                  ) !== undefined
                }
                onRowClick={(row) => {
                  const path = pathOf(
                    row.original.voucherType ?? '',
                    row.original.voucherNo ?? '',
                  );
                  if (path) void navigate(path);
                }}
              />
            </>
          ) : null}
        </ReportState>
      )}
    </ReportFrame>
  );
}

export default StockBookPage;
