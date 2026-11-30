// U-B18: the budget screens' logic and the notices a voucher shows (budget.js, budget.py, budget_variance_report.js):
//   - the periods' amount and percent follow each other, and a total that is off is named on the cell that is wrong;
//   - a budget set to `Warn` (the notice of a step's answer) and a refused approval (`ACCOUNTING_BUDGET_EXCEEDED`) show their record as a
//     sentence of the person's language, never the server's English one; nothing of it is kept or read back;
//   - the report reads the page the person asked for, by `limit` and `offset`.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  BudgetExcessLine,
  excessOf,
} from '../../client/components/accounting-document/budget-notice.js';
import enUS from '../../client/locales/en-US.js';
import { budgetValidate } from '../../client/pages/accounting/budget/distribution.js';
import {
  amountOf,
  distributionProblems,
  percentOf,
} from '../../client/pages/accounting/budget/model.js';
import { useBudgetVariance } from '../../client/pages/accounting/budget/use-variance.js';
import type { CatalogDraft } from '../../client/pages/catalogs/form-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const EXCESS = {
  kind: 'annual',
  budget: 'b1',
  budgetNumber: 'NS-00000007',
  account: 'a1',
  accountLabel: '6427 Chi phí dịch vụ mua ngoài',
  against: 'costCenter',
  value: 'c1',
  valueLabel: 'Phòng Kế toán',
  budgetAmount: 12_000_000,
  exceededBy: 500_000,
  action: 'warn',
};

const api = vi.fn(({ path }: ApiCall) => {
  if (path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (path === 'accounting/budgetVariance')
    return {
      data: {
        against: 'costCenter',
        againstLabel: 'Cost Center',
        periods: [],
        rows: [],
        total: 41,
        chart: [],
      },
    };
  return new Response(null, { status: 404 });
});

const show = (ui: ReactElement) =>
  renderWithApp(ui, {
    route: '/',
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
    services: authorizationServices,
  });

const periods = (amounts: string[], percents: string[]) =>
  amounts.map((amount, index) => ({
    key: String(index),
    startDate: '2026-01-01',
    endDate: '2026-01-31',
    amount,
    percent: percents[index] ?? '',
  }));

beforeEach(() => {
  api.mockClear();
});

describe('the periods of a budget', () => {
  it('moves an amount to its percent and a percent to its amount, rounded to two digits', () => {
    expect(percentOf('3000000', '12000000')).toBe('25');
    expect(percentOf('1000000', '12000000')).toBe('8.33');
    expect(amountOf('25', '12000000')).toBe('3000000');
    expect(amountOf('8.33', '12000000')).toBe('999600');
  });

  it('accepts a total within 0,10 of the budget and of 100, and names the cell that is off', () => {
    const budget = '12000000';
    expect(distributionProblems(periods(['6000000', '6000000'], ['50', '50']), budget)).toEqual({});
    expect(
      distributionProblems(periods(['6000000', '6000000.05'], ['50', '50']), budget),
    ).toEqual({});
    expect(distributionProblems(periods(['6000000', '5000000'], ['50', '50']), budget)).toEqual({
      amount: 11_000_000,
    });
    expect(distributionProblems(periods(['6000000', '6000000'], ['50', '40']), budget)).toEqual({
      percent: 90,
    });
  });

  it('refuses the save of manual periods that do not add up, by the cell `budgetDistributionTotal`, and lets equal periods pass', () => {
    const draft = (equally: boolean, amounts: string[]): CatalogDraft =>
      ({
        values: { distributeEqually: String(equally), budgetAmount: '12000000' },
        lines: {
          distribution: periods(amounts, ['50', '50']).map((row) => ({
            key: row.key,
            values: {
              startDate: row.startDate,
              endDate: row.endDate,
              amount: row.amount,
              percent: row.percent,
            },
          })),
        },
      }) as unknown as CatalogDraft;
    expect(budgetValidate(draft(true, ['1', '1']))).toEqual({});
    expect(budgetValidate(draft(false, ['6000000', '6000000']))).toEqual({});
    expect(
      budgetValidate(draft(false, ['6000000', '5000000'])).budgetDistributionTotal?.key,
    ).toBe('accounting.budgetScreen.distribution.mismatchAmount');
  });
});

describe('the notice of a budget', () => {
  it('words the record of a step notice from the budget, the account, the value and the excess, with a link to the budget', async () => {
    await show(<BudgetExcessLine data={EXCESS} note />);
    const line = await screen.findByText(/NS-00000007/u);
    await waitFor(() => expect(line.textContent).toContain('6427 Chi phí dịch vụ mua ngoài'));
    expect(line.textContent).toContain('Phòng Kế toán');
    expect(line.textContent).toContain('500,000');
    // Nothing is read back from the server: a notice is told once, in the answer of the step.
    expect(api).not.toHaveBeenCalledWith(
      expect.objectContaining({ path: 'accounting/postingWarnings' }),
    );
  });

  it('words a refusal at Stop from its metadata and says the exception role can approve it', async () => {
    await show(<BudgetExcessLine data={{ ...EXCESS, action: 'stop' }} note />);
    const line = await screen.findByText(/NS-00000007/u);
    expect(line.textContent).toContain('500,000');
    expect(screen.getByText(/exception role/u)).toBeInTheDocument();
  });

  it('ignores a record that names no budget', () => {
    expect(excessOf({ reason: 'other' })).toBeUndefined();
  });
});

describe('the report Ngân sách và thực tế', () => {
  it('reads the page the person asked for by limit and offset, and returns the count of all rows', async () => {
    const Probe = (): ReactElement => {
      const read = useBudgetVariance({
        fromFiscalYear: 'y1',
        toFiscalYear: 'y1',
        period: 'yearly',
        budgetAgainst: 'costCenter',
        limit: '50',
        offset: '100',
      });
      return <p>{read.data ? `total ${read.data.total}` : read.status}</p>;
    };
    await show(<Probe />);
    await screen.findByText('total 41');
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'accounting/budgetVariance',
        query: expect.objectContaining({ limit: '50', offset: '100' }),
      }),
    );
  });
});
