import { ReportError } from '../reports/shared.js';
import type {
  ResultRow,
  RunFilters,
  TemplateRecord,
  TemplateResult,
} from './engine.js';
import { INTERIM_CONDENSED } from './tt99-interim-rows.js';
import { addDaysText, addMonthsText, type FiscalYearSpan } from './periods.js';
import { TT99_TEMPLATES } from './tt99-templates.js';

/**
 * The interim statements of Thông tư 99 (Điều 15 khoản 2, Điều 17 khoản 3): the quarter reports, the six-month report being the one
 * that ends with quarter II, whose cumulative columns are the six months.
 *
 * - `b01a`, `b02a`, `b03a` (full form): the indicators of the annual forms B01-DN, B02-DN, B03-DN, with the columns of the interim
 *   form. The circular prints "..." for the indicators and gives no way of getting them of their own; Phụ lục IV E.2.b sends interim
 *   reports to VAS 27 (paragraph 8: a full interim statement has the form and content of the annual one), so every line is read as on
 *   the annual form.
 * - `b01b`, `b02b`, `b03b` (condensed form): the lines the circular prints, each read from the annual indicators of the same content
 *   (`INTERIM_CONDENSED`), as VAS 27 paragraph 9 asks (the headings and subtotals of the latest annual statements).
 *
 * Nothing here has a figure of its own: each column is one run of the annual template, so the two can never disagree.
 */
export const INTERIM_FORMS = [
  'b01a',
  'b02a',
  'b03a',
  'b01b',
  'b02b',
  'b03b',
] as const;
export type InterimForm = (typeof INTERIM_FORMS)[number];
export const isInterimForm = (value: string): value is InterimForm =>
  (INTERIM_FORMS as readonly string[]).includes(value);

export type InterimBase = 'b01' | 'b02' | 'b03';
export const interimBase = (form: InterimForm): InterimBase =>
  form.slice(0, 3) as InterimBase;
export const isCondensed = (form: InterimForm): boolean => form.endsWith('b');

/** B02a, B02b and B03b have the quarter and the cumulative figures; B03a only the cumulative ones; B01 the day. */
export const interimHasQuarterColumns = (form: InterimForm): boolean =>
  form === 'b02a' || form === 'b02b' || form === 'b03b';

export interface InterimChoice {
  readonly form: InterimForm;
  readonly quarter: number;
  /** The id of the fiscal year. */
  readonly fiscalYear: string;
}

export interface InterimRange {
  readonly year: FiscalYearSpan;
  readonly quarterStart: string;
  readonly quarterEnd: string;
}

export function interimRange(
  years: readonly FiscalYearSpan[],
  choice: Pick<InterimChoice, 'quarter' | 'fiscalYear'>,
): InterimRange {
  const year = years.find((one) => one.id === choice.fiscalYear);
  if (!year)
    throw new ReportError(
      'ACCOUNTING_REPORT_FISCAL_YEAR_NOT_FOUND',
      'The fiscal year does not exist.',
      400,
      'interim',
    );
  const quarterStart = addMonthsText(year.start, 3 * (choice.quarter - 1));
  if (quarterStart > year.end)
    throw new ReportError(
      'ACCOUNTING_REPORT_DATE_ORDER',
      'The fiscal year ends before this quarter starts.',
      400,
      'interim',
    );
  const next = addDaysText(addMonthsText(year.start, 3 * choice.quarter), -1);
  return {
    year,
    quarterStart,
    quarterEnd: choice.quarter === 4 || next > year.end ? year.end : next,
  };
}

const ANNUAL_KEYS: Readonly<Record<InterimBase, readonly string[]>> = {
  b01: ['B01'],
  b02: ['B02'],
  b03: ['B03I', 'B03D'],
};

type Run = (filters: RunFilters) => Promise<TemplateResult>;

/** The columns of the cumulative run, next to those of the quarter. */
const CUMULATIVE = { current: 'ytd', compare: 'ytdCompare' } as const;
const renamed = (key: string): string =>
  CUMULATIVE[key as keyof typeof CUMULATIVE] ?? key;
const renameValues = (values: ResultRow['values']): ResultRow['values'] =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [renamed(key), value]),
  );

export async function runInterim(
  template: TemplateRecord,
  choice: InterimChoice,
  filters: RunFilters,
  years: readonly FiscalYearSpan[],
  run: Run,
): Promise<TemplateResult> {
  const base = interimBase(choice.form);
  const fits = TT99_TEMPLATES.some(
    (one) =>
      ANNUAL_KEYS[base].includes(one.key) && one.templateName === template.name,
  );
  if (!fits)
    throw new ReportError(
      'ACCOUNTING_REPORT_TEMPLATE_NOT_FOUND',
      'The template is not the one this interim statement is read from.',
      400,
      'interim',
    );
  const range = interimRange(years, choice);
  // Every row of both runs, so that they line up; rows with nothing in any column are left out below.
  const common: RunFilters = {
    ...filters,
    interim: undefined,
    showZeroValues: true,
    showAccountDetails: 'summary',
    periodicity: undefined,
    accumulatedValues: undefined,
    selectedView: undefined,
    fromFiscalYear: undefined,
    toFiscalYear: undefined,
  };
  const between = (from: string, to: string): RunFilters => ({
    ...common,
    filterBasedOn: 'dateRange',
    periodStartDate: from,
    periodEndDate: to,
    asAt: undefined,
    compareWith: 'priorYear',
  });
  let result: TemplateResult;
  if (base === 'b01')
    result = await run({
      ...common,
      asAt: range.quarterEnd,
      compareWith: 'openingOfYear',
    });
  else if (!interimHasQuarterColumns(choice.form))
    result = await run(between(range.year.start, range.quarterEnd));
  else {
    const quarter = await run(between(range.quarterStart, range.quarterEnd));
    const toDate = await run(between(range.year.start, range.quarterEnd));
    result = {
      ...toDate,
      columns: [
        ...quarter.columns,
        ...toDate.columns.map((c) => ({ ...c, key: renamed(c.key) })),
      ],
      summary: toDate.summary,
      chart: quarter.chart,
      rows: quarter.rows.map((row, at) => ({
        ...row,
        values: {
          ...row.values,
          ...renameValues(toDate.rows[at]?.values ?? {}),
        },
        // A drill opens one column of one run; the merged row has two of them.
        drill: null,
        details: undefined,
      })),
    };
  }
  const byCode = new Map(result.rows.map((row) => [row.referenceCode, row]));
  const hidden = new Set(
    template.rows
      .filter((row) => row.hideWhenEmpty)
      .map((row) => row.referenceCode),
  );
  const empty = (row: ResultRow): boolean =>
    result.columns.every((c) => Math.abs(row.values[c.key] ?? 0) <= 0.01);
  const rows = isCondensed(choice.form)
    ? condensedRows(choice.form, byCode, result.columns)
    : result.rows.filter(
        (row) =>
          filters.showZeroValues === true ||
          !hidden.has(row.referenceCode) ||
          !empty(row),
      );
  return {
    ...result,
    rows,
    // The cards of the screen read lines the condensed form may not have.
    summary: isCondensed(choice.form)
      ? result.summary.filter((card) =>
          rows.some((row) => row.referenceCode === card.code),
        )
      : result.summary,
    interim: { ...choice, ...range, yearName: range.year.name },
  };
}

/** The lines of a condensed form: each the sum of the annual indicators of the same content. */
function condensedRows(
  form: InterimForm,
  byCode: ReadonlyMap<string, ResultRow>,
  columns: TemplateResult['columns'],
): ResultRow[] {
  return INTERIM_CONDENSED[form as keyof typeof INTERIM_CONDENSED].map(
    (line, at): ResultRow => {
      const parts = line.from.map((code) => {
        const row = byCode.get(`ms_${code}`);
        if (!row) throw new Error(`${form}: the annual form has no ${code}`);
        return row;
      });
      // A line with a code and no annual indicator (B03b 62) is zero, never blank: see tt99_gen_interim.py.
      const values = line.code
        ? Object.fromEntries(
            columns.map((c) => [
              c.key,
              parts.reduce((sum, row) => sum + (row.values[c.key] ?? 0), 0),
            ]),
          )
        : {};
      const own = parts.length === 1 && line.from[0] === line.code;
      return {
        referenceCode: line.code ? `ms_${line.code}` : `heading_${at}`,
        indicator: line.code,
        kind: 'line',
        label: line.name,
        indent: line.indent,
        bold: line.bold,
        italic: false,
        color: null,
        valueType: 'currency',
        dataSource: own ? parts[0].dataSource : 'calculatedAmount',
        values,
        total: null,
        warning: false,
        drill: own ? parts[0].drill : null,
      };
    },
  );
}
