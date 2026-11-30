// The accounting report screens (U9, docs/design/accounting-ui.md section 8): the filters live on the URL and read back,
// the running balance goes right across pages, the trial balance is a tree whose branches open and close, an unbalanced
// book shows its strip, a 413 says what to do, a line opens its own voucher, and "Xuất Excel" sends an operation key.
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import { buildLedgerItems } from '../../client/pages/accounting/reports/ledger-items.js';
import { GeneralLedgerPage } from '../../client/pages/accounting/reports/ledger-page.js';
import {
  defaultOpen,
  exportFilters,
  ledgerQuery,
  readLedgerFilters,
  readTrialFilters,
  trialQuery,
  visibleRows,
  type LedgerPage,
  type LedgerRow,
  type TrialResult,
  type TrialRow,
} from '../../client/pages/accounting/reports/model.js';
import { distinguishingRanks } from '../../client/pages/accounting/reports/ledger-ranks.js';
import { TrialBalancePage } from '../../client/pages/accounting/reports/trial-page.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const NOW = new Date(2026, 10, 28);

describe('the filters on the URL', () => {
  it('reads what the URL holds, and writes back the same request', () => {
    const params = new URLSearchParams(
      'from=2026-11-01&to=2026-11-30&accounts=a1,a2&voucher=HDB-1&showCancelled=1&groupBy=account',
    );
    const filters = readLedgerFilters(params, 'generalLedger', NOW);
    expect(filters).toMatchObject({
      from: '2026-11-01',
      to: '2026-11-30',
      accounts: ['a1', 'a2'],
      voucher: 'HDB-1',
      showCancelled: true,
      showOpeningEntries: false,
      groupBy: 'account',
    });
    expect(ledgerQuery(filters, 'generalLedger')).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
      accounts: 'a1,a2',
      voucher: 'HDB-1',
      groupBy: 'account',
      showCancelled: 'true',
    });
  });

  it('keeps the reversal lines and the period closing entries on unless the URL turns them off (B10)', () => {
    const defaults = readLedgerFilters(new URLSearchParams(), 'generalLedger', NOW);
    expect(defaults.showReversals).toBe(true);
    expect(ledgerQuery(defaults, 'generalLedger')).not.toHaveProperty('showReversals');
    const hidden = readLedgerFilters(
      new URLSearchParams('showReversals=0'),
      'generalLedger',
      NOW,
    );
    expect(hidden.showReversals).toBe(false);
    expect(ledgerQuery(hidden, 'generalLedger').showReversals).toBe('false');

    const trial = readTrialFilters(new URLSearchParams(), NOW);
    expect(trial.withPeriodClosingEntryForOpening).toBe(true);
    expect(trial.withPeriodClosingEntryForCurrentPeriod).toBe(true);
    expect(trialQuery(trial)).not.toHaveProperty('withPeriodClosingEntryForOpening');
    const off = readTrialFilters(
      new URLSearchParams(
        'withPeriodClosingEntryForOpening=false&withPeriodClosingEntryForCurrentPeriod=false',
      ),
      NOW,
    );
    expect(trialQuery(off)).toMatchObject({
      withPeriodClosingEntryForOpening: 'false',
      withPeriodClosingEntryForCurrentPeriod: 'false',
    });
  });

  it('falls back to the first of last month and today, and ignores a bad day', () => {
    const filters = readLedgerFilters(
      new URLSearchParams('from=garbage'),
      'generalLedger',
      NOW,
    );
    expect(filters.from).toBe('2026-10-01');
    expect(filters.to).toBe('2026-11-28');
    expect(readTrialFilters(new URLSearchParams(), NOW).from).toBe(
      '2026-01-01',
    );
  });

  it('keeps the party ledger on a party type and always grouped by party', () => {
    const filters = readLedgerFilters(
      new URLSearchParams('groupBy=account'),
      'partyLedger',
      NOW,
    );
    expect(filters.partyType).toBe('customer');
    expect(filters.groupBy).toBe('party');
    expect(ledgerQuery(filters, 'partyLedger').partyType).toBe('customer');
  });

  it('sends the export the same filters, flags as booleans and lists as lists', () => {
    const query = trialQuery(
      readTrialFilters(
        new URLSearchParams('showZeroValues=1&costCenters=c1,c2'),
        NOW,
      ),
    );
    expect(exportFilters(query)).toMatchObject({
      showZeroValues: true,
      costCenters: ['c1', 'c2'],
    });
  });
});

const row = (
  n: number,
  debit: number,
  credit: number,
  balance: number,
  group: string | null = null,
): LedgerRow => ({
  id: `r${n}`,
  postingDate: '2026-11-0' + n,
  account: 'acc131',
  accountNumber: '131',
  accountName: 'Phải thu của khách hàng',
  partyType: 'customer',
  party: 'p1',
  partyName: 'Minh Phát',
  voucherType: 'salesInvoice',
  voucherNo: `v${n}`,
  voucherNumber: `HDB-2026-0000${n}`,
  voucherSubtype: null,
  costCenterName: null,
  against: '511',
  dueDate: null,
  billNo: null,
  remarks: null,
  isCancelled: false,
  debit,
  credit,
  balance,
  group,
});
const summary = {
  opening: { debit: 100, credit: 0 },
  total: { debit: 350, credit: 50 },
  closing: { debit: 400, credit: 0 },
};
const ledgerPage = (
  rows: LedgerRow[],
  nextCursor: string | null,
  groupBy: LedgerPage['groupBy'] = 'none',
): LedgerPage => ({
  from: '2026-11-01',
  to: '2026-11-30',
  groupBy,
  openingCounted: true,
  summary,
  groups: [],
  rows,
  nextCursor,
});

describe('the lines of one ledger page', () => {
  const page2 = {
    ...ledgerPage([row(3, 150, 0, 400)], null),
    page: 2,
    total: 3,
    totalCapped: false,
    prevCursor: 'prev',
  } as LedgerPage;
  const first = {
    ...ledgerPage([row(1, 200, 0, 300), row(2, 0, 50, 250)], 'next'),
    page: 1,
    total: 3,
    totalCapped: false,
    prevCursor: null,
  } as LedgerPage;

  it('shows the opening line on page 1 only, and says whether a page comes before and after', () => {
    const view = buildLedgerItems([first], new Set());
    expect(view.hasNext).toBe(true);
    expect(view.hasPrevious).toBe(false);
    expect(view.total).toBe(3);
    expect(view.items.map((item) => item.kind)).toEqual([
      'opening',
      'row',
      'row',
    ]);
    const next = buildLedgerItems([page2], new Set());
    expect(next.hasNext).toBe(false);
    expect(next.hasPrevious).toBe(true);
    expect(next.items.map((item) => item.kind)).toEqual(['row']);
  });

  it("keeps the server's running balance on the page it asked for and repeats no total under the table", () => {
    const view = buildLedgerItems([page2], new Set());
    const balances = view.items.flatMap((item) =>
      item.kind === 'row' ? [item.row.balance] : [],
    );
    // The balance is the server's, so page 2 continues from page 1 without the screen adding anything.
    expect(balances).toEqual([400]);
    expect(view.summary?.closing).toEqual({ debit: 400, credit: 0 });
  });
});

const tree = (
  account: string,
  parent: string | null,
  indent: number,
  isGroup: boolean,
  debit = 0,
  credit = 0,
  more: Partial<TrialRow> = {},
): TrialRow => ({
  account,
  number: account,
  name: `Tài khoản ${account}`,
  parent,
  indent,
  isGroup,
  rootType: null,
  openingDebit: 0,
  openingCredit: 0,
  debit,
  credit,
  closingDebit: debit,
  closingCredit: credit,
  ...more,
});

describe('the trial balance tree', () => {
  const rows = [
    tree('1', null, 0, true, 300, 0),
    tree('11', '1', 1, true, 300, 0),
    tree('111', '11', 2, false, 300, 0),
    tree('5', null, 0, true, 0, 300),
    tree('511', '5', 1, false, 0, 300),
  ];

  it('shows the first level, and a branch hides and shows its accounts', () => {
    const open = defaultOpen(rows);
    expect(visibleRows(rows, open).map((r) => r.account)).toEqual([
      '1',
      '11',
      '5',
      '511',
    ]);
    expect(
      visibleRows(rows, new Set([...open, '11'])).map((r) => r.account),
    ).toContain('111');
    expect(visibleRows(rows, new Set<string>()).map((r) => r.account)).toEqual([
      '1',
      '5',
    ]);
  });
});

// ---- The screens, against a scripted API ----

let ledger: unknown;
let trial: unknown;
let posted: { path: string; key: string | null; body: unknown }[] = [];
const calls: ApiCall[] = [];
const api = vi.fn((call: ApiCall) => {
  calls.push(call);
  const { method, path } = call;
  if (path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (path === 'documents') return { data: [] };
  if (method === 'GET' && path === 'accounting/reports/generalLedger')
    return ledger;
  if (method === 'GET' && path === 'accounting/reports/trialBalance')
    return trial;
  if (method === 'GET' && path.startsWith('me/')) return { data: null };
  if (method === 'GET' && path.startsWith('excel/tasks/'))
    return { data: { id: 't1', status: 'completed', progress: 100 } };
  return { data: [] };
});

function Probe() {
  const location = useLocation();
  return <span data-testid='where'>{location.pathname + location.search}</span>;
}

async function renderReport(route: string) {
  const answer = answerApi(api);
  return renderWithApp(
    <>
      <Probe />
      <Routes>
        <Route
          path='/accounting/reports/general-ledger'
          element={<GeneralLedgerPage />}
        >
          <Route
            path='sales-invoices/:voucherNo'
            element={<p>drawer of a sales invoice</p>}
          />
        </Route>
        <Route
          path='/accounting/reports/trial-balance'
          element={<TrialBalancePage />}
        />
      </Routes>
    </>,
    {
      route,
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: async (request) => {
        if (request.method === 'POST') {
          posted.push({
            path: new URL(request.url).pathname,
            key: request.headers.get('Idempotency-Key'),
            body: await request.clone().json(),
          });
          return Response.json(
            { data: { id: 't1', status: 'queued', progress: 0 } },
            { status: 202 },
          );
        }
        return answer(request);
      },
      services(app) {
        app.container.singleton(
          authorizationClientToken,
          (resolver) =>
            new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
      },
    },
  );
}

const trialResult = (over: Partial<TrialResult> = {}): TrialResult => ({
  fiscalYear: {
    id: 'fy',
    name: '2026',
    start: '2026-01-01',
    end: '2026-12-31',
  },
  from: '2026-01-01',
  to: '2026-11-28',
  clamped: false,
  rows: [
    tree('1', null, 0, true, 300, 0, { closingDebit: 300 }),
    tree('11', '1', 1, true, 300, 0),
    tree('111', '11', 2, false, 300, 0),
    tree('5', null, 0, true, 0, 300, { closingCredit: 300 }),
    tree('511', '5', 1, false, 0, 300),
  ],
  total: {
    openingDebit: 0,
    openingCredit: 0,
    debit: 300,
    credit: 300,
    closingDebit: 300,
    closingCredit: 300,
  },
  unbalanced: { opening: false, period: false, closing: false },
  ...over,
});

beforeEach(() => {
  api.mockClear();
  calls.length = 0;
  posted = [];
  ledger = {
    data: ledgerPage([row(1, 200, 0, 300), row(2, 0, 50, 250)], null),
  };
  trial = { data: trialResult() };
});

describe('the trial balance screen', () => {
  it('opens a branch on a click and closes it again, the total line staying put', async () => {
    const user = userEvent.setup();
    await renderReport('/accounting/reports/trial-balance');
    const total = await screen.findByText(enUS.accountingReports.trial.total);
    expect(total).toBeInTheDocument();
    const totalLine = () => document.querySelector('[data-line-key=total]');
    expect(totalLine()).not.toBeNull();
    expect(document.querySelector('[data-unbalanced]')).toBeNull();
    const child = () => screen.queryByRole('link', { name: /^111 / });
    expect(child()).toBeNull();

    await user.click(screen.getByRole('button', { name: /^Expand 11 /u }));
    await waitFor(() => expect(child()).not.toBeNull());
    await user.click(screen.getByRole('button', { name: /^Collapse 11 /u }));
    await waitFor(() => expect(child()).toBeNull());
    expect(totalLine()).not.toBeNull();
  });

  it('sorts the accounts inside each level, a parent staying above its children', async () => {
    const user = userEvent.setup();
    await renderReport('/accounting/reports/trial-balance');
    await screen.findByText(enUS.accountingReports.trial.total);
    await settle();
    const order = () =>
      [...document.querySelectorAll('tbody tr[data-line-key] , tbody tr')]
        .map((tr) => tr.querySelector('a[data-slot=account-link]')?.textContent?.split(' ')[0])
        .filter(Boolean);
    expect(order()).toEqual(['1', '11', '5', '511']);
    const head = document.querySelector(
      'th[data-column=debit] [data-slot=data-table-sort]',
    ) as HTMLElement;
    // Account 5 carries no period debit, account 1 does: ascending puts 5 first, then the second press puts 1 first; each
    // branch keeps its child right under it.
    await user.click(head);
    await waitFor(() => expect(order()).toEqual(['5', '511', '1', '11']));
    await user.click(
      document.querySelector(
        'th[data-column=debit] [data-slot=data-table-sort]',
      ) as HTMLElement,
    );
    await waitFor(() => expect(order()).toEqual(['1', '11', '5', '511']));
  });

  it('warns when debit differs from credit, and the switch turns the profit-or-loss on in the URL', async () => {
    const user = userEvent.setup();
    trial = {
      data: trialResult({
        total: {
          openingDebit: 0,
          openingCredit: 40,
          debit: 300,
          credit: 300,
          closingDebit: 300,
          closingCredit: 340,
        },
        unbalanced: { opening: true, period: false, closing: true },
      }),
    };
    await renderReport('/accounting/reports/trial-balance');
    expect(
      await screen.findByText(enUS.accountingReports.trial.unbalancedTitle),
    ).toBeInTheDocument();
    expect(
      document.querySelectorAll('[data-unbalanced]').length,
    ).toBeGreaterThan(0);
    await user.click(
      screen.getByRole('switch', {
        name: enUS.accountingReports.filters.showUnclosed,
      }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('where')).toHaveTextContent(
        'showUnclosedProfitLoss=1',
      ),
    );
    const last = calls
      .filter((call) => call.path.endsWith('trialBalance'))
      .at(-1)!;
    expect(JSON.stringify(last)).toContain('showUnclosedProfitLoss');
  });
});

/** Lets the table finish its first measuring, which redraws the rows, before a test clicks inside one. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 300));

describe('the general ledger screen', () => {
  it('says what to do when the report is too large (413)', async () => {
    ledger = Response.json(
      {
        error: {
          reason: 'ACCOUNTING_REPORT_TOO_LARGE',
          message: 'Too large',
          metadata: { rows: 250000, max: 100000 },
        },
      },
      { status: 413 },
    );
    await renderReport(
      '/accounting/reports/general-ledger?from=2026-11-01&to=2026-11-30',
    );
    const alert = await screen.findByText(
      enUS.accountingReports.states.tooLargeTitle,
    );
    const box = alert.closest('[data-slot=report-too-large]') as HTMLElement;
    expect(box).toHaveTextContent('250,000');
    expect(box).toHaveTextContent('100,000');
    // Advice to narrow, and a way out that has no limit: the export.
    expect(
      within(box).getByRole('button', { name: enUS.accountingReports.export }),
    ).toBeInTheDocument();
  });

  it('opens the voucher of the line that is clicked, and keeps the filters in the address', async () => {
    const user = userEvent.setup();
    await renderReport(
      '/accounting/reports/general-ledger?from=2026-11-01&to=2026-11-30&accounts=acc131',
    );
    await screen.findAllByText('HDB-2026-00002');
    // The table measures its columns and redraws its rows once; click only after that settled.
    await settle();
    await user.click(
      (await screen.findAllByRole('link', { name: 'HDB-2026-00002' }))[0]!,
    );
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toMatch(
        /\/accounting\/reports\/general-ledger\/sales-invoices\/v2\?.*accounts=acc131/u,
      ),
    );
    expect(
      await screen.findByText('drawer of a sales invoice'),
    ).toBeInTheDocument();
  });

  it('sorts by a column on the server, hides the running balance, and goes back to the date order', async () => {
    const user = userEvent.setup();
    await renderReport(
      '/accounting/reports/general-ledger?from=2026-11-01&to=2026-11-30&accounts=acc131',
    );
    await screen.findAllByText('HDB-2026-00002');
    await settle();
    expect(
      screen.queryByText(/running balance is hidden/u),
    ).not.toBeInTheDocument();
    const head = document.querySelector(
      'th[data-column=debit] [data-slot=data-table-sort]',
    ) as HTMLElement;
    await user.click(head);
    await waitFor(() =>
      expect(screen.getByTestId('where')).toHaveTextContent(
        'sortBy=debit&sortDir=asc',
      ),
    );
    // The server is asked for that order, and the balance (right only in date order) gives way to the explanation.
    await waitFor(() =>
      expect(
        JSON.stringify(
          calls.filter((call) => call.path.endsWith('generalLedger')).at(-1),
        ),
      ).toContain('"sortBy":"debit"'),
    );
    expect(await screen.findByText(/running balance is hidden/u)).toBeVisible();
    expect(document.querySelector('th[data-column=balance]')).toBeNull();

    await user.click(
      screen.getByRole('button', { name: enUS.accountingReports.sort.backToDate }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).not.toContain('sortBy'),
    );
    expect(document.querySelector('th[data-column=balance]')).not.toBeNull();
  });

  it("sends the export the screen's own filters with an operation key", async () => {
    const user = userEvent.setup();
    await renderReport(
      '/accounting/reports/general-ledger?from=2026-11-01&to=2026-11-30&accounts=acc131',
    );
    await screen.findAllByText('HDB-2026-00001');
    // ERPNext's menu: ⋯ → Export → the dialog's "Download".
    await user.click(
      screen.getByRole('button', { name: enUS.accountingReports.output.menu }),
    );
    await user.click(
      await screen.findByRole('menuitem', {
        name: enUS.accountingReports.output.export,
      }),
    );
    await user.click(
      await screen.findByRole('button', {
        name: enUS.accountingReports.output.download,
      }),
    );
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]!.path).toMatch(/accounting\/reports\/export$/u);
    expect(posted[0]!.key).toBeTruthy();
    expect(posted[0]!.body).toMatchObject({
      report: 'generalLedger',
      format: 'xlsx',
      includeFilters: false,
      filters: {
        from: '2026-11-01',
        to: '2026-11-30',
        accounts: ['acc131'],
      },
    });
  });
});

describe('the columns that say whose a ledger line is', () => {
  it('never leave by width unless the filter names exactly one account or party', () => {
    // General ledger: no account or several → the account column stays; one account → it may leave (the heading says it).
    expect(distinguishingRanks('generalLedger', { accounts: 0, parties: 0 }).account).toBeUndefined();
    expect(distinguishingRanks('generalLedger', { accounts: 3, parties: 0 }).account).toBeUndefined();
    expect(distinguishingRanks('generalLedger', { accounts: 1, parties: 0 }).account).toBe(3);
    // Party ledger: the party column, in the same way.
    expect(distinguishingRanks('partyLedger', { accounts: 0, parties: 0 }).party).toBeUndefined();
    expect(distinguishingRanks('partyLedger', { accounts: 0, parties: 2 }).party).toBeUndefined();
    expect(distinguishingRanks('partyLedger', { accounts: 0, parties: 1 }).party).toBe(2);
    // The other ledger's column keeps its rank: a general ledger's party and a party ledger's account may still leave.
    expect(distinguishingRanks('generalLedger', { accounts: 3, parties: 3 }).party).toBe(2);
    expect(distinguishingRanks('partyLedger', { accounts: 3, parties: 3 }).account).toBe(3);
  });
});
