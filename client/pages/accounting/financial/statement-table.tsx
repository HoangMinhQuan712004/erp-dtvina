import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef, Row } from '@tanstack/react-table';
import {
  AlertTriangleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
} from 'lucide-react';
import { useCallback, useMemo, type ReactElement, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { cn } from 'cn';

import {
  useReportFormat,
  type ReportFormat,
} from '#components/accounting-report/format';
import { DataTable, type DataTableTree } from '#components/data-table';

import {
  columnTitle,
  hasValue,
  rowTitle,
  type SelectedView,
  type StatementColumn,
  type StatementKind,
  type StatementRow,
} from './model.js';

/** Where a statement row's figure leads: the link of a cell, the link of the row, or nothing. */
export type StatementLink = (
  row: StatementRow,
  column: StatementColumn | null,
) => string | null;

const TOTAL_KINDS: ReadonlySet<StatementRow['kind']> = new Set([
  'total',
  'provisional',
  'totalCredit',
  'unclosed',
  'netProfit',
  'sectionTotal',
  'netChange',
  'opening',
  'closing',
]);

/** A row that sums others: it is drawn bold, on a tint. */
const isTotalRow = (row: StatementRow): boolean => TOTAL_KINDS.has(row.kind);

function Figure({
  value,
  view,
  format,
  warn,
  dash,
}: {
  readonly value: number | null | undefined;
  readonly view: SelectedView;
  readonly format: ReportFormat;
  readonly warn: boolean;
  readonly dash: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!hasValue(value)) return null;
  const text =
    view === 'report'
      ? dash
        ? format.moneyOrDash(value)
        : format.money(value)
      : `${format.money(value)}%`;
  const bad = warn && value < 0;
  return (
    <span
      className={cn(
        'whitespace-nowrap tabular-nums',
        bad && 'text-destructive',
        value === 0 && dash && 'text-muted-foreground',
      )}
      data-negative={value < 0 || undefined}
    >
      {bad ? (
        <AlertTriangleIcon
          role='img'
          aria-label={t('financial.row.lossMark')}
          className='mr-1 inline size-4 align-text-bottom'
        />
      ) : null}
      {text}
    </span>
  );
}

/**
 * The tree of a financial statement (docs/design/accounting-fields/gd2-bao-cao.md 2 to 4): the account in the first column
 * with its arrow, one column for each period, a "Tổng" column when the periods are not accumulated, and the sum rows in
 * their place among the accounts, as ERPNext's `add_total_row` puts them. A figure of an account opens its ledger for that
 * period; the row, for the whole range. On a phone each row is a card whose first line is the account and whose figures are
 * the last period in bold and the earlier ones small under it.
 */
/**
 * An account's number and name as one run of text: the space between them is a margin, because inside the `inline-flex` link of a
 * phone row a plain space between two elements is dropped ("111Tiền mặt", seen at 390px in U11-G).
 */
function AccountLabel({
  number,
  name,
  plain,
}: {
  readonly number: string;
  readonly name: string;
  readonly plain?: boolean;
}): ReactElement {
  return (
    <span className='min-w-0'>
      <span className='me-1.5 tabular-nums'>{number}</span>
      <span className={cn(plain && 'font-normal')}>{name}</span>
    </span>
  );
}

export function StatementTable({
  report,
  rows,
  columns,
  view,
  accumulated,
  open,
  onToggle,
  onOpenAll,
  onCloseAll,
  linkOf,
  tableId,
  lead,
}: {
  readonly report: StatementKind;
  readonly rows: readonly StatementRow[];
  readonly columns: readonly StatementColumn[];
  readonly view: SelectedView;
  readonly accumulated: boolean;
  readonly open: ReadonlySet<string>;
  readonly onToggle: (id: string) => void;
  readonly onOpenAll: () => void;
  readonly onCloseAll: () => void;
  readonly linkOf: StatementLink;
  readonly tableId: string;
  readonly lead?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const navigate = useNavigate();
  const showTotal = !accumulated && columns.length > 1 && view === 'report';
  const nameOf = useCallback(
    (row: StatementRow) => rowTitle(row, report, t),
    [report, t],
  );
  const heading = useCallback(
    (column: StatementColumn) =>
      columnTitle(column, {
        kind: report === 'balanceSheet' ? 'balanceSheet' : report,
        t,
      }),
    [report, t],
  );

  const defs = useMemo<ColumnDef<StatementRow>[]>(() => {
    const account: ColumnDef<StatementRow> = {
      id: 'account',
      accessorFn: (row) => row.number ?? row.name,
      header: t('financial.column.account'),
      enableSorting: false,
      meta: {
        label: t('financial.column.account'),
        wrap: true,
        fitWidth: 300,
        minWidth: 220,
      },
      cell: ({ row }) => {
        const item = row.original;
        const text = nameOf(item);
        const href = linkOf(item, null);
        const strong = item.isGroup || isTotalRow(item);
        if (item.kind === 'account' && item.number) {
          const content = (
            <AccountLabel
              number={item.number}
              name={item.name}
              plain={!strong}
            />
          );
          return href ? (
            <Link
              to={href}
              data-slot='account-link'
              onClick={(event) => event.stopPropagation()}
              className={cn(
                'pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-start pointer-coarse:py-2.5 in-data-[slot=table-cell]:pointer-coarse:-my-2.5 pointer-coarse:min-w-11 min-w-0 break-words whitespace-normal underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                strong ? 'font-semibold' : 'font-medium',
              )}
            >
              {content}
            </Link>
          ) : (
            <span className='font-semibold'>{content}</span>
          );
        }
        return (
          <span
            className={cn(
              'min-w-0 break-words whitespace-normal',
              strong ? 'font-semibold' : 'font-medium',
            )}
          >
            {href ? (
              <Link
                to={href}
                onClick={(event) => event.stopPropagation()}
                className='pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:items-start pointer-coarse:py-2.5 in-data-[slot=table-cell]:pointer-coarse:-my-2.5 underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
              >
                {text}
              </Link>
            ) : (
              text
            )}
          </span>
        );
      },
    };
    const periods = columns.map((column): ColumnDef<StatementRow> => ({
      id: `c:${column.key}`,
      accessorFn: (row) => row.values[column.key] ?? null,
      header: heading(column),
      enableSorting: false,
      meta: {
        label: heading(column),
        align: 'end',
        fitWidth: 150,
        minWidth: 120,
      },
      cell: ({ row }) => {
        const item = row.original;
        const href = item.kind === 'account' ? linkOf(item, column) : null;
        const figure = (
          <Figure
            value={item.values[column.key]}
            view={view}
            format={format}
            warn={item.warnIfNegative}
            dash={item.kind === 'account'}
          />
        );
        return href && hasValue(item.values[column.key]) ? (
          <Link
            to={href}
            data-slot='figure-link'
            onClick={(event) => event.stopPropagation()}
            className='pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-start pointer-coarse:py-2.5 in-data-[slot=table-cell]:pointer-coarse:-my-2.5 underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
          >
            {figure}
          </Link>
        ) : (
          figure
        );
      },
    }));
    const total: ColumnDef<StatementRow>[] = showTotal
      ? [
          {
            id: 'total',
            accessorFn: (row) => row.total,
            header: t('financial.column.total'),
            enableSorting: false,
            meta: {
              label: t('financial.column.total'),
              align: 'end',
              fitWidth: 150,
              minWidth: 120,
            },
            cell: ({ row }) => (
              <Figure
                value={row.original.total}
                view='report'
                format={format}
                warn={row.original.warnIfNegative}
                dash={row.original.kind === 'account'}
              />
            ),
          },
        ]
      : [];
    return [account, ...periods, ...total];
  }, [t, columns, heading, nameOf, linkOf, view, format, showTotal]);

  const tree = useMemo<DataTableTree<StatementRow>>(
    () => ({
      column: 'account',
      label: t(`financial.${report}.title`),
      row: (row) => ({
        depth: row.kind === 'account' ? row.indent : 0,
        hasChildren: row.kind === 'account' && row.isGroup,
        open: row.account ? open.has(row.account) : false,
        label: nameOf(row),
      }),
      onToggle: (row) => {
        if (row.account) onToggle(row.account);
      },
      onOpenAll,
      onCloseAll,
    }),
    [t, report, open, nameOf, onToggle, onOpenAll, onCloseAll],
  );

  const renderCard = useCallback(
    (tableRow: Row<StatementRow>): ReactNode => {
      const item = tableRow.original;
      const last = columns.at(-1);
      const earlier = columns.slice(0, -1).reverse();
      const href = linkOf(item, null);
      const name = nameOf(item);
      const strong = item.isGroup || isTotalRow(item);
      return (
        <div
          data-slot='statement-row'
          data-account={item.number ?? ''}
          data-total={isTotalRow(item) || undefined}
          className={cn(
            'rounded-lg border bg-card p-3 text-14',
            isTotalRow(item) && 'bg-muted/60',
          )}
          style={{
            marginInlineStart: `${(item.kind === 'account' ? item.indent : 0) * 12}px`,
          }}
        >
          <div className='flex items-start gap-1'>
            {item.kind === 'account' && item.isGroup && item.account ? (
              <button
                type='button'
                aria-expanded={open.has(item.account)}
                aria-label={t(
                  open.has(item.account)
                    ? 'accountingReports.group.collapse'
                    : 'accountingReports.group.expand',
                  { name },
                )}
                className='-my-1 -ml-1 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground'
                onClick={() => onToggle(item.account!)}
              >
                {open.has(item.account) ? (
                  <ChevronDownIcon className='size-4' aria-hidden />
                ) : (
                  <ChevronRightIcon className='size-4' aria-hidden />
                )}
              </button>
            ) : null}
            <div className='flex min-w-0 flex-1 flex-col gap-0.5'>
              <span
                className={cn(
                  'min-w-0 text-14 break-words',
                  strong ? 'font-semibold' : 'font-medium',
                )}
              >
                {href ? (
                  <Link
                    to={href}
                    className='inline-flex min-h-11 items-center underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring'
                  >
                    {item.kind === 'account' && item.number ? (
                      <AccountLabel
                        number={item.number}
                        name={item.name}
                        plain={!strong}
                      />
                    ) : (
                      name
                    )}
                  </Link>
                ) : item.kind === 'account' && item.number ? (
                  <AccountLabel number={item.number} name={item.name} />
                ) : (
                  name
                )}
              </span>
              {last ? (
                <span
                  className={cn(
                    'flex items-baseline justify-between gap-3 text-sm',
                    strong && 'font-semibold',
                  )}
                >
                  <span className='text-xs font-normal text-muted-foreground'>
                    {heading(last)}
                  </span>
                  <Figure
                    value={item.values[last.key]}
                    view={view}
                    format={format}
                    warn={item.warnIfNegative}
                    dash={item.kind === 'account'}
                  />
                </span>
              ) : null}
              {earlier.map((column) =>
                hasValue(item.values[column.key]) ? (
                  <span
                    key={column.key}
                    className='flex items-baseline justify-between gap-3 text-xs text-muted-foreground'
                  >
                    <span>{heading(column)}</span>
                    <Figure
                      value={item.values[column.key]}
                      view={view}
                      format={format}
                      warn={false}
                      dash={item.kind === 'account'}
                    />
                  </span>
                ) : null,
              )}
              {showTotal ? (
                <span className='flex items-baseline justify-between gap-3 text-xs text-muted-foreground'>
                  <span>{t('financial.column.total')}</span>
                  <Figure
                    value={item.total}
                    view='report'
                    format={format}
                    warn={false}
                    dash={item.kind === 'account'}
                  />
                </span>
              ) : null}
            </div>
          </div>
        </div>
      );
    },
    [
      columns,
      linkOf,
      nameOf,
      open,
      onToggle,
      heading,
      view,
      format,
      showTotal,
      t,
    ],
  );

  return (
    <div data-slot='statement-table'>
      <DataTable
        tableId={tableId}
        columns={defs}
        data={rows}
        pagination={false}
        getRowId={(row, index) => `${row.kind}:${row.account ?? index}`}
        getColumnLabel={(column) => column.columnDef.meta?.label ?? column.id}
        tree={tree}
        renderCard={renderCard}
        toolbar={lead ? () => lead : undefined}
        actionsColumnId={null}
        rowData={(row) => ({
          fin: isTotalRow(row) ? 'total' : row.isGroup ? 'group' : 'account',
          kind: row.kind,
        })}
        rowClickable={(row) => linkOf(row.original, null) !== null}
        onRowClick={(row) => {
          const href = linkOf(row.original, null);
          if (href) void navigate(href);
        }}
      />
    </div>
  );
}
