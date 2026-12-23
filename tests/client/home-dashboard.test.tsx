import { apiClientToken, realtimeClientToken } from '@nocobase/app-client';
import {
  AuthenticationProvider,
  authenticationClientToken,
} from '@nocobase/app-plugin-authentication/client';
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
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UsersIcon } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';

import packageMetadata from '../../package.json' with { type: 'json' };
import type { PalettePage } from '../../client/components/command-palette-model.js';
import enUS from '../../client/locales/en-US.js';
import { HomeDashboard } from '../../client/pages/home/dashboard.js';
import { FinanceSkeleton } from '../../client/pages/home/finance.js';
import { FocusSkeleton } from '../../client/pages/home/focus.js';
import { addDays } from '../../client/pages/home/work.js';
import { companyToday } from '../../client/lib/company-day.js';
import type { RecentItems } from '../../client/hooks/use-recent-items.js';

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
    route('salesInvoicesNew', '/sales/invoices/new'),
    route('stockItems', '/stock/items'),
    route('manufacturingWorkOrders', '/manufacturing/work-orders'),
    route('manufacturingWorkOrdersRecord', '/manufacturing/work-orders/:id'),
    route('accountingPaymentEntriesNew', '/accounting/payments/new'),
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

const person = (id: string, name: string) => ({
  id,
  name,
  initials: name.slice(0, 2).toUpperCase(),
});

const TODAY = companyToday();

/** The answer of `homeSummary?detail=true` the server of 2026-12-13 gives an accountant with work in every group. */
const accountant = {
  currency: 'VND',
  approvals: {
    count: 7,
    capped: false,
    amount: 186_400_000,
    oldest: new Date(Date.now() - 5 * 86_400_000).toISOString(),
    module: 'accounting',
    group: 'waiting',
    urgency: 'high',
    submitters: [person('p1', 'Phạm Minh Đức'), person('p2', 'Hà Thu')],
    submitterCount: 3,
  },
  overdueSales: {
    count: 12,
    capped: false,
    amount: 1_240_000_000,
    oldestDue: addDays(TODAY, -47),
    module: 'sales',
    group: 'overdue',
    urgency: 'high',
  },
  overduePurchase: {
    count: 4,
    capped: false,
    amount: 312_000_000,
    oldestDue: addDays(TODAY, -9),
    module: 'purchasing',
    group: 'overdue',
    urgency: 'high',
  },
  assigned: {
    count: 5,
    capped: false,
    module: 'accounting',
    group: 'waiting',
    urgency: 'high',
    dueToday: 2,
    overdue: 0,
  },
  purchaseDueSoon: {
    count: 6,
    capped: false,
    amount: 428_500_000,
    oldestDue: '2026-12-15',
    module: 'purchasing',
    group: 'waiting',
    urgency: 'medium',
  },
  draftVouchers: {
    count: 1000,
    capped: true,
    oldest: new Date(Date.now() - 6 * 86_400_000).toISOString(),
    module: 'accounting',
    group: 'open',
    urgency: 'low',
  },
  order: [
    'approvals',
    'overdueSales',
    'overduePurchase',
    'assigned',
    'purchaseDueSoon',
    'draftVouchers',
  ],
  groups: {
    overdue: ['overdueSales', 'overduePurchase'],
    waiting: ['assigned', 'purchaseDueSoon'],
    open: ['draftVouchers'],
  },
  focus: { key: 'approvals' },
};

/** A clerk: only the sales work of their own, one document sent back, and no money block. */
const clerk = {
  currency: 'VND',
  returned: {
    count: 2,
    capped: false,
    module: 'sales',
    group: 'waiting',
    urgency: 'high',
  },
  overdueSales: {
    count: 3,
    capped: false,
    amount: 126_000_000,
    module: 'sales',
    group: 'overdue',
    urgency: 'high',
  },
  draftSales: {
    count: 3,
    capped: false,
    oldest: new Date().toISOString(),
    module: 'sales',
    group: 'open',
    urgency: 'low',
  },
  order: ['returned', 'overdueSales', 'draftSales'],
  groups: { overdue: ['overdueSales'], waiting: [], open: ['draftSales'] },
  focus: {
    key: 'returned',
    returnedBy: {
      type: 'salesInvoice',
      typeTitle: 'accountingInvoice.sales.new',
      recordId: 'r1',
      number: 'BH-2026-0398',
      by: person('p3', 'Trần Thị Hoà'),
      at: new Date(Date.now() - 86_400_000).toISOString(),
      reason: 'Missing the customer tax code',
    },
  },
};

const finance = {
  currency: 'VND',
  date: '2026-12-11',
  fiscalYear: { id: 'y', name: '2026', start: '2026-01-01', end: '2026-12-31' },
  cash: { amount: 286_400_000, accounts: ['c1'], monthStart: 244_300_000 },
  bank: {
    amount: 4_812_900_000,
    accounts: ['b1', 'b2'],
    monthStart: 5_130_900_000,
  },
  receivable: {
    outstanding: 3_126_000_000,
    overdue: 1_240_000_000,
    notDue: 1_886_000_000,
    topOverdue: {
      partyType: 'customer',
      party: 'c9',
      name: 'Thep Viet A',
      amount: 486_000_000,
    },
  },
  payable: {
    outstanding: 1_874_300_000,
    overdue: 312_000_000,
    notDue: 1_562_300_000,
    topOverdue: null,
  },
  // Thirty days ending today; the balance falls hard on the 17th day, "Trả lương".
  daily: Array.from({ length: 30 }, (_, at) => ({
    date: addDays(TODAY, at - 29),
    balance: 5_000_000_000 + (at >= 17 ? -600_000_000 : 0) + at * 10_000_000,
  })),
  dropDay: {
    date: addDays(TODAY, 17 - 29),
    amount: -600_000_000,
    note: 'Trả lương',
  },
  months: Array.from({ length: 12 }, (_, at) => {
    const month = String(at + 1).padStart(2, '0');
    return {
      from: `2026-${month}-01`,
      to: `2026-${month}-28`,
      revenue: at === 2 ? 900_000_000 : 100_000_000,
      expense: at === 2 ? 450_000_000 : 50_000_000,
      current: at === 11,
      ...(at === 11 ? { through: '2026-12-11' } : {}),
    };
  }),
};

const quick = [
  {
    type: 'paymentEntry',
    title: 'accountingPayment.title',
    module: 'accounting',
    recent: 9,
  },
  {
    type: 'salesInvoice',
    title: 'accountingInvoice.sales.new',
    module: 'sales',
    recent: 4,
  },
];

const welcomeOf = (unit: boolean) => ({
  unit: unit
    ? {
        id: 'u1',
        title: 'Sales department',
        isHead: false,
        head: person('h1', 'Trần Thị Hoà'),
      }
    : null,
  modules: [
    {
      module: 'sales',
      pages: [
        {
          type: 'salesInvoice',
          title: 'accountingInvoice.sales.new',
          count: 1284,
          capped: false,
        },
      ],
    },
    {
      module: 'stock',
      pages: [
        {
          type: 'item',
          title: 'catalogs.item.new',
          count: 1096,
          capped: false,
        },
      ],
    },
  ],
});

interface Answers {
  readonly recent?: RecentItems;
  readonly permissions?: AuthorizationSnapshot;
  readonly summary?: unknown;
  readonly money?: unknown | 'fail';
  readonly leadOnly?: boolean;
  readonly welcome?: unknown;
}

function renderDashboard({
  recent = nothingRecent,
  permissions = admin,
  summary = accountant,
  money = finance,
  leadOnly = false,
  welcome = welcomeOf(true),
}: Answers = {}) {
  const calls: string[] = [];
  const api = ({ path }: ApiCall) => {
    calls.push(path);
    if (path === 'authorization/permissions') return { data: permissions };
    if (path === 'accounting/homeSummary') return { data: summary };
    if (path === 'accounting/homeFinance')
      return money === 'fail'
        ? new Response(null, { status: 503 })
        : { data: money };
    if (path === 'accounting/homeQuickCreate') return { data: quick };
    if (path === 'accounting/homeWelcome') return { data: welcome };
    return new Response(null, { status: 404 });
  };
  return {
    calls,
    rendered: renderWithApp(
      <AuthenticationProvider>
        <HomeDashboard
          pages={[inboxPage, usersPage]}
          recent={recent}
          lead={leadOnly ? <p>setup</p> : undefined}
          leadOnly={leadOnly}
          setupNote={leadOnly ? 'Minh An is declared.' : undefined}
        />
      </AuthenticationProvider>,
      {
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: enUS },
        fetch: answerApi(api),
        services: (app) => {
          app.container.instance(authenticationClientToken, {
            getSession: async () => ({
              data: {
                user: {
                  id: 'u1',
                  name: 'Nguyễn Thị Lan',
                  email: 'l@e.x',
                  image: null,
                },
                session: { id: 's1' },
              },
            }),
          });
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

const region = (name: string) => within(screen.getByRole('region', { name }));
const card = (group: string) =>
  document.querySelector<HTMLElement>(`[data-card='${group}']`)!;

describe('home dashboard, state 4: an accountant with work in every group', () => {
  it('greets by the given name and puts the most urgent work in the card, opening the inbox', async () => {
    await renderDashboard().rendered;
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      /^Good (morning|afternoon|evening), Lan$/u,
    );
    const focus = await screen.findByText(
      '7 documents are waiting for your approval',
    );
    const frame = focus.closest<HTMLElement>('[data-slot="home-focus"]')!;
    expect(
      within(frame).getByText('Phạm Minh Đức and 2 more are waiting'),
    ).toBeVisible();
    expect(
      within(frame).getByRole('link', { name: copy.focus.approve }),
    ).toHaveAttribute('href', '/inbox?tab=todo&kind=approval');
  });

  it('draws one card for each group with work, its kinds as rows opening their filtered lists', async () => {
    await renderDashboard().rendered;
    await screen.findByText(copy.todo.items.overdueSales);
    expect(
      [...document.querySelectorAll('[data-card]')].map(
        (node) => (node as HTMLElement).dataset.card,
      ),
    ).toEqual(['overdue', 'waiting', 'open']);
    expect(
      document
        .querySelector<HTMLElement>('[data-slot="home-todo"] > div:last-child')!
        .style.getPropertyValue('--n'),
    ).toBe('3');
    // The approvals are the card of the strip, so no group repeats them.
    expect(document.querySelector('[data-todo="approvals"]')).toBeNull();
    const overdue = within(card('overdue')).getAllByRole('link');
    expect(overdue.map((link) => link.dataset.todo)).toEqual([
      'overdueSales',
      'overduePurchase',
    ]);
    expect(overdue[0]).toHaveAttribute('href', '/sales/invoices?tab=overdue');
    // The amount is for whoever rests the pointer on the row.
    expect(overdue[0]).toHaveAttribute('title', '1,240.0 million');
    // One way of writing money on the whole page: millions with one decimal, the unit named once in the label.
    expect(
      card('overdue').querySelector('[data-total="overdue"]'),
    ).toHaveTextContent('1,552.0');
    expect(card('overdue')).toHaveTextContent('Total overdue');
    // Whatever colour the total wears, the three totals are the same 28px size (`cn` used to drop `text-28` for a colour).
    const totals = [
      ...document.querySelectorAll<HTMLElement>(
        '[data-card] > div:first-child > span:last-child',
      ),
    ];
    expect(totals).toHaveLength(3);
    for (const total of totals)
      expect(total.className).toMatch(/(^| )text-28( |$)/u);
    const waiting = within(card('waiting')).getAllByRole('link');
    expect(waiting[0]).toHaveAttribute('href', '/work?tab=mine');
    expect(waiting[0]).toHaveTextContent('2 due today');
    // The line under each row: how late the earliest is, how soon the nearest falls due, how long the oldest draft waits.
    expect(overdue[0]).toHaveTextContent('47 days overdue');
    expect(overdue[1]).toHaveTextContent('9 days overdue');
    expect(waiting[1]).toHaveTextContent(/nearest 12\/15/u);
    expect(within(card('open')).getByRole('link')).toHaveTextContent(
      'oldest 6 days',
    );
    const due = new URL(waiting[1].getAttribute('href')!, 'http://x');
    expect(due.searchParams.get('tab')).toBe('unpaid');
    expect(JSON.parse(due.searchParams.get('filter')!)).toHaveLength(1);
    expect(within(card('open')).getByRole('link')).toHaveTextContent('1,000+');
    expect(screen.getByText(/1,?034 items/u)).toBeVisible();
  });

  it('shows the money on hand with what it covers, the overdue figures and the small chart', async () => {
    await renderDashboard().rendered;
    await screen.findByText(copy.finance.onHand);
    const figure = (name: string) =>
      document.querySelector<HTMLElement>(`[data-figure='${name}']`)!;
    expect(figure('onHand')).toHaveTextContent('5,099.3');
    expect(figure('onHand')).toHaveTextContent('million');
    // The sketch's short sentence on one line; the figures behind it, and cash and bank, are for the pointer.
    expect(figure('cover')).toHaveTextContent('Enough to pay all payable');
    expect(figure('cover').className).toMatch(/whitespace-nowrap/u);
    expect(figure('cover').title).toMatch(
      /Enough to pay all 1,874\.3 million payable, 3,225\.0 million left over/u,
    );
    expect(figure('cash')).toBeNull();
    expect(figure('bank')).toBeNull();
    expect(figure('onHand').title).toMatch(
      /Cash .* million, up 42\.1 million since the month began/u,
    );
    expect(figure('onHand').title).toMatch(
      /Bank .* million, down 318\.0 million since the month began/u,
    );
    expect(figure('receivableOverdue')).toHaveTextContent('1,240.0');
    expect(figure('receivableOverdue')).toHaveTextContent(
      'Most: Thep Viet A 486.0',
    );
    expect(figure('receivableOverdue').querySelector('a')).toHaveAttribute(
      'href',
      '/accounting/reports/aging-receivable',
    );
    expect(figure('payableOverdue')).toHaveTextContent('312.0');
    // The daily line: the first day, the day it fell most with its remarks, and today.
    const trend = figure('trend');
    // The axis writes day/month in every language, as the approved mock does.
    const dayMonth = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
    expect(trend).toHaveTextContent(dayMonth(addDays(TODAY, -29)));
    expect(trend).toHaveTextContent(
      `Trả lương ${dayMonth(addDays(TODAY, 17 - 29))}`,
    );
    expect(trend).toHaveTextContent(copy.finance.today);
    expect(trend.querySelector('[data-mark="today"]')).not.toBeNull();
    expect(trend.querySelector('[data-mark="drop"]')).not.toBeNull();
    // Every day is in the page for a screen reader (and the fall, once more).
    expect(trend.querySelectorAll('li')).toHaveLength(31);
  });

  it('offers quick create, each button opening the create page of its type', async () => {
    await renderDashboard().rendered;
    const title = await screen.findByText(copy.quick.title);
    const links = within(title.parentElement!).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/accounting/payments/new',
      '/sales/invoices/new',
    ]);
  });

  it('lists the recent records before pages and keeps the band out when there are none', async () => {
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
    const links = region(copy.recent.title).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/sales/invoices/1',
      '/settings/users',
    ]);
    expect(links[0]).toHaveTextContent('HDB-00042');
    unmount();

    await renderDashboard().rendered;
    await screen.findByText(copy.todo.items.overdueSales);
    expect(
      screen.queryByRole('region', { name: copy.recent.title }),
    ).not.toBeInTheDocument();
  });

  it('leaves the daily part out while the first setup is open, under the slim strip', async () => {
    const { calls, rendered } = renderDashboard({ leadOnly: true });
    await rendered;
    expect(screen.getByText('setup')).toBeVisible();
    expect(screen.getByText('Minh An is declared.')).toBeVisible();
    expect(
      screen.queryByRole('region', { name: copy.todo.title }),
    ).not.toBeInTheDocument();
    expect(calls).not.toContain('accounting/homeSummary');
    expect(calls).not.toContain('accounting/homeQuickCreate');
  });
});

describe('home dashboard, state 5: a clerk with no right to the money', () => {
  it('has no money block and asks for none, and the card says who sent the document back and why', async () => {
    const { calls, rendered } = renderDashboard({
      permissions: seller,
      summary: clerk,
    });
    await rendered;
    const title = await screen.findByText(
      '2 of your documents were sent back and wait for you',
    );
    const frame = title.closest<HTMLElement>('[data-slot="home-focus"]')!;
    expect(frame).toHaveTextContent('Reason: Missing the customer tax code');
    expect(frame).toHaveTextContent('Sent back by Trần Thị Hoà yesterday');
    // Two documents: the card opens the inbox; one document opens that document.
    expect(within(frame).getByRole('link')).toHaveAttribute(
      'href',
      '/inbox?tab=todo&kind=returned',
    );
    expect(
      screen.queryByRole('region', { name: copy.finance.title }),
    ).not.toBeInTheDocument();
    expect(calls).not.toContain('accounting/homeFinance');
  });

  it('names the one document sent back and opens it', async () => {
    await renderDashboard({
      permissions: seller,
      summary: { ...clerk, returned: { ...clerk.returned, count: 1 } },
    }).rendered;
    const title = await screen.findByText(/BH-2026-0398 was sent back/u);
    const frame = title.closest<HTMLElement>('[data-slot="home-focus"]')!;
    expect(within(frame).getByRole('link')).toHaveAttribute(
      'href',
      '/sales/invoices/r1',
    );
  });

  it('draws as many columns as there are groups with work (state 6: two)', async () => {
    await renderDashboard({ permissions: seller, summary: clerk }).rendered;
    await screen.findByText(copy.todo.items.overdueSales);
    expect(card('waiting')).toBeNull();
    expect(
      [...document.querySelectorAll('[data-card]')].map(
        (node) => (node as HTMLElement).dataset.card,
      ),
    ).toEqual(['overdue', 'open']);
    expect(
      document
        .querySelector<HTMLElement>('[data-slot="home-todo"] > div:last-child')!
        .style.getPropertyValue('--n'),
    ).toBe('2');
  });
});

describe('home dashboard, state 7: a person with nothing waiting', () => {
  it('names the unit and its head, and lists the modules in place of the cards', async () => {
    const { calls, rendered } = renderDashboard({
      permissions: seller,
      summary: {
        currency: 'VND',
        order: [],
        groups: { overdue: [], waiting: [], open: [] },
        focus: null,
      },
    });
    await rendered;
    expect(await screen.findByText(copy.focus.none)).toBeVisible();
    expect(
      await screen.findByText(
        /You are in Sales department, led by Trần Thị Hoà\./u,
      ),
    ).toBeVisible();
    const modules = region(copy.welcome.title);
    expect(modules.getByText('1,284')).toBeVisible();
    expect(modules.getByText('1,096')).toBeVisible();
    expect(
      screen.queryByRole('region', { name: copy.todo.title }),
    ).not.toBeInTheDocument();
    expect(calls).toContain('accounting/homeWelcome');
  });

  // Chạy thử qt-mold mục 4: the server counted Sản xuất's four types, but `DOCUMENT_TYPE_ROUTES` had none of them, so a row with no
  // list link was dropped and the module's card never showed.
  it('draws the card of Sản xuất with its work orders, opening their list', async () => {
    const welcome = welcomeOf(false);
    const { rendered } = renderDashboard({
      permissions: seller,
      summary: {
        currency: 'VND',
        order: [],
        groups: { overdue: [], waiting: [], open: [] },
        focus: null,
      },
      welcome: {
        ...welcome,
        modules: [
          ...welcome.modules,
          {
            module: 'manufacturing',
            pages: [
              {
                type: 'workOrder',
                title: 'manufacturingScreens.workOrder.newTitle',
                count: 12,
                capped: false,
              },
            ],
          },
        ],
      },
    });
    await rendered;
    await screen.findByRole('region', { name: copy.welcome.title });
    const modules = region(copy.welcome.title);
    expect(await modules.findByText('12')).toBeVisible();
    expect(
      modules.getByRole('link', { name: /12/u }),
    ).toHaveAttribute('href', '/manufacturing/work-orders');
  });

  it('does not ask for the modules while there is work', async () => {
    const { calls, rendered } = renderDashboard();
    await rendered;
    await screen.findByText(copy.todo.items.overdueSales);
    expect(calls).not.toContain('accounting/homeWelcome');
  });
});

describe('home dashboard, state 8: one block fails', () => {
  it('says the server did not answer, at what time, and the other blocks carry on', async () => {
    await renderDashboard({ money: 'fail' }).rendered;
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(copy.finance.failed);
    // The time is noted by an effect after the alert is drawn.
    await waitFor(() =>
      expect(alert).toHaveTextContent(
        /The server did not answer at \d{2}:\d{2}\./u,
      ),
    );
    expect(alert).toHaveTextContent(copy.error.others);
    expect(await screen.findByText(copy.todo.items.overdueSales)).toBeVisible();
    expect(
      screen.getByText('7 documents are waiting for your approval'),
    ).toBeVisible();
  });

  it('asks again when the button is pressed', async () => {
    const user = userEvent.setup();
    const { calls, rendered } = renderDashboard({ money: 'fail' });
    await rendered;
    const retry = await screen.findByRole('button', { name: copy.retry });
    const before = calls.filter(
      (path) => path === 'accounting/homeFinance',
    ).length;
    await user.click(retry);
    await waitFor(() =>
      expect(
        calls.filter((path) => path === 'accounting/homeFinance').length,
      ).toBeGreaterThan(before),
    );
  });
});

describe('home dashboard, no layout shift and sizes on the scale', () => {
  it('the money strip is drawn in the same box, grid and parts while it loads as when it has its figures', async () => {
    const { container } = render(
      <FinanceSkeleton
        title='x'
        linked={{ receivable: true, payable: true, reports: false }}
      />,
    );
    const waiting = container.querySelector<HTMLElement>(
      '[data-slot="home-finance"]',
    )!;
    await renderDashboard().rendered;
    await screen.findByText(copy.finance.onHand);
    const strip = document.querySelector<HTMLElement>(
      '[data-slot="home-finance"]:not([data-skeleton])',
    )!;
    // The same box and the same grid: the size comes from the layout, not from a guessed minimum height.
    expect(waiting.className).toBe(strip.className);
    const grids = [waiting, strip].map((node) =>
      node.querySelector<HTMLElement>(':scope > div')!,
    );
    expect(grids[0].className).toBe(grids[1].className);
    // The same parts in the same order: money block, chart, two debts, the link to the reports.
    expect(grids[0].childElementCount).toBe(grids[1].childElementCount);
    expect(waiting.className).not.toMatch(/min-h-/u);
  });

  it('each column of the money strip has as many lines while it loads as with its figures (no height change when they arrive)', async () => {
    const { container } = render(
      <FinanceSkeleton
        title='x'
        linked={{ receivable: true, payable: true, reports: true }}
      />,
    );
    const columns = (root: ParentNode) =>
      [
        ...root.querySelectorAll<HTMLElement>(
          '[data-slot="home-finance"] > div > *',
        ),
      ].map((node) => node.childElementCount);
    const waiting = columns(container);
    await renderDashboard().rendered;
    await screen.findByText(copy.finance.onHand);
    const real = columns(
      document.querySelector<HTMLElement>(
        '[data-slot="home-finance"]:not([data-skeleton])',
      )!.parentElement!,
    );
    // Money block (label, figure, cover: three lines, no list of cash and bank), chart (the box and the day marks), and the
    // two debts (label, figure, the line of the biggest debtor, which keeps its place when there is none).
    // (the chart has one more child, the list for screen readers, which takes no room.)
    expect([real[0], real[2], real[3]]).toEqual([
      waiting[0],
      waiting[2],
      waiting[3],
    ]);
    expect(waiting.slice(0, 1)).toEqual([3]);
  });

  it('the card "làm trước" is as many lines while it loads as when it is drawn', async () => {
    const { container } = render(<FocusSkeleton />);
    const waiting = container.firstElementChild!;
    await renderDashboard().rendered;
    await screen.findByText('7 documents are waiting for your approval');
    const real = document.querySelector<HTMLElement>(
      '[data-slot="home-focus"]',
    )!;
    expect(waiting.className).toBe(real.className);
    expect(waiting.children[1].childElementCount).toBe(
      real.children[1].childElementCount,
    );
  });

  it('writes no <div> inside a <p> (the hydration warning), loading or loaded', async () => {
    const { container } = render(
      <>
        <FocusSkeleton />
        <FinanceSkeleton
          title='x'
          linked={{ receivable: true, payable: true, reports: true }}
        />
      </>,
    );
    expect(container.querySelector('p div')).toBeNull();
    await renderDashboard().rendered;
    await screen.findByText(copy.todo.items.overdueSales);
    expect(document.querySelector('p div')).toBeNull();
  });

  it('keeps the money strip in place as an empty state when the books have no entry', async () => {
    await renderDashboard({ money: null }).rendered;
    await screen.findByText(copy.finance.empty.title);
    const frame = document.querySelector<HTMLElement>(
      '[data-slot="home-finance"]',
    )!;
    expect(frame).toHaveAttribute('data-empty');
    expect(frame).toHaveTextContent(copy.finance.empty.body);
    expect(frame.className).toMatch(/min-h-36/u);
  });

  it('the to-do waiting frame takes the rows of the last visit, one row each when none is known', async () => {
    window.localStorage.removeItem('home.todo.cards');
    const first = renderDashboard({ summary: accountant });
    await first.rendered;
    await screen.findByText(copy.todo.items.overdueSales);
    const kept = JSON.parse(window.localStorage.getItem('home.todo.cards')!);
    expect(Array.isArray(kept)).toBe(true);
    expect(
      kept.every(
        (shape: { group: string; rows: number }) =>
          ['overdue', 'waiting', 'open'].includes(shape.group) &&
          shape.rows >= 1,
      ),
    ).toBe(true);
  });

  it('draws no text outside the type scale of the app', async () => {
    await renderDashboard().rendered;
    await screen.findByText(copy.finance.onHand);
    await screen.findByText(copy.todo.items.overdueSales);
    const off = [
      ...document.querySelectorAll<HTMLElement>(
        '[data-slot^="home-"], [data-slot^="home-"] *',
      ),
    ].filter((node) =>
      /(^|\s)text-(base|lg|2xl|3xl|4xl)(\s|$)/u.test(
        node.getAttribute('class') ?? '',
      ),
    );
    expect(off.map((node) => node.className)).toEqual([]);
  });
});
