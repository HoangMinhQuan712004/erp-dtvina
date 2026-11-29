import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef, Row } from '@tanstack/react-table';
import { AlertTriangleIcon, ClipboardCheckIcon } from 'lucide-react';
import { useCallback, useMemo, type ReactElement, type ReactNode } from 'react';
import { Link, useResolvedPath } from 'react-router';
import { cn } from 'cn';

import {
  useReportFormat,
  type ReportFormat,
} from '#components/accounting-report/format';
import { DataTable } from '#components/data-table';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { dayText } from '#lib/day-text';

import {
  ledgerQuery,
  textOf,
  type EngineColumn,
  type TemplateResult,
  type TemplateRow,
} from './model.js';
import type { FiscalYear } from './use-financial.js';

export type Tt99Kind = 'b01' | 'b02' | 'b03';

/** The rows that are checks of the statement, not lines of the form: they are drawn as warnings above it. */
const CHECK_CODES: ReadonlySet<string> = new Set([
  'check_balance',
  'check_pl',
  'check_cash',
  'cash_unclassified',
]);

const MAX_LEDGER_ACCOUNTS = 120;

const amountOf = (
  row: TemplateRow,
  column: EngineColumn | undefined,
): number => (column ? (row.values[column.key] ?? 0) : 0);

/** A figure of the form: a negative one in brackets when the template says so, a nought as a dash. */
function formatFigure(
  value: number | null | undefined,
  format: ReportFormat,
  style: 'minus' | 'parentheses',
): string {
  if (value === null || value === undefined) return '';
  if (Math.abs(value) < 0.005) return '–';
  const text = format.money(Math.abs(value));
  if (value < 0) return style === 'parentheses' ? `(${text})` : `-${text}`;
  return text;
}

/** The heading of a column of the TT99 forms: the form's own name for it and the day or the days under it. */
function useHeadings(
  kind: Tt99Kind,
  result: TemplateResult,
  years: readonly FiscalYear[],
): Readonly<Record<string, { title: string; sub: string }>> {
  const { t } = useTranslation();
  return useMemo(() => {
    const out: Record<string, { title: string; sub: string }> = {};
    for (const column of result.columns) {
      const year = years.find((item) => item.start <= column.to && column.to <= item.end);
      const wholeYear = Boolean(
        year && column.from === year.start && column.to === year.end,
      );
      if (kind === 'b01') {
        // Số cuối năm / Số đầu năm: the first is the day asked for; the second the closing of the year before (or what
        // `compareWith` says).
        out[column.key] =
          column.role === 'main'
            ? {
                title: t(wholeYear || (year && column.to === year.end) ? 'financial.tt99.closingYear' : 'financial.tt99.closingDay'),
                sub: dayText(column.to),
              }
            : {
                title: t('financial.tt99.openingYear'),
                sub: dayText(column.to),
              };
      } else {
        out[column.key] =
          column.role === 'main'
            ? {
                title: t(wholeYear ? 'financial.tt99.thisYear' : 'financial.tt99.thisPeriod'),
                sub: `${dayText(column.from)} – ${dayText(column.to)}`,
              }
            : {
                title: t(wholeYear ? 'financial.tt99.lastYear' : 'financial.tt99.lastPeriod'),
                sub: `${dayText(column.from)} – ${dayText(column.to)}`,
              };
      }
    }
    return out;
  }, [kind, result.columns, years, t]);
}

/** "Cách tính" of a calculated line: the formula in the form's own numbers and each part, a link to the line it is. */
function Calculation({
  row,
  rows,
  column,
  text,
}: {
  readonly row: TemplateRow;
  readonly rows: readonly TemplateRow[];
  readonly column: EngineColumn;
  readonly text: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const parts = (row.drill?.parts as string[] | undefined) ?? [];
  const byCode = new Map(rows.map((item) => [item.referenceCode, item]));
  const nameOf = (code: string): string => {
    const item = byCode.get(code);
    return item?.indicator ? `[${item.indicator}]` : code.replace(/^ms_/u, '[') + (code.startsWith('ms_') ? ']' : '');
  };
  const formula = textOf(row.drill?.formula ?? row.formula).replace(
    /ms_([0-9a-z]+)/gu,
    '[$1]',
  );
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type='button'
            data-slot='calculation-trigger'
            className='-mx-1 inline-flex min-h-8 items-center rounded-sm px-1 underline decoration-dotted underline-offset-4 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:justify-end'
            aria-label={t('financial.tt99.howCalculated', {
              code: row.indicator ?? '',
            })}
          />
        }
      >
        {text}
      </PopoverTrigger>
      <PopoverContent
        align='end'
        data-slot='calculation-box'
        className='w-[min(24rem,calc(100vw-2rem))] text-sm'
      >
        <p className='font-medium'>
          {t('financial.tt99.howTitle', { code: row.indicator ?? '' })}
        </p>
        <p className='mt-1 text-muted-foreground tabular-nums'>{formula}</p>
        <ul className='mt-3 grid gap-1'>
          {parts.map((code) => {
            const item = byCode.get(code);
            return (
              <li key={code} className='flex items-baseline justify-between gap-3'>
                <button
                  type='button'
                  className='min-h-8 text-left underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11'
                  onClick={() => {
                    const target = document.querySelector<HTMLElement>(
                      `[data-code="${code}"]`,
                    );
                    target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                    target?.focus({ preventScroll: true });
                  }}
                >
                  <span className='tabular-nums'>{nameOf(code)}</span>{' '}
                  <span className='text-muted-foreground'>{item?.label ?? ''}</span>
                </button>
                <span className='tabular-nums'>
                  {item ? format.money(item.values[column.key] ?? 0) : ''}
                </span>
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** A line's name without its form numbering ("5. ") and the formula it ends with ("(20 = 10 - 11)", "{30 = 20 + 21}", "(a + b - c)"). */
const plainLabel = (label: string): string =>
  label
    .replace(/^\s*(?:\d+|[IVX]+)[.)]\s+/u, '')
    .replace(/\s*[({][^)}]*(?:=|\s[+-]\s)[^)}]*[)}]\s*$/u, '')
    .trim();

/**
 * The lines of the gross and net profit in the order ERPNext's report gives them (gd2-bao-cao.md 9.5): what is in the gross profit
 * (net revenue, cost of goods, the gross profit), then what is outside it (other expense, other income), then the net profit. The
 * seeded template is the whole of B02 with three summary lines after it; this is the cut of it that says the report. A template the
 * company changed so that these lines are no longer there is shown whole.
 */
const GROSS_NET_ORDER: readonly string[] = ['ms_10', 'ms_11', 'ms_20', 'gn_other_expense', 'gn_other_income', 'gn_net'];
function grossNetRows(rows: readonly TemplateRow[]): readonly TemplateRow[] {
  const byCode = new Map(rows.map((row) => [row.referenceCode, row] as const));
  if (!GROSS_NET_ORDER.every((code) => byCode.has(code))) return rows;
  return GROSS_NET_ORDER.map((code) => ({ ...byCode.get(code)!, indent: 0 }));
}

/**
 * B01, B02 and B03 of Thông tư 99 as the form lays them out (gd2-bao-cao.md 6.2 to 6.4): the line, its "Mã số" and two figures.
 * The form's "Thuyết minh" column has no place here: the notes statement B09 is not built, so no row has a number for it, and a
 * column empty in every row is not drawn (U11-P2). The checks the template
 * carries are not lines of the form: they are the warnings above it, naming the accounts and the amounts.
 */
export function Tt99Table({
  kind,
  result,
  years,
  tableId,
  base,
  plain = false,
}: {
  readonly kind: Tt99Kind;
  readonly result: TemplateResult;
  readonly years: readonly FiscalYear[];
  readonly tableId: string;
  /**
   * The table of the gross and net profit (R16), which ERPNext lays out as the account tree: the line and its figures, no "Mã số"
   * (that is a column of the statutory forms) and the numbering and the codes left out of a line's name ("5. Lãi gộp (20 = 10 - 11)").
   */
  readonly plain?: boolean;
  /** The reports' path when the table is shown from a page that is not next to them (a saved run's drawer). */
  readonly base?: string;
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const here = useResolvedPath('.').pathname;
  const sibling = useCallback(
    (name: string) =>
      base ? `${base}/${name}` : here.replace(/\/[^/]+\/?$/u, `/${name}`),
    [here, base],
  );
  const headings = useHeadings(kind, result, years);
  const style = result.template.negativeStyle;
  const rows = useMemo(() => {
    const own = result.rows.filter(
      (row) =>
        row.kind !== 'blank' &&
        row.kind !== 'columnBreak' &&
        row.kind !== 'sectionBreak' &&
        !CHECK_CODES.has(row.referenceCode),
    );
    return plain ? grossNetRows(own) : own;
  }, [result.rows, plain]);
  const all = result.rows;

  const ledgerLink = useCallback(
    (row: TemplateRow, column: EngineColumn): string | null => {
      const drill = row.drill;
      if (!drill) return null;
      const dims = (result.drillFilters ?? {});
      const costCenters = (dims.costCenters as string[] | undefined) ?? [];
      if (drill.screen === 'generalLedger') {
        const accounts = (drill.accounts as string[] | undefined) ?? [];
        if (!accounts.length || accounts.length > MAX_LEDGER_ACCOUNTS) return null;
        return `${sibling('general-ledger')}?${ledgerQuery({
          accounts,
          from: column.from,
          to: column.to,
          costCenters,
          excludeClosing: dims.excludeClosing === true,
        })}`;
      }
      if (drill.screen === 'source') {
        const target = (drill.columns as Record<string, Record<string, unknown> | null>)[
          column.key
        ];
        if (!target) return null;
        if (target.screen === 'aging') {
          const filters = (target.filters ?? {}) as Record<string, unknown>;
          const page = filters.side === 'credit' ? 'aging-payable' : 'aging-receivable';
          return `${sibling(page)}?${new URLSearchParams({
            reportDate: textOf(filters.asAt) || column.to,
          })}`;
        }
        if (target.screen === 'generalLedger') {
          const filters = (target.filters ?? {}) as Record<string, unknown>;
          const accounts = (filters.accounts as string[] | undefined) ?? [];
          if (!accounts.length || accounts.length > MAX_LEDGER_ACCOUNTS) return null;
          return `${sibling('general-ledger')}?${ledgerQuery({
            accounts,
            from: column.from,
            to: textOf(filters.to) || column.to,
            costCenters,
          })}`;
        }
      }
      return null;
    },
    [result.drillFilters, sibling],
  );

  const defs = useMemo<ColumnDef<TemplateRow>[]>(() => {
    const label: ColumnDef<TemplateRow> = {
      id: 'label',
      accessorFn: (row) => row.label,
      header: t('financial.tt99.item'),
      enableSorting: false,
      meta: { label: t('financial.tt99.item'), wrap: true, fitWidth: 360, minWidth: 220 },
      cell: ({ row }) => (
        <span
          className={cn(
            'block min-w-0 break-words whitespace-normal',
            row.original.bold && 'font-semibold',
            row.original.italic && 'italic',
          )}
          style={{ paddingInlineStart: `${row.original.indent * 14}px` }}
        >
          {plain ? plainLabel(row.original.label) : row.original.label}
        </span>
      ),
    };
    const code: ColumnDef<TemplateRow> = {
      id: 'code',
      accessorFn: (row) => row.indicator ?? '',
      header: t('financial.tt99.code'),
      enableSorting: false,
      meta: { label: t('financial.tt99.code'), fitWidth: 80, minWidth: 64 },
      cell: ({ row }) => (
        <span className={cn('tabular-nums', row.original.bold && 'font-semibold')}>
          {row.original.indicator ?? ''}
        </span>
      ),
    };
    const figures = result.columns.map(
      (column): ColumnDef<TemplateRow> => {
        const heading = headings[column.key];
        return {
          id: `c:${column.key}`,
          accessorFn: (row) => row.values[column.key] ?? null,
          header: () => (
            <span className='flex flex-col items-end leading-tight'>
              <span>{heading?.title}</span>
              <span className='text-xs font-normal whitespace-nowrap text-muted-foreground'>
                {heading?.sub}
              </span>
            </span>
          ),
          enableSorting: false,
          meta: {
            label: `${heading?.title ?? ''} ${heading?.sub ?? ''}`.trim(),
            align: 'end',
            fitWidth: kind === 'b01' ? 150 : 190,
            minWidth: 130,
          },
          cell: ({ row }) => {
            const item = row.original;
            const text = (
              <span
                className={cn(
                  'whitespace-nowrap tabular-nums',
                  item.bold && 'font-semibold',
                  (item.values[column.key] ?? 0) === 0 && 'text-muted-foreground',
                )}
              >
                {formatFigure(item.values[column.key], format, style)}
              </span>
            );
            if (item.drill?.screen === 'calculation')
              return <Calculation row={item} rows={all} column={column} text={text} />;
            const href = ledgerLink(item, column);
            return href && (item.values[column.key] ?? 0) !== 0 ? (
              <Link
                to={href}
                data-slot='figure-link'
                className='pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
              >
                {text}
              </Link>
            ) : (
              text
            );
          },
        };
      },
    );
    return [label, ...(plain ? [] : [code]), ...figures];
  }, [t, result.columns, headings, kind, format, style, all, ledgerLink, plain]);

  const renderCard = useCallback(
    (tableRow: Row<TemplateRow>): ReactNode => {
      const item = tableRow.original;
      return (
        <div
          data-slot='tt99-row'
          data-code={item.referenceCode}
          className={cn(
            'rounded-lg border bg-card p-3',
            item.bold && 'bg-muted/60',
          )}
          style={{ marginInlineStart: `${item.indent * 10}px` }}
        >
          <span
            className={cn(
              'flex items-baseline justify-between gap-3',
              item.bold ? 'font-semibold' : 'font-medium',
              item.italic && 'italic',
            )}
          >
            <span className='min-w-0 break-words'>{plain ? plainLabel(item.label) : item.label}</span>
            {item.indicator && !plain ? (
              <span className='shrink-0 text-xs font-normal text-muted-foreground tabular-nums'>
                {t('financial.tt99.codeShort', { code: item.indicator })}
              </span>
            ) : null}
          </span>
          {result.columns.map((column) => {
            const heading = headings[column.key];
            const text = (
              <span
                className={cn(
                  'tabular-nums',
                  item.bold && 'font-semibold',
                  (item.values[column.key] ?? 0) === 0 && 'text-muted-foreground',
                )}
              >
                {formatFigure(item.values[column.key], format, style)}
              </span>
            );
            const href = ledgerLink(item, column);
            return (
              <span
                key={column.key}
                className='mt-0.5 flex items-baseline justify-between gap-3 text-sm'
              >
                <span className='text-xs text-muted-foreground'>
                  {heading?.title} <span className='whitespace-nowrap'>{heading?.sub}</span>
                </span>
                {item.drill?.screen === 'calculation' ? (
                  <Calculation row={item} rows={all} column={column} text={text} />
                ) : href && (item.values[column.key] ?? 0) !== 0 ? (
                  <Link
                    to={href}
                    className='inline-flex min-h-11 items-center underline-offset-4 hover:underline'
                  >
                    {text}
                  </Link>
                ) : (
                  text
                )}
              </span>
            );
          })}
        </div>
      );
    },
    [result.columns, headings, ledgerLink, format, style, all, t, plain],
  );

  return (
    <div data-slot='tt99-table'>
      <DataTable
        tableId={tableId}
        columns={defs}
        data={rows}
        pagination={false}
        getRowId={(row, index) => `${row.referenceCode}:${index}`}
        getColumnLabel={(column) => column.columnDef.meta?.label ?? column.id}
        renderCard={renderCard}
        actionsColumnId={null}
        rowData={(row) => ({
          code: row.referenceCode,
          fin: row.bold ? 'total' : 'line',
        })}
      />
    </div>
  );
}

/**
 * What the checks of the template found, said in words: B01 does not balance because an account still holds a balance, the
 * statement of results disagrees with the balance sheet, the cash of B03 does not agree with the cash accounts, accounts
 * with a balance have no TT99 group, and the cash flows no rule could place ("Chưa phân loại", with the vouchers).
 * Every account named is a link to its ledger; nothing here stops the report, it says why it cannot be filed as it is.
 */
export function Tt99Checks({
  result,
  assignPath,
  base,
}: {
  readonly result: TemplateResult;
  readonly assignPath: string | null;
  readonly base?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const format = useReportFormat();
  const here = useResolvedPath('.').pathname;
  const sibling = (name: string): string =>
    base ? `${base}/${name}` : here.replace(/\/[^/]+\/?$/u, `/${name}`);
  const main = result.columns.find((column) => column.role === 'main') ?? result.columns[0];
  const checks = result.rows.filter(
    (row) => row.warning && CHECK_CODES.has(row.referenceCode) && row.referenceCode !== 'cash_unclassified',
  );
  const unclassified = result.rows.find(
    (row) => row.referenceCode === 'cash_unclassified',
  );
  const ledgerOf = (account: string, to: string): string =>
    `${sibling('general-ledger')}?${ledgerQuery({
      accounts: [account],
      from: main?.from ?? to,
      to,
    })}`;
  const temporary = result.warnings.find(
    (warning) => warning.code === 'ACCOUNTING_REPORT_TEMPORARY_ACCOUNT_BALANCE',
  );
  const unassigned = result.warnings.find(
    (warning) => warning.code === 'ACCOUNTING_REPORT_UNASSIGNED_ACCOUNTS',
  );
  const details = unclassified && main ? (unclassified.details?.[main.key] ?? []) : [];
  const unclassifiedAmount = unclassified && main ? amountOf(unclassified, main) : 0;
  const shows =
    checks.length > 0 ||
    Boolean(unassigned?.accounts.length) ||
    (unclassified !== undefined && unclassifiedAmount !== 0);
  if (!shows || !main) return null;
  return (
    <div data-slot='tt99-checks' className='flex min-w-0 flex-col gap-3'>
      {checks.map((row) => {
        const amount = amountOf(row, main);
        const compare = result.columns.find((column) => column.role !== 'main');
        const before = compare ? amountOf(row, compare) : 0;
        const accounts =
          row.referenceCode === 'check_balance' ? (temporary?.accounts ?? []) : [];
        return (
          <Alert
            key={row.referenceCode}
            variant='destructive'
            data-slot='tt99-check'
            data-check={row.referenceCode}
          >
            <AlertTriangleIcon aria-hidden />
            <AlertTitle>{t(`financial.check.${row.referenceCode}.title`)}</AlertTitle>
            <AlertDescription className='flex flex-col gap-2 text-foreground'>
              <span>
                {t(
                  `financial.check.${row.referenceCode}.${amount > 0 ? 'positive' : 'negative'}`,
                  { amount: format.money(Math.abs(amount)) },
                )}
                {before !== 0 && compare
                  ? ` ${t('financial.check.alsoBefore', {
                      amount: format.money(Math.abs(before)),
                      date: dayText(compare.to),
                    })}`
                  : ''}
              </span>
              {accounts.length ? (
                <ul className='grid gap-1'>
                  {accounts.map((account) => (
                    <li key={account.id}>
                      <Link
                        to={ledgerOf(account.id, main.to)}
                        className='inline-flex min-h-8 items-center underline underline-offset-4 pointer-coarse:min-h-11'
                      >
                        {t('financial.check.account', {
                          account: [account.number, account.name].filter(Boolean).join(' '),
                          amount: format.money(Math.abs(account.amount)),
                          side: t(
                            account.amount < 0
                              ? 'accountingReports.credit'
                              : 'accountingReports.debit',
                          ),
                        })}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
              <span className='text-muted-foreground'>
                {t(`financial.check.${row.referenceCode}.advice`)}
              </span>
            </AlertDescription>
          </Alert>
        );
      })}
      {unclassified && unclassifiedAmount !== 0 ? (
        <Alert variant='destructive' data-slot='tt99-unclassified'>
          <AlertTriangleIcon aria-hidden />
          <AlertTitle>{t('financial.check.cash_unclassified.title')}</AlertTitle>
          <AlertDescription className='flex flex-col gap-2 text-foreground'>
            <span>
              {t('financial.check.cash_unclassified.text', {
                amount: format.money(Math.abs(unclassifiedAmount)),
              })}
            </span>
            {details.length ? (
              <ul className='grid gap-1'>
                {details.map((detail, index) => (
                  <li key={`${detail.id ?? index}`}>
                    {detail.id ? (
                      <Link
                        to={`${sibling('general-ledger')}?${new URLSearchParams({
                          from: main.from,
                          to: main.to,
                          voucher: detail.id,
                        })}`}
                        className='inline-flex min-h-8 items-center underline underline-offset-4 pointer-coarse:min-h-11'
                      >
                        {detail.label} {format.money(detail.amount)}
                      </Link>
                    ) : (
                      <span>
                        {detail.label} {format.money(detail.amount)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}
      {unassigned?.accounts.length ? (
        <Alert data-slot='tt99-unassigned'>
          <AlertTriangleIcon aria-hidden />
          <AlertTitle>{t('financial.check.unassigned.title')}</AlertTitle>
          <AlertDescription className='flex flex-col gap-2 text-foreground'>
            <span>
              {t('financial.check.unassigned.text', {
                count: unassigned.accounts.length,
              })}
            </span>
            <ul className='grid gap-1'>
              {unassigned.accounts.map((account) => (
                <li key={account.id}>
                  <Link
                    to={ledgerOf(account.id, main.to)}
                    className='inline-flex min-h-8 items-center underline underline-offset-4 pointer-coarse:min-h-11'
                  >
                    {[account.number, account.name].filter(Boolean).join(' ')}{' '}
                    {format.money(Math.abs(account.amount))}
                  </Link>
                </li>
              ))}
            </ul>
            {assignPath ? (
              <Link
                to={assignPath}
                className='inline-flex min-h-8 items-center underline underline-offset-4 pointer-coarse:min-h-11'
              >
                {t('financial.check.unassigned.open')}
              </Link>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}

/** The line every statement of this module ends with: its figures are for the chief accountant to read before filing. */
export function ReviewNote({
  kind,
}: {
  readonly kind: Tt99Kind;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <p
      data-slot='review-note'
      className='flex items-start gap-2 text-sm text-muted-foreground'
    >
      <ClipboardCheckIcon className='mt-0.5 size-4 shrink-0' aria-hidden />
      <span>{t(`financial.tt99.review.${kind}`)}</span>
    </p>
  );
}

