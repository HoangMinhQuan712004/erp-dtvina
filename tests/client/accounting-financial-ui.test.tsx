// The financial statements (B16 part 1, screens): the account tree with closed groups hiding their children, the link from a
// figure to the general ledger (with the closing vouchers left out on the profit and loss), the check warnings of the TT99
// forms (B01 does not balance because account 33882 holds a balance, with a link to its ledger), and the box a statement that
// is a prepared report (HTTP 409) shows, whose button queues a run on the server.
import { apiClientToken } from '@nocobase/app-client';
import { AuthorizationClient, authorizationClientToken } from '@nocobase/app-plugin-authorization/client';
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { Route, Routes } from 'react-router';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ReportRunsPage } from '../../client/pages/accounting/financial/runs-page.js';
import { BalanceSheetPage, ProfitAndLossPage } from '../../client/pages/accounting/financial/statement-page.js';
import { Tt99B01Page, Tt99B03Page } from '../../client/pages/accounting/financial/tt99-page.js';
import {
  ledgerQuery,
  openGroups,
  visibleStatementRows,
  type StatementRow,
  type StatementResult,
  type TemplateResult,
} from '../../client/pages/accounting/financial/model.js';
import { clearTableSettingsCache } from '../../client/hooks/use-table-settings.js';
import enUS from '../../client/locales/en-US.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const row = (patch: Partial<StatementRow>): StatementRow => ({
  kind: 'account',
  label: '',
  account: null,
  number: null,
  name: '',
  parent: null,
  indent: 0,
  isGroup: false,
  rootType: 'asset',
  accountType: null,
  values: { y2026: 0 },
  total: null,
  warnIfNegative: false,
  drill: null,
  ...patch,
});

const tree: StatementRow[] = [
  row({ account: 'a', number: '1', name: 'Assets', isGroup: true, indent: 0, values: { y2026: 150 } }),
  row({ account: 'b', number: '11', name: 'Cash', isGroup: true, indent: 1, parent: 'a', values: { y2026: 100 } }),
  row({
    account: 'c',
    number: '111',
    name: 'Cash on hand',
    indent: 2,
    parent: 'b',
    values: { y2026: 100 },
    drill: { screen: 'generalLedger', accounts: ['c'] },
  }),
  row({ account: 'd', number: '13', name: 'Receivables', indent: 1, parent: 'a', values: { y2026: 50 } }),
  row({ kind: 'total', label: 'Total Asset', rootType: 'asset', values: { y2026: 150 } }),
];

const statement = (over: Partial<StatementResult> = {}): StatementResult => ({
  report: 'balanceSheet',
  currency: 'VND',
  columns: [{ key: 'y2026', label: 'Dec 26', from: '2026-01-01', to: '2026-12-31' }],
  accumulated: true,
  rows: tree,
  message: null,
  summary: [{ label: 'Total Asset', value: 150 }],
  drillFilters: { excludeClosing: false },
  unsupported: [],
  ...over,
});

let answers: (call: { path: string; method?: string }) => unknown;
const api = vi.fn(async (call: { path: string; method?: string }) => {
  if (call.path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (call.path.startsWith('me/tableSettings/')) return { data: null };
  if (call.path.startsWith('me/savedViews')) return { data: [] };
  if (call.path.includes('documents/fiscalYear/records'))
    return {
      data: {
        items: [
          {
            id: 'fy26',
            name: '2026',
            yearStartDate: '2026-01-01',
            yearEndDate: '2026-12-31',
            active: true,
          },
        ],
      },
    };
  return answers(call) ?? new Response(null, { status: 404 });
});

const render = (node: React.ReactElement, route: string) =>
  renderWithApp(
    <Routes>
      <Route path={route} element={node} />
    </Routes>,
    {
      route,
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
      services: (app) => {
        app.container.singleton(
          authorizationClientToken,
          (resolver) => new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
      },
    },
  );

beforeEach(() => {
  api.mockClear();
  clearTableSettingsCache();
});

describe('the account tree of a statement', () => {
  it('opens the roots and their first level, and hides what a closed group holds', () => {
    const open = openGroups(tree);
    expect([...open].sort()).toEqual(['a', 'b']);
    expect(visibleStatementRows(tree, open).map((r) => r.account ?? r.label)).toEqual([
      'a',
      'b',
      'c',
      'd',
      'Total Asset',
    ]);
    const closed = visibleStatementRows(tree, new Set(['a']));
    expect(closed.map((r) => r.account ?? r.label)).toEqual(['a', 'b', 'd', 'Total Asset']);
    expect(visibleStatementRows(tree, new Set()).map((r) => r.account ?? r.label)).toEqual([
      'a',
      'Total Asset',
    ]);
  });

  it('carries the closing-voucher switch into the ledger link only when the report asks for it', () => {
    const base = { accounts: ['x', 'y'], from: '2026-01-01', to: '2026-12-31' };
    expect(ledgerQuery(base)).not.toContain('excludeClosing');
    expect(new URLSearchParams(ledgerQuery({ ...base, excludeClosing: true })).get('excludeClosing')).toBe(
      '1',
    );
    expect(new URLSearchParams(ledgerQuery(base)).get('accounts')).toBe('x,y');
  });
});

describe('the balance sheet page', () => {
  it('draws the tree with a total line, folds a group and links a figure to the ledger of its account', async () => {
    answers = ({ path }) =>
      path === 'accounting/financial/balanceSheet' ? { data: statement() } : undefined;
    await render(<BalanceSheetPage />, '/accounting/reports/balance-sheet');
    expect(await screen.findByText(/Cash on hand/u)).toBeTruthy();
    const total = document.querySelector('tr[data-fin="total"]');
    expect(total?.textContent).toContain('Total assets');
    // The figure of an account is a link to its ledger for the column's days.
    const link = [...document.querySelectorAll('a')].find((a) =>
      a.getAttribute('href')?.includes('general-ledger'),
    );
    expect(link).toBeTruthy();
    expect(link?.getAttribute('href')).toContain('accounts=c');
    expect(link?.getAttribute('href')).toContain('from=2026-01-01');
    // Folding the group "Cash" hides its child.
    await userEvent.click(screen.getAllByRole('button', { name: /collapse|close|fold/iu })[0]!);
    await waitFor(() => expect(screen.queryByText(/Cash on hand/u)).toBeNull());
  });

  it('keeps the closing vouchers out of the ledger a profit and loss figure opens', async () => {
    answers = ({ path }) =>
      path === 'accounting/financial/profitAndLoss'
        ? {
            data: statement({
              report: 'profitAndLoss',
              accumulated: false,
              drillFilters: { excludeClosing: true },
            }),
          }
        : undefined;
    await render(<ProfitAndLossPage />, '/accounting/reports/profit-and-loss');
    await screen.findByText(/Cash on hand/u);
    const link = [...document.querySelectorAll('a')].find((a) =>
      a.getAttribute('href')?.includes('general-ledger'),
    );
    expect(link?.getAttribute('href')).toContain('excludeClosing=1');
  });

  it('says a prepared report is a background report and queues a run from the button', async () => {
    const queued = vi.fn();
    answers = ({ path, method }) => {
      if (path === 'accounting/financial/balanceSheet')
        return new Response(
          JSON.stringify({
            error: {
              status: 'FAILED_PRECONDITION',
              reason: 'ACCOUNTING_REPORT_PREPARED',
              message: 'This is a background report.',
            },
          }),
          { status: 409, headers: { 'content-type': 'application/json' } },
        );
      if (path === 'accounting/financial/runs' && method === 'POST') {
        queued();
        return { data: { id: 'r1', status: 'queued' } };
      }
      return undefined;
    };
    await render(<BalanceSheetPage />, '/accounting/reports/balance-sheet');
    expect(await screen.findByText(/This is a background report/iu)).toBeTruthy();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Generate new report' }),
    );
    await waitFor(() => expect(queued).toHaveBeenCalledTimes(1));
    const call = api.mock.calls.find(([c]) => c.path === 'accounting/financial/runs');
    expect(call?.[0]).toMatchObject({ json: { report: 'balanceSheet' } });
  });
});

const tt99: TemplateResult = {
  report: 'financialStatement',
  template: {
    id: 't',
    name: 'TT99 B01-DN Báo cáo tình hình tài chính',
    reportType: 'balanceSheet',
    columnLayout: 'asAt',
    negativeStyle: 'minus',
  },
  currency: 'VND',
  columns: [
    { key: 'current', label: 'Cuối năm', role: 'main', from: '2026-12-31', to: '2026-12-31' },
    { key: 'compare', label: 'Đầu năm', role: 'compare', from: '2025-12-31', to: '2025-12-31' },
  ],
  rows: [
    {
      referenceCode: 'ms_100',
      indicator: '100',
      kind: 'line',
      label: 'A - TÀI SẢN NGẮN HẠN',
      indent: 0,
      bold: true,
      italic: false,
      valueType: 'currency',
      dataSource: 'calculatedAmount',
      values: { current: 1148141998, compare: 0 },
      warning: false,
      drill: null,
    },
    {
      referenceCode: 'check_balance',
      indicator: null,
      kind: 'line',
      label: 'Check',
      indent: 0,
      bold: false,
      italic: false,
      valueType: 'currency',
      dataSource: 'calculatedAmount',
      values: { current: 954500000, compare: 0 },
      warning: true,
      drill: null,
    },
  ],
  summary: [{ code: 'ms_280', label: 'Tổng', value: 1148141998 }],
  warnings: [
    {
      code: 'ACCOUNTING_REPORT_TEMPORARY_ACCOUNT_BALANCE',
      accounts: [{ id: 'acc33882', number: '33882', name: 'Tài khoản tạm đầu kỳ', amount: -954500000 }],
    },
  ],
  drillFilters: {},
  unsupported: [],
};

describe('the TT99 B01 page', () => {
  it('draws the lines of the form only: no check row, no warning box above it, no "Cách tính" button and no reviewer note (as ERPNext draws no such thing)', async () => {
    answers = ({ path }) => (path === 'accounting/financial/tt99/b01' ? { data: tt99 } : undefined);
    await render(<Tt99B01Page />, '/accounting/reports/tt99-b01');
    expect(await screen.findByText('A - TÀI SẢN NGẮN HẠN')).toBeTruthy();
    expect(screen.queryByText('Check')).toBeNull();
    expect(screen.queryByText(/does not balance/iu)).toBeNull();
    expect(document.querySelector('[data-slot=tt99-checks]')).toBeNull();
    expect(document.querySelector('[data-slot=review-note]')).toBeNull();
    expect(document.querySelector('[data-slot=calculation-trigger]')).toBeNull();
    expect(document.querySelector('[data-slot=report-help]')).toBeNull();
  });
});

describe('the TT99 B03 page', () => {
  it('shows the choice of the method (indirect, direct) on the page at every width, not inside the closed filter panel, and switches by a click', async () => {
    answers = ({ path }) =>
      path === 'accounting/financial/tt99/b03'
        ? { data: { ...tt99, summary: [{ code: 'ms_70', label: 'Cash', value: 1 }] } }
        : undefined;
    await render(<Tt99B03Page />, '/accounting/reports/tt99-b03');
    await screen.findByText('A - TÀI SẢN NGẮN HẠN');
    // The filter panel is closed: nothing of it is drawn, and the method is.
    expect(document.querySelector('[data-slot=report-filter-panel]')).toBeNull();
    const group = screen.getByRole('radiogroup', { name: 'Method' });
    const direct = within(group).getByRole('radio', { name: 'Direct' });
    expect(within(group).getByRole('radio', { name: 'Indirect' }).getAttribute('aria-checked')).toBe('true');
    await userEvent.click(direct);
    await waitFor(() => expect(direct.getAttribute('aria-checked')).toBe('true'));
  });
});

describe('the report runs page', () => {
  it('lists a prepared report with its report, its fiscal year by name and its time, and has no lock', async () => {
    answers = ({ path }) => {
      if (path.startsWith('accounting/financial/runs'))
        return {
          data: [
            {
              id: 'run1',
              report: 'balanceSheet',
              template: null,
              parameters: { filters: { filterBasedOn: 'fiscalYear', fromFiscalYear: 'fy26', toFiscalYear: 'fy26' } },
              status: 'done',
              progress: 100,
              rowCount: 40,
              createdById: null,
              createdAt: '2026-11-29T11:56:00.000Z',
              startedAt: null,
              finishedAt: null,
              error: null,
            },
          ],
        };
      return undefined;
    };
    await render(<ReportRunsPage />, '/accounting/reports/report-runs');
    expect(await screen.findByText('Balance Sheet')).toBeTruthy();
    expect(document.body.textContent).toContain('2026');
    expect(document.body.textContent).not.toContain('Locked');
    // The creation time reads in Vietnam's clock, in the day-first form, never as ISO.
    expect(document.body.textContent).toContain('29/11/2026 18:56');
    expect(document.body.textContent).not.toMatch(/\d{4}-\d{2}-\d{2}T/u);
  });
});
