import type { RunResult } from '../../financial/runs.js';
import type { StatementResult } from '../../financial/statements.js';
import type { TemplateResult } from '../../financial/engine.js';
import { longDay } from './frame.js';
import { FORM_SPECS, type FormSpec } from './form-specs.js';
import {
  dayText,
  type OutColumn,
  type OutForm,
  type OutRow,
  type OutSource,
} from './model.js';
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
const spanOf = (item: { from: string; to: string }, asAt: boolean): string =>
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
      label:
        labels[`column:${item.key}`] ??
        spanOf(item, result.report === 'balanceSheet'),
      type: 'money' as const,
    })),
    ...(result.columns.length > 1
      ? [
          {
            key: 'total',
            label: t('accountingReports.rows.total'),
            type: 'money' as const,
          },
        ]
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

/** The printed form of a report key (`tt99b01`, `tt133b03` with its method): none for a report of the account tree or a custom template. */
export const formSpecOf = (
  report: string,
  method: 'indirect' | 'direct' = 'indirect',
): FormSpec | undefined =>
  FORM_SPECS[report] ?? FORM_SPECS[`${report}:${method}`];

/** The form with the words of its period written in: "Tại ngày 31 tháng 12 năm 2026", "Kỳ kế toán từ ngày … đến ngày …", "Năm 2026". */
export function formOf(
  spec: FormSpec,
  period: { readonly from: string; readonly to: string },
): OutForm {
  const text =
    spec.period === 'asAt'
      ? `Tại ngày ${longDay(period.to)}`
      : spec.period === 'year'
        ? `Năm ${period.to.slice(0, 4)}`
        : `Kỳ kế toán từ ngày ${longDay(period.from)} đến ngày ${longDay(period.to)}`;
  return {
    code: spec.code,
    issued: spec.issued,
    title: spec.title,
    lines: spec.lines.map((line) =>
      line === '{period}' ? `${text}${spec.periodSuffix}` : line,
    ),
    signOff: spec.signOff,
    signers: spec.signers,
    notes: spec.notes,
  };
}

const ROMAN = ['I', 'II', 'III', 'IV'] as const;

/**
 * The header of the value columns of a form: the two columns of the circular ("Số cuối năm" and "Số đầu năm", "Năm nay" and "Năm trước"),
 * the interim forms with the quarter beside the year to date under one heading each; the engine's own names (dates) only where the
 * person asked for more columns than the form has.
 */
function formValueColumns(
  report: string | undefined,
  result: TemplateResult,
  spec: FormSpec,
  labels: Labels,
): OutColumn[] {
  const count = result.columns.length;
  const key = (item: { key: string }) => `v:${item.key}`;
  const interim = !!result.interim;
  const balance = result.template.reportType === 'balanceSheet';
  const quarterly = /^tt99b0[123][ab]$/u.test(report ?? '');
  const cumulative = /^tt99b03a/u.test(report ?? '');
  if (quarterly && interim && count >= 2)
    return result.columns.map((item, at) => {
      const second = at >= 2 || (cumulative && at >= 0);
      const group = cumulative
        ? 'Luỹ kế từ đầu năm đến cuối quí này'
        : second
          ? 'Luỹ kế từ đầu năm đến cuối quý này'
          : `Quý ${ROMAN[(result.interim?.quarter ?? 1) - 1] ?? ''}`;
      const label = balance
        ? at === 0
          ? 'Số cuối quý'
          : 'Số đầu năm'
        : at % 2 === 0
          ? 'Năm nay'
          : 'Năm trước';
      return {
        key: key(item),
        label,
        type: 'money' as const,
        ...(balance ? {} : { group }),
      };
    });
  if (count <= 2)
    return result.columns.map((item, at) => ({
      key: key(item),
      label:
        (balance
          ? at === 0
            ? 'Số cuối năm'
            : 'Số đầu năm'
          : at === 0
            ? 'Năm nay'
            : 'Năm trước') + (spec.colSuffix && at < 2 ? spec.colSuffix : ''),
      type: 'money' as const,
    }));
  return result.columns.map((item) => ({
    key: key(item),
    label: labels[`column:${item.key}`] ?? spanOf(item, balance),
    type: 'money' as const,
  }));
}

export function templateSource(
  result: TemplateResult,
  title: string,
  labels: Labels,
  t: Translate,
  /** The report key and method, to find the printed form of the circular. */
  of?: { readonly report: string; readonly method?: 'indirect' | 'direct' },
): OutSource {
  const statutory = result.rows.some((row) => row.indicator);
  const spec = of ? formSpecOf(of.report, of.method) : undefined;
  const first = result.columns[0];
  const form =
    spec && first
      ? formOf(spec, { from: first.from, to: first.to })
      : undefined;
  const columns: OutColumn[] = [
    {
      key: 'name',
      label: spec?.head || t('accountingReports.columns.item'),
      type: 'text',
      width: spec ? 44 : 52,
      tree: true,
    },
    ...(statutory
      ? [
          {
            key: 'indicator',
            label: t('accountingReports.columns.indicator'),
            type: 'text' as const,
            width: spec ? 7 : 9,
            align: 'center' as const,
          },
          {
            key: 'note',
            label: spec
              ? 'Thuyết minh'
              : t('accountingReports.columns.noteRef'),
            type: 'text' as const,
            width: spec ? 10 : 12,
            align: 'center' as const,
          },
        ]
      : []),
    // A form's columns are as wide as the page allows at full size (about 90 units on A4 portrait), so the PDF is not shrunk.
    ...(spec
      ? formValueColumns(of?.report, result, spec, labels).map((item) => ({
          ...item,
          width: 15,
        }))
      : result.columns.map((item) => ({
          key: `v:${item.key}`,
          label:
            labels[`column:${item.key}`] ??
            spanOf(item, result.template.reportType === 'balanceSheet'),
          type: 'money' as const,
        }))),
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
  return {
    title,
    tree: true,
    ...(period ? { period } : {}),
    ...(form ? { form } : {}),
    ...(statutory ? { numberRow: true } : {}),
    columns,
    rows,
  };
}

export const isTemplate = (result: RunResult): result is TemplateResult =>
  result.report === 'financialStatement';
