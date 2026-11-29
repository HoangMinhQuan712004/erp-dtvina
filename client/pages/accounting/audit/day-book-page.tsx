import { useTranslation } from '@nocobase/i18n/client';
import { BookCheckIcon, BookOpenTextIcon, Landmark, UsersIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, type ReactElement } from 'react';
import { Link, Outlet, useResolvedPath } from 'react-router';
import { cn } from 'cn';

import {
  ChipList,
  ChipPicker,
  PickChip,
  PickField,
  SelectField,
  SwitchFilter,
  TextFilter,
  useOptionNames,
} from '#components/accounting-report/filters';
import { FilterChip, type ReportFilter } from '#components/accounting-report/filter-bar';
import { useReportFormat } from '#components/accounting-report/format';
import { ReportPage, ReportState } from '#components/accounting-report/report-frame';
import { ReportToolbar } from '#components/accounting-report/report-toolbar';
import { StatStrip, StatTile } from '#components/stat-tile';
import { Button } from '#components/ui/button';
import { usePeriodPresets } from '#components/data-table';
import { DateRangeField } from '#components/date-range-panel';
import { usePageSearchParams } from '#hooks/use-page-search';
import { ledgerQuery } from '../financial/model.js';
import { PARTY_SOURCE } from '../reports/model.js';
import { useVoucherOpener, type VoucherOpener } from '../reports/voucher.js';

import {
  VOUCHER_TYPE_NAMES,
  dayBody,
  readDayFilters,
  thisMonth,
  type DayBookLine,
  type DayBookVoucher,
  type DayFilters,
} from './audit-model.js';
import { useDayBook } from './use-day-book.js';
import { useVoucherTypeName } from './use-voucher-type-name.js';

const PARTY_TYPES = ['customer', 'supplier'] as const;
type Patch = Partial<Record<keyof DayFilters, unknown>>;

function useDayScreen() {
  const [params, setParams] = usePageSearchParams();
  const search = params.toString();
  const filters = useMemo(() => readDayFilters(new URLSearchParams(search)), [search]);
  const update = useCallback(
    (patch: Patch) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        for (const [name, value] of Object.entries(patch)) {
          if (name === 'withReversal') {
            if (value === undefined) next.delete(name);
            else next.set(name, value ? '1' : '0');
          } else if (Array.isArray(value)) {
            if (value.length) next.set(name, value.join(','));
            else next.delete(name);
          } else if (typeof value === 'string' && value) next.set(name, value);
          else next.delete(name);
        }
        if (patch.partyType !== undefined && !('party' in patch)) next.delete('party');
        return next;
      }),
    [setParams],
  );
  const clear = useCallback(() => setParams(new URLSearchParams()), [setParams]);
  return { filters, update, clear };
}

function DayToolbar({
  filters,
  update,
  clear,
  immutable,
}: {
  readonly filters: DayFilters;
  readonly update: (patch: Patch) => void;
  readonly clear: () => void;
  readonly immutable: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const typeName = useVoucherTypeName();
  const presets = usePeriodPresets({ periodGroups: ['past', 'current'] });
  const month = thisMonth();
  const reversal = filters.withReversal ?? immutable;
  const secondary: ReportFilter[] = [
    {
      key: 'voucherType',
      label: t('auditBooks.filters.voucherType'),
      control: (
        <SelectField
          label={t('auditBooks.filters.voucherType')}
          value={filters.voucherType || 'any'}
          className='sm:w-full'
          options={[
            { value: 'any', label: t('auditBooks.filters.anyType') },
            ...VOUCHER_TYPE_NAMES.slice(0, 4).map((type) => ({ value: type, label: typeName(type) })),
          ]}
          onChange={(value) => update({ voucherType: value === 'any' ? '' : value })}
        />
      ),
      on: Boolean(filters.voucherType),
      chips: (
        <FilterChip
          label={t('auditBooks.filters.voucherType')}
          text={typeName(filters.voucherType)}
          onRemove={() => update({ voucherType: '' })}
        />
      ),
    },
    {
      key: 'voucherNo',
      label: t('auditBooks.filters.voucherNo'),
      control: (
        <TextFilter
          label={t('auditBooks.filters.voucherNo')}
          value={filters.voucherNo}
          className='sm:w-full'
          onCommit={(voucherNo) => update({ voucherNo })}
        />
      ),
      on: Boolean(filters.voucherNo),
      chips: (
        <FilterChip
          label={t('auditBooks.filters.voucherNo')}
          text={filters.voucherNo}
          onRemove={() => update({ voucherNo: '' })}
        />
      ),
    },
    {
      key: 'accounts',
      label: t('accountingReports.filters.accounts'),
      control: (
        <ChipPicker
          label={t('accountingReports.filters.accounts')}
          noun={t('accountingReports.filters.accountNoun')}
          source='accounting/options/account'
          ids={filters.accounts}
          onChange={(accounts) => update({ accounts })}
          icon={BookOpenTextIcon}
          fill
          addText={t('accountingReports.filters.addAccount')}
        />
      ),
      on: filters.accounts.length > 0,
      chips: (
        <ChipList
          label={t('accountingReports.filters.accounts')}
          named
          source='accounting/options/account'
          ids={filters.accounts}
          onChange={(accounts) => update({ accounts })}
          className='contents'
        />
      ),
    },
    {
      key: 'party',
      label: t('accountingReports.filters.party'),
      control: (
        <div className='flex flex-col gap-2'>
          <SelectField
            label={t('accountingReports.filters.partyType')}
            value={filters.partyType || 'any'}
            className='sm:w-full'
            options={[
              { value: 'any', label: t('accountingReports.filters.partyAny') },
              ...PARTY_TYPES.map((type) => ({
                value: type,
                label: t(`accountingReports.filters.${type}`),
              })),
            ]}
            onChange={(value) => update({ partyType: value === 'any' ? '' : value, party: '' })}
          />
          {filters.partyType ? (
            <PickField
              label={t('accountingReports.filters.party')}
              noun={t(`accountingReports.filters.${filters.partyType}Noun`)}
              source={PARTY_SOURCE[filters.partyType as (typeof PARTY_TYPES)[number]]}
              value={filters.party}
              onChange={(party) => update({ party })}
              icon={UsersIcon}
              emptyText={t(`accountingReports.filters.add${filters.partyType === 'supplier' ? 'Supplier' : 'Customer'}`)}
            />
          ) : null}
        </div>
      ),
      on: Boolean(filters.partyType),
      chips: (
        <>
          <FilterChip
            label={t('accountingReports.filters.partyType')}
            text={t(`accountingReports.filters.${filters.partyType || 'customer'}`)}
            onRemove={() => update({ partyType: '', party: '' })}
          />
          {filters.party ? (
            <PickChip
              label={t('accountingReports.filters.party')}
              source={PARTY_SOURCE[(filters.partyType || 'customer') as (typeof PARTY_TYPES)[number]]}
              id={filters.party}
              onRemove={() => update({ party: '' })}
            />
          ) : null}
        </>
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
          onChange={(costCenters) => update({ costCenters })}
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
          onChange={(costCenters) => update({ costCenters })}
          className='contents'
        />
      ),
    },
    // Only a ledger that never overwrites has reversal lines to show or hide.
    ...(immutable
      ? [
          {
            key: 'withReversal',
            kind: 'switch',
            toggle: {
              label: t('auditBooks.filters.reversalChip'),
              set: (value: boolean) => update({ withReversal: value }),
              value: reversal,
            },
            label: t('auditBooks.filters.reversal'),
            hint: t('auditBooks.filters.reversalHint'),
            control: (
              <SwitchFilter
                label={t('auditBooks.filters.reversal')}
                checked={reversal}
                onChange={(value) => update({ withReversal: value })}
              />
            ),
            on: !reversal,
            chips: (
              <FilterChip
                label={t('auditBooks.filters.reversal')}
                text={t('auditBooks.filters.reversalOff')}
                onRemove={() => update({ withReversal: undefined })}
              />
            ),
          } satisfies ReportFilter,
        ]
      : []),
  ];
  const filtered =
    filters.from !== month.from ||
    filters.to !== month.to ||
    Boolean(filters.voucherType || filters.voucherNo || filters.partyType) ||
    filters.accounts.length > 0 ||
    filters.costCenters.length > 0 ||
    (immutable && !reversal);
  return (
    <ReportToolbar
      viewsId='accounting.reports.dayBook.views'
      main={
        <DateRangeField
          className='w-full sm:w-72 max-sm:[&_button>svg:first-child]:hidden'
          label={t('accountingReports.filters.range')}
          from={filters.from}
          to={filters.to}
          presets={presets}
          onChange={(from, to) => {
            if (from && to) update({ from, to });
          }}
        />
      }
      filters={secondary}
      filtered={filtered}
      onClear={clear}
    />
  );
}

/** Money in a ledger line: the side that holds it, nothing on the other. */
function Amount({ value }: { readonly value: number }): ReactElement | null {
  const format = useReportFormat();
  return value ? <span className='tabular-nums whitespace-nowrap'>{format.money(value)}</span> : null;
}

function LineAccount({
  line,
  ledger,
  filters,
}: {
  readonly line: DayBookLine;
  readonly ledger: string;
  readonly filters: DayFilters;
}): ReactElement {
  const label = [line.accountNumber, line.accountName].filter(Boolean).join(' ');
  return (
    <Link
      to={`${ledger}?${ledgerQuery({ accounts: [line.account], from: filters.from, to: filters.to })}`}
      className='inline-flex pointer-coarse:min-h-11 items-center break-words underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring'
    >
      {label}
    </Link>
  );
}

function VoucherBlock({
  voucher,
  opener,
  ledger,
  filters,
  names,
  typeName,
}: {
  readonly voucher: DayBookVoucher;
  readonly opener: VoucherOpener;
  readonly ledger: string;
  readonly filters: DayFilters;
  readonly names: ReadonlyMap<string, string>;
  readonly typeName: (type: string) => string;
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const href = opener.hrefOf({ voucherType: voucher.voucherType, voucherNo: voucher.voucherNo });
  const number = voucher.voucherNumber ?? '';
  const title = `${typeName(voucher.voucherType)} ${number}`.trim();
  return (
    <section
      data-slot='daybook-voucher'
      data-voucher={voucher.voucherNo}
      aria-label={title}
      className='min-w-0 overflow-hidden rounded-lg border bg-card'
    >
      <header className='flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b bg-muted/40 px-3 py-2 text-sm'>
        <span className='flex min-w-0 flex-wrap items-baseline gap-x-2'>
          <span className='tabular-nums text-muted-foreground'>{format.date(voucher.postingDate)}</span>
          {href ? (
            <Link
              to={href}
              data-slot='voucher-link'
              className='inline-flex pointer-coarse:min-h-11 items-center font-semibold underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring'
            >
              {title}
            </Link>
          ) : (
            <span className='font-semibold'>{title}</span>
          )}
        </span>
        <span className='flex gap-x-4 tabular-nums'>
          <span>
            <span className='me-1 text-xs text-muted-foreground'>{t('auditBooks.col.debit')}</span>
            {format.money(voucher.debit)}
          </span>
          <span>
            <span className='me-1 text-xs text-muted-foreground'>{t('auditBooks.col.credit')}</span>
            {format.money(voucher.credit)}
          </span>
        </span>
      </header>
      <div className='hidden md:block'>
        <table className='w-full border-collapse text-sm'>
          <thead>
            <tr className='border-b text-xs text-muted-foreground'>
              <th scope='col' className='px-3 py-1.5 text-start font-medium'>{t('auditBooks.col.account')}</th>
              <th scope='col' className='border-s px-3 py-1.5 text-start font-medium'>{t('auditBooks.col.party')}</th>
              <th scope='col' className='border-s px-3 py-1.5 text-start font-medium'>{t('auditBooks.col.remarks')}</th>
              <th scope='col' className='border-s px-3 py-1.5 text-end font-medium'>{t('auditBooks.col.debit')}</th>
              <th scope='col' className='border-s px-3 py-1.5 text-end font-medium'>{t('auditBooks.col.credit')}</th>
            </tr>
          </thead>
          <tbody>
            {voucher.lines.map((line) => (
              <tr key={line.id} data-slot='daybook-line' data-reversal={line.reversal || undefined} className='border-b align-top last:border-b-0'>
                <td className={cn('px-3 py-1.5', line.credit && !line.debit && 'ps-8')}>
                  <LineAccount line={line} ledger={ledger} filters={filters} />
                </td>
                <td className='border-s px-3 py-1.5 break-words'>{line.party ? (names.get(line.party) ?? '') : ''}</td>
                <td className='border-s px-3 py-1.5 break-words'>
                  {line.reversal ? (
                    <span data-slot='daybook-reversal' className='me-1.5 rounded-sm bg-muted px-1.5 text-xs font-medium'>
                      {t('auditBooks.reversal')}
                    </span>
                  ) : null}
                  {line.remarks ?? ''}
                </td>
                <td className='border-s px-3 py-1.5 text-end'><Amount value={line.debit} /></td>
                <td className='border-s px-3 py-1.5 text-end'><Amount value={line.credit} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className='flex flex-col divide-y md:hidden'>
        {voucher.lines.map((line) => (
          <li key={line.id} data-slot='daybook-line' data-reversal={line.reversal || undefined} className='flex flex-col gap-0.5 px-3 py-2 text-sm'>
            <span className='flex items-baseline justify-between gap-3'>
              <LineAccount line={line} ledger={ledger} filters={filters} />
              <span className='flex flex-col items-end'>
                {line.debit ? (
                  <span><span className='me-1 text-xs text-muted-foreground'>{t('auditBooks.col.debit')}</span><Amount value={line.debit} /></span>
                ) : null}
                {line.credit ? (
                  <span><span className='me-1 text-xs text-muted-foreground'>{t('auditBooks.col.credit')}</span><Amount value={line.credit} /></span>
                ) : null}
              </span>
            </span>
            {line.party && names.get(line.party) ? <span className='text-xs text-muted-foreground'>{names.get(line.party)}</span> : null}
            {line.reversal || line.remarks ? (
              <span className='text-xs text-muted-foreground break-words'>
                {line.reversal ? <strong className='me-1 font-medium'>{t('auditBooks.reversal')}</strong> : null}
                {line.remarks ?? ''}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function DayBookPage(): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const { filters, update, clear } = useDayScreen();
  const body = useMemo(() => dayBody(filters), [filters]);
  const read = useDayBook(body);
  const opener = useVoucherOpener();
  const typeName = useVoucherTypeName();
  const here = useResolvedPath('.').pathname;
  const ledger = here.replace(/\/[^/]+\/?$/u, '/general-ledger');
  // The names of the parties on the page, read once for each kind.
  const customers = useMemo(
    () => [...new Set(read.vouchers.flatMap((v) => v.lines.filter((l) => l.partyType === 'customer' && l.party).map((l) => l.party!)))],
    [read.vouchers],
  );
  const suppliers = useMemo(
    () => [...new Set(read.vouchers.flatMap((v) => v.lines.filter((l) => l.partyType === 'supplier' && l.party).map((l) => l.party!)))],
    [read.vouchers],
  );
  const customerNames = useOptionNames(PARTY_SOURCE.customer, customers);
  const supplierNames = useOptionNames(PARTY_SOURCE.supplier, suppliers);
  const names = useMemo(
    () =>
      new Map<string, string>([
        ...[...customerNames].map(([id, option]) => [id, option.name ?? ''] as const),
        ...[...supplierNames].map(([id, option]) => [id, option.name ?? ''] as const),
      ]),
    [customerNames, supplierNames],
  );

  // The end of the list comes into view: the next page.
  const end = useRef<HTMLDivElement | null>(null);
  const { hasMore, loadMore, loadingMore, status } = read;
  useEffect(() => {
    const node = end.current;
    // Without IntersectionObserver (a test, an old browser) the button "Tải thêm" is the way on.
    if (!node || !hasMore || loadingMore || status !== 'ready' || typeof IntersectionObserver === 'undefined') return;
    const watcher = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) loadMore();
    });
    watcher.observe(node);
    return () => watcher.disconnect();
  }, [hasMore, loadingMore, loadMore, status, read.vouchers.length]);

  const total = read.total;
  const balanced = total ? Math.abs(total.debit - total.credit) < 0.005 : true;
  const strip = total ? (
    <StatStrip label={t('auditBooks.dayBook.title')}>
      <StatTile size='compact' icon={BookCheckIcon} tone='green' label={t('auditBooks.total.debit')} value={format.money(total.debit)} />
      <StatTile size='compact' icon={BookCheckIcon} tone={balanced ? 'green' : 'rose'} label={t('auditBooks.total.credit')} value={format.money(total.credit)} />
      <StatTile size='compact' icon={BookOpenTextIcon} tone='blue' label={t('auditBooks.total.lines')} value={String(total.lines)} />
    </StatStrip>
  ) : null;

  return (
    <ReportPage
      title={t('auditBooks.dayBook.title')}
      description={t('auditBooks.dayBook.description')}
      icon={BookCheckIcon}
      readings={['voucher', 'reversal', 'order'].map((term) => ({
        term: t(`auditBooks.reading.${term}`),
        meaning: t(`auditBooks.reading.${term}Meaning`),
      }))}
      exporting={null}
      filterBar={<DayToolbar filters={filters} update={update} clear={clear} immutable={read.immutable} />}
      strip={strip}
    >
      <div data-slot='daybook-body' className='flex min-w-0 flex-col gap-3'>
        <ReportState
          report={read}
          showing={read.vouchers.length > 0}
          empty={read.status === 'ready' && read.vouchers.length === 0}
          emptyTitle={t('auditBooks.dayBook.emptyTitle')}
          summary={t('auditBooks.dayBook.emptyText', {
            range: `${format.date(filters.from)} – ${format.date(filters.to)}`,
          })}
          onClearFilters={clear}
        >
          <div className='flex flex-col gap-3'>
            {read.vouchers.map((voucher) => (
              <VoucherBlock
                key={`${voucher.postingDate}|${voucher.voucherType}|${voucher.voucherNo}`}
                voucher={voucher}
                opener={opener}
                ledger={ledger}
                filters={filters}
                names={names}
                typeName={typeName}
              />
            ))}
            <div ref={end} data-slot='daybook-end' className='flex min-h-11 items-center justify-center'>
              {read.loadingMore ? (
                <span role='status' className='text-sm text-muted-foreground'>{t('auditBooks.dayBook.loadingMore')}</span>
              ) : read.hasMore ? (
                <Button type='button' variant='outline' className='pointer-coarse:min-h-11' onClick={read.loadMore}>
                  {t('auditBooks.dayBook.more', { count: read.vouchers.length })}
                </Button>
              ) : read.vouchers.length > 0 ? (
                <span className='text-sm text-muted-foreground'>
                  {t('auditBooks.dayBook.end', { count: read.vouchers.length })}
                </span>
              ) : null}
            </div>
          </div>
        </ReportState>
      </div>
      <Outlet />
    </ReportPage>
  );
}
