import { useTranslation } from '@nocobase/i18n/client';
import {
  AlertTriangleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  Landmark,
  ScaleIcon,
} from 'lucide-react';
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { Link, Outlet, useResolvedPath } from 'react-router';
import { cn } from 'cn';

import {
  ChipList,
  ChipPicker,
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
  useElementWidth,
  useReportExport,
} from '#components/accounting-report/report-hooks';
import { usePeriodPresets } from '#components/data-table';
import { DateRangeField } from '#components/date-range-panel';
import { FoldingFilterBar } from '#components/list-detail/filter-bar';
import { TouchSwitch } from '#components/touch-switch';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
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

import {
  defaultOpen,
  exportFilters,
  readTrialFilters,
  visibleRows,
  trialQuery,
  type TrialFilters,
  type TrialResult,
  type TrialRow,
  type TrialTotal,
} from './model.js';
import { useKeysetReport } from './use-report.js';

/** The width from which the six amount columns and the name fit side by side; narrower, each account is a card. */
const TABLE_MIN_WIDTH = 900;

const FLAGS = [
  'showZeroValues',
  'showNetValues',
  'showOpeningEntries',
  'showUnclosedProfitLoss',
] as const;

type TrialPatch = Partial<TrialFilters>;

function useTrialScreen() {
  const [params, setParams] = usePageSearchParams();
  const search = params.toString();
  const filters = useMemo(
    () => readTrialFilters(new URLSearchParams(search)),
    [search],
  );
  const query = useMemo(() => trialQuery(filters), [filters]);
  const read = useKeysetReport<TrialResult>(
    'accounting/reports/trialBalance',
    query,
  );
  const update = useCallback(
    (patch: TrialPatch) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        for (const [name, value] of Object.entries(patch)) {
          if (name === 'from' || name === 'to') {
            if (typeof value === 'string' && value) next.set(name, value);
            else next.delete(name);
          } else if (name === 'showNetValues') {
            // On unless the URL says otherwise (ERPNext's default), so only "off" is written.
            if (value) next.delete(name);
            else next.set(name, 'false');
          } else if ((FLAGS as readonly string[]).includes(name)) {
            if (value) next.set(name, '1');
            else next.delete(name);
          } else {
            const list = value as readonly string[];
            if (list.length) next.set(name, list.join(','));
            else next.delete(name);
          }
        }
        return next;
      }),
    [setParams],
  );
  const clear = useCallback(
    () => setParams(new URLSearchParams()),
    [setParams],
  );
  return {
    filters,
    query,
    read,
    update,
    clear,
    exporting: exportFilters(query),
  };
}

function Warn({ label }: { readonly label: string }): ReactElement {
  return (
    <AlertTriangleIcon
      role='img'
      aria-label={label}
      className='mr-1 inline size-4 align-text-bottom text-destructive'
    />
  );
}

function AccountName({
  row,
  indent,
  open,
  onToggle,
  href,
}: {
  readonly row: TrialRow;
  readonly indent: number;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly href: string;
}): ReactElement {
  const { t } = useTranslation();
  const Icon = open ? ChevronDownIcon : ChevronRightIcon;
  const label = [row.number, row.name].filter(Boolean).join(' ');
  return (
    <span
      className='flex min-w-0 items-start gap-1'
      style={{ paddingInlineStart: `${indent * 16}px` }}
    >
      {row.isGroup ? (
        <button
          type='button'
          aria-expanded={open}
          aria-label={t(
            open
              ? 'accountingReports.group.collapse'
              : 'accountingReports.group.expand',
            { name: label },
          )}
          className='-my-1 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:size-11'
          onClick={onToggle}
        >
          <Icon className='size-4' aria-hidden />
        </button>
      ) : (
        <span
          className='inline-block size-8 shrink-0 pointer-coarse:size-11'
          aria-hidden
        />
      )}
      <span className='min-w-0 self-center'>
        {row.number ? (
          <Link
            to={href}
            data-slot='account-link'
            className={cn(
              'underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              row.isGroup ? 'font-semibold' : 'font-medium',
            )}
          >
            <span className='tabular-nums'>{row.number}</span>{' '}
            <span className={cn(!row.isGroup && 'font-normal')}>{row.name}</span>
          </Link>
        ) : (
          <span className='font-semibold'>{row.name}</span>
        )}
      </span>
    </span>
  );
}

function Money({
  value,
  format,
  strong,
}: {
  readonly value: number;
  readonly format: ReportFormat;
  readonly strong?: boolean;
}): ReactElement {
  return (
    <span className={cn('tabular-nums', strong && 'font-medium')}>
      {format.moneyOrDash(value)}
    </span>
  );
}

interface TreeProps {
  readonly rows: readonly TrialRow[];
  readonly total: TrialTotal;
  readonly unbalanced: TrialResult['unbalanced'];
  readonly open: ReadonlySet<string>;
  readonly onToggle: (id: string) => void;
  readonly hrefOf: (row: TrialRow) => string;
}

function TrialTable({
  rows,
  total,
  unbalanced,
  open,
  onToggle,
  hrefOf,
}: TreeProps): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const head = 'sticky top-0 z-[2]';
  const num = `${head} text-right`;
  const warn = t('accountingReports.trial.unbalancedCell');
  const totals = [
    [total.openingDebit, unbalanced.opening],
    [total.openingCredit, unbalanced.opening],
    [total.debit, unbalanced.period],
    [total.credit, unbalanced.period],
    [total.closingDebit, unbalanced.closing],
    [total.closingCredit, unbalanced.closing],
  ] as const;
  return (
    <div
      data-slot='trial-table'
      className='[&_[data-slot=table-container]]:overflow-x-clip'
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead rowSpan={2} className={`${head} align-bottom`}>
              {t('accountingReports.trial.account')}
            </TableHead>
            <TableHead colSpan={2} className={`${head} text-center`}>
              {t('accountingReports.trial.opening')}
            </TableHead>
            <TableHead colSpan={2} className={`${head} text-center`}>
              {t('accountingReports.trial.period')}
            </TableHead>
            <TableHead colSpan={2} className={`${head} text-center`}>
              {t('accountingReports.trial.closing')}
            </TableHead>
          </TableRow>
          <TableRow>
            {(['a', 'b', 'c'] as const).flatMap((group) => [
              <TableHead key={`d${group}`} className={`${num} top-[30px]`}>
                {t('accountingReports.debit')}
              </TableHead>,
              <TableHead key={`c${group}`} className={`${num} top-[30px]`}>
                {t('accountingReports.credit')}
              </TableHead>,
            ])}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow
              key={row.account}
              data-slot='trial-row'
              data-account={row.number ?? ''}
            >
              <TableCell className='whitespace-normal'>
                <AccountName
                  row={row}
                  indent={row.indent}
                  open={open.has(row.account)}
                  onToggle={() => onToggle(row.account)}
                  href={hrefOf(row)}
                />
              </TableCell>
              {[
                row.openingDebit,
                row.openingCredit,
                row.debit,
                row.credit,
                row.closingDebit,
                row.closingCredit,
              ].map((value, index) => (
                // eslint-disable-next-line @eslint-react/no-array-index-key -- six fixed columns, never reordered
                <TableCell key={index} className='text-right'>
                  <Money value={value} format={format} strong={row.isGroup} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow
            data-slot='trial-total'
            className='border-t-2 bg-muted/50 font-semibold'
          >
            <TableCell>{t('accountingReports.trial.total')}</TableCell>
            {totals.map(([value, bad], index) => (
              <TableCell
                // eslint-disable-next-line @eslint-react/no-array-index-key -- six fixed columns, never reordered
                key={index}
                className='text-right tabular-nums'
                data-unbalanced={bad || undefined}
              >
                {bad ? <Warn label={warn} /> : null}
                {format.money(value)}
              </TableCell>
            ))}
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  );
}

function AmountGrid({
  figures,
  bad,
}: {
  readonly figures: TrialTotal;
  readonly bad?: TrialResult['unbalanced'];
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const lines = [
    ['opening', figures.openingDebit, figures.openingCredit, bad?.opening],
    ['period', figures.debit, figures.credit, bad?.period],
    ['closing', figures.closingDebit, figures.closingCredit, bad?.closing],
  ] as const;
  return (
    <div className='mt-1 grid grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-sm font-normal'>
      <span />
      <span className='text-right text-xs text-muted-foreground'>
        {t('accountingReports.debit')}
      </span>
      <span className='text-right text-xs text-muted-foreground'>
        {t('accountingReports.credit')}
      </span>
      {lines.map(([key, debit, credit, wrong]) => (
        <div key={key} className='contents'>
          <span className='text-xs text-muted-foreground'>
            {t(`accountingReports.trial.${key}`)}
          </span>
          <span className='text-right tabular-nums'>
            {wrong ? (
              <Warn label={t('accountingReports.trial.unbalancedCell')} />
            ) : null}
            {format.moneyOrDash(debit)}
          </span>
          <span className='text-right tabular-nums'>
            {format.moneyOrDash(credit)}
          </span>
        </div>
      ))}
    </div>
  );
}

function TrialCards({
  rows,
  total,
  unbalanced,
  open,
  onToggle,
  hrefOf,
}: TreeProps): ReactElement {
  const { t } = useTranslation();
  return (
    <ul data-slot='trial-cards' className='flex flex-col gap-2'>
      {rows.map((row) => (
        <li
          key={row.account}
          data-slot='trial-row'
          data-account={row.number ?? ''}
          className='rounded-lg border bg-card p-3'
          style={{ marginInlineStart: `${row.indent * 12}px` }}
        >
          <AccountName
            row={row}
            indent={0}
            open={open.has(row.account)}
            onToggle={() => onToggle(row.account)}
            href={hrefOf(row)}
          />
          <AmountGrid
            figures={{
              openingDebit: row.openingDebit,
              openingCredit: row.openingCredit,
              debit: row.debit,
              credit: row.credit,
              closingDebit: row.closingDebit,
              closingCredit: row.closingCredit,
            }}
          />
        </li>
      ))}
      <li
        data-slot='trial-total'
        className='rounded-lg bg-muted/60 p-3 font-semibold'
      >
        {t('accountingReports.trial.total')}
        <AmountGrid figures={total} bad={unbalanced} />
      </li>
    </ul>
  );
}

function ProfitLossStrip({
  unbalanced,
  on,
  onChange,
}: {
  readonly unbalanced: TrialResult['unbalanced'];
  readonly on: boolean;
  readonly onChange: (on: boolean) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const off = unbalanced.opening || unbalanced.closing || unbalanced.period;
  if (!off && !on) return null;
  return (
    <Alert
      data-slot='trial-unbalanced'
      variant={off ? 'destructive' : 'default'}
    >
      <AlertTriangleIcon aria-hidden />
      <AlertTitle>
        {off
          ? t('accountingReports.trial.unbalancedTitle')
          : t('accountingReports.trial.profitLossOnTitle')}
      </AlertTitle>
      <AlertDescription className='flex flex-col gap-3 text-foreground'>
        <span>
          {off
            ? t('accountingReports.trial.unbalancedText')
            : t('accountingReports.trial.profitLossOnText')}
        </span>
        <TouchSwitch
          id='trial-unclosed'
          checked={on}
          onCheckedChange={onChange}
          label={t('accountingReports.filters.showUnclosed')}
        />
      </AlertDescription>
    </Alert>
  );
}

export function TrialBalancePage(): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const screen = useTrialScreen();
  const { filters } = screen;
  const presets = usePeriodPresets({ periodGroups: ['past', 'current'] });
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const exporter = useReportExport(
    'trialBalance',
    screen.exporting,
    t('accountingReports.trialBalance.title'),
  );
  const result = screen.read.pages[0];
  const [chosen, setChosen] = useState<ReadonlySet<string> | undefined>();
  const open = useMemo(
    () => chosen ?? (result ? defaultOpen(result.rows) : new Set<string>()),
    [chosen, result],
  );
  const shown = useMemo(
    () => (result ? visibleRows(result.rows, open) : []),
    [result, open],
  );
  const here = useResolvedPath('.').pathname;
  const hrefOf = (row: TrialRow): string =>
    `${here.replace(/trial-balance\/?$/u, 'general-ledger')}?${new URLSearchParams(
      {
        from: result?.from ?? filters.from,
        to: result?.to ?? filters.to,
        accounts: row.account,
      },
    )}`;
  const toggle = (id: string) => {
    const next = new Set(open);
    if (!next.delete(id)) next.add(id);
    setChosen(next);
  };
  const groups =
    result?.rows.filter((row) => row.isGroup).map((row) => row.account) ?? [];
  const empty =
    screen.read.status === 'ready' && (result?.rows.length ?? 0) === 0;
  const cards = width > 0 && width < TABLE_MIN_WIDTH;
  const active =
    [
      filters.showZeroValues,
      // Net is the default: it counts as a change from the first view only when it is off.
      !filters.showNetValues,
      filters.showOpeningEntries,
    ].filter(Boolean).length + (filters.costCenters.length ? 1 : 0);
  const costCenters = (
    <ChipPicker
      label={t('accountingReports.filters.costCenters')}
      noun={t('accountingReports.filters.costCenterNoun')}
      source='accounting/options/costCenter'
      ids={filters.costCenters}
      onChange={(ids) => screen.update({ costCenters: ids })}
      icon={Landmark}
      addText={t('accountingReports.filters.addCostCenter')}
    />
  );
  const zero = (
    <SwitchFilter
      label={t('accountingReports.filters.showZero')}
      checked={filters.showZeroValues}
      onChange={(showZeroValues) => screen.update({ showZeroValues })}
    />
  );
  const net = (
    <SwitchFilter
      label={t('accountingReports.filters.showNet')}
      checked={filters.showNetValues}
      onChange={(showNetValues) => screen.update({ showNetValues })}
    />
  );
  const opening = (
    <SwitchFilter
      label={t('accountingReports.filters.showOpeningTrial')}
      checked={filters.showOpeningEntries}
      onChange={(showOpeningEntries) => screen.update({ showOpeningEntries })}
    />
  );
  return (
    <ReportPage
      title={t('accountingReports.trialBalance.title')}
      description={t('accountingReports.trialBalance.description')}
      icon={ScaleIcon}
      readings={[
        {
          term: t('accountingReports.reading.debit'),
          meaning: t('accountingReports.reading.debitMeaning'),
        },
        {
          term: t('accountingReports.reading.credit'),
          meaning: t('accountingReports.reading.creditMeaning'),
        },
        {
          term: t('accountingReports.reading.opening'),
          meaning: t('accountingReports.trial.openingMeaning'),
        },
        {
          term: t('accountingReports.trial.period'),
          meaning: t('accountingReports.trial.periodMeaning'),
        },
        {
          term: t('accountingReports.trial.balancedTerm'),
          meaning: t('accountingReports.trial.balancedMeaning'),
        },
      ]}
      exporting={exporter.button}
      filterBar={
        <FoldingFilterBar
          unfoldAt='lg'
          range={
            <span className='flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:flex-1'>
              <DateRangeField
                className='w-full sm:w-72'
                label={t('accountingReports.filters.range')}
                from={filters.from}
                to={filters.to}
                presets={presets}
                onChange={(from, to) => screen.update({ from, to })}
              />
              {/* While the cost centres are folded behind "Lọc", they stay in view as chips. */}
              {filters.costCenters.length ? (
                <span
                  data-slot='report-folded-chips'
                  className='flex w-full flex-wrap gap-1.5 @min-[66rem]/log:hidden'
                >
                  <ChipList
                    label={t('accountingReports.filters.costCenters')}
                    source='accounting/options/costCenter'
                    ids={filters.costCenters}
                    onChange={(ids) => screen.update({ costCenters: ids })}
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
            {
              key: 'zero',
              label: t('accountingReports.filters.showZeroTitle'),
              inline: zero,
              panel: zero,
            },
            {
              key: 'net',
              label: t('accountingReports.filters.showNetTitle'),
              inline: net,
              panel: net,
            },
            {
              key: 'opening',
              label: t('accountingReports.filters.showOpeningTitle'),
              inline: opening,
              panel: opening,
            },
          ]}
          active={active}
          filtered={active > 0 || filters.showUnclosedProfitLoss}
          onClearFolded={() =>
            screen.update({
              costCenters: [],
              showZeroValues: false,
              showNetValues: true,
              showOpeningEntries: false,
            })
          }
          onClear={screen.clear}
        />
      }
    >
      <div
        ref={ref}
        data-slot='trial-body'
        className='flex min-w-0 flex-col gap-4'
      >
        {result ? (
          <p data-slot='trial-year' className='text-sm text-muted-foreground'>
            {t('accountingReports.trial.year', {
              year: result.fiscalYear.name,
              from: format.date(result.from),
              to: format.date(result.to),
            })}
            {result.clamped ? ` ${t('accountingReports.trial.clamped')}` : ''}
          </p>
        ) : null}
        {result ? (
          <ProfitLossStrip
            unbalanced={result.unbalanced}
            on={filters.showUnclosedProfitLoss}
            onChange={(showUnclosedProfitLoss) =>
              screen.update({ showUnclosedProfitLoss })
            }
          />
        ) : null}
        {result && !empty ? (
          <div className='flex flex-wrap gap-2'>
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => setChosen(new Set(groups))}
            >
              {t('accountingReports.trial.expandAll')}
            </Button>
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => setChosen(new Set())}
            >
              {t('accountingReports.trial.collapseAll')}
            </Button>
          </div>
        ) : null}
        <ReportState
          report={screen.read}
          empty={empty}
          emptyTitle={t('accountingReports.trial.emptyTitle')}
          summary={t('accountingReports.trial.emptyText')}
          onClearFilters={screen.clear}
          onExport={exporter.start}
        >
          {result ? (
            cards ? (
              <TrialCards
                rows={shown}
                total={result.total}
                unbalanced={result.unbalanced}
                open={open}
                onToggle={toggle}
                hrefOf={hrefOf}
              />
            ) : (
              <TrialTable
                rows={shown}
                total={result.total}
                unbalanced={result.unbalanced}
                open={open}
                onToggle={toggle}
                hrefOf={hrefOf}
              />
            )
          ) : null}
        </ReportState>
      </div>
      {exporter.dialog}
      <Outlet />
    </ReportPage>
  );
}
