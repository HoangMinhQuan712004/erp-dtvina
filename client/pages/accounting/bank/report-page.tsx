import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { Landmark } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';

import { useReportFormat } from '#components/accounting-report/format';
import { ReportToolbar } from '#components/accounting-report/report-toolbar';
import {
  ReportPage,
  ReportState,
} from '#components/accounting-report/report-frame';
import { useReportExport } from '#components/accounting-report/report-hooks';
import { CatalogPicker } from '#components/catalog-picker';
import { DataTable } from '#components/data-table';
import { DatePicker } from '#components/date-picker';
import { usePageSearchParams } from '#hooks/use-page-search';

import { usePagedReport } from '../reports/use-report.js';
import { todayText } from './model.js';
import { useLedgerAccount } from './use-ledger-account.js';

interface Row {
  readonly postingDate: string;
  readonly paymentDocument: string;
  readonly paymentEntry: string;
  readonly number: string | null;
  readonly debit: number;
  readonly credit: number;
  readonly againstAccount: string | null;
  readonly referenceNo: string | null;
  readonly refDate: string | null;
  readonly clearanceDate: string | null;
}
interface Page {
  readonly rows: Row[];
  readonly hasMore: boolean;
  readonly balanceAsPerSystem: number;
  readonly totalDebit: number;
  readonly totalCredit: number;
  readonly amountsNotReflectedInSystem: number;
  readonly calculatedBankBalance: number;
}

/** Where a voucher of the report opens: the drawer of its own list (the page that list shows is what the viewer may do). */
const PATHS: Record<string, string> = {
  paymentEntry: '/accounting/payment-entries',
  journalEntry: '/accounting/journal-entries',
  purchaseInvoice: '/accounting/purchase-invoices',
};

/**
 * "Đối chiếu ngân hàng" report (accounts/report/bank_reconciliation_statement): the vouchers of a bank ledger account that the bank
 * has not cleared by the date, and the four figures: the ledger balance, what the vouchers not cleared take off and put back, what was
 * cleared but is not in the ledger yet, and the balance the statement should show. A voucher number opens that voucher's own screen.
 */
export function BankReconciliationReportPage(): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const [params, setParams] = usePageSearchParams();
  const today = useMemo(() => todayText(), []);
  const account = params.get('account') ?? '';
  const date = params.get('date') ?? today;
  const { ledger } = useLedgerAccount(account);
  const query = useMemo(
    () => (ledger ? { account: ledger, reportDate: date, limit: '200' } : null),
    [ledger, date],
  );
  const read = usePagedReport<Page>(
    'accounting/bank/reports/bankReconciliationStatement',
    query,
    1,
  );
  const page = read.pages[0];
  const change = (patch: Record<string, string | null>): void =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(patch))
        if (value) next.set(key, value);
        else next.delete(key);
      return next;
    });

  const columns = useMemo<ColumnDef<Row>[]>(() => {
    const head = (key: string) => t(`accountingBank.report.cols.${key}`);
    return [
      {
        id: 'date',
        accessorFn: (row) => row.postingDate,
        header: head('date'),
        meta: { label: head('date'), fitWidth: 110, plain: true },
        cell: ({ row }) => (
          <span className='tabular-nums'>
            {format.date(row.original.postingDate)}
          </span>
        ),
      },
      {
        id: 'type',
        accessorFn: (row) => row.paymentDocument,
        header: head('type'),
        meta: { label: head('type'), fitWidth: 150, plain: true },
        cell: ({ row }) =>
          t(`accountingBank.report.types.${row.original.paymentDocument}`, {
            defaultValue: row.original.paymentDocument,
          }),
      },
      {
        id: 'number',
        accessorFn: (row) => row.number ?? row.paymentEntry,
        header: head('number'),
        meta: { label: head('number'), fitWidth: 150, plain: true },
        cell: ({ row }) => {
          const base = PATHS[row.original.paymentDocument];
          const label = row.original.number ?? row.original.paymentEntry;
          return base ? (
            <Link
              to={`${base}/${encodeURIComponent(row.original.paymentEntry)}`}
              className='font-medium underline-offset-4 hover:underline'
              onClick={(event) => event.stopPropagation()}
            >
              {label}
            </Link>
          ) : (
            label
          );
        },
      },
      {
        id: 'debit',
        accessorFn: (row) => row.debit,
        header: head('debit'),
        meta: { label: head('debit'), align: 'end', fitWidth: 130 },
        cell: ({ row }) => (
          <span className='tabular-nums'>
            {row.original.debit ? format.money(row.original.debit) : ''}
          </span>
        ),
      },
      {
        id: 'credit',
        accessorFn: (row) => row.credit,
        header: head('credit'),
        meta: { label: head('credit'), align: 'end', fitWidth: 130 },
        cell: ({ row }) => (
          <span className='tabular-nums'>
            {row.original.credit ? format.money(row.original.credit) : ''}
          </span>
        ),
      },
      {
        id: 'reference',
        accessorFn: (row) => row.referenceNo ?? '',
        header: head('reference'),
        meta: {
          label: head('reference'),
          autoHide: 2,
          fitWidth: 140,
          plain: true,
        },
        cell: ({ row }) => row.original.referenceNo ?? '',
      },
      {
        id: 'clearance',
        accessorFn: (row) => row.clearanceDate ?? '',
        header: head('clearance'),
        meta: {
          label: head('clearance'),
          autoHide: 3,
          fitWidth: 120,
          plain: true,
        },
        cell: ({ row }) =>
          row.original.clearanceDate
            ? format.date(row.original.clearanceDate)
            : '',
      },
    ];
  }, [t, format]);

  const figures = page
    ? [
        { key: 'system', text: format.money(page.balanceAsPerSystem) },
        { key: 'debit', text: format.money(page.totalDebit) },
        { key: 'credit', text: format.money(page.totalCredit) },
        {
          key: 'unreflected',
          text: format.money(page.amountsNotReflectedInSystem),
        },
        { key: 'calculated', text: format.money(page.calculatedBankBalance) },
      ]
    : [];

  // The ⋯ menu ("In", "Xuất"): the bank account and the date on screen, every voucher not cleared (the screen reads 200).
  const exporter = useReportExport(
    'bankReconciliation',
    ledger && read.status === 'ready' ? { account: ledger, reportDate: date } : null,
    t('accountingBank.report.title'),
    {
      refresh: read.retry,
      labels: {
        ...Object.fromEntries(
          Object.keys(PATHS).map((type) => [`paymentDocument:${type}`, t(`accountingBank.report.types.${type}`)]),
        ),
        ...Object.fromEntries(
          ['system', 'unreflected', 'calculated'].map((key) => [`bankFigure:${key}`, t(`accountingBank.report.figures.${key}`)]),
        ),
      },
    },
  );

  return (
    <ReportPage
      title={t('accountingBank.report.title')}
      description={t('accountingBank.report.description')}
      icon={Landmark}
      readings={['calculated', 'unreflected'].map((term) => ({
        term: t(`accountingBank.report.reading.${term}`),
        meaning: t(`accountingBank.report.reading.${term}Meaning`),
      }))}
      exporting={exporter.button}
      filterBar={
        <ReportToolbar
          viewsId='accounting.reports.bankReconciliationStatement.views'
          main={
            <div className='flex w-full flex-col gap-2 sm:flex-row'>
              <CatalogPicker
                label={t('accountingBank.recon.account')}
                noun={t('accountingBank.recon.accountNoun')}
                source='documents/bankTransaction/options/bankAccount'
                value={account || null}
                onChange={(id) => change({ account: id })}
                icon={Landmark}
                tone='green'
                clamp={1}
                emptyText={t('accountingBank.recon.chooseAccount')}
              />
              <DatePicker
                label={t('accountingBank.report.date')}
                value={date}
                onChange={(value) => change({ date: value || null })}
                clearable={false}
              />
            </div>
          }
          filters={[]}
          filtered={date !== today}
          onClear={() => change({ date: null })}
        />
      }
      strip={
        page ? (
          <dl
            data-slot='bank-report-summary'
            className='grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg border bg-card px-3 py-2 sm:grid-cols-5'
          >
            {figures.map((figure) => (
              <div key={figure.key} className='flex min-w-0 flex-col'>
                <dt className='truncate text-xs text-muted-foreground'>
                  {t(`accountingBank.report.figures.${figure.key}`)}
                </dt>
                <dd
                  className='truncate text-sm font-semibold tabular-nums sm:text-base'
                  title={figure.text}
                >
                  {figure.text}
                </dd>
              </div>
            ))}
          </dl>
        ) : null
      }
    >
      <ReportState
        report={read}
        empty={read.status === 'ready' && (page?.rows.length ?? 0) === 0}
        emptyTitle={t('accountingBank.report.empty')}
        summary={date}
        onClearFilters={() => change({ date: null })}
        waiting={account ? undefined : t('accountingBank.report.pick')}
      >
        <DataTable
          tableId='accounting.reports.bankReconciliationStatement'
          columns={columns}
          data={page?.rows ?? []}
          pagination={false}
          getRowId={(row) =>
            `${row.paymentDocument}:${row.paymentEntry}:${row.debit}:${row.credit}`
          }
          getColumnLabel={(column) => column.columnDef.meta?.label ?? column.id}
          actionsColumnId={null}
          renderCard={(row) => (
            <div className='flex flex-col gap-1 rounded-lg border bg-card p-3 text-sm'>
              <span className='flex justify-between gap-2'>
                <span className='font-medium'>
                  {row.original.number ?? row.original.paymentEntry}
                </span>
                <span className='tabular-nums text-muted-foreground'>
                  {format.date(row.original.postingDate)}
                </span>
              </span>
              <span className='tabular-nums'>
                {row.original.debit
                  ? format.money(row.original.debit)
                  : `-${format.money(row.original.credit)}`}
              </span>
            </div>
          )}
        />
      </ReportState>
      {exporter.dialog}
    </ReportPage>
  );
}
