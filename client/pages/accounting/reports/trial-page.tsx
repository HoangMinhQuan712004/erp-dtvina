import {
  dimensionFilterCount,
  useDimensionFilters,
} from './dimension-filters.js';
import {
  FINANCE_BOOK_NAMES,
  useFinanceBookFilters,
  writeFinanceBook,
} from './finance-book-filters.js';
import { useTranslation } from '@nocobase/i18n/client';
import {
  AlertTriangleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  Landmark,
  ScaleIcon,
} from 'lucide-react';
import type {
  ColumnDef,
  OnChangeFn,
  Row,
  SortingState,
} from '@tanstack/react-table';
import {
  useCallback,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link, Outlet, useNavigate, useResolvedPath } from 'react-router';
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
  FilterChip,
  type ReportFilter,
} from '#components/accounting-report/filter-bar';
import { ReportToolbar } from '#components/accounting-report/report-toolbar';
import { useReportExport } from '#components/accounting-report/report-hooks';
import {
  DataTable,
  usePeriodPresets,
  type DataTableLine,
  type DataTableTree,
} from '#components/data-table';
import { DateRangeField } from '#components/date-range-panel';
import { useNarrow } from '#components/list-toolbar';
import { TouchSwitch } from '#components/touch-switch';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { usePageSearchParams } from '#hooks/use-page-search';

import {
  defaultOpen,
  leavesAsRoots,
  exportFilters,
  readTrialFilters,
  sortTrialRows,
  visibleRows,
  trialQuery,
  type TrialFilters,
  type TrialSort,
  type TrialResult,
  type TrialRow,
  type TrialTotal,
} from './model.js';
import { usePagedReport } from './use-report.js';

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
  const read = usePagedReport<TrialResult>(
    'accounting/reports/trialBalance',
    query,
    1,
  );
  const update = useCallback(
    (patch: TrialPatch) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        for (const [name, value] of Object.entries(patch)) {
          if (name === 'from' || name === 'to') {
            if (typeof value === 'string' && value) next.set(name, value);
            else next.delete(name);
          } else if (
            name === 'showNetValues' ||
            name === 'showGroupAccounts' ||
            name === 'withPeriodClosingEntryForOpening' ||
            name === 'withPeriodClosingEntryForCurrentPeriod'
          ) {
            // On unless the URL says otherwise (ERPNext's default), so only "off" is written.
            if (value) next.delete(name);
            else next.set(name, 'false');
          } else if ((FINANCE_BOOK_NAMES as readonly string[]).includes(name)) {
            writeFinanceBook(next, { [name]: value });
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

/** The account in the tree column: its number and name, a link to the ledger of that account. */
function AccountLink({
  row,
  href,
}: {
  readonly row: TrialRow;
  readonly href: string;
}): ReactElement {
  return row.number ? (
    <Link
      to={href}
      data-slot='account-link'
      // The row's own click goes to the same ledger; the link must not go there twice.
      onClick={(event) => event.stopPropagation()}
      className={cn(
        'min-w-0 break-words whitespace-normal underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        row.isGroup ? 'font-semibold' : 'font-medium',
      )}
    >
      <span className='tabular-nums'>{row.number}</span>{' '}
      <span className={cn(!row.isGroup && 'font-normal')}>{row.name}</span>
    </Link>
  ) : (
    <span className='font-semibold'>{row.name}</span>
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
  readonly onOpenAll: () => void;
  readonly onCloseAll: () => void;
  readonly hrefOf: (row: TrialRow) => string;
  readonly sort: TrialSort | null;
  readonly onSort: (sort: TrialSort | null) => void;
  /** The note of the year, on a phone, in the row of the table's own buttons instead of a line of its own. */
  readonly lead?: ReactNode;
}

/** The six amount columns, in the order of the two-tier head: a group's name over its Nợ and Có. */
const TRIAL_GROUPS = [
  { id: 'opening', debit: 'openingDebit', credit: 'openingCredit' },
  { id: 'period', debit: 'debit', credit: 'credit' },
  { id: 'closing', debit: 'closingDebit', credit: 'closingCredit' },
] as const;

function TrialTable({
  rows,
  total,
  unbalanced,
  open,
  onToggle,
  onOpenAll,
  onCloseAll,
  hrefOf,
  sort,
  onSort,
  lead,
}: TreeProps): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const warn = t('accountingReports.trial.unbalancedCell');
  const navigate = useNavigate();

  const columns = useMemo<ColumnDef<TrialRow>[]>(() => {
    const amount = (
      group: (typeof TRIAL_GROUPS)[number]['id'],
      side: 'debit' | 'credit',
      id: keyof TrialTotal,
    ): ColumnDef<TrialRow> => {
      const label = `${t(`accountingReports.trial.${group}`)}: ${t(`accountingReports.${side}`)}`;
      return {
        id,
        accessorFn: (row) => row[id],
        header: t(`accountingReports.${side}`),
        meta: { label, align: 'end', fitWidth: 130, minWidth: 100 },
        cell: ({ row }) => (
          <Money value={row.original[id]} format={format} strong={row.original.isGroup} />
        ),
      };
    };
    return [
      {
        id: 'account',
        accessorFn: (row) => row.number ?? row.name,
        header: t('accountingReports.trial.account'),
        meta: { label: t('accountingReports.trial.account'), wrap: true, fitWidth: 260, minWidth: 220 },
        cell: ({ row }) => <AccountLink row={row.original} href={hrefOf(row.original)} />,
      },
      ...TRIAL_GROUPS.map(
        (group): ColumnDef<TrialRow> => ({
          id: group.id,
          header: t(`accountingReports.trial.${group.id}`),
          columns: [
            amount(group.id, 'debit', group.debit),
            amount(group.id, 'credit', group.credit),
          ],
        }),
      ),
    ];
  }, [t, format, hrefOf]);

  const flags: Readonly<Partial<Record<keyof TrialTotal, boolean>>> = {
    openingDebit: unbalanced.opening,
    openingCredit: unbalanced.opening,
    debit: unbalanced.period,
    credit: unbalanced.period,
    closingDebit: unbalanced.closing,
    closingCredit: unbalanced.closing,
  };
  const bottom = useMemo<DataTableLine[]>(
    () => [
      {
        key: 'total',
        tone: 'grand',
        label: t('accountingReports.trial.total'),
        cells: Object.fromEntries(
          (Object.keys(flags) as (keyof TrialTotal)[]).map((id) => [
            id,
            <span key={id} className='tabular-nums' data-unbalanced={flags[id] || undefined}>
              {flags[id] ? <Warn label={warn} /> : null}
              {format.money(total[id])}
            </span>,
          ]),
        ),
        card: (
          <span data-slot='trial-total' className='font-semibold'>
            {t('accountingReports.trial.total')}
            <AmountGrid figures={total} bad={unbalanced} />
          </span>
        ),
        data: { line: 'total' },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `flags` is made from `unbalanced`
    [t, total, unbalanced, warn, format],
  );

  const sorting = useMemo<SortingState>(
    () => (sort ? [{ id: sort.by, desc: sort.dir === 'desc' }] : []),
    [sort],
  );
  const onSortingChange = useCallback<OnChangeFn<SortingState>>(
    (updater) => {
      const next = typeof updater === 'function' ? updater(sorting) : updater;
      const first = next[0];
      onSort(
        first
          ? { by: first.id as TrialSort['by'], dir: first.desc ? 'desc' : 'asc' }
          : null,
      );
    },
    [sorting, onSort],
  );

  const renderCard = useCallback(
    (tableRow: Row<TrialRow>): ReactNode => {
      const row = tableRow.original;
      return (
        <div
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
        </div>
      );
    },
    [open, onToggle, hrefOf],
  );

  const tree = useMemo<DataTableTree<TrialRow>>(
    () => ({
      column: 'account',
      label: t('accountingReports.trialBalance.title'),
      row: (row) => ({
        depth: row.indent,
        hasChildren: row.isGroup,
        open: open.has(row.account),
        label: [row.number, row.name].filter(Boolean).join(' '),
      }),
      onToggle: (row) => onToggle(row.account),
      onOpenAll,
      onCloseAll,
    }),
    [t, open, onToggle, onOpenAll, onCloseAll],
  );

  return (
    <div data-slot='trial-table'>
      <DataTable
        tableId='accounting.reports.trialBalance'
        columns={columns}
        data={rows}
        pagination={false}
        getRowId={(row) => row.account}
        manualSorting
        sortingState={sorting}
        onSortingChange={onSortingChange}
        getColumnLabel={(column) =>
          (column.columnDef.meta?.label) ?? column.id
        }
        tree={tree}
        bottomLines={bottom}
        renderCard={renderCard}
        toolbar={lead ? () => lead : undefined}
        actionsColumnId={null}
        rowClickable={(row) => row.original.number !== null}
        onRowClick={(row) => void navigate(hrefOf(row.original))}
      />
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
  // A card says "Nợ" and "Có" once per figure, small, in front of it (not as a header repeated in every card); a side with nothing
  // is a dash with no label, so the line is as short as what it says.
  const figure = (label: string, value: number, wrong?: boolean) => (
    <span className='flex items-baseline justify-end gap-1.5 text-right tabular-nums'>
      {value ? (
        <span className='text-xs font-normal text-muted-foreground'>{label}</span>
      ) : null}
      <span>
        {wrong ? <Warn label={t('accountingReports.trial.unbalancedCell')} /> : null}
        {format.moneyOrDash(value)}
      </span>
    </span>
  );
  return (
    <div
      data-slot='trial-amounts'
      className='mt-1 grid grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-sm font-normal'
    >
      {lines.map(([key, debit, credit, wrong]) => (
        <div key={key} className='contents'>
          <span className='text-xs text-muted-foreground'>
            {t(`accountingReports.trial.${key}`)}
          </span>
          {figure(t('accountingReports.debit'), debit, wrong)}
          {figure(t('accountingReports.credit'), credit)}
        </div>
      ))}
    </div>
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
  const narrow = useNarrow();
  const { t } = useTranslation();
  const format = useReportFormat();
  const screen = useTrialScreen();
  const { filters } = screen;
  const presets = usePeriodPresets({ periodGroups: ['past', 'current'] });
  const exporter = useReportExport(
    'trialBalance',
    screen.exporting,
    t('accountingReports.trialBalance.title'),
    { refresh: screen.read.retry, tree: true },
  );
  const result = screen.read.pages[0];
  const [chosen, setChosen] = useState<ReadonlySet<string> | undefined>();
  const open = useMemo(
    () => chosen ?? (result ? defaultOpen(result.rows) : new Set<string>()),
    [chosen, result],
  );
  // A person's sort of the columns (client side: the whole tree is here), inside each level, a parent above its children.
  const [sort, setSort] = useState<TrialSort | null>(null);
  const shown = useMemo(
    () => {
      if (!result) return [];
      // Without the group accounts the leaves have no parent on the screen: they are all roots (the server keeps their parent's id).
      const rows = filters.showGroupAccounts
        ? result.rows
        : leavesAsRoots(result.rows);
      return visibleRows(sortTrialRows(rows, sort), open);
    },
    [result, open, sort, filters.showGroupAccounts],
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
  const active =
    [
      filters.showZeroValues,
      // Net is the default: it counts as a change from the first view only when it is off.
      !filters.showNetValues,
      !filters.showGroupAccounts,
      filters.showOpeningEntries,
      !filters.withPeriodClosingEntryForOpening,
      !filters.withPeriodClosingEntryForCurrentPeriod,
    ].filter(Boolean).length +
    (filters.costCenters.length ? 1 : 0) +
    dimensionFilterCount(filters);
  const switchFilter = (
    key: string,
    title: string,
    hint: string,
    checked: boolean,
    on: boolean,
    apply: (next: boolean) => void,
    off: boolean,
    chipLabel: string,
  ): ReportFilter => ({
    key,
    kind: 'switch',
    toggle: { label: chipLabel, set: apply, value: checked },
    label: title,
    hint,
    control: <SwitchFilter label={title} checked={checked} onChange={apply} />,
    on,
    chips: <FilterChip label='' text={title} onRemove={() => apply(off)} />,
  });
  const dimensionFilters = useDimensionFilters(filters, screen.update);
  const bookFilters = useFinanceBookFilters(
    filters,
    screen.update,
    screen.read.failure?.reason === 'ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT'
      ? t('docs.errors.ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT')
      : undefined,
  );
  const secondary: ReportFilter[] = [
    {
      key: 'costCenters',
      label: t('accountingReports.filters.costCenters'),
      control: (
        <ChipPicker
          label={t('accountingReports.filters.costCenters')}
          noun={t('accountingReports.filters.costCenterNoun')}
          source='accounting/options/costCenter'
          ids={filters.costCenters}
          onChange={(ids) => screen.update({ costCenters: ids })}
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
          onChange={(ids) => screen.update({ costCenters: ids })}
          className='contents'
        />
      ),
    },
    switchFilter(
      'zero',
      t('accountingReports.filters.showZeroTitle'),
      t('accountingReports.filters.showZero'),
      filters.showZeroValues,
      filters.showZeroValues,
      (showZeroValues) => screen.update({ showZeroValues }),
      false,
      t('accountingReports.filters.showZeroTitle'),
    ),
    // Net is the first value: its chip shows while it is off, and the chip's × turns it back on.
    {
      ...switchFilter(
        'net',
        t('accountingReports.filters.showNetTitle'),
        t('accountingReports.filters.showNet'),
        filters.showNetValues,
        !filters.showNetValues,
        (showNetValues) => screen.update({ showNetValues }),
        true,
        t('accountingReports.filters.showNetTitle'),
      ),
      chips: (
        <FilterChip
          label=''
          text={t('accountingReports.filters.showNetOff')}
          onRemove={() => screen.update({ showNetValues: true })}
        />
      ),
    },
    // Group accounts are shown first: the chip shows while they are hidden, and its × shows them again.
    {
      ...switchFilter(
        'groups',
        t('accountingReports.filters.showGroupsTitle'),
        t('accountingReports.filters.showGroups'),
        filters.showGroupAccounts,
        !filters.showGroupAccounts,
        (showGroupAccounts) => screen.update({ showGroupAccounts }),
        true,
        t('accountingReports.filters.showGroupsTitle'),
      ),
      chips: (
        <FilterChip
          label=''
          text={t('accountingReports.filters.showGroupsOff')}
          onRemove={() => screen.update({ showGroupAccounts: true })}
        />
      ),
    },
    switchFilter(
      'opening',
      t('accountingReports.filters.showOpeningTitle'),
      t('accountingReports.filters.showOpeningTrial'),
      filters.showOpeningEntries,
      filters.showOpeningEntries,
      (showOpeningEntries) => screen.update({ showOpeningEntries }),
      false,
      t('accountingReports.filters.chipOpening'),
    ),
    // The period closing entries (B10): both on first; the chip shows while one is left out, and its x puts it back.
    {
      ...switchFilter(
        'closingOpening',
        t('accountingReports.filters.closingOpeningTitle'),
        t('accountingReports.filters.closingOpening'),
        filters.withPeriodClosingEntryForOpening,
        !filters.withPeriodClosingEntryForOpening,
        (withPeriodClosingEntryForOpening) =>
          screen.update({ withPeriodClosingEntryForOpening }),
        true,
        t('accountingReports.filters.chipClosingOpening'),
      ),
      chips: (
        <FilterChip
          label=''
          text={t('accountingReports.filters.closingOpeningOff')}
          onRemove={() =>
            screen.update({ withPeriodClosingEntryForOpening: true })
          }
        />
      ),
    },
    {
      ...switchFilter(
        'closingPeriod',
        t('accountingReports.filters.closingPeriodTitle'),
        t('accountingReports.filters.closingPeriod'),
        filters.withPeriodClosingEntryForCurrentPeriod,
        !filters.withPeriodClosingEntryForCurrentPeriod,
        (withPeriodClosingEntryForCurrentPeriod) =>
          screen.update({ withPeriodClosingEntryForCurrentPeriod }),
        true,
        t('accountingReports.filters.chipClosingPeriod'),
      ),
      chips: (
        <FilterChip
          label=''
          text={t('accountingReports.filters.closingPeriodOff')}
          onRemove={() =>
            screen.update({ withPeriodClosingEntryForCurrentPeriod: true })
          }
        />
      ),
    },
  ];
  const costAt = secondary.findIndex((item) => item.key === 'costCenters');
  secondary.splice(costAt + 1, 0, ...dimensionFilters, ...bookFilters);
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
        <ReportToolbar
          viewsId='accounting.reports.trialBalance.views'
          main={
            <DateRangeField
              className='w-full sm:w-72 max-sm:[&_button>svg:first-child]:hidden'
              label={t('accountingReports.filters.range')}
              from={filters.from}
              to={filters.to}
              presets={presets}
              onChange={(from, to) => screen.update({ from, to })}
            />
          }
          filters={secondary}
          filtered={active > 0 || filters.showUnclosedProfitLoss}
          onClear={screen.clear}
        />
      }
    >
      <div data-slot='trial-body' className='flex min-w-0 flex-col gap-4'>
        {result && !narrow ? (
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
        <ReportState
          report={screen.read}
          empty={empty}
          emptyTitle={t('accountingReports.trial.emptyTitle')}
          summary={t('accountingReports.trial.emptyText')}
          onClearFilters={screen.clear}
          onExport={exporter.start}
        >
          {result ? (
            <TrialTable
              rows={shown}
              total={result.total}
              unbalanced={result.unbalanced}
              open={open}
              onToggle={toggle}
              onOpenAll={() => setChosen(new Set(groups))}
              onCloseAll={() => setChosen(new Set())}
              hrefOf={hrefOf}
              sort={sort}
              onSort={setSort}
              lead={
                narrow ? (
                  <span
                    data-slot='trial-year'
                    className='min-w-0 flex-1 basis-24 text-sm text-muted-foreground'
                  >
                    {t('accountingReports.trial.yearShort', {
                      year: result.fiscalYear.name,
                    })}
                    {result.clamped ? ` ${t('accountingReports.trial.clamped')}` : ''}
                  </span>
                ) : undefined
              }
            />
          ) : null}
        </ReportState>
      </div>
      {exporter.dialog}
      <Outlet />
    </ReportPage>
  );
}
