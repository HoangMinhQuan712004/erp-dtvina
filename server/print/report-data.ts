import { TT99_TEMPLATES } from '../accounting/financial/tt99-templates.js';
import type { TemplateResult } from '../accounting/financial/engine.js';
import type { StatementResult } from '../accounting/financial/statements.js';
import type { TagInfo } from './dto.js';
import type { PrintLanguage } from './language.js';
import { sheetWord } from './sheet-words.js';
import { dateParts, numberText, statementText } from './format.js';

/**
 * The reports that can be printed from a template (`.agents/rules/print.md`, "Báo cáo"): the three statements of
 * Thông tư 99 (B01-DN, B02-DN, B03-DN) and the three statements by the account tree. Each has a key, the way its figures
 * are asked for, and the tags a template may name.
 */

export interface ReportTarget {
  /** `tt99.b01`, `tt99.b02`, `tt99.b03`, `balanceSheet`, `profitAndLoss`, `cashFlow`. */
  readonly key: string;
  /** The translation key of the report's name. */
  readonly titleKey: string;
  readonly kind: 'tt99' | 'tree';
}

export const REPORT_TARGETS: readonly ReportTarget[] = [
  { key: 'tt99.b01', titleKey: 'print.reports.b01', kind: 'tt99' },
  { key: 'tt99.b02', titleKey: 'print.reports.b02', kind: 'tt99' },
  { key: 'tt99.b03', titleKey: 'print.reports.b03', kind: 'tt99' },
  { key: 'balanceSheet', titleKey: 'print.reports.balanceSheet', kind: 'tree' },
  { key: 'profitAndLoss', titleKey: 'print.reports.profitAndLoss', kind: 'tree' },
  { key: 'cashFlow', titleKey: 'print.reports.cashFlow', kind: 'tree' },
];

export const reportTarget = (key: string): ReportTarget | undefined =>
  REPORT_TARGETS.find((target) => target.key === key);

/** The tree reports show at most this many period columns on the page. */
export const TREE_COLUMNS = 4;

const TT99_KEY: Readonly<Record<string, readonly string[]>> = {
  'tt99.b01': ['B01'],
  'tt99.b02': ['B02'],
  'tt99.b03': ['B03I', 'B03D'],
};

/** The indicator codes (`ms_100`, …) of a statement, over every method it has. */
function indicatorCodes(key: string): string[] {
  const codes = new Set<string>();
  for (const seed of TT99_TEMPLATES)
    if (TT99_KEY[key]?.includes(seed.key))
      for (const row of seed.rows)
        if (row.referenceCode.startsWith('ms_')) codes.add(row.referenceCode);
  return [...codes];
}

const tag = (
  path: string,
  example: string,
  kind = 'text',
  titleKey: string | null = null,
): TagInfo => ({ tag: `{d.${path}}`, kind, titleKey, example });

/** The tags of a report, for the upload check and the "Thẻ dữ liệu" screen. */
export function reportTags(key: string): TagInfo[] {
  const target = reportTarget(key);
  if (!target) return [];
  const common: TagInfo[] = [
    tag('period.curLabel', 'Số cuối năm'),
    tag('period.prevLabel', 'Số đầu năm'),
    tag('period.startText', '01/01/2026', 'date'),
    tag('period.endText', '31/12/2026', 'date'),
    tag('period.text', 'Từ ngày 01/01/2026 đến ngày 31/12/2026'),
    tag('currency', 'VND'),
    tag('currencyName', 'Đồng'),
    tag('typeTitle', 'Báo cáo tình hình tài chính'),
  ];
  if (target.kind === 'tt99') {
    const own: TagInfo[] = [tag('method.value', 'indirect', 'choice')];
    for (const code of indicatorCodes(key)) {
      own.push(
        tag(`${code}.cur`, '1250000', 'number'),
        tag(`${code}.prev`, '980000', 'number'),
        tag(`${code}.curText`, '1.250.000'),
        tag(`${code}.prevText`, '980.000'),
      );
    }
    return [...common, ...own];
  }
  const rows: TagInfo[] = [
    { ...tag('rows[i].label', 'Tiền mặt'), line: 'rows' },
    { ...tag('rows[i].number', '111'), line: 'rows' },
    { ...tag('rows[i].labelIndented', '   Tiền mặt'), line: 'rows' },
    { ...tag('rows[i].totalText', '1.250.000'), line: 'rows' },
  ];
  for (let at = 1; at <= TREE_COLUMNS; at += 1) {
    rows.push({ ...tag(`rows[i].v${at}Text`, '1.250.000'), line: 'rows' });
    rows.push({ ...tag(`cols.c${at}`, 'Quý 1/2026') });
  }
  return [...common, ...rows];
}

interface ColumnLike {
  readonly key: string;
  readonly label: string;
  readonly from: string;
  readonly to: string;
}

const ISO_DATE = /\d{4}-\d{2}-\d{2}/gu;

/** A column's title from the engine as people read it: every `2026-12-31` in it as `31/12/2026`, `~` as a dash. */
export function readableLabel(label: string): string {
  return label
    .replace(ISO_DATE, (iso) => dateParts(iso)?.text ?? iso)
    .replace(/\s*~\s*/gu, ' - ');
}

/**
 * The two column titles of a statement of Thông tư 99 (`docs/design/accounting-fields/gd2-bao-cao.md`, section 6): "Số
 * cuối năm" and "Số đầu năm" for B01, "Năm nay" and "Năm trước" for B02 and B03. The engine's own titles are the dates
 * of the columns, which are for the screen's header and not for a form the tax office reads.
 */
export function tt99ColumnTitles(
  report: 'b01' | 'b02' | 'b03',
  // The second column of the three statements is always the form's own: a comparison with another period is not a title of the circular.
  _compareWith?: string,
): { readonly cur: string; readonly prev: string } {
  return report === 'b01'
    ? { cur: 'Số cuối năm', prev: 'Số đầu năm' }
    : { cur: 'Năm nay', prev: 'Năm trước' };
}

function periodOf(
  columns: readonly ColumnLike[],
  asAt: boolean,
  titles?: { readonly cur: string; readonly prev: string },
  language?: PrintLanguage,
  columnLabels?: Readonly<Record<string, string>>,
) {
  const first = columns[0];
  const second = columns[1];
  const start = dateParts(first?.from)?.text ?? '';
  const end = dateParts(first?.to)?.text ?? '';
  return {
    curLabel:
      titles?.cur ??
      (first && columnLabels?.[first.key]) ??
      readableLabel(first?.label ?? ''),
    // A form's second title is printed even when the report was asked without a second column (no comparison): the heading is the circular's.
    prevLabel:
      titles?.prev ??
      (second ? (columnLabels?.[second.key] ?? readableLabel(second.label)) : ''),
    startText: asAt ? end : start,
    endText: end,
    // "Tại ngày" for a statement of a day (the balance sheet), "Từ ngày … đến ngày …" for one of a period.
    // A tree statement writes it in the language of the print; the Thông tư 99 forms stay Vietnamese (no `language`).
    text: asAt
      ? sheetWord(language ?? 'vi-VN', 'periodAsAt').replace('{date}', end)
      : sheetWord(language ?? 'vi-VN', 'periodRange')
          .replace('{from}', start)
          .replace('{to}', end),
  };
}

/** The data of B01, B02 or B03: one `ms_<code>` object per indicator with its two columns. */
export function tt99Data(
  result: TemplateResult,
  method: 'indirect' | 'direct',
  report: 'b01' | 'b02' | 'b03',
  compareWith?: string,
): Record<string, unknown> {
  const columns = result.columns;
  const data: Record<string, unknown> = {
    period: periodOf(columns, report === 'b01', tt99ColumnTitles(report, compareWith)),
    currency: result.currency,
    currencyName: result.currency === 'VND' ? 'Đồng' : result.currency,
    method: { value: method, label: method === 'direct' ? 'Trực tiếp' : 'Gián tiếp' },
  };
  const [first, second] = columns;
  for (const row of result.rows) {
    if (!row.referenceCode.startsWith('ms_')) continue;
    const cur = first ? (row.values[first.key] ?? null) : null;
    const prev = second ? (row.values[second.key] ?? null) : null;
    data[row.referenceCode] = {
      cur,
      prev,
      curText: statementText(cur),
      prevText: statementText(prev),
    };
  }
  return data;
}

/** The data of a statement by the account tree: its rows, with the first columns of figures. */
export function treeData(
  result: StatementResult,
  labelOf: (row: StatementResult['rows'][number]) => string,
  /** The language of the print, and the names of the period columns the browser wrote in it (`columnLabel`, by column key). */
  options: {
    readonly language?: PrintLanguage;
    readonly columnLabels?: Readonly<Record<string, string>>;
  } = {},
): Record<string, unknown> {
  const columns = result.columns.slice(0, TREE_COLUMNS);
  const data: Record<string, unknown> = {
    period: periodOf(
      result.columns,
      result.report === 'balanceSheet',
      undefined,
      options.language,
      options.columnLabels,
    ),
    currency: result.currency,
    // The word "Đồng" is Vietnamese; a print in another language names the currency by its code.
    currencyName:
      result.currency === 'VND' && (options.language ?? 'vi-VN') === 'vi-VN' ? 'Đồng' : result.currency,
  };
  data.cols = Object.fromEntries(
    columns.map((column, at) => [`c${at + 1}`, options.columnLabels?.[column.key] ?? readableLabel(column.label)]),
  );
  data.rows = result.rows.map((row) => {
    const label = labelOf(row);
    const out: Record<string, unknown> = {
      label,
      number: row.number ?? '',
      labelIndented: `${' '.repeat(Math.min(row.indent, 6) * 3)}${label}`,
      totalText: row.total === null ? '' : numberText(row.total, 2),
    };
    columns.forEach((column, at) => {
      const value = row.values[column.key];
      out[`v${at + 1}Text`] =
        value === null || value === undefined ? '' : numberText(value, 2);
    });
    return out;
  });
  return data;
}
