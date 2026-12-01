import { changesOf, createBody } from '../../catalogs/form-model.js';
import type { ScreenConfig } from '../doc-screen/types.js';
import { isDimensionCell } from '../dimensions/use-dimensions.js';
import { BUDGET_STATIC } from './config.js';
import { budgetValidate, DistributionTab } from './distribution.js';
import { BudgetFields } from './fields.js';
import { BUDGET_WRITTEN } from './model.js';
import { ReviseButton } from './revise.js';

const pick = (
  values: Record<string, unknown> | undefined,
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(values ?? {}).filter(([name]) =>
      (BUDGET_WRITTEN as readonly string[]).includes(name) ||
      isDimensionCell(name),
    ),
  );

/**
 * Ngân sách (Budget): a document that is approved and cancelled and posts nothing. The periods are made by the server from the
 * amount, the years and the frequency, so a new budget sends none; a saved one sends them only when the person changed them (with
 * "Chia đều theo kỳ" off). After approval only six actions change (`BudgetFields`), and "Sửa đổi" cancels the budget and opens a draft.
 */
export const BUDGET_SCREEN: ScreenConfig = {
  ...BUDGET_STATIC,
  approvable: true,
  Fields: BudgetFields,
  initial: () => ({
    budgetAgainst: 'costCenter',
    distributeEqually: 'true',
    distributionFrequency: 'monthly',
    applicableOnBookingActualExpenses: 'true',
    actionIfAnnualBudgetExceeded: 'stop',
    actionIfAccumulatedMonthlyBudgetExceeded: 'warn',
  }),
  body: (description, draft) => {
    const body = createBody(description, draft);
    const { lines: _lines, ...rest } = body;
    return { ...rest, values: pick(body.values) };
  },
  changes: (description, base, draft) => {
    const found = changesOf(description, base, draft);
    if (!found) return undefined;
    const values = pick(found.values);
    const lines = found.lines?.distribution ? { lines: found.lines } : {};
    return Object.keys(values).length || 'lines' in lines
      ? { ...(Object.keys(values).length ? { values } : {}), ...lines }
      : undefined;
  },
  validate: (_description, draft) => budgetValidate(draft),
  extraTabs: (context) => [
    {
      value: 'distribution',
      label: context.t('accounting.budgetScreen.distributionTab'),
      fields: ['budgetDistributionTotal', 'distribution'],
      content: (page) => <DistributionTab page={page} context={context} />,
    },
  ],
  stateActions: (page) => <ReviseButton page={page} />,
};


