import type { RunResult } from '../../financial/runs.js';
import type { StatementResult } from '../../financial/statements.js';
import type { TemplateResult } from '../../financial/engine.js';
import { dayText, type OutColumn, type OutRow, type OutSource } from './model.js';
import { column, type Translate } from './sources-books.js';

/**
 * The statements built on the account tree and on the report templates (Balance Sheet, Profit and Loss, Cash Flow, the
 * Thông tư 99 statements and the gross and net profit): a tree report, so the file asks for "Include indentation".
 *
 * The words of a row that is not an account, and the names of the period columns (`column:<key>`), are the screen's: the
 * browser sends them with the request (`labels`), as a print does (`server/print/service.ts`, `reportData`).
 */
export type Labels = Readonly<Record<string, string>>;

/** A column's days as people read them (a balance sheet column is a day, the others a span of days). */
const spanOf = (
  item: { from: string; to: string },
  asAt: boolean,
): string =>
  asAt ? dayText(item.to) : `${dayText(item.from)} - ${dayText(item.to)}`;

const periodOf = (
  columns: readonly { from: string; to: string }[],
  asAt: boolean,
): string | undefined => {
  const first = columns[0];
  const last = columns[columns.length - 1];
  if (!first || !last) return undefined;
  return asAt
    ? dayText(last.to)
    : `${dayText(first.from)} - ${dayText(last.to)}`;
};

export function statementSource(
  result: StatementResult,
  title: string,
  labels: Labels,
  t: Translate,
): OutSource {
  const columns: OutColumn[] = [
    {
      key: 'name',
      label: column(t, 'account').label,
      type: 'text',
      width: 52,
      tree: true,
    },
    ...result.columns.map((item) => ({
      key: `v:${item.key}`,
      label: labels[`column:${item.key}`] ?? spanOf(item, result.report === 'balanceSheet'),
      type: 'money' as const,
    })),
    ...(result.columns.length > 1
      ? [{ key: 'total', label: t('accountingReports.rows.total'), type: 'money' as const }]
      : []),
  ];
  async function* rows(): AsyncIterable<OutRow> {
    for (const row of result.rows) {
      const cells: Record<string, string | number | null> = {
        name:
          row.kind === 'account'
            ? [row.number, row.name].filter(Boolean).join(' ')
            : (labels[row.label] ?? row.label),
        total: row.total,
      };
      for (const item of result.columns)
        cells[`v:${item.key}`] = row.values[item.key] ?? null;
      yield {
        cells,
        indent: row.kind === 'account' ? row.indent : 0,
        kind:
          row.kind === 'account'
            ? row.isGroup
              ? 'group'
              : 'row'
            : row.kind === 'section'
              ? 'group'
              : 'total',
      };
    }
  }
  const period = periodOf(result.columns, result.report === 'balanceSheet');
  return {
    title,
    tree: true,
    ...(period ? { period } : {}),
    columns,
    rows,
  };
}

export function templateSource(
  result: TemplateResult,
  title: string,
  labels: Labels,
  t: Translate,
): OutSource {
  const statutory = result.rows.some((row) => row.indicator);
  const columns: OutColumn[] = [
    ...(statutory
      ? [{ key: 'indicator', label: t('accountingReports.columns.indicator'), type: 'text' as const, width: 10 }]
      : []),
    { key: 'name', label: t('accountingReports.columns.item'), type: 'text', width: 56, tree: true },
    ...result.columns.map((item) => ({
      key: `v:${item.key}`,
      label:
        labels[`column:${item.key}`] ??
        spanOf(item, result.template.reportType === 'balanceSheet'),
      type: 'money' as const,
    })),
  ];
  async function* rows(): AsyncIterable<OutRow> {
    for (const row of result.rows) {
      // A blank row that has a name is a heading of the form: it is written with no figure.
      if (
        (row.kind === 'blank' && row.label === '') ||
        row.kind === 'columnBreak' ||
        row.kind === 'sectionBreak'
      )
        continue;
      const cells: Record<string, string | number | null> = {
        indicator: row.indicator ?? '',
        name: row.label,
      };
      for (const item of result.columns)
        cells[`v:${item.key}`] = row.values[item.key] ?? null;
      yield {
        cells,
        indent: row.indent,
        kind: row.bold ? 'group' : 'row',
      };
    }
  }
  const period = periodOf(
    result.columns,
    result.template.reportType === 'balanceSheet',
  );
  return { title, tree: true, ...(period ? { period } : {}), columns, rows };
}

export const isTemplate = (result: RunResult): result is TemplateResult =>
  result.report === 'financialStatement';
