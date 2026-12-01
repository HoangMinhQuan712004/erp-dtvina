import type { DatabaseConnection } from '@nocobase/db';

import { companyToday } from '../company-today.js';
import type { DocumentRegistry } from '../../documents/registry.js';
import { nodesOf, tableOf } from '../budget-actual.js';
import { PROJECT_TYPE } from '../dimension-types.js';
import { readDimensions } from '../dimensions.js';
import { getExchangeRate, readCurrency } from '../fx.js';
import { precisionOf, roundTo } from '../posting-math.js';
import {
  ReportError,
  rowsOf,
  snake,
  str,
  type ReportContext,
} from '../reports/shared.js';
import { loadFiscalYears, periodList } from './periods.js';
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
 * Presentation currency (`utils.py:convert_to_presentation_currency`, `get_currency`): every ledger line the statement reads is converted at
 * the rate of the last day of the report (`report_date` is the end date, not the day of each line) before it is added; see {@link
 * withPresentation} and `readBalances`. Group by dimension (`financial_statements.py:get_dimension_period_list`, :36-140): the columns
 * become the product of the values of the dimension and the periods, "<value> - <period>"; the values are those of the dimension's
 * catalog ({@link valuesOf}). The opening and closing balance of the cash flow is left out (`cash_flow.py:151`).
 */
/** `costCenter`, `project`, or the `fieldname` of an accounting dimension (the report fails when no dimension has it). */
export type DimensionGroup = string;

interface Value {
  readonly id: string;
  readonly name: string;
}

/** The document type that is the catalog of a dimension: cost centres, projects, or the type the dimension was made for. */
async function catalogType(
  connection: DatabaseConnection,
  registry: DocumentRegistry,
  group: DimensionGroup,
): Promise<ReturnType<DocumentRegistry['get']>> {
  let catalog: string | undefined;
  if (group === 'costCenter') catalog = 'costCenter';
  else if (group === 'project') catalog = PROJECT_TYPE;
  else {
    catalog = (await readDimensions(connection)).find(
      (entry) => entry.fieldname === group,
    )?.documentType;
  }
  return catalog ? registry.get(catalog) : undefined;
}

/**
 * Every record of the catalog of a dimension, in name order (`dimension_wise_accounts_balance_report.py:get_dimensions`: `get_list`
 * of the dimension, with no leaf-only rule and no narrowing, a disabled record included). The balances by dimension take one column
 * for each, so a record no line names still has its column. The company filter has nothing to do here (one company).
 */
export async function dimensionRecords(
  ctx: ReportContext,
  connection: DatabaseConnection,
  registry: DocumentRegistry,
  group: DimensionGroup,
): Promise<{ id: string; name: string }[]> {
  const type = await catalogType(connection, registry, group);
  if (!type) return [];
  const table = await tableOf(connection, type.collection);
  return (await rowsOf(ctx.knex(table).select('id', 'name').orderBy('name'))).map(
    (row) => ({ id: str(row.id), name: str(row.name ?? row.id) }),
  );
}

/**
 * The values of the grouping dimension: the records of its catalog, not the values the ledger holds (`financial_statements.py:
 * get_dimension_values`, :31-72): a tree lists its leaves only (`is_group == 0`), a value the person picked in the same filter narrows
 * them (a tree takes the records below it too, `get_dimension_with_children`), in name order. A disabled record stays in, as
 * ERPNext's note says. The company filter has nothing to do here: the application keeps the books of one company.
 */
async function valuesOf(
  ctx: ReportContext,
  connection: DatabaseConnection,
  registry: DocumentRegistry,
  group: DimensionGroup,
  filters: StatementFilters,
): Promise<Value[]> {
  const chosen: readonly string[] | undefined =
    group === 'costCenter' || group === 'project'
      ? group === 'costCenter'
        ? filters.costCenters
        : filters.projects
      : filters.dimensions?.[group];
  const type = await catalogType(connection, registry, group);
  if (!type) return [];
  const table = await tableOf(connection, type.collection);
  const query = ctx.knex(table).select('id', 'name').orderBy('name');
  if (type.tree) {
    const flag = snake(type.tree.groupField);
    query.where(flag, false);
    if (chosen?.length) {
      const nodes = await nodesOf(
        ctx.knex,
        { table, group: flag },
        [...chosen],
      );
      const spans = [...nodes.values()];
      if (!spans.length) return [];
      query.where(function () {
        for (const span of spans)
          this.orWhere(function () {
            this.where('lft', '>=', span.lft).andWhere('rgt', '<=', span.rgt);
          });
      });
    }
  } else if (chosen?.length) query.whereIn('id', [...chosen]);
  return (await rowsOf(query)).map((row) => ({
    id: str(row.id),
    name: str(row.name ?? row.id),
  }));
}

const slug = (value: string): string =>
  value.toLowerCase().replace(/[^a-z0-9]+/gu, '_');

const identity = (row: StatementRow): string =>
  [row.kind, row.account ?? '', row.label, row.parent ?? ''].join('\u0001');

type Statement = (filters: StatementFilters) => Promise<StatementResult>;

/** One statement for each value of the dimension, side by side. */
export async function groupedByDimension(
  ctx: ReportContext,
  connection: DatabaseConnection,
  registry: DocumentRegistry,
  group: DimensionGroup,
  filters: StatementFilters,
  run: Statement,
): Promise<StatementResult> {
  const found = await valuesOf(ctx, connection, registry, group, filters);
  const values = found.map((value) => value.id);
  const base: StatementFilters = {
    ...filters,
    groupByDimension: undefined,
    ...(filters.showOpeningAndClosingBalance
      ? { showOpeningAndClosingBalance: false }
      : {}),
  };
  // A value is named by its record's name, as ERPNext names it (`dimension_value` is the record's name).
  const valueNames = new Map(found.map((value) => [value.id, value.name]));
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

/**
 * The context of a statement in another currency (`utils.py:get_currency` and `convert`): one rate for the whole report, the one of
 * its last day (`report_date`), taken as the rate from the presentation currency to the company's (`get_rate_as_at(date, from_=
 * presentation, to=company)`, `value / rate`). The statements multiply each ledger line they read (`readBalances`), so the sums and
 * the groups above them are sums of converted lines. A missing rate is an error (`throw_missing_exchange_rate`).
 */
export async function withPresentation(
  connection: DatabaseConnection,
  ctx: ReportContext,
  filters: StatementFilters,
): Promise<ReportContext> {
  const code = filters.presentationCurrency;
  if (!code) return ctx;
  const company = str(
    (await rowsOf(ctx.knex('companies').select('default_currency').limit(1)))[0]
      ?.default_currency ?? 'VND',
  );
  if (code === company) return ctx;
  const years = await loadFiscalYears(ctx);
  const periods = periodList(years, filters, companyToday());
  const day = periods[periods.length - 1]?.to;
  const rate = day ? await getExchangeRate(connection, code, company, day) : 0;
  if (!rate)
    throw new ReportError(
      'ACCOUNTING_REPORT_EXCHANGE_RATE_MISSING',
      `Unable to find exchange rate from ${code} to ${company} for ${day ?? 'the report date'}. Please create a Currency Exchange record manually.`,
      400,
      'presentationCurrency',
    );
  const precision = (await readCurrency(connection, code))?.precision ?? 2;
  return { ...ctx, presentation: { currency: code, rate: 1 / rate, precision } };
}
