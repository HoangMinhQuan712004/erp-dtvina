import { useTranslation } from '@nocobase/i18n/client';
import { Landmark, ReceiptTextIcon, UsersIcon } from 'lucide-react';
import { useCallback, useMemo, type ReactElement } from 'react';
import { Link, Outlet } from 'react-router';
import { cn } from 'cn';

import {
  ChipList,
  ChipPicker,
  Segmented,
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
  useElementWidth,
  useReportExport,
} from '#components/accounting-report/report-hooks';
import { DateRangeField, type DateRangePresetGroup } from '#components/date-range-panel';
import { FoldingFilterBar } from '#components/list-detail/filter-bar';
import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { usePageSearchParams } from '#hooks/use-page-search';

import { PARTY_SOURCE } from './model.js';
import {
  monthPeriod,
  nextTaxPage,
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
import { useKeysetReport } from './use-report.js';
import { useVoucherOpener, type VoucherOpener } from './voucher.js';

/** The width from which the eight columns sit side by side; narrower, each invoice is a card. */
const TABLE_MIN_WIDTH = 820;

type TaxPatch = Partial<TaxFilters>;

function useTaxScreen() {
  const [params, setParams] = usePageSearchParams();
  const search = params.toString();
  const filters = useMemo(
    () => readTaxFilters(new URLSearchParams(search)),
    [search],
  );
  const query = useMemo(() => taxQuery(filters), [filters]);
  const read = useKeysetReport<TaxStatementPage>(
    'accounting/reports/taxStatement',
    query,
    nextTaxPage,
  );
  const update = useCallback(
    (patch: TaxPatch) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        for (const [name, value] of Object.entries(patch)) {
          if (name === 'kind') {
            if (value === 'purchase') next.set('kind', 'purchase');
            else next.delete('kind');
            // The party of one kind is not a party of the other.
            next.delete('parties');
          } else if (name === 'from' || name === 'to') {
            if (typeof value === 'string' && value) next.set(name, value);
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
  };
}

/** The ready-made periods of the range field: the months and the quarters up to now, the newest first. */
function usePeriods(): readonly DateRangePresetGroup[] {
  const { t } = useTranslation();
  return useMemo(() => {
    const now = new Date();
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
  const costCenters = (
    <ChipPicker
      label={t('accountingReports.filters.costCenters')}
      noun={t('accountingReports.filters.costCenterNoun')}
      source='accounting/options/costCenter'
      ids={filters.costCenters}
      onChange={(ids) => onChange({ costCenters: ids })}
      icon={Landmark}
      addText={t('accountingReports.filters.addCostCenter')}
    />
  );
  const monthStart = monthPeriod(new Date(), 0);
  const filtered =
    filters.parties.length > 0 ||
    filters.costCenters.length > 0 ||
    filters.from !== monthStart.from ||
    filters.to !== monthStart.to;
  return (
    <FoldingFilterBar
      unfoldAt='md'
      range={
        <span className='flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:flex-1'>
          <DateRangeField
            className='w-full sm:w-72'
            label={t('accountingReports.tax.period')}
            from={filters.from}
            to={filters.to}
            presets={periods}
            onChange={(from, to) => {
              if (from && to) onChange({ from, to });
            }}
          />
          <ChipPicker
            label={t('accountingReports.filters.parties')}
            noun={t(sales ? 'accountingReports.filters.customerNoun' : 'accountingReports.filters.supplierNoun')}
            source={PARTY_SOURCE[sales ? 'customer' : 'supplier']}
            ids={filters.parties}
            onChange={(parties) => onChange({ parties })}
            icon={UsersIcon}
            addText={t(sales ? 'accountingReports.filters.addCustomer' : 'accountingReports.filters.addSupplier')}
          />
          {filters.costCenters.length ? (
            <span
              data-slot='report-folded-chips'
              className='flex w-full flex-wrap gap-1.5 @min-[50rem]/log:hidden'
            >
              <ChipList
                label={t('accountingReports.filters.costCenters')}
                source='accounting/options/costCenter'
                ids={filters.costCenters}
                onChange={(ids) => onChange({ costCenters: ids })}
              />
            </span>
          ) : null}
        </span>
      }
      filters={[
        {
          key: 'costCenters',
          label: t('accountingReports.filters.costCenters'),
          inline: costCenters,
          panel: costCenters,
        },
      ]}
      active={filters.costCenters.length > 0 ? 1 : 0}
      filtered={filtered}
      onClearFolded={() => onChange({ costCenters: [] })}
      onClear={onClear}
    />
  );
}

const NUMBER = 'text-right tabular-nums';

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
        onClick={() => opener.open(ref)}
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

function TaxTable({
  kind,
  sections,
  more,
  total,
}: {
  readonly kind: StatementKind;
  readonly sections: readonly TaxSection[];
  readonly more: boolean;
  readonly total: TaxStatementPage['total'];
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const opener = useVoucherOpener();
  const name = useGroupName();
  const party = t(kind === 'sales' ? 'accountingReports.tax.cols.buyer' : 'accountingReports.tax.cols.seller');
  const head = 'sticky top-0 z-[2]';
  return (
    <div data-slot='tax-table' className='[&_[data-slot=table-container]]:overflow-x-clip'>
      <Table className='table-auto'>
        <TableHeader>
          <TableRow>
            <TableHead className={`${head} w-12 text-right`}>{t('accountingReports.tax.cols.seq')}</TableHead>
            <TableHead className={head}>{t('accountingReports.tax.cols.invoice')}</TableHead>
            <TableHead className={head}>{t('accountingReports.tax.cols.date')}</TableHead>
            <TableHead className={head}>{party}</TableHead>
            <TableHead className={head}>{t('accountingReports.tax.cols.taxId')}</TableHead>
            <TableHead className={`${head} text-right`}>{t('accountingReports.tax.cols.taxable')}</TableHead>
            <TableHead className={`${head} text-right`}>{t('accountingReports.tax.cols.tax')}</TableHead>
            <TableHead className={head}>{t('accountingReports.tax.cols.note')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sections.flatMap((section) => [
            <TableRow key={`g:${section.group}`} data-slot='tax-group' data-group={section.group} className='bg-muted/50'>
              <TableCell colSpan={8} className='font-medium whitespace-normal'>
                {name(section)}
                <span className='ml-2 text-xs font-normal text-muted-foreground'>
                  {t('accountingReports.tax.groupInvoices', { count: section.summary.invoices })}
                </span>
              </TableCell>
            </TableRow>,
            ...section.rows.map((row) => {
              const linked = opener.access({ voucherType: row.invoiceType, voucherNo: row.invoiceId }) !== 'none';
              return (
                <TableRow
                  key={`${section.group}:${row.invoiceId}`}
                  data-slot='tax-row'
                  className={cn(linked && 'cursor-pointer')}
                  onClick={(event) => {
                    if (!linked || (event.target as HTMLElement).closest('a,button')) return;
                    opener.open({ voucherType: row.invoiceType, voucherNo: row.invoiceId });
                  }}
                >
                  <TableCell className={NUMBER}>{row.seq}</TableCell>
                  <TableCell className='whitespace-normal'>
                    <span className='flex flex-col'>
                      <InvoiceCell row={row} opener={opener} />
                      {row.billNo ? (
                        <span className='text-xs text-muted-foreground'>
                          {t('accountingReports.columns.billNo', { number: row.billNo })}
                        </span>
                      ) : null}
                    </span>
                  </TableCell>
                  <TableCell className='tabular-nums'>{format.date(dateOf(row, kind))}</TableCell>
                  <TableCell className='min-w-36 whitespace-normal'>{row.partyName ?? ''}</TableCell>
                  <TableCell className='tabular-nums'>{row.taxId ?? ''}</TableCell>
                  <TableCell className={NUMBER}>{format.money(row.taxable)}</TableCell>
                  <TableCell className={NUMBER}>{format.money(row.tax)}</TableCell>
                  <TableCell className='min-w-28 whitespace-normal'>
                    {row.isReturn ? <span className='font-medium'>{t('accountingReports.tax.return')}</span> : null}
                    {row.isReturn && row.note ? ' ' : null}
                    {row.note ?? ''}
                  </TableCell>
                </TableRow>
              );
            }),
            section.whole ? (
              <TableRow key={`s:${section.group}`} data-slot='tax-subtotal' data-group={section.group} className='border-t'>
                <TableCell colSpan={5} className='font-medium'>
                  {t('accountingReports.tax.groupTotal', { group: name(section) })}
                </TableCell>
                <TableCell className={`${NUMBER} font-medium`}>{format.money(section.summary.taxable)}</TableCell>
                <TableCell className={`${NUMBER} font-medium`}>{format.money(section.summary.tax)}</TableCell>
                <TableCell />
              </TableRow>
            ) : null,
          ])}
        </TableBody>
        {!more ? (
          <TableFooter>
            <TableRow data-slot='tax-total'>
              <TableCell colSpan={5} className='font-semibold'>
                {t('accountingReports.tax.total')}
              </TableCell>
              <TableCell className={`${NUMBER} font-semibold`}>{format.money(total.taxable)}</TableCell>
              <TableCell className={`${NUMBER} font-semibold`}>{format.money(total.tax)}</TableCell>
              <TableCell />
            </TableRow>
          </TableFooter>
        ) : null}
      </Table>
    </div>
  );
}

function TaxCards({
  kind,
  sections,
  more,
  total,
}: {
  readonly kind: StatementKind;
  readonly sections: readonly TaxSection[];
  readonly more: boolean;
  readonly total: TaxStatementPage['total'];
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const opener = useVoucherOpener();
  const name = useGroupName();
  return (
    <ul data-slot='tax-cards' className='flex flex-col gap-2'>
      {sections.flatMap((section) => [
        <li key={`g:${section.group}`} data-slot='tax-group' data-group={section.group} className='mt-2 flex items-baseline justify-between gap-3 rounded-lg bg-muted/60 px-3 py-2 text-sm font-medium'>
          <span className='min-w-0 break-words'>{name(section)}</span>
          <span className='text-xs font-normal text-muted-foreground'>
            {t('accountingReports.tax.groupInvoices', { count: section.summary.invoices })}
          </span>
        </li>,
        ...section.rows.map((row) => (
          <li
            key={`${section.group}:${row.invoiceId}`}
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
              {row.isReturn || row.note ? (
                <span className='text-xs text-muted-foreground'>
                  {row.isReturn ? <strong className='font-medium'>{t('accountingReports.tax.return')} </strong> : null}
                  {row.note}
                </span>
              ) : null}
            </span>
            <span className='flex min-w-28 flex-col items-end gap-0.5 tabular-nums'>
              <span className='font-medium'>{format.money(row.taxable)}</span>
              <span className='text-xs text-muted-foreground'>
                {t('accountingReports.tax.cols.tax')} {format.money(row.tax)}
              </span>
            </span>
          </li>
        )),
        section.whole ? (
          <li key={`s:${section.group}`} data-slot='tax-subtotal' data-group={section.group} className='flex flex-col gap-0.5 border-t px-3 py-2 text-sm font-medium'>
            <span>{t('accountingReports.tax.groupTotal', { group: name(section) })}</span>
            <span className='flex items-baseline justify-between gap-3 tabular-nums'>
              <span className='text-xs font-normal text-muted-foreground'>{t('accountingReports.tax.cols.taxable')}</span>
              {format.money(section.summary.taxable)}
            </span>
            <span className='flex items-baseline justify-between gap-3 tabular-nums'>
              <span className='text-xs font-normal text-muted-foreground'>{t('accountingReports.tax.cols.tax')}</span>
              {format.money(section.summary.tax)}
            </span>
          </li>
        ) : null,
      ])}
      {!more ? (
        <li data-slot='tax-total' className='mt-2 flex flex-col gap-0.5 rounded-lg bg-muted/60 px-3 py-2 text-sm font-semibold'>
          <span>{t('accountingReports.tax.total')}</span>
          <span className='flex items-baseline justify-between gap-3 tabular-nums'>
            <span className='text-xs font-normal text-muted-foreground'>{t('accountingReports.tax.cols.taxable')}</span>
            {format.money(total.taxable)}
          </span>
          <span className='flex items-baseline justify-between gap-3 tabular-nums'>
            <span className='text-xs font-normal text-muted-foreground'>{t('accountingReports.tax.cols.tax')}</span>
            {format.money(total.tax)}
          </span>
        </li>
      ) : null}
    </ul>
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
  ];
  return (
    <dl
      data-slot='tax-summary'
      className='grid grid-cols-1 gap-x-6 gap-y-3 rounded-lg border bg-card p-3 sm:grid-cols-3'
    >
      {figures.map((figure) => (
        <div key={figure.key} data-figure={figure.key} className='flex min-w-0 flex-col'>
          <dt className='text-xs text-muted-foreground'>{figure.label}</dt>
          <dd className='text-base font-semibold break-words tabular-nums'>{figure.text}</dd>
        </div>
      ))}
    </dl>
  );
}

function TaxStatementScreen(): ReactElement {
  const { t, i18n } = useTranslation();
  const format = useReportFormat();
  const screen = useTaxScreen();
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const { filters, first, read } = screen;
  const title = t('accountingReports.taxStatement.title');
  const exporter = useReportExport('taxStatement', screen.exporting, title);
  const empty = read.status === 'ready' && (first?.count ?? 0) === 0;
  const range = `${format.date(filters.from)} – ${format.date(filters.to)}`;
  const shown = screen.rows.length;
  const all = first?.count ?? 0;
  const more = shown < all;
  const cards = width > 0 && width < TABLE_MIN_WIDTH;
  const number = new Intl.NumberFormat(i18n.language);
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
      <div ref={ref} data-slot='tax-body' className='flex min-w-0 flex-col gap-4'>
        <ReportState
          report={read}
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
              <div data-slot='tax-result' data-layout={cards ? 'cards' : 'table'} className='flex flex-col gap-3'>
                {cards ? (
                  <TaxCards kind={filters.kind} sections={screen.sections} more={more} total={first.total} />
                ) : (
                  <TaxTable kind={filters.kind} sections={screen.sections} more={more} total={first.total} />
                )}
                {more || read.moreFailure ? (
                  <div data-slot='tax-more' className='flex flex-col items-center gap-2 py-2 text-sm text-muted-foreground'>
                    <span role='status'>
                      {t('accountingReports.tax.shown', { shown: number.format(shown), all: number.format(all) })}
                    </span>
                    {read.moreFailure ? (
                      <span role='alert' className='text-destructive'>
                        {t('accountingReports.more.failed')}
                      </span>
                    ) : null}
                    <Button type='button' variant='outline' disabled={read.loadingMore} onClick={read.loadMore}>
                      {read.loadingMore ? <Spinner aria-hidden /> : null}
                      {read.moreFailure ? t('accountingReports.states.retry') : t('accountingReports.more.load')}
                    </Button>
                  </div>
                ) : null}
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
