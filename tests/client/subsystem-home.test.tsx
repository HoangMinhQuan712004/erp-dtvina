// docs/design/dieu-huong-phan-he.md, "Trang chủ phân hệ": the homes and their process diagrams, built from the same
// permission-filtered routes as the menu.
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
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import {
  MODULE_PROCESSES,
  openProcess,
} from '../../client/lib/module-process.js';
import { SubsystemHomePage } from '../../client/pages/subsystem-home/home.js';
import { createApplicationRoutes } from '../../client/routes.js';
import appRuntime from '../../client/runtime.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import { routeKey } from '../../client/routing/route-navigation.js';
import type { ModuleKey } from '../../client/lib/module-map.js';

// The create buttons read the viewer's rights from the server; not what these tests are about.
vi.mock('../../client/pages/catalogs/module-home.js', () => ({
  QuickCreate: () => null,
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

function renderHome(
  module: ModuleKey,
  denied: ReadonlySet<string> = new Set(),
) {
  render(
    <TestI18nProvider runtime={i18n}>
      <MemoryRouter>
        <RouteTreeProvider
          routes={runtime.routes}
          access={{ denied, loading: false }}
        >
          <SubsystemHomePage module={module} />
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
    const named = Object.values(MODULE_PROCESSES)
      .flat(3)
      .flatMap((node) => node.route);
    expect(named.filter((name) => !pages.has(name))).toEqual([]);
  });

  it('join up around a step the viewer may not open, and go when one step is left', () => {
    const lanes = [[[{ route: 'a' }], [{ route: 'b' }], [{ route: 'c' }]]];
    const open = (names: string[]) =>
      openProcess(lanes, (name) => (names.includes(name) ? name : undefined))
        .flat(2)
        .map((entry) => entry.page);
    expect(open(['a', 'c'])).toEqual(['a', 'c']);
    expect(open(['b'])).toEqual([]);
  });
});

describe('a subsystem home', () => {
  it('draws the process with its reports beside it and lists the other pages', () => {
    renderHome('funds');
    expect(hrefs(diagram()!)).toEqual([
      '/accounting/bank-statements',
      '/accounting/bank-transactions',
      '/accounting/bank-reconciliation',
      '/accounting/reports/bank-reconciliation',
      '/accounting/payment-entries',
      '/accounting/bank-reconciliation',
    ]);
    expect(
      screen.getByRole('region', { name: 'moduleMap.groups.reports' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'moduleMap.groups.catalogs' }),
    ).toBeInTheDocument();
  });

  it('shows no link to a page the viewer may not open', () => {
    renderHome('budget', deny(['accountingBudgetVariance']));
    // One step left: no diagram, and no empty reports block.
    expect(diagram()).toBeNull();
    expect(
      screen.queryByRole('region', { name: 'moduleMap.groups.reports' }),
    ).toBeNull();
    expect(
      screen
        .getAllByRole('link')
        .some((link) => link.getAttribute('href')?.includes('variance')),
    ).toBe(false);
  });

  it('says so when the viewer may open nothing in it', () => {
    renderHome(
      'budget',
      deny(['accountingBudgets', 'accountingBudgetVariance']),
    );
    expect(screen.getByText('catalogs.home.noAccessText')).toBeInTheDocument();
  });

  it('lists every report on the reports home and finds one by name', async () => {
    renderHome('reports');
    const before = screen.getAllByRole('link').length;
    expect(before).toBeGreaterThan(30);
    await userEvent.type(screen.getByRole('searchbox'), 'zzzz');
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('lists every catalog under its subsystem on the catalogs home', () => {
    renderHome('catalogs');
    for (const title of [
      'moduleMap.funds',
      'catalogs.modules.stock.title',
      'moduleMap.groups.currency',
    ])
      expect(screen.getByRole('region', { name: title })).toBeInTheDocument();
  });
});
