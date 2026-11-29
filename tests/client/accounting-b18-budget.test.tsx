// U-B18: the budget screens' logic and the notices a voucher shows (budget.js, budget.py, budget_variance_report.js):
//   - the periods' amount and percent follow each other, and a total that is off is named on the cell that is wrong;
//   - an approved voucher that went over shows the strip built from `GET postingWarnings`, never the server's English sentence;
//   - a refused approval (`ACCOUNTING_BUDGET_EXCEEDED`) shows its metadata as a sentence of the person's language;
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
  BudgetBlockStrip,
  BudgetWarningStrip,
  clearBudgetBlock,
  reportBudgetBlock,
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
  if (path === 'accounting/postingWarnings')
    return {
      data: [
        {
          kind: 'budget',
          message: 'SERVER ENGLISH SENTENCE',
          data: EXCESS,
        },
      ],
    };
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

describe('the notices of a voucher', () => {
  it('shows an approved voucher that went over as a strip built from the warning, with the budget, the account, the value and the excess', async () => {
    await show(<BudgetWarningStrip voucherType='journalEntry' voucherId='v1' approved />);
    const strip = await screen.findByRole('status');
    await waitFor(() => expect(strip.textContent).toContain('NS-00000007'));
    expect(strip.textContent).toContain('6427 Chi phí dịch vụ mua ngoài');
    expect(strip.textContent).toContain('Phòng Kế toán');
    expect(strip.textContent).toContain('500,000');
    expect(strip.textContent).not.toContain('SERVER ENGLISH SENTENCE');
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'accounting/postingWarnings',
        query: { voucherType: 'journalEntry', voucherId: 'v1' },
      }),
    );
  });

  it('reads nothing for a voucher that is not approved', async () => {
    await show(<BudgetWarningStrip voucherType='journalEntry' voucherId='v2' approved={false} />);
    expect(screen.queryByRole('status')).toBeNull();
    expect(api).not.toHaveBeenCalledWith(
      expect.objectContaining({ path: 'accounting/postingWarnings' }),
    );
  });

  it('shows the refusal of an approval as a sentence from its metadata, and nothing once it is cleared', async () => {
    reportBudgetBlock('journalEntry', 'v3', { ...EXCESS, action: 'stop' });
    await show(<BudgetBlockStrip voucherType='journalEntry' voucherId='v3' />);
    const strip = await screen.findByRole('alert');
    expect(strip.textContent).toContain('Not approved: over budget');
    expect(strip.textContent).toContain('NS-00000007');
    expect(strip.textContent).toContain('500,000');
    clearBudgetBlock('journalEntry', 'v3');
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('ignores a refusal whose metadata names no budget', () => {
    expect(reportBudgetBlock('journalEntry', 'v4', { reason: 'other' })).toBe(false);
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
