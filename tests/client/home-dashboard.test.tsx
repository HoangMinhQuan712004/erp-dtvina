import { apiClientToken, realtimeClientToken } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
  type AuthorizationSnapshot,
} from '@nocobase/app-plugin-authorization/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import { UsersIcon } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';

import packageMetadata from '../../package.json' with { type: 'json' };
import type { PalettePage } from '../../client/components/command-palette-model.js';
import enUS from '../../client/locales/en-US.js';
import { HomeDashboard } from '../../client/pages/home/dashboard.js';
import type { RecentItems } from '../../client/hooks/use-recent-items.js';
import { companyToday } from '../../client/lib/company-day.js';

// The daily part of the home page (.agents/rules/shell.md, "Trang chủ"): what waits for the viewer, the money figures
// and the chart for who may read the accounting reports, and the recently opened list.

const ROUTES = vi.hoisted(() => {
  const route = (name: string, path: string) => ({
    id: name,
    name,
    path,
    packageName: 'erp2',
    componentLoader: () => Promise.resolve({ default: () => null }),
    children: [],
  });
  return [
    route('salesInvoices', '/sales/invoices'),
    route('salesInvoicesRecord', '/sales/invoices/:id'),
    route('purchaseInvoices', '/purchasing/invoices'),
    route('accountingPaymentEntries', '/accounting/payments'),
    route('accountingJournalEntries', '/accounting/journal-entries'),
    route('accountingGeneralLedger', '/accounting/reports/general-ledger'),
    route('accountingAgingReceivable', '/accounting/reports/aging-receivable'),
    route('accountingAgingPayable', '/accounting/reports/aging-payable'),
  ];
});
vi.mock('../../client/routing/route-context.js', async (original) => ({
  ...(await original<object>()),
  useRouteTree: () => ROUTES,
  useRouteAccess: () => ({ denied: new Set<string>(), loading: false }),
}));

const copy = enUS.homeDashboard;
const usersPage: PalettePage = {
  key: 'erp2:settingsUsers',
  matchKeys: ['erp2:settingsUsers'],
  path: '/settings/users',
  title: 'Users',
  context: ['System settings'],
  icon: UsersIcon,
  tone: 'blue',
};
const inboxPage: PalettePage = {
  key: 'erp2:inbox',
  matchKeys: ['erp2:inbox'],
  path: '/inbox',
  title: 'Inbox',
  context: [],
  tone: 'green',
};
const nothingRecent: RecentItems = { pages: [], documents: [] };

const seller: AuthorizationSnapshot = {
  unrestricted: false,
  permissions: [],
};
const admin: AuthorizationSnapshot = { unrestricted: true, permissions: [] };

const waiting = {
  currency: 'VND',
  approvals: {
    count: 3,
    capped: false,
    oldest: new Date(Date.now() - 2 * 86_400_000).toISOString(),
  },
  overdueSales: { count: 4, capped: false, amount: 86_500_000 },
  overduePurchase: { count: 0, capped: false, amount: 0 },
  purchaseDueSoon: { count: 2, capped: false, amount: 42_000_000 },
  unallocatedPayments: { count: 1, capped: false, amount: 15_300_000 },
  draftVouchers: { count: 1000, capped: true, oldest: null },
};

const finance = {
  currency: 'VND',
  date: '2026-12-11',
  fiscalYear: { id: 'y', name: '2026', start: '2026-01-01', end: '2026-12-31' },
  cash: { amount: 48_200_000, accounts: ['c1'] },
  bank: { amount: 612_750_000, accounts: ['b1', 'b2'] },
  receivable: { outstanding: 318_400_000, overdue: 86_500_000 },
  payable: { outstanding: 204_100_000, overdue: 0 },
  months: Array.from({ length: 12 }, (_, at) => {
    const month = String(at + 1).padStart(2, '0');
    return {
      from: `2026-${month}-01`,
      to: `2026-${month}-28`,
      revenue: at === 2 ? 900_000_000 : 100_000_000,
      expense: at === 2 ? 450_000_000 : 50_000_000,
    };
  }),
};

function renderDashboard({
  recent = nothingRecent,
  permissions = admin,
  summary = waiting as Record<string, unknown>,
  money = finance as unknown,
  leadOnly = false,
}: {
  recent?: RecentItems;
  permissions?: AuthorizationSnapshot;
  summary?: Record<string, unknown>;
  money?: unknown;
  leadOnly?: boolean;
} = {}) {
  const calls: string[] = [];
  const api = ({ path }: ApiCall) => {
    calls.push(path);
    if (path === 'authorization/permissions') return { data: permissions };
    if (path === 'accounting/homeSummary') return { data: summary };
    if (path === 'accounting/homeFinance') return { data: money };
    return new Response(null, { status: 404 });
  };
  return {
    calls,
    rendered: renderWithApp(
      <HomeDashboard
        pages={[inboxPage, usersPage]}
        recent={recent}
        lead={leadOnly ? <p>setup</p> : undefined}
        leadOnly={leadOnly}
      />,
      {
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: enUS },
        fetch: answerApi(api),
        services: (app) => {
          app.container.singleton(
            authorizationClientToken,
            (resolver) =>
              new AuthorizationClient(resolver.resolve(apiClientToken)),
          );
          const realtime = app.container.resolve(realtimeClientToken);
          vi.spyOn(realtime, 'watch').mockImplementation(() => ({
            close: vi.fn(),
          }));
          vi.spyOn(realtime, 'subscribe').mockReturnValue(vi.fn());
          vi.spyOn(realtime, 'onOpen').mockReturnValue(vi.fn());
        },
      },
    ),
  };
}

const block = (name: string) => within(screen.getByRole('region', { name }));

describe('home dashboard', () => {
  it('lists only what waits, each row opening its list already filtered', async () => {
    await renderDashboard().rendered;
    await screen.findByText(copy.todo.items.approvals);
    const links = block(copy.todo.title).getAllByRole('link');
    expect(links.map((link) => link.dataset.todo)).toEqual([
      'approvals',
      'overdueSales',
      'purchaseDueSoon',
      'unallocatedPayments',
      'draftVouchers',
    ]);
    expect(links[0]).toHaveAttribute('href', '/inbox?tab=todo&kind=approval');
    expect(links[0]).toHaveTextContent('Oldest from 2 days ago');
    expect(links[1]).toHaveAttribute('href', '/sales/invoices?tab=overdue');
    expect(links[1]).toHaveTextContent('86,500,000');
    const due = new URL(links[2].getAttribute('href')!, 'http://x');
    expect(due.pathname).toBe('/purchasing/invoices');
    expect(due.searchParams.get('tab')).toBe('unpaid');
    const [condition] = JSON.parse(due.searchParams.get('filter')!) as {
      field: string;
      op: string;
      value: string[];
    }[];
    expect(condition).toMatchObject({ field: 'dueDate', op: 'between' });
    expect(condition.value[0]).toBe(companyToday());
    expect(links[3]).toHaveAttribute(
      'href',
      '/accounting/payments?tab=unallocated',
    );
    expect(links[4]).toHaveTextContent('1,000+');
  });

  it('says there is nothing to handle in one line', async () => {
    await renderDashboard({
      summary: { currency: 'VND', approvals: { count: 0, capped: false } },
    }).rendered;
    expect(await screen.findByText(copy.todo.none)).toBeVisible();
    expect(block(copy.todo.title).queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows the money figures, each opening its report, and the chart by month', async () => {
    await renderDashboard().rendered;
    await screen.findByText(copy.finance.cash);
    const money = block(copy.finance.title);
    const figure = (name: string) =>
      document.querySelector<HTMLAnchorElement>(`[data-figure='${name}']`)!;
    expect(figure('cash')).toHaveTextContent('48,200,000');
    expect(figure('cash').getAttribute('href')).toBe(
      '/accounting/reports/general-ledger?accounts=c1&from=2026-01-01&to=2026-12-11',
    );
    expect(figure('bank').getAttribute('href')).toContain('accounts=b1%2Cb2');
    // The overdue money is said once, in the to-do rows: the ageing report nets returns and advances, so a second figure here differs.
    expect(figure('receivable')).not.toHaveTextContent(/overdue/iu);
    expect(figure('receivable')).toHaveAttribute(
      'href',
      '/accounting/reports/aging-receivable',
    );
    // Twelve months, each saying its figures; the tallest pair is March.
    const months = money.getAllByRole('img');
    expect(months).toHaveLength(12);
    expect(months[2].getAttribute('aria-label')).toMatch(
      /Month 3\/2026: revenue .*900,000,000, expense .*450,000,000/u,
    );
    const bar = (at: number, series: string) =>
      months[at].querySelector<HTMLElement>(`[data-bar='${series}']`)!.style
        .height;
    expect(parseFloat(bar(2, 'revenue'))).toBeGreaterThan(
      parseFloat(bar(2, 'expense')),
    );
    expect(money.getByText(/VND million/u)).toBeVisible();
  });

  it('draws no money block, and asks for none, without the right to read the reports', async () => {
    const { calls, rendered } = renderDashboard({ permissions: seller });
    await rendered;
    await screen.findByText(copy.todo.items.approvals);
    expect(
      screen.queryByRole('region', { name: copy.finance.title }),
    ).not.toBeInTheDocument();
    expect(calls).not.toContain('accounting/homeFinance');
  });

  it('draws no money block while the books hold no entry', async () => {
    const { calls, rendered } = renderDashboard({ money: null });
    await rendered;
    await waitFor(() => expect(calls).toContain('accounting/homeFinance'));
    await waitFor(() =>
      expect(
        screen.queryByRole('region', { name: copy.finance.title }),
      ).not.toBeInTheDocument(),
    );
  });

  it('lists recent records before pages, leaves out what the menu has, and draws nothing when empty', async () => {
    const first = renderDashboard({
      recent: {
        pages: [{ key: inboxPage.key }, { key: usersPage.key }, { key: 'x' }],
        documents: [
          {
            type: 'salesInvoice',
            id: '1',
            number: 'HDB-00042',
            label: 'Dai Viet Co',
            typeTitle: 'navigation.home',
            status: null,
          },
        ],
      },
    });
    const { unmount } = await first.rendered;
    const links = block(copy.recent.title).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/sales/invoices/1',
      '/settings/users',
    ]);
    expect(links[0]).toHaveTextContent('HDB-00042Dai Viet Co');
    unmount();

    await renderDashboard().rendered;
    expect(
      screen.queryByRole('region', { name: copy.recent.title }),
    ).not.toBeInTheDocument();
  });

  it('leaves the daily part out while the first setup is open', async () => {
    const { calls, rendered } = renderDashboard({ leadOnly: true });
    await rendered;
    expect(screen.getByText('setup')).toBeVisible();
    expect(
      screen.queryByRole('region', { name: copy.todo.title }),
    ).not.toBeInTheDocument();
    expect(calls).not.toContain('accounting/homeSummary');
  });
});
