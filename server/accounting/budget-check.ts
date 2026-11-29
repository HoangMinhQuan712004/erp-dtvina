import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { DocumentRegistry } from '../documents/registry.js';
import {
  accumulatedBudgets,
  actualExpense,
  againstTargets,
  nodesOf,
  tableOf,
  treeOf,
  type AgainstTarget,
  type TreeInfo,
} from './budget-actual.js';
import {
  ACTION_FIELDS,
  BUDGET_AGAINST,
  type BudgetAction,
  type BudgetAgainst,
} from './budget-types.js';
import { AccountingError } from './errors.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import {
  NO_GUARDS,
  type GuardContext,
  type LedgerLine,
  type PostingGuards,
} from './posting-types.js';
import { dateText, flag, text } from './records.js';

type Row = Record<string, unknown>;

const BUDGETS = 'budgets';
const IN_BATCH = 500;

/** The voucher the check is not made for (`general_ledger.py:46`): the period closing voucher moves profit, it spends nothing. */
const SKIPPED_TYPES: ReadonlySet<string> = new Set(['periodClosingVoucher']);

/** The kind of excess: the first two are `handle_individual_doctype_action`, the last two `handle_cumulative_overlimit`. */
export type BudgetExcess =
  | 'annual'
  | 'monthly'
  | 'cumulativeAnnual'
  | 'cumulativeMonthly';

const snake = (name: string): string =>
  name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

const columnOf = (against: BudgetAgainst): string => against;

/** The value of a ledger line at a dimension of a budget (`build_item_keys`, budget_controller.py:134). */
function lineValue(line: LedgerLine, against: BudgetAgainst): string | null {
  if (against === 'costCenter') return line.costCenter ?? null;
  if (against === 'project') return line.project ?? null;
  const slot = Number(against.slice('dimension'.length));
  return line.dimensions[slot - 1] ?? null;
}

interface Budget {
  readonly id: string;
  readonly number: string | null;
  readonly against: BudgetAgainst;
  readonly value: string;
  readonly account: string;
  readonly amount: number;
  readonly actual: boolean;
  readonly cumulative: boolean;
  readonly actions: Readonly<Record<keyof typeof ACTION_FIELDS, BudgetAction | null>>;
}

const actionOf = (value: unknown): BudgetAction | null =>
  value === 'stop' || value === 'warn' || value === 'ignore' ? value : null;

function budgetOf(row: Row): Budget | undefined {
  const against = text(row.budgetAgainst) as BudgetAgainst | null;
  if (!against || !(BUDGET_AGAINST as readonly string[]).includes(against))
    return undefined;
  const value = text(row[against]);
  const account = text(row.account);
  if (!value || !account) return undefined;
  const actions = {} as Record<keyof typeof ACTION_FIELDS, BudgetAction | null>;
  for (const [key, column] of Object.entries(ACTION_FIELDS))
    actions[key as keyof typeof ACTION_FIELDS] = actionOf(row[column]);
  return {
    id: String(row.id),
    number: text(row.number),
    against,
    value,
    account,
    amount: numberOf(row.budgetAmount),
    actual: flag(row.applicableOnBookingActualExpenses),
    cumulative: flag(row.applicableOnCumulativeExpense),
    actions,
  };
}

/** The approved budgets that cover a day, of the accounts a voucher touches (`get_budget_records`, budget_controller.py:164). */
async function budgetsOf(
  knex: Knex,
  accounts: readonly string[],
  day: string,
): Promise<Budget[]> {
  const found: Budget[] = [];
  for (let at = 0; at < accounts.length; at += IN_BATCH) {
    const rows = (await knex(BUDGETS)
      .select(
        'id',
        'number',
        'budget_against',
        'cost_center',
        'project',
        'dimension1',
        'dimension2',
        'dimension3',
        'dimension4',
        'dimension5',
        'account',
        'budget_amount',
        'applicable_on_booking_actual_expenses',
        'applicable_on_cumulative_expense',
        ...Object.values(ACTION_FIELDS).map((column) => snake(column)),
      )
      .whereIn('account', accounts.slice(at, at + IN_BATCH))
      .where('status', 'approved')
      .where('budget_start_date', '<=', day)
      .where('budget_end_date', '>=', day)) as Row[];
    for (const row of rows) {
      // The query answers snake case; the rest of the file reads the camel case names.
      const camel: Row = {};
      for (const [key, value] of Object.entries(row))
        camel[key.replace(/_([a-z0-9])/gu, (_m, c: string) => c.toUpperCase())] =
          value;
      const budget = budgetOf(camel);
      if (budget) found.push(budget);
    }
  }
  return found.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

const money = (value: number, currency: string): string =>
  `${new Intl.NumberFormat('en-US', {
    maximumFractionDigits: precisionOf(currency),
  }).format(value)} ${currency}`;

/**
 * `BudgetValidation(gl_map).validate()` at step 1 of the posting path (general_ledger.py:42-49; budget_controller.py).
 *
 * The keys are `(dimension, value, account)`. A budget makes a key for its own value, and for every record below it when the value is a
 * group of a tree (`build_budget_keys`); a ledger line makes one for each dimension it has a value at (`build_item_keys`). Only keys
 * of both are checked (`overlap`). For each: the actual expense is the account's debit less credit at exactly that value over the
 * fiscal year of the voucher's day (`get_actual_expense`, :274; entries of the day's fiscal year only: ERPNext's one-year reading of a
 * budget that may span several years, left as it is by the coordinator's decision 4); the voucher's own lines are not in the ledger
 * yet, so they are added (`current_actual_exp_amount`). The excess over the year's amount, and over the periods begun by the day's
 * (`get_accumulated_monthly_budget`), runs the budget's action: `Stop` refuses the posting, `Warn` tells, `Ignore` does nothing; a
 * person who holds the company's `exceptionBudgetApproverRole` is only told, whatever the action (`execute_action`, :299).
 *
 * erp2's difference: ERPNext does not lock anything while it reads, so two vouchers made at once can both see room and both go over.
 * Here the budgets a voucher crosses are locked (`SELECT ... FOR UPDATE` in the order of their ids, on PostgreSQL; SQLite has one
 * connection) before the ledger is read, so the second voucher reads the first's lines once it has committed.
 *
 * The purchase order and the material request parts of ERPNext's check have no document to read in erp2 yet (Kho): their sums are 0,
 * so they never fire; the cumulative check, which adds the three, then equals the actual expense check.
 */
export function createBudgetGuards(
  deps: { readonly registry: () => DocumentRegistry },
  base: PostingGuards = NO_GUARDS,
): PostingGuards {
  return {
    ...base,
    validateBudget: async (context, lines) => {
      await base.validateBudget(context, lines);
      await checkBudgets(deps.registry(), context, lines);
    },
  };
}

async function checkBudgets(
  registry: DocumentRegistry,
  context: GuardContext,
  lines: readonly LedgerLine[],
): Promise<void> {
  if (context.cancelling || SKIPPED_TYPES.has(context.type)) return;
  const day = context.postingDate ?? lines[0]?.postingDate ?? null;
  if (!day || !lines.length) return;
  const tx = context.connection;
  const knex = await tx.client<Knex>();
  const accounts = [...new Set(lines.map((line) => line.account))];
  const budgets = await budgetsOf(knex, accounts, day);
  if (!budgets.length) return;

  // The fiscal year of the day (`get_fiscal_year`): where the actual expense is summed. A day in no year is refused by step 9.
  const year = (await knex('fiscal_years')
    .select('year_start_date', 'year_end_date')
    .where('year_start_date', '<=', day)
    .where('year_end_date', '>=', day)
    .orderBy('year_start_date', 'desc')
    .first()) as Row | undefined;
  const yearStart = year ? dateText(year.year_start_date) : null;
  const yearEnd = year ? dateText(year.year_end_date) : null;
  if (!yearStart || !yearEnd) return;

  const targets = await againstTargets(tx);
  const trees = new Map<string, TreeInfo | undefined>();
  const treeFor = async (
    target: AgainstTarget,
  ): Promise<TreeInfo | undefined> => {
    if (!trees.has(target.catalog))
      trees.set(target.catalog, await treeOf(tx, registry, target.catalog));
    return trees.get(target.catalog);
  };

  // The keys: for each budget, the values of its dimension that the voucher's lines at the budget's account hold, and (a group of a
  // tree) that lie under the budget's own value.
  interface Check {
    readonly budget: Budget;
    readonly value: string;
    /** `Σ (debit − credit)` of the voucher's lines at the key. */
    current: number;
    /** The value is a group of a tree: the actual expense is read over every record below it. */
    readonly tree?: { info: TreeInfo; lft: number; rgt: number };
  }
  const checks: Check[] = [];
  // One read of the tree for each dimension: the nodes of every budget's value and of every value the voucher holds there, so no
  // budget costs a statement of its own.
  const nodesBy = new Map<
    BudgetAgainst,
    { info: TreeInfo; nodes: Map<string, { lft: number; rgt: number; isGroup: boolean }> } | undefined
  >();
  for (const against of new Set(budgets.map((budget) => budget.against))) {
    const target = targets.get(against);
    const info = target ? await treeFor(target) : undefined;
    if (!info) {
      nodesBy.set(against, undefined);
      continue;
    }
    const wanted = new Set<string>();
    for (const budget of budgets) if (budget.against === against) wanted.add(budget.value);
    for (const line of lines) {
      const value = lineValue(line, against);
      if (value) wanted.add(value);
    }
    nodesBy.set(against, { info, nodes: await nodesOf(knex, info, [...wanted]) });
  }
  for (const budget of budgets) {
    if (!targets.get(budget.against)) continue;
    const mine = lines.filter(
      (line) => line.account === budget.account && lineValue(line, budget.against),
    );
    if (!mine.length) continue;
    const tree = nodesBy.get(budget.against);
    const info = tree?.info;
    let reaches: (value: string) => boolean = (value) => value === budget.value;
    let groupNode: { lft: number; rgt: number } | undefined;
    const own = tree?.nodes.get(budget.value);
    if (tree && own?.isGroup) {
      groupNode = own;
      reaches = (value) => {
        const node = tree.nodes.get(value);
        return !!node && node.lft >= own.lft && node.rgt <= own.rgt;
      };
    }
    // Nothing the voucher holds lies at this budget's value: no key, no statement.
    if (!mine.some((line) => reaches(lineValue(line, budget.against)!))) continue;
    if (groupNode) {
      // A budget on a group counts everything under it as one: what the group has spent (every record below it) and what the
      // voucher adds there. ERPNext's per-child keys (`build_budget_keys`) read each child alone, and its `validate_expense_against_budget`
      // (general_ledger.py `make_entry`, after each entry) reads the group over the tree; this is the second reading, which is the
      // one that stops a group from being overspent by its children together.
      let current = 0;
      for (const line of mine) {
        const value = lineValue(line, budget.against)!;
        if (reaches(value)) current += line.debit - line.credit;
      }
      if (mine.some((line) => reaches(lineValue(line, budget.against)!)))
        checks.push({
          budget,
          value: budget.value,
          current,
          tree: { info: info!, lft: groupNode.lft, rgt: groupNode.rgt },
        });
      continue;
    }
    const byValue = new Map<string, number>();
    for (const line of mine) {
      const value = lineValue(line, budget.against)!;
      if (!reaches(value)) continue;
      byValue.set(value, (byValue.get(value) ?? 0) + line.debit - line.credit);
    }
    for (const [value, current] of [...byValue].sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    ))
      checks.push({ budget, value, current });
  }
  if (!checks.length) return;

  // The lock: the budgets crossed, in id order, before the ledger is read.
  if (tx.dialect === 'postgres') {
    const ids = [...new Set(checks.map((check) => check.budget.id))].sort();
    await knex(BUDGETS).select('id').whereIn('id', ids).orderBy('id').forUpdate();
  }

  const currency = context.company.defaultCurrency;
  const precision = precisionOf(currency);
  const accumulated = await accumulatedBudgets(
    tx,
    [...new Set(checks.map((check) => check.budget.id))],
    day,
  );
  const actuals = new Map<string, number>();
  const actualOf = async (check: Check): Promise<number> => {
    const target = targets.get(check.budget.against)!;
    const key = `${check.budget.account}|${columnOf(check.budget.against)}|${check.value}`;
    if (!actuals.has(key))
      actuals.set(
        key,
        await actualExpense(tx, {
          account: check.budget.account,
          column: target.column,
          value: check.value,
          start: yearStart,
          end: yearEnd,
          ...(check.tree ? { tree: check.tree } : {}),
        }),
      );
    return actuals.get(key)!;
  };

  let labels: Labels | undefined;
  const act = async (
    check: Check,
    kind: BudgetExcess,
    action: BudgetAction | null,
    limit: number,
    exceededBy: number,
    existing: number,
  ): Promise<void> => {
    labels ??= await labelsOf(tx, registry, targets, checks);
    const { budget } = check;
    const target = targets.get(budget.against)!;
    const value = labels.value(budget.against, check.value);
    const account = labels.account(budget.account);
    const cumulative = kind === 'cumulativeAnnual' || kind === 'cumulativeMonthly';
    const period = kind === 'annual' || kind === 'cumulativeAnnual' ? 'Annual' : 'Accumulated Monthly';
    const message = cumulative
      ? `${period} Budget for Account ${account} against ${target.label} ${value} is ${money(limit, currency)}. It will be collectively (${[
          ...(budget.actual && existing ? ["'Actual Expense'"] : []),
          ...(check.current ? ["'This Document'"] : []),
        ].join('+')}) exceeded by ${money(exceededBy, currency)}`
      : `${period} Budget for Account ${account} against ${target.label}: ${value} is ${money(limit, currency)}. It will be exceeded by ${money(exceededBy, currency)}`;
    const data = {
      kind,
      budget: budget.id,
      budgetNumber: budget.number,
      account: budget.account,
      accountLabel: account,
      against: budget.against,
      value: check.value,
      valueLabel: value,
      budgetAmount: limit,
      exceededBy,
      action,
    };
    // `execute_action` (:299): the person with the exception role is told whatever the action is.
    if (context.bypassBudget || action === 'warn') {
      context.warn?.({ kind: 'budget', message, data });
      return;
    }
    if (action === 'stop')
      throw new AccountingError('ACCOUNTING_BUDGET_EXCEEDED', message, undefined, data);
  };

  for (const check of checks) {
    const { budget } = check;
    const accumulatedBudget = accumulated.get(budget.id) ?? 0;
    const existing = await actualOf(check);
    // `handle_actual_expense_overlimit`: the annual excess, then the accumulated monthly one.
    if (budget.actual) {
      const annual = roundTo(existing + check.current - budget.amount, precision);
      if (annual > 0)
        await act(check, 'annual', budget.actions.annualActual, budget.amount, annual, existing);
      const monthly = roundTo(existing + check.current - accumulatedBudget, precision);
      if (monthly > 0)
        await act(check, 'monthly', budget.actions.monthlyActual, accumulatedBudget, monthly, existing);
    }
    // `handle_cumulative_overlimit`: purchase orders and material requests (0 for now) and the actual expense and this voucher.
    if (budget.cumulative) {
      const monthly = roundTo(existing + check.current - accumulatedBudget, precision);
      if (monthly > 0)
        await act(check, 'cumulativeMonthly', budget.actions.monthlyCumulative, accumulatedBudget, monthly, existing);
      const annual = roundTo(existing + check.current - budget.amount, precision);
      if (annual > 0)
        await act(check, 'cumulativeAnnual', budget.actions.annualCumulative, budget.amount, annual, existing);
    }
  }
}

/** The names the messages show: an account's number and name, a value's name. Read only when something is to be said. */
interface Labels {
  account(id: string): string;
  value(against: BudgetAgainst, id: string): string;
}

async function labelsOf(
  tx: DatabaseConnection,
  registry: DocumentRegistry,
  targets: ReadonlyMap<BudgetAgainst, AgainstTarget>,
  checks: readonly { budget: Budget; value: string }[],
): Promise<Labels> {
  const knex = await tx.client<Knex>();
  const accounts = new Map<string, string>();
  const ids = [...new Set(checks.map((check) => check.budget.account))];
  const rows = (await knex('accounts')
    .select('id', 'name', 'account_number')
    .whereIn('id', ids)) as Row[];
  for (const row of rows) {
    const number = text(row.account_number);
    accounts.set(String(row.id), number ? `${number} ${String(row.name)}` : String(row.name));
  }
  const values = new Map<string, string>();
  for (const against of new Set(checks.map((check) => check.budget.against))) {
    const target = targets.get(against);
    const type = target ? registry.get(target.catalog) : undefined;
    if (!type) continue;
    const found = (await knex(await tableOf(tx, type.collection))
      .select('id', 'name')
      .whereIn(
        'id',
        [...new Set(checks.filter((c) => c.budget.against === against).map((c) => c.value))],
      )) as Row[];
    for (const row of found) values.set(`${against}|${String(row.id)}`, String(row.name));
  }
  return {
    account: (id) => accounts.get(id) ?? id,
    value: (against, id) => values.get(`${against}|${id}`) ?? id,
  };
}
