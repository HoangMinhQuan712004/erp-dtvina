import { useTranslation } from '@nocobase/i18n/client';
import { CheckCircle2Icon, ShieldAlertIcon } from 'lucide-react';
import { useCallback, useMemo, type ReactElement } from 'react';
import { Link, Outlet, useResolvedPath } from 'react-router';
import { cn } from 'cn';

import { FilterChip, type ReportFilter } from '#components/accounting-report/filter-bar';
import { SelectField, Segmented, useOptionNames } from '#components/accounting-report/filters';
import { useReportFormat } from '#components/accounting-report/format';
import { ReportTable, type ReportColumn } from '#components/accounting-report/report-table';
import { ReportPage, ReportState } from '#components/accounting-report/report-frame';
import { useReportExport } from '#components/accounting-report/report-hooks';
import { ReportToolbar } from '#components/accounting-report/report-toolbar';
import { usePeriodPresets } from '#components/data-table';
import { DateRangeField } from '#components/date-range-panel';
import { EmptyState } from '#components/empty-state';
import { usePageSearchParams } from '#hooks/use-page-search';
import { ledgerQuery } from '../financial/model.js';
import { useFinancialRead } from '../financial/use-financial.js';
import { useVoucherOpener, type VoucherOpener } from '../reports/voucher.js';

import {
  VOUCHER_TYPE_NAMES,
  thisMonth,
  type InvalidEntry,
  type VoucherImbalance,
} from './audit-model.js';
import { voucherTypeLabels } from './export-labels.js';
import { useVoucherTypeName } from './use-voucher-type-name.js';

function useAuditScreen() {
  const [params, setParams] = usePageSearchParams();
  const search = params.toString();
  const state = useMemo(() => {
    const read = new URLSearchParams(search);
    const month = thisMonth();
    const day = /^\d{4}-\d{2}-\d{2}$/u;
    const from = read.get('from');
    const to = read.get('to');
    return {
      tab: (read.get('tab') === 'invalid' ? 'invalid' : 'balance'),
      from: from && day.test(from) ? from : month.from,
      to: to && day.test(to) ? to : month.to,
      voucherType: read.get('voucherType') ?? '',
    };
  }, [search]);
  const update = useCallback(
    (patch: Partial<typeof state>) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        for (const [name, value] of Object.entries(patch)) {
          if (name === 'tab') {
            if (value === 'invalid') next.set('tab', 'invalid');
            else next.delete('tab');
          } else if (value) next.set(name, String(value));
          else next.delete(name);
        }
        return next;
      }),
    [setParams],
  );
  const clear = useCallback(
    () =>
      setParams((current) => {
        const next = new URLSearchParams();
        if (current.get('tab') === 'invalid') next.set('tab', 'invalid');
        return next;
      }),
    [setParams],
  );
  return { ...state, update, clear };
}

function VoucherLink({
  type,
  no,
  number,
  opener,
  typeName,
}: {
  readonly type: string;
  readonly no: string;
  readonly number: string | null;
  readonly opener: VoucherOpener;
  readonly typeName: (type: string) => string;
}): ReactElement {
  const href = opener.hrefOf({ voucherType: type, voucherNo: no });
  const label = number ?? typeName(type);
  return href ? (
    <Link
      to={href}
      data-slot='voucher-link'
      className='inline-flex pointer-coarse:min-h-11 items-center font-medium underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring'
    >
      {label}
    </Link>
  ) : (
    <span className='font-medium'>{label}</span>
  );
}

function BalancePanel({
  rows,
  opener,
  typeName,
}: {
  readonly rows: readonly VoucherImbalance[];
  readonly opener: VoucherOpener;
  readonly typeName: (type: string) => string;
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const columns: ReportColumn<VoucherImbalance>[] = [
    {
      key: 'type',
      header: t('auditBooks.col.voucherType'),
      sort: (row) => typeName(row.voucherType),
      cell: (row) => typeName(row.voucherType),
    },
    {
      key: 'number',
      header: t('auditBooks.col.voucherNumber'),
      cell: (row) => (
        <VoucherLink type={row.voucherType} no={row.voucherNo} number={row.voucherNumber} opener={opener} typeName={typeName} />
      ),
    },
    { key: 'debit', header: t('auditBooks.col.totalDebit'), align: 'end', sort: (row) => row.debit, cell: (row) => format.money(row.debit) },
    { key: 'credit', header: t('auditBooks.col.totalCredit'), align: 'end', sort: (row) => row.credit, cell: (row) => format.money(row.credit) },
    {
      key: 'difference',
      header: t('auditBooks.col.difference'),
      align: 'end',
      sort: (row) => row.difference,
      cell: (row) => <span className='font-semibold text-destructive'>{format.money(row.difference)}</span>,
    },
  ];
  return (
    <ReportTable
      tableId='accounting.reports.audit.balance'
      columns={columns}
      rows={rows}
      rowKey={(row) => `${row.voucherType}:${row.voucherNo}`}
      rowData={() => ({ line: 'imbalance' })}
    />
  );
}

function InvalidPanel({
  rows,
  opener,
  typeName,
  from,
  to,
}: {
  readonly rows: readonly InvalidEntry[];
  readonly opener: VoucherOpener;
  readonly typeName: (type: string) => string;
  readonly from: string;
  readonly to: string;
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const here = useResolvedPath('.').pathname;
  const ledger = here.replace(/\/[^/]+\/?$/u, '/general-ledger');
  const ids = useMemo(() => [...new Set(rows.map((row) => row.account))], [rows]);
  const accounts = useOptionNames('accounting/options/account', ids);
  const accountText = (id: string): string => {
    const option = accounts.get(id);
    return option ? [option.number, option.name].filter(Boolean).join(' ') : '';
  };
  const columns: ReportColumn<InvalidEntry>[] = [
    { key: 'date', header: t('auditBooks.col.date'), sort: (row) => row.postingDate, cell: (row) => format.date(row.postingDate) },
    {
      key: 'number',
      header: t('auditBooks.col.voucher'),
      title: true,
      cell: (row) => (
        <span className='flex flex-col'>
          <span className='text-xs text-muted-foreground'>{typeName(row.voucherType)}</span>
          <VoucherLink type={row.voucherType} no={row.voucherNo} number={row.voucherNumber} opener={opener} typeName={typeName} />
        </span>
      ),
    },
    {
      key: 'account',
      header: t('auditBooks.col.account'),
      cell: (row) => (
        <Link
          to={`${ledger}?${ledgerQuery({ accounts: [row.account], from, to })}`}
          className='inline-flex pointer-coarse:min-h-11 items-center underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring'
        >
          {accountText(row.account)}
        </Link>
      ),
    },
    { key: 'debit', header: t('auditBooks.col.debit'), align: 'end', empty: (row) => !row.debit, sort: (row) => row.debit, cell: (row) => (row.debit ? format.money(row.debit) : '') },
    { key: 'credit', header: t('auditBooks.col.credit'), align: 'end', empty: (row) => !row.credit, sort: (row) => row.credit, cell: (row) => (row.credit ? format.money(row.credit) : '') },
    {
      key: 'reason',
      header: t('auditBooks.col.reason'),
      cell: (row) => t(`auditBooks.reason.${row.reason}`, { ledger: t(`auditBooks.ledger.${row.ledger}`) }),
    },
  ];
  return (
    <ReportTable
      tableId='accounting.reports.audit.invalid'
      columns={columns}
      rows={rows}
      rowKey={(row, index) => `${row.ledger}:${row.voucherNo}:${row.account}:${index}`}
      rowData={() => ({ line: 'invalid' })}
      cardSkip={(row, column) => (column.key === 'debit' && !row.debit) || (column.key === 'credit' && !row.credit)}
    />
  );
}

function AuditToolbar({
  screen,
}: {
  readonly screen: ReturnType<typeof useAuditScreen>;
}): ReactElement {
  const { t } = useTranslation();
  const typeName = useVoucherTypeName();
  const presets = usePeriodPresets({ periodGroups: ['past', 'current'] });
  const month = thisMonth();
  const filters: ReportFilter[] = [
    {
      key: 'voucherType',
      label: t('auditBooks.filters.voucherType'),
      control: (
        <SelectField
          label={t('auditBooks.filters.voucherType')}
          value={screen.voucherType || 'any'}
          className='sm:w-full'
          options={[
            { value: 'any', label: t('auditBooks.filters.anyType') },
            ...VOUCHER_TYPE_NAMES.map((type) => ({ value: type, label: typeName(type) })),
          ]}
          onChange={(value) => screen.update({ voucherType: value === 'any' ? '' : value })}
        />
      ),
      on: Boolean(screen.voucherType),
      chips: (
        <FilterChip
          label={t('auditBooks.filters.voucherType')}
          text={typeName(screen.voucherType)}
          onRemove={() => screen.update({ voucherType: '' })}
        />
      ),
    },
  ];
  return (
    <div className='flex min-w-0 flex-col gap-3'>
      <Segmented
        label={t('auditBooks.tab.label')}
        value={screen.tab}
        options={[
          { value: 'balance', label: t('auditBooks.tab.balance') },
          { value: 'invalid', label: t('auditBooks.tab.invalid') },
        ]}
        onChange={(tab) => screen.update({ tab })}
      />
      <ReportToolbar
        viewsId={`accounting.reports.audit.${screen.tab}.views`}
        main={
          <DateRangeField
            className='w-full sm:w-72 max-sm:[&_button>svg:first-child]:hidden'
            label={t('accountingReports.filters.range')}
            from={screen.from}
            to={screen.to}
            presets={presets}
            onChange={(from, to) => {
              if (from && to) screen.update({ from, to });
            }}
          />
        }
        filters={filters}
        filtered={screen.from !== month.from || screen.to !== month.to || Boolean(screen.voucherType)}
        onClear={screen.clear}
      />
    </div>
  );
}

/** The two ledger checks of R10, one tab each. Nothing to report is a state of its own: "Sổ khớp". */
export function AuditPage(): ReactElement {
  const { t } = useTranslation();
  const screen = useAuditScreen();
  const opener = useVoucherOpener();
  const typeName = useVoucherTypeName();
  const body = useMemo(
    () => ({
      from: screen.from,
      to: screen.to,
      ...(screen.voucherType ? { voucherType: screen.voucherType } : {}),
    }),
    [screen.from, screen.to, screen.voucherType],
  );
  const balance = useFinancialRead<{ rows: readonly VoucherImbalance[]; count: number }>(
    'accounting/reports/voucherBalance',
    screen.tab === 'balance' ? body : null,
  );
  const invalid = useFinancialRead<{ rows: readonly InvalidEntry[]; count: number }>(
    'accounting/reports/invalidEntries',
    screen.tab === 'invalid' ? body : null,
  );
  const read = screen.tab === 'balance' ? balance : invalid;
  const rows = read.data?.rows ?? [];
  const clean = read.status === 'ready' && rows.length === 0;
  // The ⋯ menu ("In", "Xuất"): the check of the tab on screen, with the screen's filters.
  const exporter = useReportExport(
    screen.tab === 'balance' ? 'voucherBalance' : 'invalidEntries',
    read.status === 'ready' ? body : null,
    t(`auditBooks.tab.${screen.tab}`),
    { refresh: read.retry, labels: voucherTypeLabels(typeName) },
  );
  return (
    <ReportPage
      title={t('auditBooks.audit.title')}
      description={t('auditBooks.audit.description')}
      icon={ShieldAlertIcon}
      readings={['balance', 'invalid', 'tolerance'].map((term) => ({
        term: t(`auditBooks.reading.${term}`),
        meaning: t(`auditBooks.reading.${term}Meaning`),
      }))}
      exporting={exporter.button}
      filterBar={<AuditToolbar screen={screen} />}
    >
      <div data-slot='audit-body' className='flex min-w-0 flex-col gap-3'>
        <ReportState
          report={read}
          showing={Boolean(read.data)}
          empty={false}
          emptyTitle=''
          summary=''
          onClearFilters={screen.clear}
        >
          {clean ? (
            <div data-slot='audit-clean' className={cn('rounded-lg border bg-card')}>
              <EmptyState
                icon={CheckCircle2Icon}
                tone='green'
                title={t('auditBooks.clean.title')}
                description={t(`auditBooks.clean.${screen.tab}`)}
              />
            </div>
          ) : screen.tab === 'balance' ? (
            <BalancePanel rows={balance.data?.rows ?? []} opener={opener} typeName={typeName} />
          ) : (
            <InvalidPanel rows={invalid.data?.rows ?? []} opener={opener} typeName={typeName} from={screen.from} to={screen.to} />
          )}
        </ReportState>
      </div>
      {exporter.dialog}
      <Outlet />
    </ReportPage>
  );
}
