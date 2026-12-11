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

import { interimHeading } from './interim.js';
import {
  ledgerQuery,
  textOf,
  type EngineColumn,
  type TemplateResult,
  type TemplateRow,
} from './model.js';
import type { FiscalYear } from './use-financial.js';

export type Tt99Kind = 'b01' | 'b02' | 'b03';

/**
 * The rows that are checks of the engine, not lines of the form. The engine no longer sends them (they are hidden rows); the list stays
 * as a second guard so a template an administrator changed cannot draw one.
 */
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
): Readonly<Record<string, { title: string; sub: string }>> {
  const { t } = useTranslation();
  return useMemo(() => {
    const out: Record<string, { title: string; sub: string }> = {};
    // The titles are the form's own, whatever the period is: B01 "Số cuối năm" / "Số đầu năm", B02 and B03 "Năm nay" / "Năm trước".
    // The day or the days of the column go under them.
    for (const column of result.columns) {
      const main = column.role === 'main';
      if (result.interim) {
        out[column.key] = interimHeading(t, result.interim, column);
        continue;
      }
      out[column.key] =
        kind === 'b01'
          ? {
              title: t(
                main
                  ? 'financial.tt99.closingYear'
                  : 'financial.tt99.openingYear',
              ),
              sub: dayText(column.to),
            }
          : {
              title: t(
                main ? 'financial.tt99.thisYear' : 'financial.tt99.lastYear',
              ),
              sub: `${dayText(column.from)} – ${dayText(column.to)}`,
            };
    }
    return out;
  }, [kind, result.columns, result.interim, t]);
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
  tableId,
  base,
}: {
  readonly kind: Tt99Kind;
  readonly result: TemplateResult;
  /** Not used any more (the titles no longer depend on the fiscal year); kept so the callers need not change. */
  readonly years?: readonly FiscalYear[];
  readonly tableId: string;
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
  const headings = useHeadings(kind, result);
  const style = result.template.negativeStyle;
  const rows = useMemo(() => {
    const own = result.rows.filter(
      (row) =>
        // A blank row that has a name is a heading of the form ("I. Lưu chuyển tiền từ hoạt động kinh doanh"): no code, no figure.
        (row.kind !== 'blank' || row.label !== '') &&
        row.kind !== 'columnBreak' &&
        row.kind !== 'sectionBreak' &&
        !CHECK_CODES.has(row.referenceCode),
    );
    return own;
  }, [result.rows]);

  const ledgerLink = useCallback(
    (row: TemplateRow, column: EngineColumn): string | null => {
      const drill = row.drill;
      if (!drill) return null;
      const dims = result.drillFilters ?? {};
      const costCenters = (dims.costCenters as string[] | undefined) ?? [];
      if (drill.screen === 'generalLedger') {
        const accounts = (drill.accounts as string[] | undefined) ?? [];
        if (!accounts.length || accounts.length > MAX_LEDGER_ACCOUNTS)
          return null;
        return `${sibling('general-ledger')}?${ledgerQuery({
          accounts,
          from: column.from,
          to: column.to,
          costCenters,
          excludeClosing: dims.excludeClosing === true,
        })}`;
      }
      if (drill.screen === 'source') {
        const target = (
          drill.columns as Record<string, Record<string, unknown> | null>
        )[column.key];
        if (!target) return null;
        if (target.screen === 'aging') {
          const filters = (target.filters ?? {}) as Record<string, unknown>;
          const page =
            filters.side === 'credit' ? 'aging-payable' : 'aging-receivable';
          return `${sibling(page)}?${new URLSearchParams({
            reportDate: textOf(filters.asAt) || column.to,
          })}`;
        }
        if (target.screen === 'generalLedger') {
          const filters = (target.filters ?? {}) as Record<string, unknown>;
          const accounts = (filters.accounts as string[] | undefined) ?? [];
          if (!accounts.length || accounts.length > MAX_LEDGER_ACCOUNTS)
            return null;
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
      meta: {
        label: t('financial.tt99.item'),
        wrap: true,
        fitWidth: 360,
        minWidth: 220,
      },
      cell: ({ row }) => (
        <span
          className={cn(
            'block min-w-0 break-words whitespace-normal',
            row.original.bold && 'font-semibold',
            row.original.italic && 'italic',
          )}
          style={{ paddingInlineStart: `${row.original.indent * 14}px` }}
        >
          {row.original.label}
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
        <span
          className={cn('tabular-nums', row.original.bold && 'font-semibold')}
        >
          {row.original.indicator ?? ''}
        </span>
      ),
    };
    const figures = result.columns.map((column): ColumnDef<TemplateRow> => {
      const heading = headings[column.key];
      return {
        id: `c:${column.key}`,
        accessorFn: (row) => row.values[column.key] ?? null,
        header: () => (
          // One line (rule 22: the head row is 30px): the title, then its period in muted 12px beside it.
          <span className='whitespace-nowrap'>
            {heading?.title}{' '}
            <span className='text-12 font-normal text-muted-foreground'>
              {heading?.sub}
            </span>
          </span>
        ),
        enableSorting: false,
        meta: {
          label: `${heading?.title ?? ''} ${heading?.sub ?? ''}`.trim(),
          align: 'end',
          // An interim form with the quarter beside the year to date has four figure columns.
          fitWidth:
            result.columns.length > 2 ? 160 : kind === 'b01' ? 200 : 210,
          minWidth: result.columns.length > 2 ? 140 : 170,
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
              className='pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-start pointer-coarse:py-2.5 in-data-[slot=table-cell]:pointer-coarse:-my-2.5 underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
            >
              {text}
            </Link>
          ) : (
            text
          );
        },
      };
    });
    return [label, code, ...figures];
  }, [t, result.columns, headings, kind, format, style, ledgerLink]);

  const renderCard = useCallback(
    (tableRow: Row<TemplateRow>): ReactNode => {
      const item = tableRow.original;
      return (
        <div
          data-slot='tt99-row'
          data-code={item.referenceCode}
          className={cn(
            'rounded-lg border bg-card p-3 text-14',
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
            <span className='min-w-0 break-words'>{item.label}</span>
            {item.indicator ? (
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
                  (item.values[column.key] ?? 0) === 0 &&
                    'text-muted-foreground',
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
                  {heading?.title}{' '}
                  <span className='whitespace-nowrap'>{heading?.sub}</span>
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
    [result.columns, headings, ledgerLink, format, style, t],
  );

  const missing = (result.warnings ?? []).find(
    (item) => item.code === 'ACCOUNTING_REPORT_MISSING_TERM_DATA',
  );
  const classify = (result.warnings ?? []).find(
    (item) => item.code === 'ACCOUNTING_REPORT_MISSING_CLASSIFICATION',
  );
  return (
    <div data-slot='tt99-table'>
      {classify && classify.accounts.length > 0 ? (
        <div
          data-slot='classification-warning'
          role='note'
          className='mb-3 rounded-lg border bg-tone-amber-surface px-3 py-2 text-sm text-tone-amber-foreground print:hidden'
        >
          <p className='font-medium'>
            {t('financial.classificationWarning.title')}
          </p>
          <ul className='mt-1 flex flex-col gap-y-0.5'>
            {classify.accounts.map((account) => (
              <li key={`${account.id}:${account.reason}`}>
                <span className='tabular-nums'>
                  {[account.number, account.name].filter(Boolean).join(' ')}
                  {': '}
                  {format.money(account.amount)}
                </span>
                {' - '}
                {t(
                  `financial.classificationWarning.${account.reason ?? 'cashFlowRole'}`,
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {missing && missing.accounts.length > 0 ? (
        <div
          data-slot='term-warning'
          role='note'
          className='mb-3 rounded-lg border bg-tone-amber-surface px-3 py-2 text-sm text-tone-amber-foreground print:hidden'
        >
          <p className='font-medium'>{t('financial.termWarning.title')}</p>
          <p className='mt-0.5'>{t('financial.termWarning.body')}</p>
          <ul className='mt-1 flex flex-wrap gap-x-4 gap-y-0.5'>
            {missing.accounts.map((account) => (
              <li key={account.id} className='tabular-nums'>
                {[account.number, account.name].filter(Boolean).join(' ')}
                {': '}
                {format.money(account.amount)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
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
