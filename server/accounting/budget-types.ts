import type {
  DocumentFieldDefinition,
  DocumentType,
  DocumentTypeDefinition,
} from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import { dimensionFields } from './dimension-types.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';

/**
 * The budget (B18, docs/design/accounting-fields/gd3-ngan-sach-phan-bo.md 1 and 2; ERPNext accounts/doctype/budget/budget.json and
 * budget_distribution.json). Names and declarations only: the rules are `budget-rules.ts`, the check of a posting `budget-check.ts`, the
 * report `budget-report.ts`. The tables are `database/main/migrations/202611300400_accounting_budget.ts`; a change here needs a new
 * migration. `company` is no column (one company); `amended_from` is not made (a budget is revised: `POST .../revise`); `naming_series`
 * is the numbering pattern. The nine fields of the material request, the purchase order and the cumulative check are made as ERPNext
 * has them; the two documents they mean are not in erp2 yet (Kho), so only the actual expense is checked (see `budget-check.ts`).
 */

export const BUDGET = 'budget';
export const BUDGET_COLLECTION = 'budgets';
export const BUDGET_DISTRIBUTION = 'distribution';
export const BUDGET_DISTRIBUTION_COLLECTION = 'budgetDistributions';

/** budget.json `budget_against`: the cost centre, the project, and one option for each accounting dimension in use (a slot). */
export const BUDGET_AGAINST = [
  'costCenter',
  'project',
  'dimension1',
  'dimension2',
  'dimension3',
  'dimension4',
  'dimension5',
] as const;
export type BudgetAgainst = (typeof BUDGET_AGAINST)[number];

/** budget.json `action_if_*`: what an excess does. */
export const BUDGET_ACTIONS = ['stop', 'warn', 'ignore'] as const;
export type BudgetAction = (typeof BUDGET_ACTIONS)[number];

/** budget.json `distribution_frequency`, with the months each period takes (`get_month_increment`). */
export const DISTRIBUTION_FREQUENCIES = [
  'monthly',
  'quarterly',
  'halfYearly',
  'yearly',
] as const;
export type DistributionFrequency = (typeof DISTRIBUTION_FREQUENCIES)[number];
export const FREQUENCY_MONTHS: Readonly<Record<DistributionFrequency, number>> = {
  monthly: 1,
  quarterly: 3,
  halfYearly: 6,
  yearly: 12,
};

/** The action columns of the budget: [column, ERPNext's default (Stop or Warn; none for the cumulative pair)]. */
export const ACTION_FIELDS = {
  annualOnMr: 'actionIfAnnualBudgetExceededOnMr',
  monthlyOnMr: 'actionIfAccumulatedMonthlyBudgetExceededOnMr',
  annualOnPo: 'actionIfAnnualBudgetExceededOnPo',
  monthlyOnPo: 'actionIfAccumulatedMonthlyBudgetExceededOnPo',
  annualActual: 'actionIfAnnualBudgetExceeded',
  monthlyActual: 'actionIfAccumulatedMonthlyBudgetExceeded',
  annualCumulative: 'actionIfAnnualExceededOnCumulativeExpense',
  monthlyCumulative: 'actionIfAccumulatedMonthlyExceededOnCumulativeExpense',
} as const;

const B = 'accounting.budget';
const MONEY: readonly [number, number] = [21, 9];

const make = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({ ...definition, title: `${B}.fields.${name}` });
const money = (
  name: string,
  extra: Partial<DocumentFieldDefinition> = {},
): DocumentFieldDefinition =>
  make(name, { type: 'decimal', digits: MONEY, ...extra });
const choice = (
  name: string,
  values: readonly string[],
  extra: Partial<DocumentFieldDefinition> = {},
): DocumentFieldDefinition =>
  make(name, {
    type: 'choice',
    options: values.map((value) => ({
      value,
      title: `${B}.options.${name}.${value}`,
    })),
    ...extra,
  });
const link = (
  name: string,
  target: string,
  extra: Partial<DocumentFieldDefinition> = {},
): DocumentFieldDefinition =>
  make(name, { type: 'catalog', catalog: target, filterable: true, ...extra });
const action = (
  name: string,
  fallback?: BudgetAction,
): DocumentFieldDefinition =>
  choice(name, BUDGET_ACTIONS, fallback ? { default: fallback } : {});

/** budget.json and budget_distribution.json. */
export function createBudgetType(
  afterApproval?: DocumentTypeDefinition['afterApproval'],
  onStep?: NonNullable<DocumentTypeDefinition['onStep']>,
): DocumentType {
  const cells = dimensionFields();
  return defineDocumentType({
    key: BUDGET,
    collection: BUDGET_COLLECTION,
    kind: 'document',
    title: `${B}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    // naming_series BUDGET-.########
    numbering: { pattern: 'NS-{########}', reset: 'never' },
    fields: {
      budgetAgainst: choice('budgetAgainst', BUDGET_AGAINST, {
        default: 'costCenter',
        required: true,
        filterable: true,
      }),
      costCenter: link('costCenter', 'costCenter'),
      // `project` and `dimension1..5` are the cells every voucher has (dimension-types.ts): the value of the budget is in the one
      // `budgetAgainst` names. The project is the budget's own link so a list can filter and sort by it.
      project: link('project', 'project'),
      dimension1: cells.dimension1,
      dimension2: cells.dimension2,
      dimension3: cells.dimension3,
      dimension4: cells.dimension4,
      dimension5: cells.dimension5,
      account: link('account', 'account', {
        required: true,
        pickWhere: { isGroup: false, reportType: 'profitAndLoss' },
      }),
      budgetAmount: money('budgetAmount', { required: true, filterable: true }),
      // `filterable`: a cancelled budget's screen finds the revision made from it (the link between the two).
      revisionOf: make('revisionOf', { type: 'string', maxLength: 64, filterable: true }),
      distributeEqually: make('distributeEqually', { type: 'boolean', default: true }),
      fromFiscalYear: link('fromFiscalYear', 'fiscalYear', { required: true }),
      toFiscalYear: link('toFiscalYear', 'fiscalYear', { required: true }),
      budgetStartDate: make('budgetStartDate', { type: 'date' }),
      budgetEndDate: make('budgetEndDate', { type: 'date' }),
      distributionFrequency: choice('distributionFrequency', DISTRIBUTION_FREQUENCIES, {
        default: 'monthly',
        required: true,
      }),
      budgetDistributionTotal: money('budgetDistributionTotal'),
      applicableOnMaterialRequest: make('applicableOnMaterialRequest', {
        type: 'boolean',
        default: false,
      }),
      [ACTION_FIELDS.annualOnMr]: action(ACTION_FIELDS.annualOnMr, 'stop'),
      [ACTION_FIELDS.monthlyOnMr]: action(ACTION_FIELDS.monthlyOnMr, 'warn'),
      applicableOnPurchaseOrder: make('applicableOnPurchaseOrder', {
        type: 'boolean',
        default: false,
      }),
      [ACTION_FIELDS.annualOnPo]: action(ACTION_FIELDS.annualOnPo, 'stop'),
      [ACTION_FIELDS.monthlyOnPo]: action(ACTION_FIELDS.monthlyOnPo, 'warn'),
      applicableOnBookingActualExpenses: make('applicableOnBookingActualExpenses', {
        type: 'boolean',
        default: false,
      }),
      [ACTION_FIELDS.annualActual]: action(ACTION_FIELDS.annualActual, 'stop'),
      [ACTION_FIELDS.monthlyActual]: action(ACTION_FIELDS.monthlyActual, 'warn'),
      applicableOnCumulativeExpense: make('applicableOnCumulativeExpense', {
        type: 'boolean',
        default: false,
      }),
      [ACTION_FIELDS.annualCumulative]: action(ACTION_FIELDS.annualCumulative),
      [ACTION_FIELDS.monthlyCumulative]: action(ACTION_FIELDS.monthlyCumulative),
    },
    lines: [
      {
        key: BUDGET_DISTRIBUTION,
        collection: BUDGET_DISTRIBUTION_COLLECTION,
        title: `${B}.lines.distribution`,
        fields: {
          startDate: make('startDate', { type: 'date', required: true }),
          endDate: make('endDate', { type: 'date', required: true }),
          amount: money('amount', { required: true }),
          percent: money('percent', { required: true }),
        },
      },
    ],
    // `allow_on_submit` of the six actions of the material request, the purchase order and the actual expense.
    ...(afterApproval ? { afterApproval } : {}),
    ...(onStep ? { onStep } : {}),
  });
}

/** The six fields budget.json lets be changed once the budget is approved. */
export const AFTER_APPROVAL_FIELDS: readonly string[] = [
  ACTION_FIELDS.annualOnMr,
  ACTION_FIELDS.monthlyOnMr,
  ACTION_FIELDS.annualOnPo,
  ACTION_FIELDS.monthlyOnPo,
  ACTION_FIELDS.annualActual,
  ACTION_FIELDS.monthlyActual,
];
