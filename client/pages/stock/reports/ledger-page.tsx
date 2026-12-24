import { useTranslation } from '@nocobase/i18n/client';
import type {
  ColumnDef,
  OnChangeFn,
  PaginationState,
  Row as TableRow,
} from '@tanstack/react-table';
import { BookOpen, Info, TriangleAlert } from 'lucide-react';
import { useCallback, useMemo, type ReactElement, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { cn } from 'cn';

import { DataTable, type DataTableLine } from '#components/data-table';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';
import { companyToday } from '#lib/company-day';
import { dayText } from '#lib/day-text';

import { METHOD_KEY, periodParts, type PeriodView } from '../data.js';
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
  signed,
  today,
  useReportParams,
  useStockReport,
  useVoucherPath,
} from './model.js';
import { useFeatureOff } from '#lib/features';

/**
 * Sổ kho (docs/design/kho-ui.md, mục 3; mock so-kho-the, so-kho-tat-ca): every movement of the stock ledger in a range. With one item in
 * one warehouse it is the stock card (opening, in, out, balance, closing); otherwise a flat list of movements. The server reads the
 * rows, the opening and the closing; this page only draws them.
 */
interface Row {
  readonly id: string;
  readonly date: string;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly voucherNumber: string | null;
  readonly itemCode: string;
  readonly itemNumber: string | null;
  readonly itemName: string;
  readonly uomName: string | null;
  readonly kind: string;
  readonly remark: string | null;
  readonly warehouse: string;
  readonly warehouseName: string;
  readonly inQty: number;
  readonly outQty: number;
  readonly qtyAfter: number;
  readonly rate: number;
  readonly valueChange: number;
  readonly valueAfter: number;
  readonly provisional: boolean;
  readonly batchNo: string | null;
}

interface Card {
  readonly item: {
    readonly uomName: string | null;
    readonly valuationMethod: string | null;
  };
  readonly account: {
    readonly number: string | null;
    readonly name: string | null;
  } | null;
  readonly inValue: number;
  readonly outValue: number;
  readonly openingQty: number;
  readonly openingValue: number;
  readonly closingQty: number;
  readonly closingValue: number;
  readonly inQty: number;
  readonly outQty: number;
}

interface Ledger {
  readonly mode: 'the' | 'all';
  readonly rows: readonly Row[];
  readonly total: number;
  readonly capped: boolean;
  /** The viewer lacks the cost group: the server sends no money. */
  readonly withheld?: boolean;
  readonly offset: number;
  readonly limit: number;
  readonly card?: Card;
  readonly provisional: { readonly count: number };
  readonly company: { readonly perpetual: boolean; readonly framework: string };
}

const SIZES = [25, 50, 100, 200] as const;

export function StockLedgerPage(): ReactElement {
  const { t, i18n } = useTranslation();
  // Kế toán off: no contra account, no account lines, no check against the ledger (tat-phan-he-kiem-ke 2.24, 2.25, 2.27).
  const noAccounting = useFeatureOff('accounting');
  const noPeriods = useFeatureOff('periodValuation');
  const navigate = useNavigate();
  const pathOf = useVoucherPath();
  const language = i18n.language;
  const defaults = useMemo(
    () => ({
      from: monthStart(),
      to: today(),
      item: '',
      warehouse: '',
      kind: '',
      page: '1',
      size: '50',
    }),
    [],
  );
  const { params, set } = useReportParams(defaults);
  const size = Number(params.size) || 50;
  const page = Math.max(1, Number(params.page) || 1);
  // Which periods of the company's costing period are closed, open or waiting: said in the note over the rows with a provisional price.
  const periods = useListData<{ data: readonly PeriodView[] }>(
    'stock/valuation/periods',
    { scopes: ['stock/valuation'], active: !noPeriods },
  );
  const report = useStockReport<Ledger>('ledger', {
    from: params.from,
    to: params.to,
    item: params.item,
    warehouse: params.warehouse,
    kind: params.kind,
    offset: String((page - 1) * size),
    limit: String(size),
  });
  const data = report.data;
  const card = data?.mode === 'the';

  // One item in view: its quantities carry the unit (mock so-kho-the); a list of many items has no single unit.
  const unit = params.item
    ? (data?.card?.item.uomName ?? data?.rows[0]?.uomName ?? null)
    : null;
  const kindText = useCallback(
    (kind: string): string =>
      i18n.exists(`stockReports.ledger.kind.${kind}`)
        ? t(`stockReports.ledger.kind.${kind}`)
        : '',
    [i18n, t],
  );

  // No cost group: no money column, figure or label.
  const costed = !data?.withheld;
  const columns = useMemo<ColumnDef<Row>[]>(() => {
    const head = (key: string): string => t(`stockReports.ledger.${key}`);
    const money = (
      id: string,
      value: (row: Row) => number,
      options: {
        readonly signed?: boolean;
        readonly digits?: number;
        readonly hide?: (row: Row) => boolean;
      } = {},
    ): ColumnDef<Row> => ({
      id,
      accessorFn: value,
      header: head(id),
      meta: {
        label: head(id),
        align: 'end',
        fitWidth: 88,
        minWidth: 60,
        tight: true,
      },
      cell: ({ row }) => {
        const number = value(row.original);
        if (options.hide?.(row.original)) return null;
        return (
          <span
            className={cn(
              'block text-right tabular-nums',
              options.signed && number < 0 && 'text-destructive',
              options.signed && number > 0 && 'text-(--status-success)',
            )}
          >
            {options.signed
              ? signed(number, language, options.digits ?? 0)
              : figure(number, language, options.digits ?? 0)}
          </span>
        );
      },
    });
    const list: ColumnDef<Row>[] = [
      {
        id: 'date',
        accessorFn: (row) => row.date,
        header: head('date'),
        meta: {
          label: head('date'),
          fitWidth: 96,
          minWidth: 88,
          tight: true,
        },
        cell: ({ row }) => (
          <span className='font-normal'>{dayText(row.original.date)}</span>
        ),
      },
      {
        id: 'voucher',
        accessorFn: (row) => row.voucherNumber ?? row.voucherNo,
        header: head('voucher'),
        meta: {
          label: head('voucher'),
          fitWidth: 128,
          minWidth: 124,
          wrap: true,
        },
        cell: ({ row }) => {
          const original = row.original;
          const path = pathOf(original.voucherType, original.voucherNo);
          const number = original.voucherNumber ?? original.voucherNo;
          const note = [kindText(original.kind), original.remark]
            .filter(Boolean)
            .join(': ');
          return (
            <span className='flex min-w-0 flex-col'>
              {path ? (
                <Link
                  to={path}
                  className='font-medium text-primary hover:underline'
                  onClick={(event) => event.stopPropagation()}
                >
                  {number}
                </Link>
              ) : (
                <span className='font-medium'>{number}</span>
              )}
              {note ? (
                <span className='text-xs font-normal break-words whitespace-normal text-muted-foreground'>
                  {note}
                </span>
              ) : null}
            </span>
          );
        },
      },
    ];
    if (!card)
      list.push(
        {
          id: 'item',
          accessorFn: (row) => row.itemName,
          header: head('item'),
          meta: {
            label: head('item'),
            fitWidth: 150,
            minWidth: 124,
            wrap: true,
          },
          cell: ({ row }) => (
            <span className='min-w-0 break-words whitespace-normal'>
              {row.original.itemName}
            </span>
          ),
        },
        {
          id: 'warehouse',
          accessorFn: (row) => row.warehouseName,
          header: head('warehouse'),
          meta: {
            label: head('warehouse'),
            fitWidth: 110,
            minWidth: 96,
            wrap: true,
          },
          cell: ({ row }) => (
            <span className='min-w-0 break-words whitespace-normal'>
              {row.original.warehouseName}
            </span>
          ),
        },
      );
    if (data?.rows.some((row) => row.batchNo))
      list.push({
        id: 'batch',
        accessorFn: (row) => row.batchNo ?? '',
        header: head('batch'),
        meta: {
          label: head('batch'),
          fitWidth: 96,
          minWidth: 80,
          tight: true,
        },
        cell: ({ row }) => row.original.batchNo ?? '',
      });
    list.push(
      money('inQty', (row) => row.inQty, {
        digits: 6,
        hide: (row) => row.inQty === 0,
      }),
      money('outQty', (row) => row.outQty, {
        digits: 6,
        hide: (row) => row.outQty === 0,
      }),
      money('qtyAfter', (row) => row.qtyAfter, { digits: 6 }),
      {
        id: 'uom',
        accessorFn: (row) => row.uomName ?? '',
        header: head('uom'),
        meta: {
          label: head('uom'),
          fitWidth: 48,
          minWidth: 44,
          tight: true,
        },
        cell: ({ row }) => row.original.uomName ?? '',
      },
      {
        id: 'rate',
        accessorFn: (row) => row.rate,
        header: head('rate'),
        meta: {
          label: head('rate'),
          align: 'end',
          fitWidth: 88,
          minWidth: 72,
          tight: true,
        },
        cell: ({ row }) => (
          <span className='flex items-center justify-end gap-1.5 tabular-nums'>
            {figure(row.original.rate, language)}
            {row.original.provisional ? (
              <span
                className='text-xs text-(--status-warning)'
                title={t('stockReports.common.provisionalHint')}
              >
                {t('stockReports.common.provisional')}
              </span>
            ) : null}
          </span>
        ),
      },
      money('valueChange', (row) => row.valueChange, { signed: true }),
      money('valueAfter', (row) => row.valueAfter),
    );
    return costed
      ? list
      : list.filter(
          (column) =>
            !['rate', 'valueChange', 'valueAfter'].includes(column.id ?? ''),
        );
  }, [t, language, card, data?.rows, kindText, costed, pathOf]);

  const renderCard = useCallback(
    (tableRow: TableRow<Row>) => {
      const row = tableRow.original;
      const fields = [
        ...(row.inQty
          ? [
              {
                label: t('stockReports.ledger.inQty'),
                value: figure(row.inQty, language, 6),
              },
            ]
          : []),
        ...(row.outQty
          ? [
              {
                label: t('stockReports.ledger.outQty'),
                value: figure(row.outQty, language, 6),
              },
            ]
          : []),
        {
          label: t('stockReports.ledger.qtyAfter'),
          value: figure(row.qtyAfter, language, 6),
        },
        ...(costed
          ? [
              {
                label: t('stockReports.ledger.rate'),
                value: `${figure(row.rate, language)}${row.provisional ? ` (${t('stockReports.common.provisional')})` : ''}`,
              },
              {
                label: t('stockReports.ledger.valueChange'),
                value: signed(row.valueChange, language),
                danger: row.valueChange < 0,
              },
              {
                label: t('stockReports.ledger.valueAfter'),
                value: figure(row.valueAfter, language),
              },
            ]
          : []),
      ];
      return (
        <ReportCard
          slot='stock-ledger-row'
          title={row.voucherNumber ?? row.voucherNo}
          aside={dayText(row.date)}
          note={card ? undefined : `${row.itemName}, ${row.warehouseName}`}
          fields={fields}
          to={pathOf(row.voucherType, row.voucherNo)}
        />
      );
    },
    [t, language, card, costed, pathOf],
  );

  const quantity = (value: number): ReactNode => (
    <span className='tabular-nums'>{figure(value, language, 6)}</span>
  );
  const facts = data?.card;
  const top = useMemo<DataTableLine[]>(() => {
    if (!facts || page !== 1) return [];
    return [
      {
        key: 'opening',
        tone: 'plain',
        label: <span className='font-normal'>{dayText(params.from)}</span>,
        cells: {
          voucher: (
            <span className='font-semibold'>
              {t('stockReports.common.opening')}
            </span>
          ),
          qtyAfter: quantity(facts.openingQty),
          uom: unit,
          ...(costed
            ? {
                rate: facts.openingQty
                  ? figure(facts.openingValue / facts.openingQty, language)
                  : '',
                valueAfter: figure(facts.openingValue, language),
              }
            : {}),
        },
        data: { line: 'opening' },
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `quantity` is built from `language`
  }, [facts, page, t, language, params.from, unit, costed]);
  const last = data
    ? (page - 1) * size + data.rows.length >= data.total
    : false;
  const bottom = useMemo<DataTableLine[]>(() => {
    if (!facts || !last) return [];
    return [
      {
        key: 'closing',
        tone: 'grand',
        label: <span className='font-normal'>{dayText(params.to)}</span>,
        cells: {
          voucher: (
            <span className='font-semibold'>
              {t('stockReports.common.closing')}
            </span>
          ),
          qtyAfter: quantity(facts.closingQty),
          uom: unit,
          ...(costed
            ? {
                rate: facts.closingQty
                  ? figure(facts.closingValue / facts.closingQty, language)
                  : '',
                valueAfter: figure(facts.closingValue, language),
              }
            : {}),
        },
        data: { line: 'closing' },
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `quantity` is built from `language`
  }, [facts, last, t, language, params.to, unit, costed]);

  const paginationState: PaginationState = {
    pageIndex: page - 1,
    pageSize: size,
  };
  const onPaginationChange = useCallback<OnChangeFn<PaginationState>>(
    (updater) => {
      const next =
        typeof updater === 'function' ? updater(paginationState) : updater;
      if (next.pageSize !== size) set({ size: String(next.pageSize) });
      else set({ page: String(next.pageIndex + 1) });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- built from `page` and `size`
    [page, size, set],
  );

  const kinds = ['', 'entry', 'count', 'invoice'] as const;
  const periodNote = ((): string | undefined => {
    const rows = periods.data?.data ?? [];
    const kind = rows[0]?.periodKind;
    if (!kind || kind === 'month') return undefined;
    const todayText = companyToday();
    const name = (period: string): string => {
      const part = periodParts(period);
      return t(`stockUi.period.names.${part.kind}`, { n: part.n });
    };
    const waiting = rows.filter(
      (row) => row.status !== 'Closed' && row.endDate < todayText,
    );
    const going = rows.find(
      (row) => row.status !== 'Closed' && row.endDate >= todayText,
    );
    const unclosed = [...waiting.reverse(), ...(going ? [going] : [])];
    if (unclosed.length === 0) return undefined;
    const parts = [
      ...waiting.map((row) =>
        t('stockReports.ledger.periodWaiting', { period: name(row.period) }),
      ),
      ...(going
        ? [t('stockReports.ledger.periodGoing', { period: name(going.period) })]
        : []),
    ];
    const closed = rows.find((row) => row.status === 'Closed');
    return t('stockReports.ledger.periodNote', {
      unit: t(`stockUi.period.units.${kind}`),
      parts: parts.join(', '),
      from: dayText(unclosed[0]?.startDate ?? ''),
      closed: closed
        ? t('stockReports.ledger.periodClosed', {
            period: name(closed.period).replace(/^./u, (c) => c.toUpperCase()),
          })
        : '',
    });
  })();
  const facts_ = data?.card;
  const method = facts_?.item.valuationMethod;
  return (
    <ReportFrame
      title={t('stockReports.ledger.title')}
      icon={BookOpen}
      reportKey='ledger'
      params={params}
      actions={
        card && costed ? (
          <PrintButton
            report='card'
            framework={data?.company.framework}
            params={{
              item: params.item,
              warehouse: params.warehouse,
              from: params.from,
              to: params.to,
            }}
            label={t('stockReports.ledger.print')}
          />
        ) : null
      }
      onRefresh={report.retry}
      moreCount={params.kind ? 1 : 0}
      more={
        <fieldset className='flex flex-col gap-1'>
          <legend className='pb-1 text-xs font-medium text-muted-foreground'>
            {t('stockReports.ledger.kindFilter')}
          </legend>
          {kinds.map((kind) => (
            <Button
              key={kind || 'all'}
              type='button'
              size='sm'
              variant={params.kind === kind ? 'secondary' : 'ghost'}
              aria-pressed={params.kind === kind}
              className='justify-start pointer-coarse:min-h-11'
              onClick={() => set({ kind })}
            >
              {t(`stockReports.ledger.kindFilters.${kind || 'all'}`)}
            </Button>
          ))}
        </fieldset>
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
      strip={
        facts_ ? (
          <>
            <div
              className='flex flex-wrap items-center gap-x-3 gap-y-1 text-sm'
              data-slot='stock-ledger-card-facts'
            >
              {method ? (
                <span className='inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1'>
                  <span className='text-muted-foreground'>
                    {t('stockReports.ledger.method')}
                  </span>
                  <span className='font-medium'>
                    {t(
                      `stockUi.methods.${METHOD_KEY[method] ?? method}.label`,
                      {
                        defaultValue: method,
                      },
                    )}
                  </span>
                </span>
              ) : null}
              {facts_.account?.number && !noAccounting ? (
                <span className='text-muted-foreground'>
                  {t('stockReports.ledger.valuation', {
                    account:
                      `${facts_.account.number} ${facts_.account.name ?? ''}`.trim(),
                  })}
                </span>
              ) : null}
            </div>
            <div
              className='grid grid-cols-1 divide-y rounded-lg border bg-card sm:grid-cols-2 sm:divide-x sm:divide-y-0'
              data-slot='stock-ledger-flow'
            >
              <FlowBox
                label={t('stockReports.ledger.inPeriod')}
                qty={`+${figure(facts_.inQty, language, 6)}`}
                unit={facts_.item.uomName}
                value={costed ? figure(facts_.inValue, language) : undefined}
              />
              <FlowBox
                label={t('stockReports.ledger.outPeriod')}
                qty={`−${figure(facts_.outQty, language, 6)}`}
                unit={facts_.item.uomName}
                value={costed ? figure(facts_.outValue, language) : undefined}
              />
            </div>
          </>
        ) : null
      }
    >
      <ReportState
        loading={report.loading && !data}
        error={report.error}
        retry={report.retry}
      >
        {data && data.provisional.count > 0 && periodNote ? (
          <Alert data-slot='stock-ledger-provisional'>
            <Info />
            <AlertDescription className='flex flex-wrap items-center justify-between gap-3'>
              <span>{periodNote}</span>
              <Button
                type='button'
                size='sm'
                variant='outline'
                nativeButton={false}
                render={<Link to='/stock/periods' />}
              >
                {t('stockReports.ledger.provisionalAction')}
              </Button>
            </AlertDescription>
          </Alert>
        ) : data && data.provisional.count > 0 ? (
          <Alert data-slot='stock-ledger-provisional'>
            <TriangleAlert />
            <AlertTitle>
              {t('stockReports.ledger.provisionalTitle', {
                count: data.provisional.count,
              })}
            </AlertTitle>
            <AlertDescription className='flex flex-wrap items-center gap-3'>
              {t('stockReports.ledger.provisionalText')}
              <Button
                type='button'
                size='sm'
                variant='outline'
                nativeButton={false}
                render={<Link to='/stock/periods' />}
              >
                {t('stockReports.ledger.provisionalAction')}
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}
        {data && data.rows.length === 0 && !data.card ? (
          <p className='text-sm text-muted-foreground'>
            {t('stockReports.common.empty')}
          </p>
        ) : data ? (
          <DataTable
            tableId={`stock.reports.ledger.${card ? 'card' : 'all'}`}
            columns={columns}
            data={data.rows}
            manualPagination
            numberedPages
            rowCount={data.total}
            paginationState={paginationState}
            onPaginationChange={onPaginationChange}
            pageSizeOptions={SIZES}
            pageBounds={{
              hasPrevious: page > 1,
              hasNext: !last,
              countCapped: data.capped,
            }}
            showSelectedCount={false}
            getRowId={(row, index) => `${row.id}-${index}`}
            getColumnLabel={(column) =>
              column.columnDef.meta?.label ?? column.id
            }
            topLines={top}
            bottomLines={bottom}
            renderCard={renderCard}
            cardsBelow='xl'
            actionsColumnId={null}
            rowClickable={(row) =>
              pathOf(row.original.voucherType, row.original.voucherNo) !==
              undefined
            }
            onRowClick={(row) => {
              const path = pathOf(
                row.original.voucherType,
                row.original.voucherNo,
              );
              if (path) void navigate(path);
            }}
          />
        ) : null}
      </ReportState>
    </ReportFrame>
  );
}

function FlowBox({
  label,
  qty,
  unit,
  value,
}: {
  readonly label: string;
  readonly qty: string;
  readonly unit: string | null;
  readonly value?: string;
}): ReactElement {
  return (
    <div className='flex flex-col gap-0.5 px-4 py-3'>
      <span className='text-xs text-muted-foreground'>{label}</span>
      <span className='flex flex-wrap items-baseline gap-x-2 tabular-nums'>
        <span className='text-base font-semibold'>
          {qty}
          {unit ? ` ${unit}` : ''}
        </span>
        <span className='text-sm text-muted-foreground'>{value}</span>
      </span>
    </div>
  );
}

export default StockLedgerPage;
