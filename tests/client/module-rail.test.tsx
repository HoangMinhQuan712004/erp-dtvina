import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import {
  createTestI18nRuntime,
  TestI18nProvider,
} from '@nocobase/i18n/testing';
import { render, screen, within } from '@testing-library/react';
import { LayoutGrid, Settings } from 'lucide-react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { TooltipProvider } from '#components/ui/tooltip';

import { ModuleRail } from '../../client/layouts/components/module-rail.js';
import {
  settingsSidebar,
  splitShellNavigation,
} from '../../client/layouts/module-navigation.js';
import {
  routeKey,
  type RouteNavigationItem,
} from '../../client/routing/route-navigation.js';

// Application change (docs/design/sidebar.md): the module rail, tier 1 of the two-tier shell.
const runtime = await createTestI18nRuntime({ strict: false });

function page(
  name: string,
  overrides: Partial<AppClientRegisteredRoute> = {},
): AppClientRegisteredRoute {
  return {
    name,
    id: name,
    path: `/${name}`,
    auth: 'required',
    packageName: 'test',
    source: 'application',
    navigation: { title: name },
    componentLoader: async () => ({ default: () => null }),
    ...overrides,
  };
}

const home: RouteNavigationItem = { route: page('Home'), children: [] };
const reports = page('Reports');
const orders: RouteNavigationItem = {
  route: page('Orders'),
  children: [{ route: reports, children: [] }],
  subsystem: 'sales',
};
const settings: RouteNavigationItem = {
  route: page('settingsHome', {
    navigation: { title: 'System settings', icon: Settings },
  }),
  children: [],
};

function renderRail(selectedKey: string | undefined, unread = 0): void {
  const { rail, foot } = splitShellNavigation(
    [home, orders, settings],
    selectedKey,
  );
  render(
    <TestI18nProvider runtime={runtime}>
      <MemoryRouter>
        <TooltipProvider>
          <ModuleRail
            inbox={{ path: '/inbox', active: false, unread }}
            rail={rail}
            selectedKey={selectedKey}
            settings={foot}
          />
        </TooltipProvider>
      </MemoryRouter>
    </TestI18nProvider>,
  );
}

const modules = (): HTMLElement =>
  screen.getByRole('navigation', { name: 'Modules' });

describe('module rail', () => {
  it("writes a subsystem's name under its icon, and nowhere else", () => {
    renderRail(routeKey(home.route));
    const labelled = [...document.querySelectorAll('.app-rail-label')];
    expect(labelled.map((label) => label.textContent)).toEqual(['Orders']);
  });

  it('puts the top-level pages first, then the subsystems, and System settings at the bottom', () => {
    renderRail(routeKey(home.route));
    expect(
      within(modules())
        .getAllByRole('link')
        .map((link) => link.getAttribute('aria-label')),
    ).toEqual(['Home', 'Orders', 'System settings']);
    expect(
      within(modules()).getByRole('link', { name: 'System settings' }),
    ).toHaveAttribute('href', '/settingsHome');
  });

  it('marks the module holding the current page, not the page itself', () => {
    const split = splitShellNavigation(
      [home, orders, settings],
      routeKey(reports),
    );
    expect(split.activeModule).toBe(orders);
    renderRail(routeKey(reports));
    const link = within(modules()).getByRole('link', { name: 'Orders' });
    expect(link).toHaveAttribute('data-active');
    expect(link).toHaveAttribute('aria-current', 'true');
    expect(
      within(modules()).getByRole('link', { name: 'Home' }),
    ).not.toHaveAttribute('data-active');
  });

  it('treats neither settings nor a top-level page as a module', () => {
    expect(
      splitShellNavigation([home, orders, settings], routeKey(settings.route))
        .activeModule,
    ).toBeUndefined();
    expect(
      splitShellNavigation([home, orders, settings], routeKey(home.route))
        .activeModule,
    ).toBeUndefined();
  });

  it('names the unread count on the inbox and shows its dot, capped at 99+', () => {
    renderRail(undefined, 120);
    const inbox = screen.getByRole('link', { name: 'Inbox, 99+ unread' });
    expect(inbox.querySelector('.app-rail-dot')).not.toBeNull();
  });

  it('shows the inbox without a dot when nothing is unread', () => {
    renderRail(undefined, 0);
    const inbox = screen.getByRole('link', { name: 'Inbox' });
    expect(inbox.querySelector('.app-rail-dot')).toBeNull();
  });

  // Owner's change (2026-11-21, docs/design/sidebar.md#cài-đặt-hệ-thống): System settings has a second tier.
  describe('settings sidebar', () => {
    const settingsHome = page('settingsHome', { path: '/settings' });
    const account = page('settingsAccount', {
      path: '/settings',
      navigation: { title: 'Account' },
      componentLoader: undefined,
    });
    const userEdit = page('userEdit', { path: '/settings/users/:id/edit' });
    const users = page('users', {
      path: '/settings/users',
      children: [userEdit],
    });
    const audit = page('audit', {
      path: '/settings/audit',
      componentLoader: undefined,
      children: [page('auditEvents', { path: '/settings/audit/events' })],
    });
    const auditEvents = audit.children![0];
    const guide = page('guide', { path: '/settings/guide' });
    const catalog = [
      {
        route: account,
        modules: [
          { route: users, target: users },
          { route: audit, target: auditEvents },
          { route: guide, target: guide },
        ],
      },
    ];
    const sidebar = (matched: AppClientRegisteredRoute[], pathname: string) =>
      settingsSidebar(settingsHome, catalog, matched, pathname, {
        title: 'Overview',
        icon: LayoutGrid,
      });

    it('lists the overview first, then one section per category with one entry per module', () => {
      const { items } = sidebar([settingsHome], '/settings');
      expect(items.map((item) => item.route.navigation?.title)).toEqual([
        'Overview',
        'Account',
      ]);
      expect(items[0].route.componentLoader).toBeDefined();
      expect(
        items[1].children.map((child) => [
          child.route.path,
          child.route.navigation?.title,
        ]),
      ).toEqual([
        ['/settings/users', 'users'],
        ['/settings/audit/events', 'audit'],
        ['/settings/guide', 'guide'],
      ]);
    });

    it('marks the overview on the home and the module holding a deeper page', () => {
      expect(sidebar([settingsHome], '/settings').selectedKey).toBe(
        routeKey(settingsHome),
      );
      expect(
        sidebar([users, userEdit], '/settings/users/1/edit').selectedKey,
      ).toBe(routeKey(users));
      expect(
        sidebar([audit, auditEvents], '/settings/audit/events').selectedKey,
      ).toBe(routeKey(auditEvents));
    });

    it('marks a module whose detail page is registered beside it by its path', () => {
      const entry = page('guideEntry', { path: '/settings/guide/:id' });
      expect(sidebar([entry], '/settings/guide/agents').selectedKey).toBe(
        routeKey(guide),
      );
    });
  });
});
