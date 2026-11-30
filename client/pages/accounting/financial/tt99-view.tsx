import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef, Row } from '@tanstack/react-table';
import { useCallback, useMemo, type ReactElement, type ReactNode } from 'react';
import { Link, useResolvedPath } from 'react-router';
import { cn } from 'cn';

import {
  useReportFormat,
  type ReportFormat,
} from '#components/accounting-report/format';
import { DataTable } from '#components/data-table';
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

/** The rows that are checks of the engine, not lines of the form: they are left out of the table (ERPNext draws no warning boxes above a statement). */
const CHECK_CODES: ReadonlySet<string> = new Set([
  'check_balance',
  'check_pl',
  'check_cash',
  'cash_unclassified',
]);

const MAX_LEDGER_ACCOUNTS = 120;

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
  }, [t, result.columns, headings, kind, format, style, ledgerLink, plain]);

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
                {href && (item.values[column.key] ?? 0) !== 0 ? (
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
    [result.columns, headings, ledgerLink, format, style, t, plain],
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

