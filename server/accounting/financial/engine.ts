import { precisionOf, roundTo } from '../posting-math.js';
import {
  ReportError,
  rowsOf,
  str,
  type AccountNode,
  type ReportContext,
} from '../reports/shared.js';
import { TT99_B01KLT } from './tt99-sets-templates.js';
import { runInterim, type InterimChoice } from './interim.js';
import { evaluateFormula, FormulaError, referencesOf } from './formula.js';
import {
  addDaysText,
  addMonthsText,
  periodList,
  rangeOf,
  requireYear,
  yearAt,
  type PeriodFilters,
} from './periods.js';
import {
  loadCategories,
  RunEnv,
  type EngineColumn,
  type SourceDetail,
  type SourceDrill,
  type SourceRegistry,
} from './sources.js';
import { statementContext, type StatementFilters } from './statements.js';
import {
  LAYOUT_SOURCES,
  type BalanceType,
  type ColumnLayout,
  type CompareWith,
  type DataSource,
  type NegativeStyle,
  type ReportType,
  type TemplateRowSeed,
  type ValueType,
} from './template-types.js';
import { unassignedExempt } from './tt99-sources.js';
import {
  matches,
  parseFilter,
  parseSourceCall,
  validateRows,
  type FilterExpression,
  type TemplateProblem,
} from './validate.js';

/**
 * R4, the engine that runs a financial report template (docs/design/accounting-fields/gd2-nhac-no-lap-lai-bao-cao.md 6.4 and
 * gd2-bao-cao.md 5; ERPNext `FinancialReportEngine.execute`, financial_report_engine.py:213). The steps are ERPNext's: check the filters,
 * make the columns, read the balances of every account row in one go, run the custom sources, calculate in the order the formulas need,
 * then format (hide, bold, indent, growth, chart).
 *
 * Where it differs from ERPNext, on purpose: a custom source is TypeScript registered by name, not a Python function named in the row;
 * a formula goes through the parser of `formula.ts`, never an evaluator of code; a comparison column (`compareWith`) is a column of its
 * own beside the main one, which ERPNext gets by choosing several periods; the account filter is evaluated in memory over the chart
 * (hundreds of rows) rather than in SQL.
 */
export interface TemplateRecord {
  readonly id: string;
  readonly name: string;
  readonly reportType: ReportType;
  readonly columnLayout: ColumnLayout;
  readonly compareDefault: CompareWith | null;
  readonly negativeStyle: NegativeStyle;
  readonly active: boolean;
  readonly rows: readonly TemplateRowSeed[];
}

export async function loadTemplate(
  ctx: ReportContext,
  idOrName: string,
): Promise<TemplateRecord | null> {
  const found = (
    await rowsOf(
      ctx
        .knex('financial_report_templates')
        .where(function () {
          this.where('id', idOrName).orWhere('name', idOrName);
        })
        .limit(1),
    )
  )[0];
  if (!found) return null;
  const rows = await rowsOf(
    ctx
      .knex('financial_report_rows')
      .where('document_id', str(found.id))
      .orderBy('sort'),
  );
  const flag = (value: unknown): boolean =>
    value === true || value === 1 || value === '1';
  return {
    id: str(found.id),
    name: str(found.name),
    reportType: str(found.report_type) as ReportType,
    columnLayout: (str(found.column_layout) || 'period') as ColumnLayout,
    compareDefault: found.compare_default
      ? (str(found.compare_default) as CompareWith)
      : null,
    negativeStyle: (str(found.negative_style) || 'minus') as NegativeStyle,
    active: flag(found.active),
    rows: rows.map((row) => ({
      referenceCode: row.reference_code ? str(row.reference_code) : '',
      displayName: row.display_name ? str(row.display_name) : '',
      indentationLevel: Number(row.indentation_level ?? 0),
      dataSource: str(row.data_source) as DataSource,
      ...(row.balance_type
        ? { balanceType: str(row.balance_type) as BalanceType }
        : {}),
      boldText: flag(row.bold_text),
      italicText: flag(row.italic_text),
      hiddenCalculation: flag(row.hidden_calculation),
      hideWhenEmpty: flag(row.hide_when_empty),
      reverseSign: flag(row.reverse_sign),
      ...(row.calculation_formula
        ? { calculationFormula: str(row.calculation_formula) }
        : {}),
      includeInCharts: flag(row.include_in_charts),
      ...(row.color ? { color: str(row.color) } : {}),
      ...(row.fieldtype ? { fieldtype: str(row.fieldtype) as ValueType } : {}),
      advancedFiltering: flag(row.advanced_filtering),
    })),
  };
}

export interface RunFilters extends PeriodFilters, StatementFilters {
  /** Layout `asAt`: the day of the balances. Default: the end of the fiscal year of today. */
  readonly asAt?: string | undefined;
  readonly compareWith?: CompareWith | undefined;
  readonly showAccountDetails?: 'summary' | 'accountBreakdown' | undefined;
  /**
   * Tests and the internal checks only (no route passes it): add the values of the hidden rows (the checks and the helpers of a
   * statement) to the result as `hidden`. A hidden row is never a row of the result, so a screen, a print, an Excel file and an
   * answer of the assistant cannot show it.
   */
  readonly includeHidden?: boolean | undefined;
  /** An interim statement of Thông tư 99 (`interim.ts`): the template is the annual one it is read from. */
  readonly interim?: InterimChoice | undefined;
}

function monthsBetween(from: string, to: string): number {
  return (
    (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
    Number(to.slice(5, 7)) -
    Number(from.slice(5, 7)) +
    1
  );
}

/** The columns a run reads: the periods of ERPNext's `get_period_list`, or a main column with one to compare it to. */
export function buildColumns(
  template: TemplateRecord,
  filters: RunFilters,
  scope: Awaited<ReturnType<typeof statementContext>>,
): EngineColumn[] {
  const compare: CompareWith =
    filters.compareWith ?? template.compareDefault ?? 'none';
  const years = scope.years;
  const make = (
    key: string,
    label: string,
    role: EngineColumn['role'],
    from: string,
    to: string,
  ): EngineColumn => ({
    key,
    label,
    role,
    from,
    to,
    toYearStart: yearAt(years, to)?.start ?? from,
    rangeStart: from,
  });
  if (template.columnLayout === 'asAt') {
    const given = filters.asAt ?? filters.periodEndDate;
    const asAt = given ?? (yearAt(years, scope.today) ?? years.at(-1))?.end;
    if (!asAt)
      throw new ReportError(
        'ACCOUNTING_REPORT_FISCAL_YEAR_REQUIRED',
        'Choose a fiscal year.',
        400,
        'asAt',
      );
    const year = requireYear(years, asAt);
    const columns = [make('current', asAt, 'main', year.start, asAt)];
    if (compare === 'none') return columns;
    let to: string;
    if (compare === 'openingOfYear') to = addDaysText(year.start, -1);
    else if (compare === 'priorYear') to = addMonthsText(asAt, -12);
    else to = addMonthsText(asAt, -1);
    const before = yearAt(years, to);
    columns.push(make('compare', to, 'compare', before?.start ?? to, to));
    return columns;
  }
  if (compare === 'none') {
    const periods = periodList(years, { ...filters }, scope.today);
    return periods.map((period) => ({
      key: period.key,
      label: period.label,
      role: 'period' as const,
      from: period.from,
      to: period.to,
      toYearStart: period.toYearStart,
      rangeStart: period.yearStart,
    }));
  }
  const { start, end } = rangeOf(years, filters, scope.today);
  const columns = [make('current', `${start}~${end}`, 'main', start, end)];
  let from: string;
  let to: string;
  if (compare === 'previousPeriod') {
    const months = monthsBetween(start, end);
    to = addDaysText(start, -1);
    from = addMonthsText(start, -months);
  } else {
    from = addMonthsText(start, -12);
    to = addMonthsText(end, -12);
  }
  columns.push(make('compare', `${from}~${to}`, 'compare', from, to));
  return columns;
}

export interface ResultRow {
  readonly referenceCode: string;
  /** The "Mã số" of a statutory statement: the reference code without its `ms_`. */
  readonly indicator: string | null;
  readonly kind: 'line' | 'account' | 'blank' | 'columnBreak' | 'sectionBreak';
  readonly label: string;
  readonly indent: number;
  readonly bold: boolean;
  readonly italic: boolean;
  readonly color: string | null;
  readonly valueType: ValueType;
  readonly dataSource: DataSource | 'account';
  readonly values: Readonly<Record<string, number | null>>;
  readonly total: number | null;
  /** A check row that holds a value: a screen shows it as a warning. */
  readonly warning: boolean;
  readonly drill: Record<string, unknown> | null;
  readonly details?: Readonly<Record<string, readonly SourceDetail[]>>;
  readonly formula?: string;
}

export interface TemplateResult {
  readonly report: 'financialStatement';
  /** Set when this is an interim statement: the choice and the days of its quarter. */
  readonly interim?: InterimChoice & {
    readonly quarterStart: string;
    readonly quarterEnd: string;
    readonly yearName: string;
  };
  readonly template: {
    readonly id: string;
    readonly name: string;
    readonly reportType: ReportType;
    readonly columnLayout: ColumnLayout;
    readonly negativeStyle: NegativeStyle;
  };
  readonly currency: string;
  readonly columns: readonly EngineColumn[];
  readonly accumulated: boolean;
  readonly rows: readonly ResultRow[];
  readonly summary: readonly { code: string; label: string; value: number }[];
  readonly chart: {
    readonly labels: readonly string[];
    readonly datasets: readonly { name: string; values: (number | null)[] }[];
  };
  readonly warnings: readonly {
    code:
      | 'ACCOUNTING_REPORT_UNASSIGNED_ACCOUNTS'
      | 'ACCOUNTING_REPORT_MISSING_TERM_DATA'
      | 'ACCOUNTING_REPORT_MISSING_CLASSIFICATION';
    accounts: {
      id: string;
      number: string | null;
      name: string;
      amount: number;
      /** `ACCOUNTING_REPORT_MISSING_CLASSIFICATION` only: what the company has to set. */
      reason?:
        | 'cashFlowRole'
        | 'borrowingCost'
        | 'investmentProperty'
        | 'exchangeDifferenceOpen';
    }[];
  }[];
  readonly drillFilters: Record<string, unknown>;
  readonly unsupported: readonly string[];
  /** The values of the hidden rows by reference code and column; only when the run was asked for them (`includeHidden`). */
  readonly hidden?: Readonly<Record<string, Readonly<Record<string, number>>>>;
  /** The statements the run made: a test asserts it does not grow with the rows. */
  readonly statements?: number;
}

export function templateProblems(
  template: TemplateRecord,
  registry: SourceRegistry,
): TemplateProblem[] {
  return validateRows(template.rows, registry);
}

const percentValue = (value: number): number => Math.round(value * 100) / 100;

interface Evaluated {
  readonly values: Record<string, number>;
  readonly details: Record<string, readonly SourceDetail[]>;
  readonly drills: Record<string, SourceDrill | null>;
  readonly accounts?: readonly AccountNode[];
}

interface CoreRun {
  readonly template: TemplateRecord;
  readonly columns: readonly EngineColumn[];
  readonly byCode: ReadonlyMap<string, Evaluated>;
  readonly env: RunEnv;
  readonly accumulated: boolean;
}

/** One run's maths without the formatting: what `profitBeforeTax` reads from another template. */
async function core(
  ctx: ReportContext,
  registry: SourceRegistry,
  template: TemplateRecord,
  filters: RunFilters,
  depth: number,
): Promise<CoreRun> {
  const problems = templateProblems(template, registry);
  if (problems.length)
    throw new ReportError(
      problems[0].reason,
      problems[0].message,
      400,
      undefined,
      { problems: problems.slice(0, 20), row: problems[0].row },
    );
  const scope = await statementContext(ctx, filters);
  const columns = buildColumns(template, filters, scope);
  const categories = await loadCategories(ctx, scope.accounts);
  const env: RunEnv = new RunEnv(
    ctx,
    scope,
    columns,
    categories,
    async (name) => {
      if (depth >= 2)
        throw new ReportError(
          'ACCOUNTING_REPORT_TEMPLATE_CYCLE',
          'Templates refer to each other in a circle.',
        );
      const other = await loadTemplate(ctx, name);
      if (!other)
        throw new ReportError(
          'ACCOUNTING_REPORT_TEMPLATE_NOT_FOUND',
          `${name} was not found.`,
          404,
        );
      const run = await core(ctx, registry, other, filters, depth + 1);
      const out: Record<string, number> = {};
      const ms = run.byCode.get('ms_50');
      for (const column of columns)
        out[column.key] = ms?.values[column.key] ?? 0;
      return out;
    },
  );
  env.cashFlow = /^TT(99|133) B03/u.test(template.name);
  const accumulated =
    template.columnLayout === 'period' && filters.accumulatedValues === true;
  const precision = scope.precision;
  const byCode = new Map<string, Evaluated>();
  const rowOf = new Map(template.rows.map((row) => [row.referenceCode, row]));
  const leafByGroup = new Map<string, AccountNode[]>();
  for (const account of scope.accounts)
    if (!account.isGroup)
      for (
        let at: AccountNode | undefined = account;
        at;
        at = at.parent
          ? scope.accounts.find((a) => a.id === at.parent)
          : undefined
      ) {
        let list = leafByGroup.get(at.id);
        if (!list) leafByGroup.set(at.id, (list = []));
        list.push(account);
        if (!at.parent) break;
      }
  const roundFor = (row: TemplateRowSeed, value: number): number => {
    const type = row.fieldtype ?? 'currency';
    if (type === 'currency') return roundTo(value, precision);
    if (type === 'int') return Math.round(value);
    return percentValue(value);
  };

  // Account rows: one statement for every account row (closing, opening, movement as the rows ask).
  const accountRows = template.rows.filter(
    (row) => row.dataSource === 'accountData',
  );
  const kinds = new Set(accountRows.map((row) => row.balanceType));
  const reads = new Map<string, Awaited<ReturnType<RunEnv['balances']>>>();
  if (kinds.has('closingBalance'))
    reads.set(
      'closingBalance',
      await env.balances('closing', 'dropExceptHeads'),
    );
  if (kinds.has('openingBalance'))
    reads.set(
      'openingBalance',
      await env.balances('opening', 'dropExceptHeads'),
    );
  if (kinds.has('periodMovement'))
    reads.set(
      'periodMovement',
      await env.balances(
        accumulated ? 'movementAccumulated' : 'movement',
        'drop',
      ),
    );
  for (const row of accountRows) {
    const parsed = parseFilter(row.calculationFormula ?? '');
    const expression = (parsed as { expression: FilterExpression }).expression;
    const direct = scope.accounts.filter((account) =>
      matches(expression, {
        account,
        category: categories.get(account.id) ?? null,
      }),
    );
    const leaves = new Map<string, AccountNode>();
    for (const account of direct)
      for (const leaf of leafByGroup.get(account.id) ??
        (account.isGroup ? [] : [account]))
        leaves.set(leaf.id, leaf);
    const read = reads.get(row.balanceType!);
    const values: Record<string, number> = {};
    for (const column of columns) {
      let total = 0;
      for (const leaf of leaves.values()) {
        const net = read?.sums.get(leaf.id)?.[column.key] ?? 0;
        total += row.reverseSign ? -net : net;
      }
      values[column.key] = roundFor(row, total);
    }
    byCode.set(row.referenceCode, {
      values,
      details: {},
      drills: {},
      accounts: [...leaves.values()],
    });
  }

  // Custom sources: every row says what it will read first, so the sources that share one statement read once for all of them.
  const calls = template.rows
    .filter((row) => row.dataSource === 'customSource')
    .map((row) => {
      const call = parseSourceCall(row.calculationFormula ?? '') as {
        source: string;
        params: unknown;
      };
      const source = registry.get(call.source)!;
      return { row, source, params: source.schema.parse(call.params) };
    });
  for (const { source, params } of calls) source.plan?.(env, params);
  for (const { source, params } of calls) source.start?.(env, params);
  // A statutory statement ends by looking for the accounts that hold a balance and no category (`unassigned`): asked now with the rest.
  if (
    calls.some(
      ({ source }) =>
        source.name.startsWith('tt99.') || source.name.startsWith('fs.'),
    )
  ) {
    const main = columns[0];
    env.balances('closing', 'dropExceptHeads', [main]).catch(() => undefined);
    env.balances('movement', 'drop', [main]).catch(() => undefined);
  }
  for (const { row, source, params } of calls) {
    const answer = await source.compute(env, params);
    const values: Record<string, number> = {};
    const details: Record<string, readonly SourceDetail[]> = {};
    const drills: Record<string, SourceDrill | null> = {};
    for (const column of columns) {
      const one = answer[column.key];
      const raw = one?.value ?? 0;
      values[column.key] = roundFor(row, row.reverseSign ? -raw : raw);
      if (one?.details?.length) details[column.key] = one.details;
      drills[column.key] = source.drill?.(params, column) ?? null;
    }
    byCode.set(row.referenceCode, { values, details, drills });
  }

  // Calculated rows, in the order their formulas need (the formulas have no cycle: `validateRows` said so).
  const pending = template.rows.filter(
    (row) => row.dataSource === 'calculatedAmount',
  );
  const done = new Set<string>(
    template.rows
      .filter((row) => row.dataSource !== 'calculatedAmount')
      .map((row) => row.referenceCode),
  );
  let guard = pending.length + 1;
  while (pending.length && guard-- > 0) {
    for (let at = 0; at < pending.length; at += 1) {
      const row = pending[at];
      const refs = referencesOf(row.calculationFormula!);
      if (!refs.every((ref) => done.has(ref))) continue;
      const values: Record<string, number> = {};
      for (const column of columns) {
        const scopeValues = new Map<string, number>();
        for (const [code, one] of byCode)
          scopeValues.set(code, one.values[column.key] ?? 0);
        try {
          const raw = evaluateFormula(row.calculationFormula!, scopeValues);
          values[column.key] = roundFor(row, row.reverseSign ? -raw : raw);
        } catch (error) {
          if (error instanceof FormulaError && error.reason === 'divideByZero')
            throw new ReportError(
              'ACCOUNTING_REPORT_TEMPLATE_DIVIDE_BY_ZERO',
              `${row.displayName || row.referenceCode}: division by zero${error.detail ? ` (${rowOf.get(error.detail)?.displayName || error.detail})` : ''}.`,
              400,
              undefined,
              {
                row: row.referenceCode,
                divisor: error.detail,
                column: column.key,
              },
            );
          throw error;
        }
      }
      byCode.set(row.referenceCode, { values, details: {}, drills: {} });
      done.add(row.referenceCode);
      pending.splice(at, 1);
      at -= 1;
    }
  }
  return { template, columns, byCode, env, accumulated };
}

/** The accounts a statutory statement cannot place: no category, a balance or a movement in the main column. */
async function unassigned(
  run: CoreRun,
): Promise<
  { id: string; number: string | null; name: string; amount: number }[]
> {
  const { env, columns } = run;
  const main = columns[0];
  const closing = await env.balances('closing', 'dropExceptHeads', [main]);
  const movement = await env.balances('movement', 'drop', [main]);
  const out: {
    id: string;
    number: string | null;
    name: string;
    amount: number;
  }[] = [];
  for (const account of env.accounts) {
    if (
      account.isGroup ||
      env.categories.get(account.id) ||
      unassignedExempt(
        run.template.name.startsWith('TT133') ? 'tt133' : 'tt99',
        account.number,
      )
    )
      continue;
    const balanceSheet = ['asset', 'liability', 'equity'].includes(
      account.rootType ?? '',
    );
    const amount =
      (balanceSheet ? closing : movement).sums.get(account.id)?.[main.key] ?? 0;
    if (Math.abs(amount) >= 0.5 / 10 ** env.precision)
      out.push({
        id: account.id,
        number: account.number,
        name: account.name,
        amount: roundTo(amount, env.precision),
      });
  }
  return out.slice(0, 200);
}

/** Where a framework keeps the group of the borrowing cost and of the investment property (B02 lines 24 and 21 of Circular 99, 23 of Circular 133). */
const CLASSIFIED_GROUPS = {
  tt99: { borrowing: 'TT99-B02-24', property: 'TT99-B02-21' },
  tt133: { borrowing: 'TT133-B02-23', property: null },
} as const;

async function classificationWarnings(run: CoreRun): Promise<
  {
    id: string;
    number: string | null;
    name: string;
    amount: number;
    reason:
      | 'cashFlowRole'
      | 'borrowingCost'
      | 'investmentProperty'
      | 'exchangeDifferenceOpen';
  }[]
> {
  const { env, columns, template } = run;
  const out: {
    id: string;
    number: string | null;
    name: string;
    amount: number;
    reason:
      | 'cashFlowRole'
      | 'borrowingCost'
      | 'investmentProperty'
      | 'exchangeDifferenceOpen';
  }[] = [];
  for (const [id, item] of env.classWarnings) {
    const account = env.accounts.find((a) => a.id === id);
    out.push({
      id,
      number: account?.number ?? null,
      name: account?.name ?? id,
      amount: roundTo(item.amount, env.precision),
      reason: item.reason,
    });
  }
  // B01-DNSN code 430 is account 418 less 419 as its guide says, so a balance left on 413 (which Circular 133 Điều 52 says has none at the
  // end of the period: the net revaluation difference goes to 515 or 635) is not on the statement and the two sides differ by it.
  if (template.name.startsWith('TT133 B01-DNSN')) {
    const closing = await env.balances('closing', 'dropExceptHeads', [
      columns[0],
    ]);
    for (const account of env.accounts.filter(
      (a) => !a.isGroup && !!a.number && a.number.startsWith('413'),
    )) {
      const amount = closing.sums.get(account.id)?.[columns[0].key] ?? 0;
      if (Math.abs(amount) >= 0.5 / 10 ** env.precision)
        out.push({
          id: account.id,
          number: account.number,
          name: account.name,
          amount: roundTo(amount, env.precision),
          reason: 'exchangeDifferenceOpen',
        });
    }
  }
  const key = template.name.startsWith('TT133') ? 'tt133' : 'tt99';
  const groups = CLASSIFIED_GROUPS[key];
  const kind = /B0([123])/u.exec(template.name)?.[1];
  if (!kind) return out;
  const main = columns[0];
  const byPrefix = (prefix: string) =>
    env.accounts.filter(
      (a) => !a.isGroup && !!a.number && a.number.startsWith(prefix),
    );
  const hasCategory = (name: string | null): boolean =>
    !!name &&
    [...env.categories.values()].some((c) => c !== null && c.startsWith(name));
  if (kind !== '1' && !hasCategory(groups.borrowing)) {
    const movement = await env.balances('movement', 'drop', [main]);
    for (const account of byPrefix('635')) {
      const amount = movement.sums.get(account.id)?.[main.key] ?? 0;
      if (Math.abs(amount) >= 0.5 / 10 ** env.precision)
        out.push({
          id: account.id,
          number: account.number,
          name: account.name,
          amount: roundTo(amount, env.precision),
          reason: 'borrowingCost',
        });
    }
  }
  if (groups.property && !hasCategory(groups.property)) {
    const closing = await env.balances('closing', 'dropExceptHeads', [main]);
    for (const account of byPrefix('217')) {
      const amount = closing.sums.get(account.id)?.[main.key] ?? 0;
      if (Math.abs(amount) >= 0.5 / 10 ** env.precision)
        out.push({
          id: account.id,
          number: account.number,
          name: account.name,
          amount: roundTo(amount, env.precision),
          reason: 'investmentProperty',
        });
    }
  }
  return out.slice(0, 200);
}

const isCheck = (code: string): boolean => code.startsWith('check');

export async function runTemplate(
  ctx: ReportContext,
  registry: SourceRegistry,
  template: TemplateRecord,
  filters: RunFilters,
): Promise<TemplateResult> {
  if (!template.active)
    throw new ReportError(
      'ACCOUNTING_REPORT_TEMPLATE_DISABLED',
      'The template is switched off.',
      400,
      'template',
    );
  if (filters.interim) {
    const { years } = await statementContext(ctx, filters);
    return runInterim(template, filters.interim, filters, years, (one) =>
      runTemplate(ctx, registry, template, one),
    );
  }
  const run = await core(ctx, registry, template, filters, 0);
  const { columns, byCode, env } = run;
  const showZero = filters.showZeroValues === true;
  const precision = env.precision;
  const cutoff = 0.01;
  const totalOf = (values: Record<string, number | null>): number | null => {
    if (columns.length < 2 || columns[0].role !== 'period') return null;
    const keys = run.accumulated
      ? [columns[columns.length - 1].key]
      : columns.map((c) => c.key);
    return roundTo(
      keys.reduce((sum, key) => sum + (values[key] ?? 0), 0),
      precision,
    );
  };
  const rows: ResultRow[] = [];
  for (const row of template.rows) {
    const common = {
      referenceCode: row.referenceCode,
      indicator: row.referenceCode.startsWith('ms_')
        ? row.referenceCode.slice(3)
        : null,
      label: row.displayName,
      indent: row.indentationLevel,
      bold: row.boldText,
      italic: row.italicText,
      color: row.color ?? null,
      valueType: row.fieldtype ?? 'currency',
    } as const;
    if (LAYOUT_SOURCES.includes(row.dataSource)) {
      rows.push({
        ...common,
        kind:
          row.dataSource === 'blankLine'
            ? 'blank'
            : row.dataSource === 'columnBreak'
              ? 'columnBreak'
              : 'sectionBreak',
        dataSource: row.dataSource,
        values: {},
        total: null,
        warning: false,
        drill: null,
      });
      continue;
    }
    if (row.hiddenCalculation) continue;
    const one = byCode.get(row.referenceCode)!;
    const empty = columns.every(
      (c) => Math.abs(one.values[c.key] ?? 0) <= cutoff,
    );
    if (row.hideWhenEmpty && empty && !showZero) continue;
    const drill: Record<string, unknown> | null =
      row.dataSource === 'accountData'
        ? {
            screen: 'generalLedger',
            accounts: (one.accounts ?? []).slice(0, 200).map((a) => a.id),
            accountCategory:
              one.accounts && one.accounts.length > 200
                ? parseFilter(row.calculationFormula ?? '')
                : undefined,
            balanceType: row.balanceType,
          }
        : row.dataSource === 'calculatedAmount'
          ? {
              screen: 'calculation',
              formula: row.calculationFormula,
              parts: referencesOf(row.calculationFormula!),
            }
          : { screen: 'source', columns: one.drills };
    const warning = isCheck(row.referenceCode) && !empty;
    rows.push({
      ...common,
      kind: 'line',
      dataSource: row.dataSource,
      values: one.values,
      total: totalOf(one.values),
      warning,
      drill,
      ...(Object.keys(one.details).length ? { details: one.details } : {}),
      ...(row.dataSource === 'calculatedAmount'
        ? { formula: row.calculationFormula }
        : {}),
    });
    if (
      filters.showAccountDetails === 'accountBreakdown' &&
      row.dataSource === 'accountData'
    )
      for (const account of one.accounts ?? []) {
        const values: Record<string, number> = {};
        for (const column of columns) values[column.key] = 0;
        // The breakdown reads the same balances; an account with nothing in any column is left out.
        const read =
          row.balanceType === 'closingBalance'
            ? await env.balances('closing', 'dropExceptHeads')
            : row.balanceType === 'openingBalance'
              ? await env.balances('opening', 'dropExceptHeads')
              : await env.balances(
                  run.accumulated ? 'movementAccumulated' : 'movement',
                  'drop',
                );
        let any = false;
        for (const column of columns) {
          const net = read.sums.get(account.id)?.[column.key] ?? 0;
          values[column.key] = roundTo(row.reverseSign ? -net : net, precision);
          if (Math.abs(values[column.key]) > cutoff) any = true;
        }
        if (any || showZero)
          rows.push({
            referenceCode: `${row.referenceCode}:${account.id}`,
            indicator: null,
            kind: 'account',
            label: `${account.number ? `${account.number} ` : ''}${account.name}`,
            indent: row.indentationLevel + 1,
            bold: false,
            italic: false,
            color: null,
            valueType: 'currency',
            dataSource: 'account',
            values,
            total: totalOf(values),
            warning: false,
            drill: { screen: 'generalLedger', accounts: [account.id] },
          });
      }
  }
  // The summary and the chart: the rows the template marks.
  const marked = template.rows.filter(
    (row) => row.includeInCharts && !LAYOUT_SOURCES.includes(row.dataSource),
  );
  const mainKey = columns[0].key;
  const chart = {
    labels: columns.map((c) => c.label),
    datasets: marked.map((row) => ({
      name: row.displayName,
      values: columns.map(
        (c) => byCode.get(row.referenceCode)?.values[c.key] ?? null,
      ),
    })),
  };
  const warnings: TemplateResult['warnings'][number][] = [];
  if (
    template.rows.some(
      (row) =>
        row.calculationFormula?.includes('"tt99.') ||
        row.calculationFormula?.includes('"fs.'),
    )
  ) {
    const accounts = await unassigned(run);
    if (accounts.length)
      warnings.push({
        code: 'ACCOUNTING_REPORT_UNASSIGNED_ACCOUNTS',
        accounts,
      });
  }
  // The accounts a short or long line could not split for lack of term data (cach-lay-so.md 5.4): they stayed on the line of their category.
  // B01-DNKLT adds the short and the long term of each line together (Thông tư 99, mục 2.1a), so a missing split changes nothing.
  if (run.env.termWarnings.size && template.name !== TT99_B01KLT.templateName) {
    const byId = new Map(run.env.accounts.map((a) => [a.id, a]));
    warnings.push({
      code: 'ACCOUNTING_REPORT_MISSING_TERM_DATA',
      accounts: [...run.env.termWarnings]
        .map(([id, amount]) => ({
          id,
          number: byId.get(id)?.number ?? null,
          name: byId.get(id)?.name ?? id,
          amount: roundTo(amount, run.env.precision),
        }))
        .filter((a) => Math.abs(a.amount) >= 0.5 / 10 ** run.env.precision)
        .sort((a, b) => (a.number ?? '').localeCompare(b.number ?? ''))
        .slice(0, 200),
    });
    if (!warnings[warnings.length - 1].accounts.length) warnings.pop();
  }
  // Classification the company has to give (cach-lay-so.md): a detail account of 171 with no cash flow role, 635 with movement and no account
  // placed in the borrowing cost group, 217 with a balance and no income or cost account placed in the investment property group.
  const classification = await classificationWarnings(run);
  if (classification.length)
    warnings.push({
      code: 'ACCOUNTING_REPORT_MISSING_CLASSIFICATION',
      accounts: classification,
    });
  // The temporary opening account (type Temporary, 3388 in Circular 99) is a real liability of the circular's chart: its balance sits in
  // indicator 320 and B01 balances with it, so no warning is made here. The tool "Công nợ đầu kỳ" tells the user how much is left on it.
  const unsupported = ['presentationCurrency', 'groupByDimension'].filter(
    (key) => (filters as Record<string, unknown>)[key] !== undefined,
  );
  return {
    report: 'financialStatement',
    template: {
      id: template.id,
      name: template.name,
      reportType: template.reportType,
      columnLayout: template.columnLayout,
      negativeStyle: template.negativeStyle,
    },
    currency: env.scope.currency,
    columns,
    accumulated: run.accumulated,
    rows,
    summary: marked.map((row) => ({
      code: row.referenceCode,
      label: row.displayName,
      value: byCode.get(row.referenceCode)?.values[mainKey] ?? 0,
    })),
    chart,
    warnings,
    drillFilters: {
      excludeClosing: true,
      ...(env.scope.costCenters ? { costCenters: env.scope.costCenters } : {}),
      ...env.scope.dimensions,
    },
    unsupported,
    statements: env.statements,
    ...(filters.includeHidden
      ? {
          hidden: Object.fromEntries(
            template.rows
              .filter(
                (row) =>
                  row.hiddenCalculation &&
                  !LAYOUT_SOURCES.includes(row.dataSource),
              )
              .map((row) => [
                row.referenceCode,
                byCode.get(row.referenceCode)?.values ?? {},
              ]),
          ),
        }
      : {}),
  };
}

export { precisionOf };
