import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowRightLeftIcon,
  Building2Icon,
  TrendingUpIcon,
  AlertTriangleIcon,
  CoinsIcon,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { Outlet, useResolvedPath } from 'react-router';

import { useReportExport } from '#components/accounting-report/report-hooks';
import {
  ReportPage,
  ReportState,
} from '#components/accounting-report/report-frame';
import { StatStrip, StatTile } from '#components/stat-tile';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { useReportFormat } from '#components/accounting-report/format';

import { FinancialToolbar } from './financial-toolbar.js';
import {
  financialBody,
  ledgerQuery,
  openGroups,
  chartSeriesName,
  columnTitle,
  rowTitle,
  SUMMARY_KEYS,
  visibleStatementRows,
  templateStatementBody,
  type StatementColumn,
  type StatementKind,
  type StatementResult,
  type StatementRow,
  type TemplateResult,
} from './model.js';
import { Tt99Table } from './tt99-view.js';
import { PreparedBox } from './prepared-box.js';
import { isPrepared } from './use-queue-run.js';
import { StatementChart } from './statement-chart.js';
import { StatementTable, type StatementLink } from './statement-table.js';
import { useFinancialRead, useFiscalYears } from './use-financial.js';
import { useFinancialScreen } from './use-financial-screen.js';

const ICONS: Readonly<Record<StatementKind, LucideIcon>> = {
  balanceSheet: Building2Icon,
  profitAndLoss: TrendingUpIcon,
  cashFlow: ArrowRightLeftIcon,
  grossNet: TrendingUpIcon,
};

/** The pages next to a report in the menu: the ledger and the other statements. */
const SIBLINGS: Readonly<Record<string, string>> = {
  generalLedger: 'general-ledger',
  balanceSheet: 'balance-sheet',
  profitAndLoss: 'profit-and-loss',
  cashFlow: 'cash-flow',
  grossNet: 'gross-net',
};

/** Ledgers are asked for up to this many accounts at once; a cash flow line of more is words, not a link. */
const MAX_LEDGER_ACCOUNTS = 120;

/**
 * The Balance Sheet, the Profit and Loss and the Cash Flow of the account tree (R1, R2, R3; ERPNext `balance_sheet`,
 * `profit_and_loss_statement`, `cash_flow` on `financial_statements.js`): the same filters, the same tree, one column for
 * each period. One component for the three, told which by `kind`; the differences are the default of "Cộng dồn", the
 * views (growth, margin) and what the cash flow adds.
 */
function StatementScreen({
  kind,
}: {
  readonly kind: StatementKind;
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const { filters, update, clear } = useFinancialScreen(kind);
  const { years, current } = useFiscalYears();
  // ERPNext hands the report to the template engine when "Report Template" is chosen (`balance_sheet.py:31`).
  const templateId = filters.reportTemplate;
  const body = useMemo(
    () =>
      templateId
        ? { template: templateId, ...templateStatementBody(filters, kind) }
        : financialBody(filters, kind),
    [filters, kind, templateId],
  );
  const treeRead = useFinancialRead<StatementResult>(
    `accounting/financial/${kind}`,
    templateId ? null : body,
  );
  const templateRead = useFinancialRead<TemplateResult>(
    'accounting/financial/statement',
    templateId
      ? { template: templateId, filters: templateStatementBody(filters, kind) }
      : null,
  );
  const read = templateId ? templateRead : treeRead;
  const result = treeRead.data;
  const templated = templateRead.data;
  const here = useResolvedPath('.').pathname;
  const sibling = useCallback(
    (name: string) =>
      here.replace(/\/[^/]+\/?$/u, `/${SIBLINGS[name] ?? name}`),
    [here],
  );
  const [chosen, setChosen] = useState<ReadonlySet<string> | undefined>();
  const open = useMemo(
    () => chosen ?? (result ? openGroups(result.rows) : new Set<string>()),
    [chosen, result],
  );
  const shown = useMemo(
    () => (result ? visibleStatementRows(result.rows, open) : []),
    [result, open],
  );
  const groups = useMemo(
    () =>
      result?.rows
        .filter((row) => row.kind === 'account' && row.isGroup && row.account)
        .map((row) => row.account!) ?? [],
    [result],
  );
  const toggle = useCallback(
    (id: string) => {
      const next = new Set(open);
      if (!next.delete(id)) next.add(id);
      setChosen(next);
    },
    [open],
  );

  const dimensions = useMemo(
    () => ({ projects: filters.projects, ...filters.dimensions }),
    [filters],
  );
  const rangeOf = useCallback(
    (column: StatementColumn | null) => {
      const columns = result?.columns ?? [];
      return {
        from: column?.from ?? columns[0]?.from ?? '',
        to: column?.to ?? columns.at(-1)?.to ?? '',
      };
    },
    [result],
  );
  const linkOf = useCallback<StatementLink>(
    (row: StatementRow, column) => {
      if (!result) return null;
      const drill = row.drill;
      if (!drill) return null;
      const range = rangeOf(column);
      const withFilters = {
        costCenters: result.drillFilters.costCenters ?? filters.costCenters,
        dimensions,
      };
      if (drill.screen === 'profitAndLoss') {
        const params = new URLSearchParams(window.location.search);
        params.delete('selectedView');
        return `${sibling('profitAndLoss')}?${params}`;
      }
      if (
        drill.accounts.length === 0 ||
        drill.accounts.length > MAX_LEDGER_ACCOUNTS
      )
        return null;
      // ERPNext's profit and loss drills into a ledger without the period closing vouchers (R2's `excludeClosing`): the
      // figure in the report and the total of the ledger then agree.
      return `${sibling('generalLedger')}?${ledgerQuery({
        accounts: drill.accounts,
        ...range,
        ...withFilters,
        excludeClosing: result.drillFilters.excludeClosing,
      })}`;
    },
    [result, rangeOf, filters.costCenters, dimensions, sibling],
  );

  const request = useMemo(
    () =>
      templateId
        ? {
            report: 'financialStatement' as const,
            template: templated?.template.name ?? templateId,
            filters: templateStatementBody(filters, kind),
          }
        : { report: kind, filters: body },
    [kind, body, templateId, templated, filters],
  );

  const failure = read.status === 'error' ? read.failure : undefined;
  const prepared = isPrepared(failure);
  const empty =
    read.status === 'ready' &&
    ((templateId ? templated?.rows.length : result?.rows.length) ?? 0) === 0;
  const Icon = ICONS[kind];

  const cards = (result?.summary ?? []).map((card) => ({
    key: SUMMARY_KEYS[card.label] ?? card.label,
    value: card.value,
  }));
  const strip =
    result && cards.length ? (
      <StatStrip label={t(`financial.${kind}.title`)}>
        {cards.map((card, index) => (
          <StatTile
            key={`${card.key}${index}`}
            size='compact'
            icon={index === cards.length - 1 ? CoinsIcon : Icon}
            tone='green'
            label={t(`financial.summary.${card.key}`, {
              defaultValue: card.key,
            })}
            value={format.money(card.value)}
          />
        ))}
      </StatStrip>
    ) : null;

  // The ⋯ menu: "In", "Xuất" and "In theo mẫu". The screen's own words for the rows that are not accounts and for the
  // period columns go with the request, since the server cannot read this screen's locale (`labels`).
  const exporter = useReportExport(
    templateId ? 'financialStatement' : kind,
    read.status === 'ready' ? body : null,
    t(`financial.${kind}.title`),
    templateId
      ? {
          refresh: read.retry,
          tree: true,
          labels: Object.fromEntries(
            (templated?.columns ?? []).map((column) => [
              `column:${column.key}`,
              columnTitle(column, {
                kind:
                  templated?.template.columnLayout === 'asAt'
                    ? 'asAt'
                    : 'template',
                t,
              }),
            ]),
          ),
        }
      : {
          refresh: read.retry,
          tree: true,
          labels: {
            ...Object.fromEntries(
              (result?.rows ?? [])
                .filter((row) => row.kind !== 'account')
                .map((row) => [row.label, rowTitle(row, kind, t)]),
            ),
            ...Object.fromEntries(
              (result?.columns ?? []).map((column) => [
                `column:${column.key}`,
                columnTitle(column, { kind, t }),
              ]),
            ),
          },
          // The gross and net profit has no print template (`server/print/report-data.ts` lists the other three).
          ...(kind === 'grossNet'
            ? {}
            : {
                template: {
                  target: {
                    kind: 'report',
                    report: kind,
                    filters: body,
                    fileName: kind,
                    title: t(`financial.${kind}.title`),
                    // The words of the print follow its language (`lng`), not the screen's: the rows that are not accounts and
                    // the period columns. Account names are data and stay as they are.
                    labels: (language) => {
                      const tr = (
                        key: string,
                        values?: Record<string, unknown>,
                      ): string => t(key, { ...values, lng: language });
                      return {
                        rowLabel: Object.fromEntries(
                          (result?.rows ?? [])
                            .filter((row) => row.kind !== 'account')
                            .map((row) => [row.label, rowTitle(row, kind, tr)]),
                        ),
                        columnLabel: Object.fromEntries(
                          (result?.columns ?? []).map((column) => [
                            column.key,
                            columnTitle(column, { kind, t: tr }),
                          ]),
                        ),
                      };
                    },
                  },
                  title: t(`financial.${kind}.title`),
                },
              }),
        },
  );
  return (
    <ReportPage
      title={t(`financial.${kind}.title`)}
      icon={Icon}
      exporting={exporter.button}
      filterBar={
        <FinancialToolbar
          kind={kind}
          reportKey={`accounting.reports.${kind}`}
          filters={filters}
          update={update}
          clear={clear}
          years={years}
          current={current}
          bookError={
            failure?.reason === 'ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT'
              ? t('docs.errors.ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT')
              : undefined
          }
        />
      }
      strip={strip}
    >
      <div data-slot='statement-body' className='flex min-w-0 flex-col gap-4'>
        {result?.message ? (
          <Alert data-slot='statement-message'>
            <AlertTriangleIcon aria-hidden />
            <AlertTitle>
              {t(
                result.message === 'Previous Financial Year is not closed'
                  ? 'financial.message.notClosedTitle'
                  : 'financial.message.title',
              )}
            </AlertTitle>
            <AlertDescription>
              {result.message === 'Previous Financial Year is not closed'
                ? t('financial.message.notClosed')
                : result.message}
            </AlertDescription>
          </Alert>
        ) : null}
        {prepared ? (
          <PreparedBox request={request} />
        ) : (
          <ReportState
            report={read}
            empty={empty}
            emptyTitle={t('financial.states.emptyTitle')}
            showing={Boolean(result || templated)}
          >
            <div className='flex min-w-0 flex-col gap-4'>
              {templateId && templated ? (
                <Tt99Table
                  kind={
                    templated.template.columnLayout === 'asAt' ? 'b01' : 'b02'
                  }
                  result={templated}
                  years={years}
                  tableId={`accounting.reports.${kind}.template`}
                />
              ) : null}
              {result ? (
                <StatementTable
                  report={kind}
                  tableId={`accounting.reports.${kind}`}
                  rows={shown}
                  columns={result.columns}
                  view={filters.selectedView}
                  accumulated={result.accumulated}
                  open={open}
                  onToggle={toggle}
                  onOpenAll={() => setChosen(new Set(groups))}
                  onCloseAll={() => setChosen(new Set())}
                  linkOf={linkOf}
                />
              ) : null}
              {/* The chart stands under the table (wave 5b: the body is the longest part of a report; a chart above it left the
                  table 8% of the screen at 1166x762). */}
              {result?.chart?.datasets.length ? (
                <StatementChart
                  chart={{
                    labels: result.columns.map((column) =>
                      columnTitle(column, { kind, t }),
                    ),
                    datasets: result.chart.datasets,
                  }}
                  skipEmpty={result.columns.some((column) => column.dimension)}
                  // ERPNext draws bars for a report that is not accumulated and lines for an accumulated one; the cash flow is bars.
                  type={
                    kind !== 'cashFlow' && result.accumulated ? 'line' : 'bar'
                  }
                  names={result.chart.datasets.map((dataset) =>
                    chartSeriesName(dataset.name, t),
                  )}
                />
              ) : null}
            </div>
          </ReportState>
        )}
      </div>
      {exporter.dialog}
      <Outlet />
    </ReportPage>
  );
}

export function BalanceSheetPage(): ReactElement {
  return <StatementScreen kind='balanceSheet' />;
}
export function ProfitAndLossPage(): ReactElement {
  return <StatementScreen kind='profitAndLoss' />;
}
export function CashFlowPage(): ReactElement {
  return <StatementScreen kind='cashFlow' />;
}
/** R16, ERPNext's gross and net profit report (`gross_and_net_profit_report`) on the same tree and filters as the profit and loss. */
export function GrossNetPage(): ReactElement {
  return <StatementScreen kind='grossNet' />;
}
