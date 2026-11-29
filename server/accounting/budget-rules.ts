import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { DocumentRegistry } from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import {
  actualExpense,
  againstTargets,
  nodesOf,
  treeOf,
} from './budget-actual.js';
import {
  BUDGET_AGAINST,
  BUDGET_COLLECTION,
  BUDGET_DISTRIBUTION,
  BUDGET_DISTRIBUTION_COLLECTION,
  FREQUENCY_MONTHS,
  type BudgetAgainst,
  type DistributionFrequency,
} from './budget-types.js';
import {
  addMonths,
  firstDayOfMonth,
  lastDayOfMonth,
} from './date-math.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { dateText, flag, text } from './records.js';

type Row = Record<string, unknown>;

/** `flt(value, 3)`: the budget rounds its periods to three digits (`add_allocated_amount`, budget.py:353). */
const flt3 = (value: number): number => roundTo(value, 3);
/** The tolerance of `validate_distribution_totals` (budget.py:364): 0.10, measured after rounding to two digits. */
const TOLERANCE = 0.1;

export interface BudgetPeriod {
  readonly startDate: string;
  readonly endDate: string;
}

/**
 * `get_budget_periods` (budget.py:315): from the first day of the month of the start date to the end date, a period for each
 * `distribution_frequency`, the last one cut at the end date.
 */
export function budgetPeriods(
  start: string,
  end: string,
  frequency: DistributionFrequency,
): BudgetPeriod[] {
  const step = FREQUENCY_MONTHS[frequency] ?? 1;
  const periods: BudgetPeriod[] = [];
  let at = start;
  while (at <= end) {
    const first = firstDayOfMonth(at);
    // `get_period_end`: the last day of the month the period's last month is.
    const last = lastDayOfMonth(addMonths(first, step - 1));
    periods.push({ startDate: first, endDate: last < end ? last : end });
    at = addMonths(first, step);
  }
  return periods;
}

/** `_regenerate_distribution` (budget.py:300): equal percent for each period, the amount from it. */
export function equalDistribution(
  amount: number,
  periods: readonly BudgetPeriod[],
): { startDate: string; endDate: string; amount: number; percent: number }[] {
  const percent = periods.length ? 100 / periods.length : 0;
  return periods.map((period) => ({
    ...period,
    amount: flt3((amount * percent) / 100),
    percent: flt3(percent),
  }));
}

/**
 * Where the budget's value is held: the column named by `budgetAgainst` (`costCenter`, `project`, `dimension1` to `dimension5`).
 */
const valueOf = (header: Row, against: BudgetAgainst): string | null =>
  text(header[against]);

const fail = (
  reason: AccountingErrorReason,
  message: string,
  field?: string,
  metadata?: Record<string, unknown>,
): never => {
  throw new AccountingError(reason, message, field, metadata);
};

/** What the check reads of a fiscal year. */
async function fiscalYearOf(
  tx: DatabaseConnection,
  id: string,
): Promise<{ start: string; end: string } | undefined> {
  const row = await tx.query
    .selectFrom('fiscalYears')
    .select(['yearStartDate', 'yearEndDate'])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  const start = row ? dateText(row.yearStartDate) : null;
  const end = row ? dateText(row.yearEndDate) : null;
  return start && end ? { start, end } : undefined;
}

export interface BudgetHeader {
  readonly id: string | null;
  readonly status: string | null;
  readonly against: BudgetAgainst;
  readonly value: string;
  readonly account: string;
  readonly amount: number;
  readonly start: string;
  readonly end: string;
  readonly revisionOf: string | null;
}

/**
 * `validate_existing_expenses` (budget.py:194): what the account has already spent at the value between the two dates may not exceed
 * the new amount. `get_actual_expense` adds the records under a group of a tree.
 */
export async function assertExistingExpenses(
  tx: DatabaseConnection,
  registry: DocumentRegistry,
  header: BudgetHeader,
  currency: string,
): Promise<void> {
  const targets = await againstTargets(tx);
  const target = targets.get(header.against);
  if (!target) return;
  const info = await treeOf(tx, registry, target.catalog);
  let tree: Parameters<typeof actualExpense>[1]['tree'];
  if (info) {
    const knex = await tx.client<Knex>();
    const node = (await nodesOf(knex, info, [header.value])).get(header.value);
    if (node) tree = { info, lft: node.lft, rgt: node.rgt };
  }
  const spent = await actualExpense(tx, {
    account: header.account,
    column: target.column,
    value: header.value,
    start: header.start,
    end: header.end,
    ...(tree ? { tree } : {}),
  });
  if (roundTo(spent, precisionOf(currency)) > header.amount)
    fail(
      'ACCOUNTING_BUDGET_ALREADY_EXCEEDED',
      `Spending for Account ${header.account} between ${header.start} and ${header.end} has already exceeded the new allocated budget. Spent: ${spent}, Budget: ${header.amount}`,
      'budgetAmount',
      { account: header.account, spent, budget: header.amount },
    );
}

/** The stored periods of a budget, in order. */
async function storedDistribution(
  tx: DatabaseConnection,
  id: string,
): Promise<Row[]> {
  return tx.query
    .selectFrom(BUDGET_DISTRIBUTION_COLLECTION)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .orderBy('startDate')
    .execute<Row>();
}

/** `validate_duplicate` (budget.py:112): no other live budget of the same value and account over the same years. */
async function assertNoDuplicate(
  tx: DatabaseConnection,
  header: BudgetHeader,
): Promise<void> {
  const knex = await tx.client<Knex>();
  const column = header.against;
  const snake = column.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);
  const query = knex('budgets')
    .select('id', 'number', 'account')
    .where('status', '<>', 'cancelled')
    .where(snake, header.value)
    .where('account', header.account)
    .where('budget_start_date', '<=', header.end)
    .where('budget_end_date', '>=', header.start);
  if (header.id) query.where('id', '<>', header.id);
  const found = (await query.first()) as Row | undefined;
  if (found)
    fail(
      'ACCOUNTING_BUDGET_DUPLICATE',
      `Another Budget record '${text(found.number) ?? String(found.id)}' already exists against ${column} '${header.value}' and account '${String(found.account)}' with overlapping fiscal years.`,
      'account',
      { budget: String(found.id), against: column, value: header.value },
    );
}

/** `validate_account` (budget.py:151): a leaf of the profit and loss. */
async function assertAccount(
  tx: DatabaseConnection,
  account: string,
): Promise<void> {
  const row = await tx.query
    .selectFrom('accounts')
    .select(['name', 'isGroup', 'reportType'])
    .where('id', '=', account)
    .executeTakeFirst<Row>();
  if (!row)
    fail('ACCOUNTING_BUDGET_ACCOUNT_REQUIRED', 'Account is mandatory', 'account');
  const name = String(row!.name);
  if (flag(row!.isGroup))
    fail(
      'ACCOUNTING_BUDGET_ACCOUNT_GROUP',
      `Budget cannot be assigned against Group Account ${name}`,
      'account',
    );
  if (text(row!.reportType) !== 'profitAndLoss')
    fail(
      'ACCOUNTING_BUDGET_ACCOUNT_NOT_PROFIT_LOSS',
      `Budget cannot be assigned against ${name}, as its Root Type is not of Income or Expense`,
      'account',
    );
}

/**
 * The rules of the budget: `validate` (budget.py:70), `before_save` and `on_update` (the periods). They run in `lines`, which sees the
 * header the write will leave and the rows it sends, in the write's transaction. The periods are made by the rule, so a write may send
 * none; a write that sends them (the person edited them with "Distribute equally" off) is checked as `validate_distribution_totals`.
 */
export function budgetRules(deps: {
  readonly registry: () => DocumentRegistry;
  readonly currency: (tx: DatabaseConnection) => Promise<string>;
}): DocumentRules {
  return {
    beforeCreate: async ({ tx }, values) => {
      // `revision_of` is read only: only `revise_budget` sets it, and it names a budget that was cancelled for the purpose.
      const of = text(values.revisionOf);
      if (!of) {
        values.revisionOf = null;
        return;
      }
      const old = await tx.query
        .selectFrom(BUDGET_COLLECTION)
        .select(['id', 'status'])
        .where('id', '=', of)
        .executeTakeFirst<Row>();
      if (!old || old.status !== 'cancelled') values.revisionOf = null;
    },
    beforeUpdate: (_context, { values }) => {
      delete values.revisionOf;
      return Promise.resolve();
    },
    lines: async ({ tx }, change) => {
      const before = change.before;
      const pick = (name: string): unknown =>
        name in change.values ? change.values[name] : before?.[name];

      const against = (text(pick('budgetAgainst')) ??
        'costCenter') as BudgetAgainst;
      const targets = await againstTargets(tx);
      const target = targets.get(against);
      if (!(BUDGET_AGAINST as readonly string[]).includes(against) || !target?.active)
        fail(
          'ACCOUNTING_BUDGET_AGAINST_INVALID',
          'Budget Against is not a cost centre, a project or an accounting dimension in use.',
          'budgetAgainst',
        );
      const value = text(pick(against));
      if (!value)
        fail(
          'ACCOUNTING_BUDGET_AGAINST_REQUIRED',
          `${target!.label} is mandatory`,
          against,
        );
      if (against !== 'costCenter' && against !== 'project') {
        // A dimension holds the id of a record of its catalog; the catalog link checks cost centres and projects itself.
        const catalog = deps.registry().get(target!.catalog);
        const found = catalog
          ? await tx.query
              .selectFrom(catalog.collection)
              .select(['id'])
              .where('id', '=', value!)
              .executeTakeFirst<Row>()
          : undefined;
        if (!found)
          fail(
            'ACCOUNTING_BUDGET_AGAINST_REQUIRED',
            `${target!.label} ${value} does not exist.`,
            against,
          );
      }

      // validate_budget_amount
      const amount = numberOf(pick('budgetAmount'));
      if (!(amount > 0))
        fail(
          'ACCOUNTING_BUDGET_AMOUNT_NOT_POSITIVE',
          `Budget Amount can not be ${amount}.`,
          'budgetAmount',
        );

      // set_fiscal_year_dates
      const from = await fiscalYearOf(tx, asText(pick('fromFiscalYear')));
      const to = await fiscalYearOf(tx, asText(pick('toFiscalYear')));
      if (!from || !to)
        fail(
          'ACCOUNTING_BUDGET_YEARS_ORDER',
          'Choose the first and the last fiscal year.',
          'fromFiscalYear',
        );
      const start = from!.start;
      const end = to!.end;
      if (start > end)
        fail(
          'ACCOUNTING_BUDGET_YEARS_ORDER',
          'From Fiscal Year cannot be greater than To Fiscal Year',
          'toFiscalYear',
        );
      change.values.budgetStartDate = start;
      change.values.budgetEndDate = end;

      // validate_account
      const account = text(pick('account'));
      if (!account)
        fail('ACCOUNTING_BUDGET_ACCOUNT_REQUIRED', 'Account is mandatory', 'account');
      const header: BudgetHeader = {
        id: change.id ?? null,
        status: text(before?.status),
        against,
        value: value!,
        account: account!,
        amount,
        start,
        end,
        revisionOf: text(pick('revisionOf')),
      };
      // validate_duplicate runs before validate_account in ERPNext.
      await assertNoDuplicate(tx, header);
      await assertAccount(tx, header.account);

      // set_null_value
      if (against === 'costCenter') change.values.project = null;
      else change.values.costCenter = null;

      // validate_applicable_for
      const mr = flag(pick('applicableOnMaterialRequest'));
      const po = flag(pick('applicableOnPurchaseOrder'));
      let actual = flag(pick('applicableOnBookingActualExpenses'));
      if (mr && !(po && actual))
        fail(
          'ACCOUNTING_BUDGET_APPLICABLE_MATERIAL_REQUEST',
          'Please enable Applicable on Purchase Order and Applicable on Booking Actual Expenses',
          'applicableOnMaterialRequest',
        );
      else if (po && !actual)
        fail(
          'ACCOUNTING_BUDGET_APPLICABLE_PURCHASE_ORDER',
          'Please enable Applicable on Booking Actual Expenses',
          'applicableOnPurchaseOrder',
        );
      else if (!mr && !po && !actual) actual = true;
      change.values.applicableOnBookingActualExpenses = actual;

      // validate_existing_expenses: a new revision is not checked (the old budget's spending was).
      if (!(!change.id && header.revisionOf))
        await assertExistingExpenses(
          tx,
          deps.registry(),
          header,
          await deps.currency(tx),
        );

      // before_save: allocate_budget
      const frequency = (text(pick('distributionFrequency')) ??
        'monthly') as DistributionFrequency;
      const equally = flag(pick('distributeEqually'));
      const sent = change.lines?.[BUDGET_DISTRIBUTION];
      const stored = change.id ? await storedDistribution(tx, change.id) : [];
      const rows: Row[] = sent ?? stored;
      const old = before
        ? {
            amount: numberOf(before.budgetAmount),
            frequency: text(before.distributionFrequency),
            start: dateText(before.budgetStartDate),
            end: dateText(before.budgetEndDate),
            from: text(before.fromFiscalYear),
            to: text(before.toFiscalYear),
          }
        : undefined;
      // should_regenerate_budget_distribution (:281)
      const regenerate =
        !old ||
        !rows.length ||
        old.from !== asText(pick('fromFiscalYear')) ||
        old.to !== asText(pick('toFiscalYear')) ||
        old.amount !== amount ||
        old.frequency !== frequency ||
        equally;
      let made: Row[] | undefined;
      if (header.revisionOf && !equally) {
        // _should_skip_allocation: a revision with "Distribute equally" off keeps the periods it copied.
      } else if (
        !equally &&
        rows.length &&
        old &&
        old.amount !== amount &&
        old.frequency === frequency &&
        old.start === start &&
        old.end === end
      ) {
        // _recalculate_manual_distribution: only the amount changed.
        made = rows.map((row) => ({
          ...row,
          amount: flt3((numberOf(row.percent) / 100) * amount),
        }));
        change.replaceLines(BUDGET_DISTRIBUTION, made);
      } else if (regenerate) {
        made = equalDistribution(amount, budgetPeriods(start, end, frequency));
        change.replaceLines(BUDGET_DISTRIBUTION, made);
      }
      const finalRows = made ?? rows;
      change.values.budgetDistributionTotal = finalRows.reduce(
        (sum, row) => sum + numberOf(row.amount),
        0,
      );
      // on_update: validate_distribution_totals, unless the periods were just made.
      if (!made && !regenerate) {
        const totalAmount = finalRows.reduce(
          (sum, row) => sum + numberOf(row.amount),
          0,
        );
        const totalPercent = finalRows.reduce(
          (sum, row) => sum + numberOf(row.percent),
          0,
        );
        if (roundTo(Math.abs(totalAmount - amount), 2) > TOLERANCE)
          fail(
            'ACCOUNTING_BUDGET_DISTRIBUTION_AMOUNT',
            `Total distributed amount ${roundTo(totalAmount, 2)} must be equal to Budget Amount ${amount}`,
            'budgetDistributionTotal',
            { total: totalAmount, budget: amount },
          );
        if (roundTo(Math.abs(totalPercent - 100), 2) > TOLERANCE)
          fail(
            'ACCOUNTING_BUDGET_DISTRIBUTION_PERCENT',
            `Total distribution percent must equal 100 (currently ${roundTo(totalPercent, 2)})`,
            'budgetDistributionTotal',
            { total: totalPercent },
          );
      }
    },
  };
}

/**
 * `validate` once more when the budget is approved (frappe runs it on submit): what the account spent since it was saved may have
 * crossed the amount. Wired as the type's `onStep`.
 */
export function budgetOnStep(deps: {
  readonly registry: () => DocumentRegistry;
  readonly currency: (tx: DatabaseConnection) => Promise<string>;
}): (
  tx: DatabaseConnection,
  step: { readonly id: string; readonly transition: string; readonly to: string },
) => Promise<void> {
  return async (tx, step) => {
    if (step.to !== 'approved') return;
    const row = await tx.query
      .selectFrom(BUDGET_COLLECTION)
      .selectAll()
      .where('id', '=', step.id)
      .executeTakeFirst<Row>();
    if (!row) return;
    const against = (text(row.budgetAgainst) ?? 'costCenter') as BudgetAgainst;
    const value = valueOf(row, against);
    const start = dateText(row.budgetStartDate);
    const end = dateText(row.budgetEndDate);
    const account = text(row.account);
    if (!value || !start || !end || !account) return;
    await assertExistingExpenses(
      tx,
      deps.registry(),
      {
        id: step.id,
        status: text(row.status),
        against,
        value,
        account,
        amount: numberOf(row.budgetAmount),
        start,
        end,
        revisionOf: text(row.revisionOf),
      },
      await deps.currency(tx),
    );
  };
}


function asText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
