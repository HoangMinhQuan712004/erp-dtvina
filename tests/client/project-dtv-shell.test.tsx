/**
 * The menu of DT Vina (`client/project/dtvina/shell/`), in the browser as it is installed: this project's data is switched on
 * before anything is imported (`underTest`).
 */
import {
  resolveAppClientContributions,
  type AppClientRegisteredRoute,
} from '@nocobase/app-client/plugins';
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useNavigate } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const held = vi.hoisted(() => {
  const value = process.env.VITEST;
  delete process.env.VITEST;
  return value;
});

import viVN from '../../client/locales/vi-VN.js';
import { DtvSidebar } from '../../client/project/dtvina/shell/dtv-sidebar.js';
import { DtvMenu } from '../../client/project/dtvina/shell/dtv-menu.js';
import {
  ShellSidebar,
  SINGLE_COLUMN,
} from '../../client/project/dtvina/shell/index.js';
import {
  DTV_MENU,
  linksOf,
  openMenu,
  placeOf,
} from '../../client/project/dtvina/shell/menu.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import { openRoutes } from '../../client/routing/feature-routes.js';
import {
  buildPageNavigation,
  buildRouteNavigation,
  routeKey,
  type RouteNavigationItem,
} from '../../client/routing/route-navigation.js';
import { withSettingsShell } from '../../client/routing/settings-shell.js';
import { createApplicationRoutes } from '../../client/routes.js';
import { PROJECT_CEILING } from '../../server/features/project.js';
import packageMetadata from '../../package.json' with { type: 'json' };

process.env.VITEST = held;

const open = withSettingsShell(
  openRoutes(
    resolveAppClientContributions([
      {
        packageName: '@nocobase/app-template-default',
        source: 'application',
        routes: createApplicationRoutes({}),
      },
    ]).routes,
    PROJECT_CEILING,
  ),
);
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
      'Kiểm soát chất lượng',
      'Kho',
      'Mua hàng',
      'Tài chính',
      'Hệ thống',
    ]);
    // Quality has no page yet, so nobody sees the group.
    expect(groupsFor(NOBODY).map(({ group }) => group.key)).toEqual([
      'overview',
      'crm',
      'production',
      'machines',
      'stock',
      'buying',
      'finance',
      'system',
    ]);
  });

  it('names pages the application has, each once, and has words for every row', () => {
    const known = new Set(all(open).map((route) => route.name));
    const named = DTV_MENU.flatMap((group) =>
      group.rows.flatMap((row) => row.routes),
    );
    expect(named.filter((name) => !known.has(name))).toEqual([]);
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
    ).toEqual([
      ['stock', ['stock', 'goodsReceipts', 'goodsIssues', 'stockEntries']],
    ]);
    // The catalog of goods is one, at an address of Kho and one of Bán hàng: who keeps the warehouse does not see CRM for it.
    expect(
      groupsFor(onlyFor('doc.dtvGoodsReceipt', 'doc.item')).map(
        ({ group }) => group.key,
      ),
    ).toEqual(['overview', 'stock']);
  });

  it('knows the row of a record, of a report without a row and of a page of settings', () => {
    for (const [path, group, row] of [
      ['/', 'overview', 'home'],
      ['/sales/orders/abc', 'crm', 'orders'],
      ['/purchasing/purchase-orders/new', 'buying', 'purchaseOrders'],
      ['/stock/goods-receipts/abc', 'stock', 'goodsReceipts'],
      ['/stock/reports/ledger', 'stock', 'stockReports'],
      ['/sales/receivables', 'finance', 'receivables'],
      ['/fixed-assets', 'machines', 'machines'],
      ['/settings/users', 'system', 'settings'],
      ['/settings/general/stock', 'system', 'stockSettings'],
    ])
      expect([path, placeOf(open, path)]).toEqual([path, { group, row }]);
  });

  it('is the side of the shell', () => {
    expect([SINGLE_COLUMN, ShellSidebar]).toEqual([true, DtvSidebar]);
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

  it('folds a group and keeps it folded after a reload', async () => {
    const first = await show('/sales/orders');
    expect(link('Lệnh sản xuất')).toBeInTheDocument();
    await userEvent.click(head('Sản xuất'));
    expect(head('Sản xuất')).toHaveAttribute('aria-expanded', 'false');
    expect(link('Lệnh sản xuất')).toBeNull();
    first.unmount();

    await show('/sales/orders');
    expect(head('Sản xuất')).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(head('Sản xuất'));
    expect(link('Lệnh sản xuất')).toBeInTheDocument();
  });

  it('opens the group of the page on arriving there, and lets it be folded again', async () => {
    localStorage.setItem('dtv.menu.folded.v1', '["crm","stock"]');
    await show('/purchasing/suppliers');
    expect(head('CRM')).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(screen.getByRole('button', { name: 'go' }));
    expect(head('CRM')).toHaveAttribute('aria-expanded', 'true');
    expect(head('Kho')).toHaveAttribute('aria-expanded', 'false');
    expect(link('Đơn hàng')).toHaveAttribute('aria-current', 'page');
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
    expect(link('Việc cần làm, 3 đang chờ')).toBeInTheDocument();
  });

  it('works from the keyboard', async () => {
    await show('/');
    const crm = head('CRM');
    crm.focus();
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
