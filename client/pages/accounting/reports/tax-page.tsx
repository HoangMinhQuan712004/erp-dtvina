import { companyDate } from '#lib/company-day';
import {
  dimensionFilterCount,
  useDimensionFilters,
} from './dimension-filters.js';
import { useTranslation } from '@nocobase/i18n/client';
import { Landmark, ReceiptTextIcon, UsersIcon } from 'lucide-react';
import type {
  ColumnDef,
  OnChangeFn,
  PaginationState,
  Row,
} from '@tanstack/react-table';
import { useCallback, useMemo, type ReactElement, type ReactNode } from 'react';
import { Link, Outlet } from 'react-router';
import { cn } from 'cn';

import {
  ChipList,
  ChipPicker,
  Segmented,
  SwitchFilter,
} from '#components/accounting-report/filters';
import {
  useReportFormat,
  type ReportFormat,
} from '#components/accounting-report/format';
import {
  ReportPage,
  ReportState,
} from '#components/accounting-report/report-frame';
import {
  FilterChip,
  type ReportFilter,
} from '#components/accounting-report/filter-bar';
import { ReportToolbar } from '#components/accounting-report/report-toolbar';
import { useReportExport } from '#components/accounting-report/report-hooks';
import { DataTable, type DataTableLine } from '#components/data-table';
import { DateRangeField, type DateRangePresetGroup } from '#components/date-range-panel';
import { usePageSearchParams } from '#hooks/use-page-search';

import { PARTY_SOURCE } from './model.js';
import {
  monthPeriod,
  quarterPeriod,
  readTaxFilters,
  sectionsOf,
  taxExportFilters,
  taxQuery,
  type StatementKind,
  type TaxFilters,
  type TaxSection,
  type TaxStatementPage,
  type TaxStatementRow,
} from './tax-model.js';
import { usePagedReport } from './use-report.js';
import {
  backToFirstPage,
  readPaging,
  REPORT_PAGE_SIZES,
  useReportPaging,
} from './use-report-paging.js';
import { useVoucherOpener, type VoucherOpener } from './voucher.js';

type TaxPatch = Partial<TaxFilters>;

function useTaxScreen() {
  const [params, setParams] = usePageSearchParams();
  const search = params.toString();
  const filters = useMemo(
    () => readTaxFilters(new URLSearchParams(search)),
    [search],
  );
  const query = useMemo(() => taxQuery(filters), [filters]);
  const { page, pageSize } = useMemo(
    () => readPaging(new URLSearchParams(search)),
    [search],
  );
  const readQuery = useMemo(
    () => ({ ...query, limit: String(pageSize) }),
    [query, pageSize],
  );
  const read = usePagedReport<TaxStatementPage>(
    'accounting/reports/taxStatement',
    readQuery,
    page,
  );
  const update = useCallback(
    (patch: TaxPatch) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        backToFirstPage(next);
        for (const [name, value] of Object.entries(patch)) {
          if (name === 'kind') {
            if (value === 'purchase') next.set('kind', 'purchase');
            else next.delete('kind');
            // The party of one kind is not a party of the other.
            next.delete('parties');
          } else if (name === 'from' || name === 'to') {
            if (typeof value === 'string' && value) next.set(name, value);
            else next.delete(name);
          } else if (name === 'showCancelled' || name === 'deductibleOnly') {
            if (value) next.set(name, '1');
            else next.delete(name);
          } else {
            const items = value as readonly string[];
            if (items.length) next.set(name, items.join(','));
            else next.delete(name);
          }
        }
        return next;
      }),
    [setParams],
  );
  const clear = useCallback(
    () =>
      setParams((current) => {
        const next = new URLSearchParams();
        if (current.get('kind') === 'purchase') next.set('kind', 'purchase');
        const size = current.get('pageSize');
        if (size) next.set('pageSize', size);
        return next;
      }),
    [setParams],
  );
  const first = read.pages[0];
  const rows = useMemo(
    () => read.pages.flatMap((page) => page.rows),
    [read.pages],
  );
  const sections = useMemo(
    () => (first ? sectionsOf(first.groups, rows) : []),
    [first, rows],
  );
  return {
    filters,
    query,
    read,
    first,
    rows,
    sections,
    update,
    clear,
    exporting: taxExportFilters(query),
    page,
    pageSize,
  };
}

/** The ready-made periods of the range field: the months and the quarters up to now, the newest first. */
function usePeriods(): readonly DateRangePresetGroup[] {
  const { t } = useTranslation();
  return useMemo(() => {
    const now = companyDate();
    const months = Array.from({ length: 12 }, (_, offset) => {
      const period = monthPeriod(now, -offset);
      const label =
        offset === 0
          ? t('accountingReports.tax.thisMonth', { month: period.month, year: period.year })
          : offset === 1
            ? t('accountingReports.tax.lastMonth', { month: period.month, year: period.year })
            : t('accountingReports.tax.month', { month: period.month, year: period.year });
      return { name: `month${offset}`, label, from: period.from, to: period.to };
    });
    const quarters = Array.from({ length: 8 }, (_, offset) => {
      const period = quarterPeriod(now, -offset);
      const label =
        offset === 0
          ? t('accountingReports.tax.thisQuarter', { quarter: period.quarter, year: period.year })
          : offset === 1
            ? t('accountingReports.tax.lastQuarter', { quarter: period.quarter, year: period.year })
            : t('accountingReports.tax.quarter', { quarter: period.quarter, year: period.year });
      return { name: `quarter${offset}`, label, from: period.from, to: period.to };
    });
    return [
      { key: 'months', label: t('accountingReports.tax.byMonth'), items: months },
      { key: 'quarters', label: t('accountingReports.tax.byQuarter'), items: quarters },
    ];
  }, [t]);
}

function FilterBar({
  filters,
  onChange,
  onClear,
}: {
  readonly filters: TaxFilters;
  readonly onChange: (patch: TaxPatch) => void;
  readonly onClear: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const periods = usePeriods();
  const sales = filters.kind === 'sales';
  const dimensionFilters = useDimensionFilters(filters, onChange);
  const secondary: ReportFilter[] = [
    {
      key: 'parties',
      label: t('accountingReports.filters.parties'),
      control: (
        <ChipPicker
          label={t('accountingReports.filters.parties')}
          noun={t(sales ? 'accountingReports.filters.customerNoun' : 'accountingReports.filters.supplierNoun')}
          source={PARTY_SOURCE[sales ? 'customer' : 'supplier']}
          ids={filters.parties}
          onChange={(parties) => onChange({ parties })}
          icon={UsersIcon}
          fill
          addText={t(sales ? 'accountingReports.filters.addCustomer' : 'accountingReports.filters.addSupplier')}
        />
      ),
      on: filters.parties.length > 0,
      chips: (
        <ChipList
          label={t('accountingReports.filters.parties')}
          named
          source={PARTY_SOURCE[sales ? 'customer' : 'supplier']}
          ids={filters.parties}
          onChange={(parties) => onChange({ parties })}
          className='contents'
        />
      ),
    },
    {
      key: 'costCenters',
      label: t('accountingReports.filters.costCenters'),
      control: (
        <ChipPicker
          label={t('accountingReports.filters.costCenters')}
          noun={t('accountingReports.filters.costCenterNoun')}
          source='accounting/options/costCenter'
          ids={filters.costCenters}
          onChange={(ids) => onChange({ costCenters: ids })}
          icon={Landmark}
          fill
          addText={t('accountingReports.filters.addCostCenter')}
        />
      ),
      on: filters.costCenters.length > 0,
      chips: (
        <ChipList
          label={t('accountingReports.filters.costCenters')}
          named
          source='accounting/options/costCenter'
          ids={filters.costCenters}
          onChange={(ids) => onChange({ costCenters: ids })}
          className='contents'
        />
      ),
    },
    // Opened from the 01/GTGT: only the groups of an indicator. No control, a chip that takes the narrowing off.
    // [25] of the 01/GTGT: only the tax that may be deducted. Also a chip that takes the narrowing off.
    ...(filters.deductibleOnly
      ? [
          {
            key: 'deductibleOnly',
            label: t('vatReturn.deductibleFilter'),
            control: <></>,
            on: true,
            chips: (
              <FilterChip
                label={t('vatReturn.deductibleFilter')}
                text={t('vatReturn.deductibleFilterOn')}
                onRemove={() => onChange({ deductibleOnly: false })}
              />
            ),
          } satisfies ReportFilter,
        ]
      : []),
    ...(filters.groups.length
      ? [
          {
            key: 'groups',
            label: t('vatReturn.groupsFilter'),
            control: <></>,
            on: true,
            chips: (
              <FilterChip
                label={t('vatReturn.groupsFilter')}
                text={filters.groups
                  .map((group) => t(`accountingReports.tax.groups.${group}`))
                  .join(', ')}
                onRemove={() => onChange({ groups: [] })}
              />
            ),
          } satisfies ReportFilter,
        ]
      : []),
    {
      key: 'showCancelled',
      kind: 'switch',
      toggle: {
        label: t('accountingReports.filters.chipCancelled'),
        set: (showCancelled) => onChange({ showCancelled }),
      },
      label: t('accountingReports.filters.showCancelledTitle'),
      hint: t('accountingReports.tax.showCancelled'),
      control: (
        <SwitchFilter
          label={t('accountingReports.filters.showCancelledTitle')}
          checked={filters.showCancelled}
          onChange={(showCancelled) => onChange({ showCancelled })}
        />
      ),
      on: filters.showCancelled,
      chips: (
        <FilterChip
          label=''
          text={t('accountingReports.filters.showCancelledTitle')}
          onRemove={() => onChange({ showCancelled: false })}
        />
      ),
    },
  ];
  const costAt = secondary.findIndex((item) => item.key === 'costCenters');
  secondary.splice(costAt + 1, 0, ...dimensionFilters);
  const monthStart = monthPeriod(companyDate(), 0);
  const filtered =
    dimensionFilterCount(filters) > 0 ||
    filters.parties.length > 0 ||
    filters.groups.length > 0 ||
    filters.costCenters.length > 0 ||
    filters.showCancelled ||
    filters.from !== monthStart.from ||
    filters.to !== monthStart.to;
  return (
    <ReportToolbar
      viewsId={`accounting.reports.taxStatement.${filters.kind}.views`}
      main={
        <DateRangeField
          className='w-full sm:w-72 max-sm:[&_button>svg:first-child]:hidden'
          label={t('accountingReports.tax.period')}
          from={filters.from}
          to={filters.to}
          presets={periods}
          onChange={(from, to) => {
            if (from && to) onChange({ from, to });
          }}
        />
      }
      filters={secondary}
      filtered={filtered}
      onClear={onClear}
    />
  );
}

function InvoiceCell({
  row,
  opener,
  stretched,
}: {
  readonly row: TaxStatementRow;
  readonly opener: VoucherOpener;
  readonly stretched?: boolean;
}): ReactElement {
  const ref = { voucherType: row.invoiceType, voucherNo: row.invoiceId };
  const label = row.invoiceNumber ?? row.invoiceId;
  const href = opener.hrefOf(ref);
  const stretch = stretched && 'after:absolute after:inset-0 after:content-[""]';
  if (href)
    return (
      <Link
        to={href}
        data-slot='voucher-link'
        // The row's own click opens the same drawer; the link must not open it twice.
        onClick={(event) => event.stopPropagation()}
        className={cn(
          'font-medium whitespace-nowrap underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          stretch,
        )}
      >
        {label}
      </Link>
    );
  if (opener.access(ref) === 'denied')
    return (
      <button
        type='button'
        className={cn('font-medium whitespace-nowrap underline-offset-4 hover:underline', stretch)}
        onClick={(event) => {
          event.stopPropagation();
          opener.open(ref);
        }}
      >
        {label}
      </button>
    );
  return <span className='font-medium'>{label}</span>;
}

/** The date an invoice counts on: a purchase invoice goes by the supplier's own date when it has one. */
const dateOf = (row: TaxStatementRow, kind: StatementKind): string =>
  kind === 'purchase' && row.billDate ? row.billDate : row.invoiceDate;

function useGroupName(): (section: TaxSection) => string {
  const { t } = useTranslation();
  return (section) => t(`accountingReports.tax.groups.${section.group}`);
}

function TaxResult({
  kind,
  sections,
  more,
  total,
  paging,
}: {
  readonly kind: StatementKind;
  readonly sections: readonly TaxSection[];
  /** Pages are still to come: the grand total line stands on the last page only. */
  readonly more: boolean;
  readonly total: TaxStatementPage['total'];
  readonly paging: {
    readonly page: number;
    readonly pageSize: number;
    readonly count: number;
    readonly onChange: (next: { page?: number; pageSize?: number }) => void;
  };
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const opener = useVoucherOpener();
  const name = useGroupName();
  const party = t(kind === 'sales' ? 'accountingReports.tax.cols.buyer' : 'accountingReports.tax.cols.seller');
  const rows = useMemo(() => sections.flatMap((section) => section.rows), [sections]);
  const byGroup = useMemo(
    () => new Map(sections.map((section) => [section.group, section])),
    [sections],
  );
  const refOf = (row: TaxStatementRow) => ({ voucherType: row.invoiceType, voucherNo: row.invoiceId });

  const columns = useMemo<ColumnDef<TaxStatementRow>[]>(() => {
    const head = (key: string) => t(`accountingReports.tax.cols.${key}`);
    return [
      {
        id: 'seq',
        accessorFn: (row) => row.seq,
        header: head('seq'),
        meta: { label: head('seq'), align: 'end', fitWidth: 70, minWidth: 56, plain: true },
        cell: ({ row }) => <span className='tabular-nums'>{row.original.seq}</span>,
      },
      {
        id: 'invoice',
        accessorFn: (row) => row.invoiceNumber ?? row.invoiceId,
        header: head('invoice'),
        meta: { label: head('invoice'), fitWidth: 150, plain: true },
        cell: ({ row }) => (
          <span className='flex flex-col'>
            <InvoiceCell row={row.original} opener={opener} />
            {row.original.billNo ? (
              <span className='text-xs text-muted-foreground'>
                {t('accountingReports.columns.billNo', { number: row.original.billNo })}
              </span>
            ) : null}
          </span>
        ),
      },
      {
        id: 'date',
        accessorFn: (row) => dateOf(row, kind),
        header: head('date'),
        meta: { label: head('date'), autoHide: 2, fitWidth: 104, plain: true },
        cell: ({ row }) => (
          <span className='tabular-nums'>{format.date(dateOf(row.original, kind))}</span>
        ),
      },
      {
        id: 'party',
        accessorFn: (row) => row.partyName ?? '',
        header: party,
        meta: { label: party, wrap: true, fitWidth: 200, minWidth: 140, plain: true },
        cell: ({ row }) => <span className='min-w-0 break-words whitespace-normal'>{row.original.partyName ?? ''}</span>,
      },
      {
        id: 'taxId',
        accessorFn: (row) => row.taxId ?? '',
        header: head('taxId'),
        meta: { label: head('taxId'), autoHide: 3, fitWidth: 130, plain: true },
        cell: ({ row }) => <span className='tabular-nums'>{row.original.taxId ?? ''}</span>,
      },
      {
        id: 'taxable',
        accessorFn: (row) => row.taxable,
        header: head('taxable'),
        meta: { label: head('taxable'), align: 'end', fitWidth: 150, minWidth: 110 },
        cell: ({ row }) => (
          <span className={cn(row.original.cancelled && 'text-muted-foreground line-through')}>
            {format.money(row.original.taxable)}
          </span>
        ),
      },
      {
        id: 'tax',
        accessorFn: (row) => row.tax,
        header: head('tax'),
        meta: { label: head('tax'), align: 'end', fitWidth: 130, minWidth: 100 },
        cell: ({ row }) => (
          <span className={cn(row.original.cancelled && 'text-muted-foreground line-through')}>
            {format.money(row.original.tax)}
          </span>
        ),
      },
      {
        id: 'note',
        accessorFn: (row) =>
          `${row.cancelled ? t('accountingReports.filters.chipCancelled') : ''} ${row.isReturn ? t('accountingReports.tax.return') : ''} ${row.note ?? ''}`.trim(),
        header: head('note'),
        meta: { label: head('note'), wrap: true, autoHide: 1, fitWidth: 180, minWidth: 120, plain: true },
        cell: ({ row }) => (
          <span className='min-w-0 break-words whitespace-normal'>
            {row.original.cancelled ? (
              <span data-slot='tax-cancelled' className='mr-1 rounded-sm bg-muted px-1.5 text-xs font-medium text-muted-foreground'>
                {t('accountingReports.filters.chipCancelled')}
              </span>
            ) : null}
            {row.original.isReturn ? (
              <span className='font-medium'>{t('accountingReports.tax.return')}</span>
            ) : null}
            {row.original.isReturn && row.original.note ? ' ' : null}
            {row.original.note ?? ''}
          </span>
        ),
      },
    ];
  }, [t, format, opener, kind, party]);

  const groups = useMemo(
    () => ({
      by: (row: TaxStatementRow) => row.group,
      head: (key: string): DataTableLine[] => {
        const section = byGroup.get(key as TaxStatementRow['group']);
        if (!section) return [];
        const label = name(section);
        const count = t('accountingReports.tax.groupInvoices', { count: section.summary.invoices });
        return [
          {
            key: `group:${key}`,
            tone: 'group',
            label: (
              <span>
                {label}
                <span className='ml-2 text-xs font-normal text-muted-foreground'>{count}</span>
              </span>
            ),
            card: (
              <div className='flex items-baseline justify-between gap-3'>
                <span className='min-w-0 break-words'>{label}</span>
                <span className='text-xs font-normal text-muted-foreground'>{count}</span>
              </div>
            ),
            data: { line: 'group', group: key },
          },
        ];
      },
      foot: (key: string): DataTableLine[] => {
        const section = byGroup.get(key as TaxStatementRow['group']);
        if (!section?.whole) return [];
        const label = t('accountingReports.tax.groupTotal', { group: name(section) });
        return [
          {
            key: `subtotal:${key}`,
            tone: 'total',
            label,
            cells: {
              taxable: format.money(section.summary.taxable),
              tax: format.money(section.summary.tax),
            },
            data: { line: 'subtotal', group: key },
          },
        ];
      },
    }),
    [byGroup, name, t, format],
  );

  const bottom = useMemo<DataTableLine[]>(
    () =>
      more
        ? []
        : [
            {
              key: 'total',
              tone: 'grand',
              label: t('accountingReports.tax.total'),
              cells: { taxable: format.money(total.taxable), tax: format.money(total.tax) },
              data: { line: 'total' },
            },
          ],
    [more, total, t, format],
  );

  const renderCard = useCallback(
    (tableRow: Row<TaxStatementRow>): ReactNode => {
      const row = tableRow.original;
      return (
        <div
          data-slot='tax-row'
          className='relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 rounded-lg border bg-card p-3 text-sm hover:bg-muted/40'
        >
          <span className='flex min-w-0 flex-col gap-0.5'>
            <span className='flex flex-wrap items-baseline gap-x-2'>
              <InvoiceCell row={row} opener={opener} stretched />
              <span className='text-xs tabular-nums text-muted-foreground'>{format.date(dateOf(row, kind))}</span>
            </span>
            <span className='break-words'>{row.partyName ?? ''}</span>
            {row.taxId ? (
              <span className='text-xs tabular-nums text-muted-foreground'>
                {t('accountingReports.tax.cols.taxId')} {row.taxId}
              </span>
            ) : null}
            {row.billNo ? (
              <span className='text-xs text-muted-foreground'>
                {t('accountingReports.columns.billNo', { number: row.billNo })}
              </span>
            ) : null}
            {row.cancelled ? (
              <span data-slot='tax-cancelled' className='w-fit rounded-sm bg-muted px-1.5 text-xs font-medium text-muted-foreground'>
                {t('accountingReports.filters.chipCancelled')}
              </span>
            ) : null}
            {row.isReturn || row.note ? (
              <span className='text-xs text-muted-foreground'>
                {row.isReturn ? <strong className='font-medium'>{t('accountingReports.tax.return')} </strong> : null}
                {row.note}
              </span>
            ) : null}
          </span>
          <span className='flex min-w-28 flex-col items-end gap-0.5 tabular-nums'>
            <span className={cn('font-medium', row.cancelled && 'text-muted-foreground line-through')}>
              {format.money(row.taxable)}
            </span>
            <span className='text-xs text-muted-foreground'>
              {t('accountingReports.tax.cols.tax')} {format.money(row.tax)}
            </span>
          </span>
        </div>
      );
    },
    [opener, format, t, kind],
  );

  const paginationState: PaginationState = {
    pageIndex: paging.page - 1,
    pageSize: paging.pageSize,
  };
  const onPaginationChange: OnChangeFn<PaginationState> = (updater) => {
    const next = typeof updater === 'function' ? updater(paginationState) : updater;
    if (next.pageSize !== paging.pageSize) paging.onChange({ pageSize: next.pageSize });
    else paging.onChange({ page: next.pageIndex + 1 });
  };

  return (
    <DataTable
      tableId={`accounting.reports.taxStatement${kind === 'sales' ? 'Sales' : 'Purchase'}`}
      columns={columns}
      data={rows}
      manualPagination
      numberedPages
      rowCount={paging.count}
      paginationState={paginationState}
      onPaginationChange={onPaginationChange}
      pageSizeOptions={REPORT_PAGE_SIZES}
      showSelectedCount={false}
      getRowId={(row) => `${row.group}:${row.invoiceId}`}
      getColumnLabel={(column) =>
        (column.columnDef.meta?.label) ?? column.id
      }
      groups={groups}
      bottomLines={bottom}
      renderCard={renderCard}
      actionsColumnId={null}
      rowClickable={(row) => opener.access(refOf(row.original)) !== 'none'}
      onRowClick={(row) => opener.open(refOf(row.original))}
    />
  );
}

/** The figures of the whole period above the lines, from the server's totals, so they are right before the last page is in. */
function Summary({
  total,
  format,
}: {
  readonly total: TaxStatementPage['total'];
  readonly format: ReportFormat;
}): ReactElement {
  const { t } = useTranslation();
  const figures = [
    { key: 'invoices', label: t('accountingReports.tax.summary.invoices'), text: String(total.invoices) },
    { key: 'taxable', label: t('accountingReports.tax.summary.taxable'), text: format.money(total.taxable) },
    { key: 'tax', label: t('accountingReports.tax.summary.tax'), text: format.money(total.tax) },
    {
      key: 'gross',
      label: t('accountingReports.tax.summary.gross'),
      text: format.money(Math.round((total.taxable + total.tax) * 100) / 100),
    },
  ];
  return (
    <dl
      data-slot='tax-summary'
      className='grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg border bg-card px-3 py-2 sm:grid-cols-4 sm:gap-x-6'
    >
      {figures.map((figure) => (
        <div key={figure.key} data-figure={figure.key} className='flex min-w-0 flex-col'>
          <dt className='truncate text-xs text-muted-foreground'>{figure.label}</dt>
          <dd className='truncate text-sm font-semibold tabular-nums sm:text-base' title={figure.text}>
            {figure.text}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function TaxStatementScreen(): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const screen = useTaxScreen();
  const { filters, first, read } = screen;
  const title = t('accountingReports.taxStatement.title');
  const exporter = useReportExport('taxStatement', screen.exporting, title,
  { refresh: read.retry },
  );
  const paging = useReportPaging();
  const empty = read.status === 'ready' && (first?.count ?? 0) === 0;
  const range = `${format.date(filters.from)} – ${format.date(filters.to)}`;
  const more = screen.page < (first?.pageCount ?? 1);
  return (
    <ReportPage
      title={title}
      description={t('accountingReports.taxStatement.description')}
      icon={ReceiptTextIcon}
      readings={['vat', 'taxable', 'groups', 'return'].map((term) => ({
        term: t(`accountingReports.tax.reading.${term}`),
        meaning: t(`accountingReports.tax.reading.${term}Meaning`),
      }))}
      exporting={exporter.button}
      filterBar={
        <div className='flex min-w-0 flex-col gap-3'>
          <Segmented
            label={t('accountingReports.tax.kind')}
            value={filters.kind}
            options={[
              { value: 'sales', label: t('accountingReports.tax.sales') },
              { value: 'purchase', label: t('accountingReports.tax.purchase') },
            ]}
            onChange={(kind) => screen.update({ kind: kind as StatementKind })}
          />
          <FilterBar filters={filters} onChange={screen.update} onClear={screen.clear} />
        </div>
      }
    >
      <div data-slot='tax-body' className='flex min-w-0 flex-col gap-4'>
        <ReportState
          report={read}
          showing={read.pages.length > 0}
          empty={empty}
          emptyTitle={t('accountingReports.tax.emptyTitle')}
          summary={t(
            filters.kind === 'sales'
              ? 'accountingReports.tax.emptyTextSales'
              : 'accountingReports.tax.emptyTextPurchase',
            { range },
          )}
          onClearFilters={screen.clear}
          onExport={exporter.start}
        >
          {first ? (
            <>
              <Summary total={first.total} format={format} />
              <div data-slot='tax-result' className='flex flex-col gap-3'>
                <TaxResult
                  kind={filters.kind}
                  sections={screen.sections}
                  more={more}
                  total={first.total}
                  paging={{
                    page: screen.page,
                    pageSize: screen.pageSize,
                    count: first.count,
                    onChange: paging.setPaging,
                  }}
                />
              </div>
            </>
          ) : null}
        </ReportState>
      </div>
      {exporter.dialog}
      <Outlet />
    </ReportPage>
  );
}

export function TaxStatementReportPage(): ReactElement {
  return <TaxStatementScreen />;
}
