import { DimensionColumnText } from './dimension-cell.js';
import { useReportsBase } from './reports-base.js';
import { useDimensions } from '../dimensions/use-dimensions.js';
import { useTranslation } from '@nocobase/i18n/client';
import type {
  ColumnDef,
  OnChangeFn,
  Row,
  SortingState,
} from '@tanstack/react-table';
import { ChevronDownIcon, ChevronRightIcon } from 'lucide-react';
import { useCallback, useMemo, type ReactElement, type ReactNode } from 'react';
import type { PaginationState } from '@tanstack/react-table';
import { cn } from 'cn';
import { Link } from 'react-router';

import {
  useReportFormat,
  type ReportFormat,
} from '#components/accounting-report/format';
import { useElementWidth } from '#components/accounting-report/report-hooks';
import { DataTable, type DataTableLine } from '#components/data-table';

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
import { REPORT_PAGE_SIZES } from './use-report-paging.js';
import { useVoucherOpener, type VoucherOpener } from './voucher.js';

/**
 * The lines of a ledger report (docs/design/accounting-ui.md 8.1, 8.4) as a `DataTable`: sort by the heading, widths,
 * order, "Cấu hình cột" saved per person, sticky heads. The opening balance, a group's heading, subtotal and closing, and
 * the grand total are `DataTableLine`s around the rows, so they keep the column lines and never sort with the rows. On a
 * phone the table gives way to cards (the table's own rule: below 768px).
 *
 * The server sorts and pages by keyset, so a sort is read from the first page again. Only the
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
  /** The page and the page size on the URL, and how to move them (back to page 1 when the size changes). */
  readonly paging: {
    readonly page: number;
    readonly pageSize: number;
    readonly onChange: (next: { page?: number; pageSize?: number }) => void;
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
          {t(
            side === 'debit'
              ? 'accountingReports.debit'
              : 'accountingReports.credit',
          )}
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
  const stretch =
    stretched && 'after:absolute after:inset-0 after:content-[""]';
  if (href)
    return (
      <Link
        to={href}
        data-slot='voucher-link'
        className={cn(
          'pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-start pointer-coarse:py-2.5 in-data-[slot=table-cell]:pointer-coarse:-my-2.5 font-medium underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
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
        className={cn(
          'font-medium underline-offset-4 hover:underline',
          stretch,
        )}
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

/**
 * A name, an account and a note of a ledger are read in full (components.md "A report reads a party's name, an account's name and
 * a note in full"; record-layout rule 22): the text wraps and the row grows, it is never cut with "…" as `CutText` does for a picker.
 */
function FullText({
  text,
  children,
  className,
}: {
  readonly text: string;
  readonly children?: ReactNode;
  readonly className?: string;
}): ReactElement {
  return (
    <span className={cn('min-w-0 break-words whitespace-normal', className)}>
      {children ?? text}
    </span>
  );
}

/** The diễn giải of a line, wrapped in full (the row grows). */
function RowText({ row }: { readonly row: LedgerRow }): ReactElement | null {
  const { t } = useTranslation();
  if (!row.remarks && !row.billNo && !row.isCancelled) return null;
  const note = [
    row.remarks,
    row.billNo
      ? t('accountingReports.columns.billNo', { number: row.billNo })
      : '',
    row.isCancelled ? t('accountingReports.columns.cancelled') : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <FullText text={note}>
      {row.remarks}
      {row.billNo ? (
        <span className='ml-2 text-xs text-muted-foreground'>
          {t('accountingReports.columns.billNo', { number: row.billNo })}
        </span>
      ) : null}
      {row.isCancelled ? (
        <span className='ml-2 text-xs text-muted-foreground'>
          {t('accountingReports.columns.cancelled')}
        </span>
      ) : null}
    </FullText>
  );
}

/** The account: its number in bold, then its name, wrapped in full. */
function AccountText({ row }: { readonly row: LedgerRow }): ReactElement {
  return (
    <span className='flex min-w-0 gap-2'>
      <span className='shrink-0 font-medium tabular-nums'>
        {row.accountNumber}
      </span>
      <FullText
        className='text-muted-foreground'
        text={[row.accountNumber, row.accountName].filter(Boolean).join(' ')}
      >
        {row.accountName}
      </FullText>
    </span>
  );
}

function GroupLabel({
  item,
}: {
  readonly item: LedgerGroupLines['group'];
}): ReactElement {
  const { t } = useTranslation();
  return (
    <span className='flex min-w-0 flex-wrap items-baseline gap-x-2'>
      <span className='font-medium break-words'>{item.label}</span>
      {item.continued ? (
        <span className='text-xs text-muted-foreground'>
          {t('accountingReports.group.continued')}
        </span>
      ) : null}
      {item.sub ? (
        <span className='text-xs text-muted-foreground'>
          {t(`accountingReports.voucherTypes.${item.sub}`, {
            defaultValue: t(`accountingReports.partyTypes.${item.sub}`, {
              defaultValue: '',
            }),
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
        item.collapsed
          ? 'accountingReports.group.expand'
          : 'accountingReports.group.collapse',
        { name: item.label },
      )}
      className='-my-1 flex min-h-8 w-full items-center gap-2 rounded-md text-left focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11 pointer-coarse:py-1'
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

/**
 * How the table is laid out by the room it has (not the window's: the same screen is wide alone and narrow beside a drawer):
 * `wide` is eight columns of one line, `mid` six with the diễn giải under the voucher number, `narrow` five with the date
 * under it and the party under the account. Under 768px `DataTable` draws cards instead.
 */
type Layout = 'wide' | 'mid' | 'narrow';
// Eight one-line columns need about 1200px of room to keep the text columns from being cut; a 1440 window with the side
// bar open gives the table about 1094px, which is the two-line layout (measured 2026-11-29: 25 % of the cells were cut
// at 1094px in the eight-column layout, docs/design/accounting-ui.md "Làm lại 3").
const layoutOf = (width: number): Layout =>
  width === 0 || width >= 1200 ? 'wide' : width >= 880 ? 'mid' : 'narrow';

export function LedgerResult(props: LedgerViewProps): ReactElement {
  const sellerReports = useReportsBase() === 'sales';
  const { view, kind, sort, onSort, onToggle, paging } = props;
  const { t } = useTranslation();
  const format = useReportFormat();
  const opener = useVoucherOpener();
  const parts = useMemo(() => ledgerParts(view), [view]);
  const hideBalance = breaksBalance(sort);
  const [placeRef, width, placeKnown] = useElementWidth<HTMLDivElement>();
  const layout = layoutOf(width);
  const { active: dimensions } = useDimensions();

  const columns = useMemo<ColumnDef<LedgerRow>[]>(() => {
    const rows = view.allRows;
    const account =
      view.groupBy !== 'account' &&
      (kind === 'generalLedger' ||
        new Set(rows.map((row) => row.account)).size > 1);
    const party = view.groupBy !== 'party' && rows.some((row) => row.party);
    const head = (key: string) => t(`accountingReports.columns.${key}`);
    const amount = (key: 'debit' | 'credit'): ColumnDef<LedgerRow> => ({
      id: key,
      accessorFn: (row) => row[key],
      header: head(key),
      meta: { label: head(key), align: 'end', fitWidth: 112, minWidth: 100 },
      cell: ({ row }) => format.moneyOrDash(row.original[key]),
    });
    const dateText = (row: LedgerRow) => (
      <span className='tabular-nums'>{format.date(row.postingDate)}</span>
    );
    const list: ColumnDef<LedgerRow>[] = [];
    if (layout !== 'narrow')
      list.push({
        id: 'date',
        accessorFn: (row) => row.postingDate,
        header: head('date'),
        meta: { label: head('date'), fitWidth: 92, plain: true },
        cell: ({ row }) => dateText(row.original),
      });
    list.push({
      id: 'voucher',
      accessorFn: (row) => row.voucherNumber ?? row.voucherNo,
      header: head('voucher'),
      meta: {
        label: head('voucher'),
        fitWidth: layout === 'wide' ? 150 : 170,
        // The voucher number is short; its diễn giải line (mid) is cut, so the column gives its room to the account.
        minWidth: 140,
        wrap: true,
        plain: true,
      },
      cell: ({ row }) => (
        // The column asks for no more than 22rem: a long diễn giải wraps inside it, so Ngày, Chứng từ, Tài khoản and the three
        // figures stand together at 1440 without a sideways scroll (wave 5b, coordinator).
        <span className='flex max-w-[22rem] min-w-0 flex-col'>
          {/* The prefix of the number (HDB-, PTT-) says the kind; the full name is in `title`. */}
          <span title={opener.typeName(row.original.voucherType)}>
            <VoucherNumber row={row.original} opener={opener} />
          </span>
          {layout === 'mid' ? <RowText row={row.original} /> : null}
          {layout === 'narrow' ? dateText(row.original) : null}
        </span>
      ),
    });
    if (layout === 'wide')
      list.push({
        id: 'remarks',
        accessorFn: (row) => row.remarks ?? '',
        header: head('remarks'),
        // Grows first (the table gives spare room to a `wrap` column up to its limit), shrinks last-but-one, one line.
        meta: {
          label: head('remarks'),
          wrap: true,
          autoHide: 1,
          fitWidth: 260,
          minWidth: 140,
          plain: true,
        },
        cell: ({ row }) => <RowText row={row.original} />,
      });
    if (account)
      list.push({
        id: 'account',
        accessorFn: (row) => row.accountNumber ?? '',
        header: head('account'),
        meta: {
          label: head('account'),
          wrap: true,
          fitWidth: layout === 'wide' ? 240 : 230,
          minWidth: 220,
          plain: true,
        },
        cell: ({ row }) => (
          <span className='flex min-w-0 flex-col'>
            <AccountText row={row.original} />
            {layout !== 'wide' &&
            row.original.partyName &&
            view.groupBy !== 'party' ? (
              <FullText
                className='text-xs text-muted-foreground'
                text={row.original.partyName}
              />
            ) : null}
          </span>
        ),
      });
    if (party && layout === 'wide')
      list.push({
        id: 'party',
        accessorFn: (row) => row.partyName ?? '',
        header: head('party'),
        meta: {
          label: head('party'),
          wrap: true,
          autoHide: 2,
          fitWidth: 200,
          minWidth: 130,
          plain: true,
        },
        cell: ({ row }) =>
          row.original.partyName ? (
            <FullText text={row.original.partyName} />
          ) : null,
      });
    if (kind === 'generalLedger' && layout === 'wide')
      list.push({
        id: 'against',
        accessorFn: (row) => againstOf(row.against),
        header: head('against'),
        meta: {
          label: head('against'),
          wrap: true,
          autoHide: 4,
          fitWidth: 110,
          minWidth: 90,
          plain: true,
        },
        cell: ({ row }) => (
          <FullText
            className='tabular-nums'
            text={againstOf(row.original.against)}
          />
        ),
      });
    if (kind === 'partyLedger' && layout !== 'narrow')
      list.push({
        id: 'due',
        accessorFn: (row) => row.dueDate ?? '',
        header: head('due'),
        meta: { label: head('due'), autoHide: 3, fitWidth: 92, plain: true },
        cell: ({ row }) => (
          <span className='tabular-nums'>
            {row.original.dueDate ? format.date(row.original.dueDate) : ''}
          </span>
        ),
      });
    // `include_dimensions`: the project and each dimension in use, from the room of two lines up, when the server sent them.
    // The party ledger carries them too (the same report, a party filter on).
    if (
      layout !== 'narrow' &&
      rows.some((row) => row.dimensions !== undefined)
    ) {
      const named = (
        id: string,
        label: string,
        source: string,
        read: (row: LedgerRow) => string | null | undefined,
      ): ColumnDef<LedgerRow> => ({
        id,
        accessorFn: (row) => read(row) ?? '',
        header: label,
        enableSorting: false,
        meta: {
          label,
          wrap: true,
          autoHide: 5,
          fitWidth: 130,
          minWidth: 100,
          plain: true,
        },
        cell: ({ row }) => (
          <DimensionColumnText source={source} id={read(row.original)} />
        ),
      });
      if (rows.some((row) => row.project))
        list.push(
          named(
            'project',
            t('accounting.dimension.fields.project'),
            'accounting/reports/dimensionOptions/project',
            (row) => row.project,
          ),
        );
      for (const item of dimensions)
        if (rows.some((row) => row.dimensions?.[item.fieldname]))
          list.push(
            named(
              item.fieldname,
              item.label,
              `accounting/reports/dimensionOptions/${item.fieldname}`,
              (row) => row.dimensions?.[item.fieldname],
            ),
          );
    }
    list.push(amount('debit'), amount('credit'));
    if (!hideBalance)
      list.push({
        id: 'balance',
        accessorFn: (row) => row.balance,
        header: head('balance'),
        enableSorting: false,
        meta: {
          label: head('balance'),
          align: 'end',
          fitWidth: 164,
          minWidth: 150,
        },
        cell: ({ row }) => (
          <Balance value={row.original.balance} format={format} />
        ),
      });
    return list;
  }, [
    view.allRows,
    view.groupBy,
    kind,
    hideBalance,
    layout,
    dimensions,
    t,
    format,
    opener,
  ]);

  const sortable =
    view.groupBy === 'voucher' ? VOUCHER_SORT_KEYS : LEDGER_SORT_KEYS;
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

  const balanceCell = (value: DrCr): ReactNode => (
    <Balance value={netOf(value)} format={format} className='font-medium' />
  );
  const openingLine = (key: string, amount: DrCr): DataTableLine => ({
    key,
    tone: 'plain',
    label: t('accountingReports.rows.opening'),
    cells: { balance: balanceCell(amount) },
    data: { line: 'opening' },
  });

  // Above an ungrouped ledger: the opening balance, on page 1 only. Nothing under it: the strip has the totals.
  const top = useMemo<DataTableLine[]>(
    () =>
      !hideBalance && parts.opening
        ? [openingLine('opening:all', parts.opening)]
        : [],
    // eslint-disable-next-line @eslint-react/exhaustive-deps, react-hooks/exhaustive-deps -- the line builder only reads `t` and `format`
    [parts.opening, hideBalance, format, t],
  );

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
              // The head of a group carries its figures, so a group takes one line and no foot of its own.
              const lines: DataTableLine[] = [
                {
                  key: `group:${key}`,
                  tone: 'group',
                  label: <GroupToggle item={item} onToggle={onToggle} />,
                  cells: {
                    ...(item.total
                      ? {
                          debit: format.money(item.total.debit),
                          credit: format.money(item.total.credit),
                        }
                      : {}),
                    ...(!hideBalance && item.closing
                      ? { balance: balanceCell(item.closing) }
                      : {}),
                  },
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
                        <ChevronRightIcon
                          aria-hidden
                          className='size-4 shrink-0 text-muted-foreground'
                        />
                      ) : (
                        <ChevronDownIcon
                          aria-hidden
                          className='size-4 shrink-0 text-muted-foreground'
                        />
                      )}
                      <span className='min-w-0 flex-1'>
                        <GroupLabel item={item} />
                      </span>
                      {!hideBalance && item.closing ? (
                        <span className='flex flex-col items-end text-sm'>
                          <Balance
                            value={netOf(item.closing)}
                            format={format}
                            className='font-medium'
                          />
                          <span className='text-xs font-normal text-muted-foreground'>
                            {t('accountingReports.rows.closing')}
                          </span>
                        </span>
                      ) : null}
                    </button>
                  ),
                },
              ];
              if (!hideBalance && own.opening && !item.collapsed)
                lines.push(openingLine(`opening:${key}`, own.opening));
              return lines;
            },
          }
        : undefined,
    // eslint-disable-next-line @eslint-react/exhaustive-deps, react-hooks/exhaustive-deps -- the line builders only read `t` and `format`
    [parts, props.collapsed, hideBalance, onToggle, format, t],
  );

  /** The project and the dimensions of a line on its phone card, one small "name: value" line each (a card has no columns). */
  const cardDimensions = useCallback(
    (row: LedgerRow): ReactNode => {
      const entries: {
        key: string;
        label: string;
        source: string;
        id: string;
      }[] = [];
      if (row.project)
        entries.push({
          key: 'project',
          label: t('accounting.dimension.fields.project'),
          source: 'accounting/reports/dimensionOptions/project',
          id: row.project,
        });
      for (const item of dimensions) {
        const id = row.dimensions?.[item.fieldname];
        if (id)
          entries.push({
            key: item.fieldname,
            label: item.label,
            source: `accounting/reports/dimensionOptions/${item.fieldname}`,
            id,
          });
      }
      return entries.length ? (
        <span
          data-slot='ledger-card-dimensions'
          className='flex flex-col gap-0.5 text-xs text-muted-foreground'
        >
          {entries.map((entry) => (
            <span key={entry.key} className='flex min-w-0 gap-1'>
              <span className='shrink-0'>{entry.label}:</span>
              <DimensionColumnText source={entry.source} id={entry.id} />
            </span>
          ))}
        </span>
      ) : null;
    },
    [dimensions, t],
  );

  const renderCard = useCallback(
    (tableRow: Row<LedgerRow>): ReactNode => {
      const row = tableRow.original;
      return (
        <div
          data-slot='ledger-row'
          data-voucher-type={row.voucherType}
          className={cn(
            'relative flex flex-col gap-1 rounded-lg border bg-card p-3 text-sm',
            opener.access(row) !== 'none' && 'hover:bg-muted/40',
            row.isCancelled && 'text-muted-foreground line-through',
          )}
        >
          <span className='flex items-baseline justify-between gap-3'>
            <VoucherNumber row={row} opener={opener} stretched />
            <span className='tabular-nums text-muted-foreground'>
              {format.date(row.postingDate)}
            </span>
          </span>
          {view.groupBy !== 'account' && row.accountNumber ? (
            <span className='flex min-w-0'>
              <AccountText row={row} />
            </span>
          ) : null}
          {view.groupBy !== 'party' && row.partyName ? (
            <FullText
              className='text-xs text-muted-foreground'
              text={row.partyName}
            />
          ) : null}
          {cardDimensions(row)}
          {/* Each amount has a third of the row under its own small name, so none is ever cut. */}
          <span className='grid grid-cols-3 gap-2 pt-1'>
            <span className='flex min-w-0 flex-col'>
              <span className='text-xs text-muted-foreground'>
                {t('accountingReports.debit')}
              </span>
              <span className='tabular-nums'>
                {format.moneyOrDash(row.debit)}
              </span>
            </span>
            <span className='flex min-w-0 flex-col'>
              <span className='text-xs text-muted-foreground'>
                {t('accountingReports.credit')}
              </span>
              <span className='tabular-nums'>
                {format.moneyOrDash(row.credit)}
              </span>
            </span>
            {hideBalance ? null : (
              <span className='flex min-w-0 flex-col items-end'>
                <span className='text-xs text-muted-foreground'>
                  {t('accountingReports.columns.balance')}
                </span>
                <Balance value={row.balance} format={format} />
              </span>
            )}
          </span>
        </div>
      );
    },
    [opener, format, t, view.groupBy, hideBalance, cardDimensions],
  );

  const paginationState: PaginationState = {
    pageIndex: paging.page - 1,
    pageSize: paging.pageSize,
  };
  const onPaginationChange = useCallback<OnChangeFn<PaginationState>>(
    (updater) => {
      const next =
        typeof updater === 'function' ? updater(paginationState) : updater;
      if (next.pageSize !== paging.pageSize)
        paging.onChange({ pageSize: next.pageSize });
      else paging.onChange({ page: next.pageIndex + 1 });
    },
    // eslint-disable-next-line @eslint-react/exhaustive-deps, react-hooks/exhaustive-deps -- `paginationState` is built from `paging`
    [paging],
  );

  return (
    <div
      ref={placeRef}
      data-slot='ledger-result'
      data-layout={layout}
      className='flex min-w-0 flex-col gap-3'
    >
      {hideBalance && sort ? <BalanceNote sort={sort} onSort={onSort} /> : null}
      {kind === 'generalLedger' &&
      view.groupBy === 'voucher' &&
      dimensions.length ? (
        <p
          data-slot='ledger-dimension-note'
          className='text-[13px] leading-5 text-muted-foreground'
        >
          {t('accountingReports.rows.dimensionsNeedLines')}
        </p>
      ) : null}
      {placeKnown ? (
        <DataTable
          tableId={`accounting.reports.${kind}`}
          columns={columns}
          data={view.allRows}
          manualPagination
          numberedPages
          rowCount={view.total}
          paginationState={paginationState}
          onPaginationChange={onPaginationChange}
          pageSizeOptions={REPORT_PAGE_SIZES}
          pageBounds={{
            hasPrevious: view.hasPrevious,
            hasNext: view.hasNext,
            countCapped: view.totalCapped,
          }}
          showSelectedCount={false}
          getRowId={(row) => row.id}
          manualSorting
          sortingState={sorting}
          onSortingChange={onSortingChange}
          sortableColumns={allowed}
          getColumnLabel={(column) => column.columnDef.meta?.label ?? column.id}
          noPhoneSort={sellerReports}
          topLines={top}
          groups={groups}
          renderCard={renderCard}
          actionsColumnId={null}
          rowClickable={(row) => opener.access(row.original) !== 'none'}
          onRowClick={(row) => opener.open(row.original)}
        />
      ) : null}
    </div>
  );
}
