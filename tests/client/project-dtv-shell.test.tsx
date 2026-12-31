/**
 * The menu of DT Vina (`client/project/dtvina/shell/`), in the browser as it is installed: this project's data is switched on
 * before anything is imported (`underTest`).
 */
import {
  resolveAppClientContributions,
  type AppClientRegisteredRoute,
} from '@nocobase/app-client/plugins';
import {
  AuthenticationProvider,
  authenticationClientToken,
} from '@nocobase/app-plugin-authentication/client';
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const held = vi.hoisted(() => {
  const value = process.env.VITEST;
  delete process.env.VITEST;
  return value;
});

import { CommandPaletteProvider } from '../../client/components/command-palette.js';
import { AppSidebarProvider } from '../../client/layouts/components/app-sidebar.js';
import {
  createAppSidebarPreferenceStore,
  SidebarPreferenceProvider,
} from '../../client/layouts/use-sidebar-preference.js';
import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';
import zhCN from '../../client/locales/zh-CN.js';
import { DtvSidebar } from '../../client/project/dtvina/shell/dtv-sidebar.js';
import { DtvMenu } from '../../client/project/dtvina/shell/dtv-menu.js';
import {
  ShellSidebar,
  ShellSidebarToggle,
  SINGLE_COLUMN,
} from '../../client/project/dtvina/shell/index.js';
import {
  DTV_MENU,
  linksOf,
  openMenu,
  placeOf,
} from '../../client/project/dtvina/shell/menu.js';
import { DTV_PAGE_TABS } from '../../client/project/dtvina/shell/tabs.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import {
  isSwitchableRoute,
  openRoutes,
} from '../../client/routing/feature-routes.js';
import {
  buildPageNavigation,
  buildRouteNavigation,
  matchRouteTree,
  routeKey,
  type RouteNavigationItem,
} from '../../client/routing/route-navigation.js';
import { withSettingsShell } from '../../client/routing/settings-shell.js';
import { createApplicationRoutes } from '../../client/routes.js';
import { PROJECT_CEILING } from '../../server/features/project.js';
import packageMetadata from '../../package.json' with { type: 'json' };

process.env.VITEST = held;

const tree = resolveAppClientContributions([
  {
    packageName: '@nocobase/app-template-default',
    source: 'application',
    routes: createApplicationRoutes({}),
  },
]).routes;
const open = withSettingsShell(openRoutes(tree, PROJECT_CEILING));
const all = (
  routes: readonly AppClientRegisteredRoute[],
): AppClientRegisteredRoute[] =>
  routes.flatMap((route) => [route, ...all(route.children ?? [])]);
const NOBODY: ReadonlySet<string> = new Set();

const pagesOf = (items: readonly RouteNavigationItem[]): string[] =>
  items.flatMap((item) => [
    ...(item.route.componentLoader ? [item.route.name] : []),
    ...pagesOf(item.children),
  ]);
const groupsFor = (denied: ReadonlySet<string>) =>
  openMenu(linksOf(buildRouteNavigation(open, denied), open, denied));
/** Everything refused but the pages that ask for one of these types. */
const onlyFor = (...types: readonly string[]): ReadonlySet<string> =>
  new Set(
    all(open)
      .filter(({ authz, componentLoader }) => {
        if (!componentLoader || !authz || authz === 'skip') return false;
        if (authz === 'unrestricted') return true;
        return !types.includes(String(authz.resource.id));
      })
      .map(routeKey),
  );

describe('what the menu holds', () => {
  it('stands in the order of the demo, without what is not built', () => {
    expect(
      DTV_MENU.map((group) => viVN.dtvMenu.groups[group.key as 'crm']),
    ).toEqual([
      'Tổng quan',
      'CRM',
      'Sản xuất',
      'Máy móc',
      'Chất lượng',
      'Kho',
      'Mua hàng',
      'Tài chính',
      'Hệ thống',
    ]);
    expect(groupsFor(NOBODY).map(({ group }) => group.key)).toEqual([
      'overview',
      'crm',
      'production',
      'machines',
      'quality',
      'stock',
      'buying',
      'finance',
      'system',
    ]);
  });

  it('has the CRM in the order of the demo', () => {
    const rows = (key: string) =>
      groupsFor(NOBODY)
        .find(({ group }) => group.key === key)
        ?.rows.map((row) => viVN.dtvMenu.rows[row.key as 'orders']);
    expect(rows('crm')?.slice(0, 8)).toEqual([
      'Bảng việc bán hàng',
      'Khách hàng',
      'Lịch làm việc',
      'Sản phẩm',
      'Tính giá thành',
      'Báo giá',
      'Hợp đồng',
      'Đơn hàng',
    ]);
    expect(rows('overview')?.slice(0, 2)).toEqual([
      'Trang đầu',
      'Tổng quan kinh doanh',
    ]);
  });

  it('names pages the application has, each once, and has words for every row', () => {
    const known = new Set(all(open).map((route) => route.name));
    const named = DTV_MENU.flatMap((group) =>
      group.rows.flatMap((row) => row.routes),
    );
    // The plan of production and the report of defects join with their pages; until then their rows are not drawn.
    expect(named.filter((name) => !known.has(name))).toEqual([
      'dtvPlan',
      'dtvDefectReport',
    ]);
    expect(new Set(named).size).toBe(named.length);
    const keys = DTV_MENU.flatMap((group) => group.rows.map((row) => row.key));
    expect(new Set(keys).size).toBe(keys.length);
    expect(Object.keys(viVN.dtvMenu.rows).sort()).toEqual([...keys].sort());
  });

  it('leaves no page of the menu of the core without a way in', () => {
    const named = new Set(
      DTV_MENU.flatMap((group) => group.rows.flatMap((row) => row.routes)),
    );
    const inCore = [
      ...pagesOf(buildRouteNavigation(open, NOBODY)),
      ...pagesOf(buildPageNavigation(open, NOBODY)),
    ];
    expect(inCore.length).toBeGreaterThan(80);
    expect([...new Set(inCore)].filter((name) => !named.has(name))).toEqual([
      // The address of the part that is closed: the core keeps it for the four below and shows nothing there.
      'accounting',
      // Listed on the page of System settings, as in the menu of the core.
      'accountingLetterHeads',
      'accountingLanguages',
      'accountingTermsAndConditions',
      'accountingCountries',
    ]);
  });

  it('asks nothing of its own: a page refused to the person is not in it', () => {
    const keeper = groupsFor(
      onlyFor('doc.dtvGoodsReceipt', 'doc.dtvGoodsIssue', 'doc.stockEntry'),
    );
    expect(
      keeper
        .filter(({ group }) => group.key !== 'overview')
        .map(({ group, rows }) => [group.key, rows.map((row) => row.key)]),
    ).toEqual([['stock', ['stock', 'slips']]]);
    // The catalog of goods is one, at an address of Kho and one of Bán hàng: who keeps the warehouse does not see CRM for it.
    expect(
      groupsFor(onlyFor('doc.dtvGoodsReceipt', 'doc.item')).map(
        ({ group }) => group.key,
      ),
    ).toEqual(['overview', 'stock']);
  });

  it('has the pages of System settings a person looks for, each for who may open it', () => {
    const system = (denied: ReadonlySet<string>) =>
      groupsFor(denied)
        .find(({ group }) => group.key === 'system')
        ?.rows.map(({ key, path }) => [key, path]);
    expect(system(NOBODY)?.slice(0, 6)).toEqual([
      ['settings', '/settings'],
      ['users', '/settings/users'],
      ['roles', '/settings/permissions'],
      ['numbering', '/settings/numbering'],
      ['printTemplates', '/settings/print/templates'],
      ['auditLog', '/settings/audit/events'],
    ]);
    const keeper = system(onlyFor('authorization.permission-sets'));
    expect(keeper).toContainEqual(['roles', '/settings/permissions']);
    for (const key of ['users', 'numbering', 'auditLog'])
      expect(keeper?.map(([name]) => name)).not.toContain(key);
  });

  it('gives every row of a group a drawing of its own', () => {
    const alike = groupsFor(NOBODY).map(({ group, rows }) => {
      const drawn = new Map<unknown, string[]>([[group.icon, ['its head']]]);
      for (const { key, icon } of rows)
        drawn.set(icon, [...(drawn.get(icon) ?? []), key]);
      return [
        group.key,
        [...drawn].filter(([icon, keys]) => !icon || keys.length > 1),
      ];
    });
    expect(alike.filter(([, found]) => found.length)).toEqual([]);
  });

  it('knows the row of a record, of a report without a row and of a page of settings', () => {
    for (const [path, group, row] of [
      ['/', 'overview', 'home'],
      ['/sales/overview', 'overview', 'businessOverview'],
      ['/sales/calendar', 'crm', 'activities'],
      ['/sales/costings', 'crm', 'costings'],
      ['/sales/contracts', 'crm', 'contracts'],
      ['/sales/orders/abc', 'crm', 'orders'],
      ['/purchasing/purchase-orders/new', 'buying', 'purchaseOrders'],
      ['/stock/goods-receipts/abc', 'stock', 'slips'],
      ['/stock/entries', 'stock', 'slips'],
      ['/stock/on-hand', 'stock', 'onHand'],
      ['/manufacturing/operations', 'production', 'methods'],
      ['/fixed-assets/asset-maintenances', 'machines', 'upkeep'],
      ['/stock/reports/ledger', 'stock', 'stockReports'],
      ['/sales/receivables', 'finance', 'receivables'],
      ['/sales/reports/customer-ledger', 'finance', 'receivables'],
      ['/sales/receipts/abc', 'finance', 'moneyIn'],
      ['/purchasing/payments/new', 'finance', 'moneyOut'],
      ['/sales/cash-book', 'finance', 'cashBook'],
      ['/fixed-assets', 'machines', 'machines'],
      ['/settings', 'system', 'settings'],
      ['/settings/features', 'system', 'settings'],
      ['/settings/users/abc', 'system', 'users'],
      ['/settings/permissions', 'system', 'roles'],
      ['/settings/numbering', 'system', 'numbering'],
      ['/settings/print/tags', 'system', 'printTemplates'],
      ['/settings/audit/events', 'system', 'auditLog'],
      ['/settings/general/stock', 'system', 'stockSettings'],
    ])
      expect([path, placeOf(open, path)]).toEqual([path, { group, row }]);
  });

  it('shows a row of several pages as tabs, the same pages in both', () => {
    const several = DTV_MENU.flatMap((group) => group.rows)
      .filter(({ key }) =>
        DTV_PAGE_TABS.some(({ title }) => title.endsWith(`.${key}`)),
      )
      .map(({ routes }) => routes);
    expect(DTV_PAGE_TABS).toHaveLength(4);
    expect(several.map((routes) => [...routes].sort()).sort()).toEqual(
      DTV_PAGE_TABS.map(({ tabs }) =>
        tabs.map(({ page }) => page).sort(),
      ).sort(),
    );
    const words = viVN.dtvMenu.tabs as Readonly<Record<string, string>>;
    for (const { title } of DTV_PAGE_TABS.flatMap(({ tabs }) => tabs))
      expect(words[title.replace('dtvMenu.tabs.', '')]).toBeTruthy();
  });

  it('is the side of the shell', () => {
    expect([SINGLE_COLUMN, ShellSidebar]).toEqual([true, DtvSidebar]);
  });
});

describe('the address of a slip', () => {
  // A page opened by its address is looked for before the application knows what is off; one not found goes to the first page.
  it('is there before the answer of what is off, and waits for it', () => {
    const early = openRoutes(tree, []);
    for (const path of [
      '/stock/goods-receipts',
      '/stock/goods-receipts/new',
      '/stock/goods-receipts/abc',
      '/stock/goods-issues/abc',
    ]) {
      const [page, later] = [early, open].map((routes) =>
        matchRouteTree(routes, path)?.at(-1),
      );
      expect([path, page?.route.name]).toEqual([path, later?.route.name]);
      expect(page?.route.name).toContain('dtvGoods');
      // `ClientRoute` draws such a page only once the answer is there.
      expect(isSwitchableRoute(page!.route)).toBe(true);
    }
    // So are the pages of the CRM, and nothing else of ours: no forwarder, and no first page.
    const ours = (routes: readonly AppClientRegisteredRoute[]) =>
      all(routes)
        .filter(({ name }) => /^dtv(?!Goods|Forward)/u.test(name))
        .map((route) => [route.name, isSwitchableRoute(route)]);
    expect(ours(early)).toEqual(ours(open));
    expect(ours(early).filter(([, switchable]) => !switchable)).toEqual([]);
    expect(
      all(early).filter(({ name }) => name.startsWith('dtvForward')),
    ).toEqual([]);
  });
});

describe('the menu on screen', () => {
  const Go = () => {
    const navigate = useNavigate();
    return (
      <button type='button' onClick={() => void navigate('/sales/orders')}>
        go
      </button>
    );
  };
  const show = (route: string, denied = NOBODY, touch = false) =>
    renderWithApp(
      <RouteTreeProvider routes={open} access={{ denied, loading: false }}>
        <DtvMenu label='Menu' badges={{ work: 3 }} touch={touch} />
        <Go />
      </RouteTreeProvider>,
      {
        route,
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: { ...viVN } },
        fetch: answerApi(() => ({ data: [] })),
      },
    );
  const head = (name: string) => screen.getByRole('button', { name });
  const link = (name: string) => screen.queryByRole('link', { name });

  beforeEach(() => localStorage.clear());

  const openNow = () =>
    screen
      .getAllByRole('button', { expanded: true })
      .map((one) => one.textContent);

  it('opens only the group of the page on a first visit', async () => {
    await show('/sales/orders');
    expect(openNow()).toEqual(['CRM']);
    expect(link('Đơn hàng')).toHaveAttribute('aria-current', 'page');
    expect(link('Lệnh sản xuất')).toBeNull();
  });

  it('remembers what a person opened, and forgets what they folded again', async () => {
    const first = await show('/sales/orders');
    await userEvent.click(head('Sản xuất'));
    await userEvent.click(head('Kho'));
    await userEvent.click(head('Kho'));
    first.unmount();

    const second = await show('/purchasing/suppliers');
    // CRM was open for its page, not because somebody opened it.
    expect(openNow()).toEqual(['Sản xuất', 'Mua hàng']);
    await userEvent.click(head('Sản xuất'));
    second.unmount();

    await show('/purchasing/suppliers');
    expect(openNow()).toEqual(['Mua hàng']);
  });

  it('opens the group of the page on arriving there, and lets it be folded again', async () => {
    await show('/purchasing/suppliers');
    await userEvent.click(screen.getByRole('button', { name: 'go' }));
    // The group left stays open for the visit: nothing moves under the pointer.
    expect(openNow()).toEqual(['CRM', 'Mua hàng']);
    await userEvent.click(head('CRM'));
    expect(link('Đơn hàng')).toBeNull();
  });

  it('marks the page on screen, and only it', async () => {
    await show('/sales/orders/abc');
    const current = screen
      .getAllByRole('link')
      .filter((one) => one.getAttribute('aria-current') === 'page');
    expect(current.map((one) => one.textContent)).toEqual(['Đơn hàng']);
    // What waits is said with the name, not as a number alone.
    // Folded, the group says it for its rows.
    await userEvent.click(head('Tổng quan, 3 đang chờ'));
    expect(link('Việc cần làm, 3 đang chờ')).toBeInTheDocument();
  });

  it('marks the roles, and not System settings with them', async () => {
    await show('/settings/permissions');
    const current = screen
      .getAllByRole('link')
      .filter((one) => one.getAttribute('aria-current') === 'page');
    expect(current.map((one) => one.textContent)).toEqual(['Vai trò']);
  });

  it('works from the keyboard', async () => {
    await show('/');
    const crm = head('CRM');
    crm.focus();
    await userEvent.keyboard('{Enter}');
    expect(crm).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard('{Enter}');
    expect(crm).toHaveAttribute('aria-expanded', 'false');
    // What is folded away is out of the order of Tab too.
    await userEvent.tab();
    expect(head('Sản xuất')).toHaveFocus();
    await userEvent.tab({ shift: true });
    await userEvent.keyboard(' ');
    expect(crm).toHaveAttribute('aria-expanded', 'true');
    await userEvent.tab();
    expect(document.activeElement).toHaveAttribute('href', '/sales');
  });

  it('is 44px a row in a sheet, whatever the pointer', async () => {
    localStorage.setItem(
      'dtv.menu.opened.v1',
      JSON.stringify(DTV_MENU.map((group) => group.key)),
    );
    await show('/', NOBODY, true);
    const menu = screen.getByRole('navigation', { name: 'Menu' });
    const targets = [
      ...within(menu).getAllByRole('button'),
      ...within(menu).getAllByRole('link'),
    ];
    expect(targets.length).toBeGreaterThan(40);
    for (const one of targets)
      expect([one.textContent, one.className]).toEqual([
        one.textContent,
        expect.stringContaining('min-h-[44px]'),
      ]);
  });
});

describe('the side of the shell on screen', () => {
  const show = async (wide = false) => {
    // Wide enough for the column to stand beside the page.
    vi.stubGlobal('innerWidth', 1440);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    Element.prototype.scrollIntoView ??= () => {};
    const Go = () => {
      const navigate = useNavigate();
      return (
        <button type='button' onClick={() => void navigate('/work')}>
          go
        </button>
      );
    };
    return renderWithApp(
      <AuthenticationProvider>
        <SidebarPreferenceProvider
          value={createAppSidebarPreferenceStore('/main')}
        >
          <RouteTreeProvider
            routes={[]}
            access={{ denied: NOBODY, loading: false }}
          >
            <CommandPaletteProvider>
              <AppSidebarProvider secondary>
                <ShellSidebar
                  label='Menu'
                  rail={null}
                  module={undefined}
                  phone={null}
                  wide={wide}
                />
                <ShellSidebarToggle secondary wide={wide} />
                <Go />
              </AppSidebarProvider>
            </CommandPaletteProvider>
          </RouteTreeProvider>
        </SidebarPreferenceProvider>
      </AuthenticationProvider>,
      {
        route: '/',
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: { ...viVN } },
        fetch: answerApi(() => ({ data: [] })),
        services: (app) => {
          app.container.instance(authenticationClientToken, {
            getSession: () => Promise.resolve({ user: null }),
          } as never);
        },
      },
    );
  };
  const button = (name: string) => screen.queryByRole('button', { name });
  const { open: openIt, collapse, close } = viVN.navigation;

  /** What the browser keeps of the column, beside the groups of the menu. */
  const preference = () =>
    Object.keys(localStorage).filter((key) => !key.startsWith('dtv.menu'));

  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('has search over the menu beside the page, and says its keys', async () => {
    await show();
    const search = screen.getByRole('button', { name: 'Tìm kiếm' });
    expect(search).toHaveTextContent('Ctrl K');
    expect(search).toHaveAttribute('aria-keyshortcuts', 'Control+K Meta+K');
    await userEvent.click(search);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('is a column that the button in the header puts away', async () => {
    await show();
    expect(
      screen.getByRole('complementary', { name: 'Menu' }),
    ).toBeInTheDocument();
    expect(button(openIt)).toBeNull();
    await userEvent.click(button(collapse)!);
    expect(preference()).toHaveLength(1);
  });

  it('leaves the width to a page that needs it, and opens over it', async () => {
    await show(true);
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Menu' })).toBeNull();
    await userEvent.click(button(openIt)!);
    const sheet = await screen.findByRole('dialog', { name: 'Menu' });
    expect(
      within(sheet).getByRole('navigation', { name: 'Menu' }),
    ).toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole('button', { name: close }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // How the person left the column of the other pages is not touched.
    expect(preference()).toEqual([]);
  });

  it('closes over that page once another is open', async () => {
    await show(true);
    await userEvent.click(button(openIt)!);
    await screen.findByRole('dialog', { name: 'Menu' });
    screen.getByText('go').click();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('the names over a page', () => {
  it('are those of the groups of the menu', () => {
    for (const [language, words] of [
      ['vi-VN', viVN],
      ['en-US', enUS],
      ['zh-CN', zhCN],
    ] as const) {
      const { groups } = words.dtvMenu;
      const { modules } = words.catalogs;
      expect([
        language,
        words.navigation.home,
        modules.sales.title,
        words.moduleMap.fixedAssets,
        modules.stock.title,
        modules.purchasing.title,
        modules.manufacturing.title,
      ]).toEqual([
        language,
        words.dtvMenu.rows.home,
        groups.crm,
        groups.machines,
        groups.stock,
        groups.buying,
        groups.production,
      ]);
    }
  });
});
