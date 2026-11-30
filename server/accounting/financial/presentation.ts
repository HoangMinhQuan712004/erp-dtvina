import type { DatabaseConnection } from '@nocobase/db';

import { getExchangeRate, readCurrency } from '../fx.js';
import { labelsOf } from '../reports/analysis-b16.js';
import { precisionOf, roundTo } from '../posting-math.js';
import {
  GL,
  ReportError,
  rowsOf,
  str,
  type ReportContext,
} from '../reports/shared.js';
import type {
  Column,
  StatementFilters,
  StatementResult,
  StatementRow,
} from './statements.js';

/**
 * The two filters the balance sheet, the profit and loss statement and the cash flow share (ERPNext `financial_statements.js:425-540`
 * and `financial_statements.py`): "Currency" (`presentation_currency`) and "Group by Dimension" (`group_by_dimension`). Neither
 * applies to a report made from a template (`depends_on: "eval: !doc.report_template"`), which keeps answering them in `unsupported`.
 *
 * Presentation currency (`utils.py:convert_to_presentation_currency`, `get_currency`): every amount is converted at the rate of
 * the last day of the report, as one number for the whole statement (`report_date` is the end date, not the day of each line).
 * ERPNext converts each ledger line and rounds the sums; this multiplies the figures of the statement, so a cent may differ.
 *
 * Group by dimension (`financial_statements.py:get_dimension_period_list`, :36-140): the columns become the product of the values
 * of the dimension and the periods, "<value> - <period>", the values in name order; a value the person picked in the same filter
 * narrows them. ERPNext lists every record of the dimension's catalog; here the values are those a ledger line of the company holds
 * (an empty column would say nothing). The opening and closing balance of the cash flow is left out (`cash_flow.py:151`).
 */
export const DIMENSION_GROUPS = [
  'costCenter',
  'project',
  'dimension1',
  'dimension2',
  'dimension3',
  'dimension4',
  'dimension5',
] as const;
export type DimensionGroup = (typeof DIMENSION_GROUPS)[number];

const COLUMN_OF: Record<DimensionGroup, string> = {
  costCenter: 'cost_center',
  project: 'project',
  dimension1: 'dimension1',
  dimension2: 'dimension2',
  dimension3: 'dimension3',
  dimension4: 'dimension4',
  dimension5: 'dimension5',
};

/** The values of the dimension the ledger holds, in name order, narrowed to the ones chosen in the same filter. */
async function valuesOf(
  ctx: ReportContext,
  group: DimensionGroup,
  filters: StatementFilters,
): Promise<string[]> {
  const column = COLUMN_OF[group];
  const chosen: readonly string[] | undefined =
    group === 'costCenter'
      ? filters.costCenters
      : group === 'project'
        ? filters.projects
        : filters[group];
  const query = ctx
    .knex(GL)
    .distinct(column)
    .whereNotNull(column)
    .orderBy(column);
  if (chosen?.length) query.whereIn(column, [...chosen]);
  return (await rowsOf(query)).map((row) => str(row[column]));
}

const slug = (value: string): string =>
  value.toLowerCase().replace(/[^a-z0-9]+/gu, '_');

const identity = (row: StatementRow): string =>
  [row.kind, row.account ?? '', row.label, row.parent ?? ''].join('\u0001');

type Statement = (filters: StatementFilters) => Promise<StatementResult>;

/** One statement for each value of the dimension, side by side. */
export async function groupedByDimension(
  ctx: ReportContext,
  group: DimensionGroup,
  filters: StatementFilters,
  run: Statement,
): Promise<StatementResult> {
  const values = await valuesOf(ctx, group, filters);
  const base: StatementFilters = {
    ...filters,
    groupByDimension: undefined,
    ...(filters.showOpeningAndClosingBalance
      ? { showOpeningAndClosingBalance: false }
      : {}),
  };
  // A cost centre or a project is named by its name, as ERPNext names the value (`dimension_value` is the record's name).
  const valueNames = await labelsOf(
    ctx,
    group === 'costCenter' || group === 'project' ? group : 'dimension1',
    values,
  );
  const parts: { value: string; result: StatementResult }[] = [];
  for (const value of values) {
    const narrowed: StatementFilters =
      group === 'costCenter'
        ? { ...base, costCenters: [value] }
        : group === 'project'
          ? { ...base, projects: [value] }
          : { ...base, [group]: [value] };
    parts.push({ value, result: await run(narrowed) });
  }
  if (!parts.length) return run(base);
  const first = parts[0].result;
  const columns: Column[] = [];
  const order: string[] = [];
  const rows = new Map<string, StatementRow>();
  const cells = new Map<string, Record<string, number | null>>();
  const totals = new Map<string, number | null>();
  for (const { value, result } of parts) {
    const prefix = slug(value);
    for (const column of result.columns)
      columns.push({
        ...column,
        key: `${prefix}_${column.key}`,
        label: `${valueNames.get(value) ?? value} - ${column.label}`,
        dimension: valueNames.get(value) ?? value,
        period: column.key,
      });
    for (const row of result.rows) {
      const id = identity(row);
      if (!rows.has(id)) {
        rows.set(id, row);
        order.push(id);
        cells.set(id, {});
        totals.set(id, null);
      }
      const at = cells.get(id)!;
      for (const [key, amount] of Object.entries(row.values))
        at[`${prefix}_${key}`] = amount;
      if (row.total !== null) totals.set(id, (totals.get(id) ?? 0) + row.total);
    }
  }
  const precision = precisionOf(first.currency);
  const merged = order.map((id) => ({
    ...rows.get(id)!,
    values: cells.get(id)!,
    total: totals.get(id) ?? null,
  }));
  const names = new Map<string, (number | null)[]>();
  for (const { result } of parts)
    for (const set of result.chart.datasets) names.set(set.name, []);
  const lengths = parts.map(({ result }) => result.chart.labels.length);
  parts.forEach(({ result }, index) => {
    for (const [name, list] of names) {
      const set = result.chart.datasets.find((item) => item.name === name);
      list.push(
        ...(set
          ? set.values
          : new Array<number | null>(lengths[index]).fill(null)),
      );
    }
  });
  const cards = new Map<string, number>();
  for (const { result } of parts)
    for (const card of result.summary)
      cards.set(card.label, (cards.get(card.label) ?? 0) + card.value);
  return {
    ...first,
    columns,
    rows: merged,
    summary: first.summary.map((card) => ({
      ...card,
      value: roundTo(cards.get(card.label) ?? 0, precision),
    })),
    chart: {
      labels: parts.flatMap(({ value, result }) =>
        result.chart.labels.map(
          (label) => `${valueNames.get(value) ?? value} - ${label}`,
        ),
      ),
      datasets: [...names].map(([name, list]) => ({ name, values: list })),
    },
  };
}

/** The statement in another currency: every figure times the rate of its last day (ERPNext `convert`: `value * rate`). */
export async function presentedIn(
  connection: DatabaseConnection,
  result: StatementResult,
  currency: string,
): Promise<StatementResult> {
  if (!currency || currency === result.currency) return result;
  const last = result.columns[result.columns.length - 1];
  const day = last?.to;
  const rate = day
    ? await getExchangeRate(connection, result.currency, currency, day)
    : 0;
  if (!rate)
    throw new ReportError(
      'ACCOUNTING_REPORT_EXCHANGE_RATE_MISSING',
      `Unable to find exchange rate from ${result.currency} to ${currency} for ${day ?? 'the report date'}. Please create a Currency Exchange record manually.`,
      400,
      'presentationCurrency',
    );
  const precision = (await readCurrency(connection, currency))?.precision ?? 2;
  const convert = (value: number | null): number | null =>
    value === null ? null : roundTo(value * rate, precision);
  return {
    ...result,
    currency,
    rows: result.rows.map((row) => ({
      ...row,
      values: Object.fromEntries(
        Object.entries(row.values).map(([key, value]) => [key, convert(value)]),
      ),
      total: convert(row.total),
    })),
    summary: result.summary.map((card) => ({
      ...card,
      value: convert(card.value) ?? 0,
    })),
    chart: {
      ...result.chart,
      datasets: result.chart.datasets.map((set) => ({
        ...set,
        values: set.values.map(convert),
      })),
    },
  };
}
