// docs/design/quy-hoach-erp.md: a subsystem's overview (its flows and what changed last) and "All reports",
// built from the same permission-filtered routes as the menu.
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import {
  defineAppRuntime,
  resolveAppRuntime,
} from '@nocobase/app-client/runtime';
import {
  createTestI18nRuntime,
  TestI18nProvider,
} from '@nocobase/i18n/testing';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import {
  MODULE_PROCESSES,
  openProcess,
  processRoutes,
} from '../../client/lib/module-process.js';
import { moduleByKey, ownedPages } from '../../client/lib/module-map.js';
import { AccountingHome } from '../../client/pages/accounting/home/index.js';
import { catalogModule } from '../../client/pages/catalogs/modules.js';
import { AllReportsPage } from '../../client/pages/subsystem-home/all-reports.js';
import { SubsystemHomePage } from '../../client/pages/subsystem-home/home.js';
import { REPORT_CATEGORIES } from '../../client/pages/subsystem-home/report-categories.js';
import { createApplicationRoutes } from '../../client/routes.js';
import appRuntime from '../../client/runtime.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import { routeKey } from '../../client/routing/route-navigation.js';

// "Mới cập nhật" reads records from the server; here only which types it is asked for matters.
vi.mock('../../client/pages/subsystem-home/recent-documents.js', () => ({
  RecentDocuments: ({ types }: { types: readonly string[] }) => (
    <section data-slot='catalog-home-recent' data-types={types.join(',')} />
  ),
}));

const runtime = await resolveAppRuntime(
  defineAppRuntime({
    ...appRuntime,
    routes: () =>
      createApplicationRoutes({
        notificationTemplates: { invitationConfigured: true },
      }),
  }),
);
const i18n = await createTestI18nRuntime({ strict: false });

function all(
  routes: readonly AppClientRegisteredRoute[],
): AppClientRegisteredRoute[] {
  return routes.flatMap((route) => [route, ...all(route.children ?? [])]);
}
const routes = all(runtime.routes);
const deny = (names: readonly string[]) =>
  new Set(routes.filter((route) => names.includes(route.name)).map(routeKey));

function renderPage(
  page: ReactElement,
  denied: ReadonlySet<string> = new Set(),
  address = '/',
) {
  render(
    <TestI18nProvider runtime={i18n}>
      <MemoryRouter initialEntries={[address]}>
        <RouteTreeProvider
          routes={runtime.routes}
          access={{ denied, loading: false }}
        >
          {page}
        </RouteTreeProvider>
      </MemoryRouter>
    </TestI18nProvider>,
  );
}

const diagram = () =>
  screen.queryByRole('region', { name: 'moduleMap.process.title' });
const hrefs = (element: HTMLElement) =>
  within(element)
    .getAllByRole('link')
    .map((link) => link.getAttribute('href'));

describe('the process diagrams', () => {
  it('name only pages the application has', () => {
    const pages = new Set(
      routes
        .filter((route) => route.componentLoader)
        .map((route) => route.name),
    );
    const named = processRoutes(Object.values(MODULE_PROCESSES).flat());
    expect(named.filter((name) => !pages.has(name))).toEqual([]);
  });

  it('put each page once on a cell of its own, with arrows between its steps, left to right', () => {
    // The one page drawn twice: Kho's catalog card ends in "Phiếu kho", which also starts its stock card
    // (docs/design/kho-ui.md, mục 5).
    const repeated: Partial<Record<string, string[]>> = {
      // Nhập kho, Xuất kho and Chuyển kho are the same list on three tabs.
      stock: ['stockEntries', 'stockEntries', 'stockEntries'],
      // The BOM an order is made from is also where the set-up of the workshop ends.
      manufacturing: ['manufacturingBoms'],
      // The return lane repeats as in Bán hàng; the request starts both flows; so sánh báo giá is a page of one request, so its step
      // opens the list of requests.
      purchasing: [
        'purchaseReceipts',
        'purchaseInvoices',
        'purchasingReturns',
        'materialRequests',
        'purchasingRfqs',
      ],
      // The subscription lane ends in the invoice and the receipt of the first lane; with Kế toán closed it is not drawn
      // (`openProcess` drops a lane whose pages an earlier lane already draws).
      // The return lane starts at the delivery note and names the invoices and the returns narrowed to one step (`search`).
      sales: [
        'salesDeliveryNotes',
        'salesInvoices',
        'salesReturns',
        'salesInvoices',
        'salesReceipts',
      ],
    };
    const pageOf = (node: { route: string | readonly string[] }) =>
      [node.route].flat()[0];
    for (const [module, lanes] of Object.entries(MODULE_PROCESSES)) {
      const pages = lanes.flatMap((lane) =>
        Object.values(lane.nodes).map(pageOf),
      );
      expect(pages.filter((page, at) => pages.indexOf(page) !== at)).toEqual(
        repeated[module] ?? [],
      );
      for (const lane of lanes) {
        const own = Object.values(lane.nodes).map(pageOf);
        expect(own.length - new Set(own).size).toBeLessThanOrEqual(
          module === 'stock'
            ? 2
            : module === 'purchasing' || module === 'sales'
              ? 1
              : 0,
        );
        const cells = Object.values(lane.nodes).map(
          (node) => `${node.col},${node.row}`,
        );
        expect(new Set(cells).size).toBe(cells.length);
        for (const [from, to] of lane.edges)
          expect(lane.nodes[from].col).toBeLessThan(lane.nodes[to].col);
      }
    }
  });

  const lanes = [
    {
      title: 'chain',
      nodes: {
        a: { route: 'a', col: 0, row: 0 },
        b: { route: 'b', col: 1, row: 0 },
        c: { route: 'c', col: 2, row: 0 },
        lock: { route: 'lock', col: 3, row: 0 },
      },
      edges: [
        ['a', 'b'],
        ['b', 'c'],
      ] as const,
    },
  ];
  const open = (names: string[]) =>
    openProcess(lanes, (name) => (names.includes(name) ? name : undefined));

  it('join up around a step the viewer may not open, and close the gap', () => {
    const [lane] = open(['a', 'c']);
    expect(lane.steps.map((step) => [step.page, step.col])).toEqual([
      ['a', 0],
      ['c', 1],
    ]);
    expect(lane.edges).toEqual([['a', 'c']]);
    expect(lane.columns).toBe(2);
  });

  it('keep a step level with the one before it once its neighbours are closed', () => {
    const lane = (names: string[]) =>
      openProcess(MODULE_PROCESSES.fixedAssets!, (name) =>
        names.includes(name) ? name : undefined,
      )[0];
    const row = (names: string[], id: string) =>
      lane(names).steps.find((step) => step.id === id)?.row;
    const short = [
      'accountingAssets',
      'accountingAssetMovements',
      'assetsReportByLocation',
    ];
    expect(lane(short).rows).toBe(1);
    const more = [...short, 'accountingAssetCategories', 'accountingLocations'];
    expect(row(more, 'movement')).toBe(row(more, 'asset'));
    expect(row(more, 'whereabouts')).toBe(row(more, 'asset'));
  });

  it('go when one step is left', () => {
    expect(open(['b'])).toEqual([]);
    expect(open(['lock'])).toEqual([]);
  });

  it('leave out a lane whose open pages an earlier lane already draws', () => {
    const sales = MODULE_PROCESSES.sales!;
    const withoutBooks = [
      'salesQuotations',
      'salesOrders',
      'salesDeliveryNotes',
      'salesInvoices',
      'salesReceipts',
      'salesAgingReceivable',
    ];
    const pageOf = (names: string[]) => (name: string) =>
      names.includes(name) ? name : undefined;
    expect(openProcess(sales, pageOf(withoutBooks))).toHaveLength(1);
    expect(
      openProcess(
        sales,
        pageOf([
          ...withoutBooks,
          'accountingSubscriptions',
          'accountingProcessSubscriptions',
        ]),
      ),
    ).toHaveLength(2);
  });

  it('draw the customer returns of Bán hàng, from the delivery note or, without Kho, from the invoice', () => {
    const lane = (names: string[]) =>
      openProcess(MODULE_PROCESSES.sales!, (name) =>
        names.includes(name) ? name : undefined,
      ).find((item) => item.title === 'moduleMap.process.lanes.salesReturn');
    const all = ['salesDeliveryNotes', 'salesInvoices', 'salesReturns'];
    expect(lane(all)?.steps.map((step) => step.page)).toEqual([
      'salesDeliveryNotes',
      'salesReturns',
      'salesInvoices',
      'salesReturns',
    ]);
    expect(lane(all)?.steps[0].search).toBeUndefined();
    expect(lane(all)?.steps[2].search).toContain('isReturn');
    expect(lane(all)?.steps[3].search).toBe('?tab=owed');
    expect(lane(all.slice(1))?.steps[0].page).toBe('salesInvoices');
    expect(lane(all.slice(0, 2))).toBeUndefined();
  });

  it('draw no arrow to a step that has none in the definition', () => {
    const [lane] = open(['a', 'b', 'c', 'lock']);
    expect(lane.steps.find((step) => step.id === 'lock')?.alone).toBe(true);
    expect(lane.edges.flat()).not.toContain('lock');
    const closing = MODULE_PROCESSES.accounting!.flatMap((item) => item.edges);
    expect(closing.flat()).not.toContain('lock');
  });
});

const region = (name: string) => screen.queryByRole('region', { name });
const assetPages = ownedPages(moduleByKey('fixedAssets'));

describe('a subsystem overview', () => {
  it('draws the flow and what changed last: no reports, no create buttons, no copy of the menu', () => {
    renderPage(<SubsystemHomePage />);
    expect(hrefs(diagram()!)).toContain('/fixed-assets/asset-capitalizations');
    expect(
      document.querySelector('[data-slot="catalog-home-recent"]'),
    ).toHaveAttribute('data-types', expect.stringContaining('asset,'));
    expect(region('moduleMap.groups.reports')).toBeNull();
    for (const slot of [
      'module-entries',
      'module-home-actions',
      'module-home-reports',
    ])
      expect(document.querySelector(`[data-slot="${slot}"]`)).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
    // Every link of the overview is a step of the flow.
    expect(screen.getAllByRole('link')).toEqual(
      within(diagram()!).getAllByRole('link'),
    );
  });

  it('calls each step by its page name for a screen reader and on hover', () => {
    renderPage(<SubsystemHomePage />);
    for (const link of within(diagram()!).getAllByRole('link')) {
      expect(link.getAttribute('aria-label')).toBeTruthy();
      expect(link).toHaveAttribute('title', link.getAttribute('aria-label'));
    }
  });

  it('shows no link to a page the viewer may not open', () => {
    renderPage(<SubsystemHomePage />, deny(['accountingAssetRepairs']));
    expect(
      screen
        .getAllByRole('link')
        .some((link) => link.getAttribute('href')?.includes('asset-repairs')),
    ).toBe(false);
  });

  it('says so when the viewer may open nothing in it', () => {
    renderPage(<SubsystemHomePage />, deny(assetPages));
    expect(screen.getByText('catalogs.home.noAccessText')).toBeInTheDocument();
  });
});

describe('the accounting overview of someone who only reads reports', () => {
  const reports = new Set(REPORT_CATEGORIES.flatMap(([, names]) => names));
  const allBut = (open: (name: string) => boolean) =>
    deny(
      routes
        .filter((route) => route.componentLoader && !open(route.name))
        .map((route) => route.name)
        .filter((name) => name !== 'accounting'),
    );
  const page = () => <AccountingHome module={catalogModule('accounting')} />;

  it('says where the reports are, with one button to all of them and no list', () => {
    renderPage(
      page(),
      allBut((name) => reports.has(name) || name === 'reportsHome'),
    );
    expect(
      screen.getByText('moduleMap.reportsOnly.description'),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link')).toHaveAttribute('href', '/reports');
    expect(screen.getByRole('link')).toHaveTextContent(
      'moduleMap.entries.allReports',
    );
  });

  it('offers no button to a page they may not open', () => {
    renderPage(
      page(),
      allBut((name) => reports.has(name)),
    );
    expect(
      screen.getByText('moduleMap.reportsOnly.description'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('says there is no access to someone with nothing at all', () => {
    renderPage(
      page(),
      allBut(() => false),
    );
    expect(screen.getByText('catalogs.home.noAccessText')).toBeInTheDocument();
  });
});

describe('"All reports"', () => {
  it('lists every report by kind and finds one by name', async () => {
    renderPage(<AllReportsPage />);
    expect(screen.getAllByRole('link').length).toBeGreaterThan(30);
    await userEvent.type(screen.getByRole('searchbox'), 'zzzz');
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('opens narrowed to the subsystem it was opened from', () => {
    renderPage(
      <AllReportsPage />,
      new Set(),
      '/reports?module=sales&category=parties',
    );
    const links = hrefs(region('moduleMap.reportCategories.parties')!);
    // Receivable aging, the customer ledger and summary, and the two foreign currency settlement books (edc7119b),
    // which hold buyers and sellers alike.
    expect(links).toHaveLength(5);
    expect(links.filter((href) => href?.includes('customer'))).toHaveLength(2);
    expect(links.filter((href) => href?.includes('foreign-'))).toHaveLength(2);
    expect(links.some((href) => href?.includes('payable'))).toBe(false);
    expect(region('moduleMap.reportCategories.books')).toBeNull();
  });

  it('leaves out a report the viewer may not open, such as the other regime', () => {
    renderPage(<AllReportsPage />, deny(['accountingDayBook']));
    expect(hrefs(region('moduleMap.reportCategories.books')!)).toHaveLength(3);
  });
});
