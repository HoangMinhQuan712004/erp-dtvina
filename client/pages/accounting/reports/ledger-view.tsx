import { useTranslation } from '@nocobase/i18n/client';
import type {
  ColumnDef,
  OnChangeFn,
  Row,
  SortingState,
} from '@tanstack/react-table';
import { ChevronDownIcon, ChevronRightIcon } from 'lucide-react';
import { useCallback, useMemo, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';
import { Link } from 'react-router';

import {
  useReportFormat,
  type ReportFormat,
} from '#components/accounting-report/format';
import { DataTable, type DataTableLine } from '#components/data-table';
import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';

import {
  againstOf,
  ledgerParts,
  type LedgerGroupLines,
  type LedgerView,
} from './ledger-items.js';
import {
  breaksBalance,
  LEDGER_SORT_KEYS,
  netOf,
  VOUCHER_SORT_KEYS,
  type DrCr,
  type LedgerRow,
  type LedgerSort,
  type LedgerSortKey,
} from './model.js';
import type { ReportFailure } from './use-report.js';
import { distinguishingRanks } from './ledger-ranks.js';
import { useVoucherOpener, type VoucherOpener } from './voucher.js';

/**
 * The lines of a ledger report (docs/design/accounting-ui.md 8.1, 8.4) as a `DataTable`: sort by the heading, widths,
 * order, "Cấu hình cột" saved per person, sticky heads. The opening balance, a group's heading, subtotal and closing, and
 * the grand total are `DataTableLine`s around the rows, so they keep the column lines and never sort with the rows. On a
 * phone the table gives way to cards (the table's own rule: below 768px).
 *
 * The server sorts and pages by keyset, so a sort is read from the first page again and "Tải thêm" continues it. Only the
 * ledger's own order (date, ascending) has a running balance: under any other sort the "Số dư" column is left out and the
 * report says why (docs/design/table.md, "Báo cáo có số dư luỹ kế").
 */

export type LedgerKind = 'generalLedger' | 'partyLedger';

export interface LedgerViewProps {
  readonly view: LedgerView;
  readonly kind: LedgerKind;
  readonly collapsed: ReadonlySet<string>;
  readonly onToggle: (key: string) => void;
  readonly sort: LedgerSort | null;
  readonly onSort: (sort: LedgerSort | null) => void;
  /**
   * How many accounts and parties the filters name. A column that tells the rows apart (the account of a general ledger,
   * the party of a party ledger) must not leave by width unless the filter names exactly one, or no row says whose it is.
   */
  readonly chosen?: { readonly accounts: number; readonly parties: number };
  readonly more: {
    readonly loading: boolean;
    readonly failure: ReportFailure | undefined;
    readonly load: () => void;
  };
}

function Balance({
  value,
  format,
  className,
}: {
  readonly value: number;
  readonly format: ReportFormat;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const { text, side } = format.balance(value);
  return (
    <span className={cn('tabular-nums', className)}>
      {text}
      {side ? (
        <span className='ml-1 text-xs text-muted-foreground'>
          {t(side === 'debit' ? 'accountingReports.debit' : 'accountingReports.credit')}
        </span>
      ) : null}
    </span>
  );
}

function VoucherNumber({
  row,
  opener,
  stretched,
}: {
  readonly row: LedgerRow;
  readonly opener: VoucherOpener;
  readonly stretched?: boolean;
}): ReactElement {
  const label = row.voucherNumber ?? row.voucherNo;
  const href = opener.hrefOf(row);
  const state = opener.access(row);
  const stretch = stretched && 'after:absolute after:inset-0 after:content-[""]';
  if (href)
    return (
      <Link
        to={href}
        data-slot='voucher-link'
        className={cn(
          'font-medium underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          stretch,
        )}
      >
        {label}
      </Link>
    );
  if (state === 'denied')
    return (
      <button
        type='button'
        className={cn('font-medium underline-offset-4 hover:underline', stretch)}
        onClick={(event) => {
          event.stopPropagation();
          opener.open(row);
        }}
      >
        {label}
      </button>
    );
  return <span className='font-medium'>{label}</span>;
}

function RowText({ row }: { readonly row: LedgerRow }): ReactElement | null {
  const { t } = useTranslation();
  if (!row.remarks && !row.billNo && !row.isCancelled) return null;
  return (
    <span className='flex flex-col gap-0.5'>
      {row.remarks ? <span className='line-clamp-2 min-w-0 break-words whitespace-normal'>{row.remarks}</span> : null}
      {row.billNo ? (
        <span className='text-xs text-muted-foreground'>
          {t('accountingReports.columns.billNo', { number: row.billNo })}
        </span>
      ) : null}
      {row.isCancelled ? (
        <span className='text-xs text-muted-foreground'>
          {t('accountingReports.columns.cancelled')}
        </span>
      ) : null}
    </span>
  );
}

function AccountText({ row }: { readonly row: LedgerRow }): ReactElement {
  return (
    <span className='flex gap-2'>
      <span className='font-medium tabular-nums'>{row.accountNumber}</span>
      <span className='line-clamp-2 min-w-0 break-words whitespace-normal text-muted-foreground'>{row.accountName}</span>
    </span>
  );
}

function GroupLabel({ item }: { readonly item: LedgerGroupLines['group'] }): ReactElement {
  const { t } = useTranslation();
  return (
    <span className='flex min-w-0 flex-wrap items-baseline gap-x-2'>
      <span className='font-medium break-words'>{item.label}</span>
      {item.sub ? (
        <span className='text-xs text-muted-foreground'>
          {t(`accountingReports.voucherTypes.${item.sub}`, {
            defaultValue: t(`accountingReports.partyTypes.${item.sub}`, { defaultValue: '' }),
          })}
        </span>
      ) : null}
    </span>
  );
}

/** The fold button of a group: its arrow, its name, and how many lines hide while it is folded. */
function GroupToggle({
  item,
  onToggle,
}: {
  readonly item: LedgerGroupLines['group'];
  readonly onToggle: (key: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const Icon = item.collapsed ? ChevronRightIcon : ChevronDownIcon;
  return (
    <button
      type='button'
      aria-expanded={!item.collapsed}
      aria-label={t(
        item.collapsed ? 'accountingReports.group.expand' : 'accountingReports.group.collapse',
        { name: item.label },
      )}
      className='-my-1 flex min-h-8 w-full items-center gap-2 rounded-md text-left focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11'
      onClick={() => onToggle(item.key)}
    >
      <Icon aria-hidden className='size-4 shrink-0 text-muted-foreground' />
      <GroupLabel item={item} />
      {item.collapsed ? (
        <span className='ml-auto text-xs font-normal text-muted-foreground'>
          {t('accountingReports.group.lines', { count: item.rows })}
        </span>
      ) : null}
    </button>
  );
}

function LoadMore({ view, more }: LedgerViewProps): ReactElement | null {
  const { t, i18n } = useTranslation();
  if (!view.hasMore && !more.failure) return null;
  return (
    <div data-slot='ledger-more' className='flex flex-col items-center gap-2 py-2 text-sm text-muted-foreground'>
      <span>
        {t('accountingReports.more.shown', {
          rows: new Intl.NumberFormat(i18n.language).format(view.rows),
        })}
      </span>
      {more.failure ? (
        <span role='alert' className='text-destructive'>
          {t('accountingReports.more.failed')}
        </span>
      ) : null}
      <Button type='button' variant='outline' disabled={more.loading} onClick={more.load}>
        {more.loading ? <Spinner aria-hidden /> : null}
        {more.failure ? t('accountingReports.states.retry') : t('accountingReports.more.load')}
      </Button>
    </div>
  );
}

const SORT_NAME: Record<LedgerSortKey, string> = {
  date: 'date',
  voucher: 'voucher',
  remarks: 'remarks',
  account: 'account',
  party: 'party',
  against: 'against',
  due: 'due',
  debit: 'debit',
  credit: 'credit',
};

/** Said above the table while a sort other than the date's hides the running balance. */
function BalanceNote({
  sort,
  onSort,
}: {
  readonly sort: LedgerSort;
  readonly onSort: (sort: LedgerSort | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const column = t(`accountingReports.columns.${SORT_NAME[sort.by]}`);
  return (
    <p
      data-slot='ledger-balance-note'
      role='status'
      className='flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-muted/60 px-3 py-2 text-sm'
    >
      <span>{t('accountingReports.sort.balanceHidden', { column })}</span>
      <button
        type='button'
        className='font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring'
        onClick={() => onSort(null)}
      >
        {t('accountingReports.sort.backToDate')}
      </button>
    </p>
  );
}

export function LedgerResult(props: LedgerViewProps): ReactElement {
  const { view, kind, sort, onSort, onToggle } = props;
  const { t } = useTranslation();
  const format = useReportFormat();
  const opener = useVoucherOpener();
  const parts = useMemo(() => ledgerParts(view), [view]);
  const hideBalance = breaksBalance(sort);
  const ranks = distinguishingRanks(kind, props.chosen);

  const columns = useMemo<ColumnDef<LedgerRow>[]>(() => {
    const rows = view.allRows;
    const account =
      view.groupBy !== 'account' &&
      (kind === 'generalLedger' || new Set(rows.map((row) => row.account)).size > 1);
    const party = view.groupBy !== 'party' && rows.some((row) => row.party);
    const head = (key: string) => t(`accountingReports.columns.${key}`);
    const amount = (key: 'debit' | 'credit'): ColumnDef<LedgerRow> => ({
      id: key,
      accessorFn: (row) => row[key],
      header: head(key),
      meta: { label: head(key), align: 'end', fitWidth: 120, minWidth: 100 },
      cell: ({ row }) => format.moneyOrDash(row.original[key]),
    });
    const list: ColumnDef<LedgerRow>[] = [
      {
        id: 'date',
        accessorFn: (row) => row.postingDate,
        header: head('date'),
        meta: { label: head('date'), fitWidth: 104, plain: true },
        cell: ({ row }) => (
          <span className='tabular-nums'>{format.date(row.original.postingDate)}</span>
        ),
      },
      {
        id: 'voucher',
        accessorFn: (row) => row.voucherNumber ?? row.voucherNo,
        header: head('voucher'),
        meta: { label: head('voucher'), fitWidth: 150, plain: true },
        cell: ({ row }) => (
          <span className='flex flex-col'>
            <VoucherNumber row={row.original} opener={opener} />
            <span className='text-xs text-muted-foreground'>
              {opener.typeName(row.original.voucherType)}
            </span>
          </span>
        ),
      },
      {
        id: 'remarks',
        accessorFn: (row) => row.remarks ?? '',
        header: head('remarks'),
        meta: { label: head('remarks'), wrap: true, autoHide: 1, fitWidth: 220, minWidth: 120, plain: true },
        cell: ({ row }) => <RowText row={row.original} />,
      },
    ];
    if (account)
      list.push({
        id: 'account',
        accessorFn: (row) => row.accountNumber ?? '',
        header: head('account'),
        meta: {
          label: head('account'),
          wrap: true,
          // Under several accounts it is what says which row is whose: it stays and the remarks shrink first.
          autoHide: ranks.account,
          fitWidth: 200,
          minWidth: 140,
          plain: true,
        },
        cell: ({ row }) => <AccountText row={row.original} />,
      });
    if (party)
      list.push({
        id: 'party',
        accessorFn: (row) => row.partyName ?? '',
        header: head('party'),
        meta: {
          label: head('party'),
          wrap: true,
          autoHide: ranks.party,
          fitWidth: 180,
          minWidth: 130,
          plain: true,
        },
        cell: ({ row }) =>
          row.original.partyName ? (
            <span className='line-clamp-2 min-w-0 break-words whitespace-normal'>{row.original.partyName}</span>
          ) : null,
      });
    if (kind === 'generalLedger')
      list.push({
        id: 'against',
        accessorFn: (row) => againstOf(row.against),
        header: head('against'),
        meta: { label: head('against'), wrap: true, autoHide: 4, fitWidth: 120, minWidth: 90, plain: true },
        cell: ({ row }) => (
          <span className='tabular-nums'>{againstOf(row.original.against)}</span>
        ),
      });
    if (kind === 'partyLedger')
      list.push({
        id: 'due',
        accessorFn: (row) => row.dueDate ?? '',
        header: head('due'),
        meta: { label: head('due'), autoHide: 2, fitWidth: 104, plain: true },
        cell: ({ row }) => (
          <span className='tabular-nums'>
            {row.original.dueDate ? format.date(row.original.dueDate) : ''}
          </span>
        ),
      });
    list.push(amount('debit'), amount('credit'));
    if (!hideBalance)
      list.push({
        id: 'balance',
        accessorFn: (row) => row.balance,
        header: head('balance'),
        enableSorting: false,
        meta: { label: head('balance'), align: 'end', fitWidth: 150, minWidth: 120 },
        cell: ({ row }) => <Balance value={row.original.balance} format={format} />,
      });
    return list;
  }, [view.allRows, view.groupBy, kind, hideBalance, ranks.account, ranks.party, t, format, opener]);

  const sortable = view.groupBy === 'voucher' ? VOUCHER_SORT_KEYS : LEDGER_SORT_KEYS;
  const allowed = useMemo(
    () => sortable.filter((key) => columns.some((column) => column.id === key)),
    [sortable, columns],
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
        first && (LEDGER_SORT_KEYS as readonly string[]).includes(first.id)
          ? { by: first.id as LedgerSortKey, dir: first.desc ? 'desc' : 'asc' }
          : null,
      );
    },
    [sorting, onSort],
  );

  const labels = {
    opening: t('accountingReports.rows.opening'),
    total: t('accountingReports.rows.total'),
    closing: t('accountingReports.rows.closing'),
    grand: t('accountingReports.rows.grand'),
  };
  const balanceCell = (value: DrCr): ReactNode => (
    <Balance value={netOf(value)} format={format} className='font-medium' />
  );
  const totalLine = (
    key: string,
    tone: 'total' | 'grand',
    amount: DrCr,
  ): DataTableLine => ({
    key,
    tone,
    label: labels[tone],
    cells: {
      debit: format.money(amount.debit),
      credit: format.money(amount.credit),
    },
    data: { line: tone },
  });
  const balanceLine = (
    key: string,
    kindOfLine: 'opening' | 'closing',
    amount: DrCr,
  ): DataTableLine => ({
    key,
    tone: 'plain',
    label: labels[kindOfLine],
    cells: { balance: balanceCell(amount) },
    data: { line: kindOfLine },
  });

  // Above and under an ungrouped ledger.
  const top = useMemo<DataTableLine[]>(
    () =>
      !hideBalance && parts.opening
        ? [balanceLine('opening:all', 'opening', parts.opening)]
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the line builders only read `labels` and `format`
    [parts.opening, hideBalance, format, t],
  );
  const bottom = useMemo<DataTableLine[]>(() => {
    const lines: DataTableLine[] = [];
    if (parts.total) lines.push(totalLine('total:all', 'total', parts.total));
    if (!hideBalance && parts.closing)
      lines.push(balanceLine('closing:all', 'closing', parts.closing));
    if (parts.grand)
      lines.push(totalLine('grand:all', 'grand', parts.grand.amount));
    return lines;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the line builders only read `labels` and `format`
  }, [parts, hideBalance, format, t]);

  const groups = useMemo(
    () =>
      parts.groups.size
        ? {
            by: (row: LedgerRow) => row.group ?? '',
            collapsed: props.collapsed,
            head: (key: string): DataTableLine[] => {
              const own = parts.groups.get(key);
              if (!own) return [];
              const item = own.group;
              const lines: DataTableLine[] = [
                {
                  key: `group:${key}`,
                  tone: 'group',
                  label: <GroupToggle item={item} onToggle={onToggle} />,
                  cells:
                    !hideBalance && item.closing
                      ? { balance: balanceCell(item.closing) }
                      : undefined,
                  data: { line: 'group', group: key },
                  card: (
                    <button
                      type='button'
                      aria-expanded={!item.collapsed}
                      aria-label={t(
                        item.collapsed
                          ? 'accountingReports.group.expand'
                          : 'accountingReports.group.collapse',
                        { name: item.label },
                      )}
                      className='flex min-h-11 w-full items-center gap-2 rounded-md text-left focus-visible:outline-2 focus-visible:outline-ring'
                      onClick={() => onToggle(key)}
                    >
                      {item.collapsed ? (
                        <ChevronRightIcon aria-hidden className='size-4 shrink-0 text-muted-foreground' />
                      ) : (
                        <ChevronDownIcon aria-hidden className='size-4 shrink-0 text-muted-foreground' />
                      )}
                      <span className='min-w-0 flex-1'>
                        <GroupLabel item={item} />
                      </span>
                      {!hideBalance && item.closing ? (
                        <span className='flex flex-col items-end text-sm'>
                          <Balance value={netOf(item.closing)} format={format} className='font-medium' />
                          <span className='text-xs font-normal text-muted-foreground'>
                            {labels.closing}
                          </span>
                        </span>
                      ) : null}
                    </button>
                  ),
                },
              ];
              if (!hideBalance && own.opening && !item.collapsed)
                lines.push(balanceLine(`opening:${key}`, 'opening', own.opening));
              return lines;
            },
            foot: (key: string): DataTableLine[] => {
              const own = parts.groups.get(key);
              if (!own) return [];
              const lines: DataTableLine[] = [];
              if (own.total) lines.push(totalLine(`total:${key}`, 'total', own.total));
              if (!hideBalance && own.closing)
                lines.push(balanceLine(`closing:${key}`, 'closing', own.closing));
              return lines;
            },
          }
        : undefined,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the line builders only read `labels` and `format`
    [parts, props.collapsed, hideBalance, onToggle, format, t],
  );

  const renderCard = useCallback(
    (tableRow: Row<LedgerRow>): ReactNode => {
      const row = tableRow.original;
      return (
        <div
          data-slot='ledger-row'
          data-voucher-type={row.voucherType}
          className={cn(
            'relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 rounded-lg border bg-card p-3 text-sm',
            opener.access(row) !== 'none' && 'hover:bg-muted/40',
            row.isCancelled && 'text-muted-foreground line-through',
          )}
        >
          <span className='flex min-w-0 flex-col gap-0.5'>
            <span className='flex flex-wrap items-baseline gap-x-2'>
              <span className='tabular-nums text-muted-foreground'>{format.date(row.postingDate)}</span>
              <VoucherNumber row={row} opener={opener} stretched />
            </span>
            <span className='text-xs text-muted-foreground'>{opener.typeName(row.voucherType)}</span>
            <RowText row={row} />
            {view.groupBy !== 'account' && row.accountNumber ? (
              <span className='text-xs'>
                <AccountText row={row} />
              </span>
            ) : null}
            {view.groupBy !== 'party' && row.partyName ? (
              <span className='text-xs break-words'>{row.partyName}</span>
            ) : null}
            {kind === 'partyLedger' && row.dueDate ? (
              <span className='text-xs text-muted-foreground'>
                {t('accountingReports.columns.dueOn', { date: format.date(row.dueDate) })}
              </span>
            ) : null}
          </span>
          <span className='flex min-w-28 flex-col items-end gap-0.5'>
            {row.debit ? (
              <span className='tabular-nums'>
                <span className='mr-1 text-xs text-muted-foreground'>{t('accountingReports.debit')}</span>
                {format.money(row.debit)}
              </span>
            ) : null}
            {row.credit ? (
              <span className='tabular-nums'>
                <span className='mr-1 text-xs text-muted-foreground'>{t('accountingReports.credit')}</span>
                {format.money(row.credit)}
              </span>
            ) : null}
            {hideBalance ? null : (
              <span className='text-xs text-muted-foreground'>
                {t('accountingReports.columns.balance')}: <Balance value={row.balance} format={format} />
              </span>
            )}
          </span>
        </div>
      );
    },
    [opener, format, t, kind, view.groupBy, hideBalance],
  );

  return (
    <div data-slot='ledger-result' className='flex flex-col gap-3'>
      {hideBalance && sort ? <BalanceNote sort={sort} onSort={onSort} /> : null}
      <DataTable
        tableId={`accounting.reports.${kind}`}
        columns={columns}
        data={view.allRows}
        pagination={false}
        getRowId={(row) => row.id}
        manualSorting
        sortingState={sorting}
        onSortingChange={onSortingChange}
        sortableColumns={allowed}
        getColumnLabel={(column) =>
          (column.columnDef.meta?.label) ?? column.id
        }
        topLines={top}
        bottomLines={bottom}
        groups={groups}
        renderCard={renderCard}
        actionsColumnId={null}
        rowClickable={(row) => opener.access(row.original) !== 'none'}
        onRowClick={(row) => opener.open(row.original)}
      />
      <LoadMore {...props} />
    </div>
  );
}
