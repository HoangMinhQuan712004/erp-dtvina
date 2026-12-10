// docs/design/quy-hoach-erp.md: a subsystem's overview (process diagram, every page of its column) and "All reports",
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
} from '../../client/lib/module-process.js';
import { moduleByKey, ownedPages } from '../../client/lib/module-map.js';
import { AllReportsPage } from '../../client/pages/subsystem-home/all-reports.js';
import { SubsystemHomePage } from '../../client/pages/subsystem-home/home.js';
import { createApplicationRoutes } from '../../client/routes.js';
import appRuntime from '../../client/runtime.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import { routeKey } from '../../client/routing/route-navigation.js';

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

const region = (name: string) => screen.queryByRole('region', { name });
const assetPages = ownedPages(moduleByKey('fixedAssets'));

describe('a subsystem overview', () => {
  it('draws the process with its reports beside it, then every page of the column', () => {
    renderPage(<SubsystemHomePage />);
    expect(hrefs(diagram()!)).toContain('/accounting/asset-capitalizations');
    expect(
      screen.getAllByRole('region', { name: 'moduleMap.groups.reports' })[0],
    ).toHaveAttribute('data-slot', 'module-home-reports');
    const entries = region('moduleMap.entriesBlock.title')!;
    for (const title of [
      'moduleMap.daily',
      'moduleMap.groups.maintenance',
      'moduleMap.groups.setup',
    ])
      expect(
        within(entries).getByRole('region', { name: title }),
      ).toBeInTheDocument();
  });

  it('finds one page by name among them', async () => {
    renderPage(<SubsystemHomePage />);
    const entries = region('moduleMap.entriesBlock.title')!;
    await userEvent.type(within(entries).getByRole('searchbox'), 'zzzz');
    expect(within(entries).queryAllByRole('link')).toHaveLength(0);
    expect(within(entries).getByRole('status')).toBeInTheDocument();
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
    expect(links).toHaveLength(3);
    expect(links.filter((href) => href?.includes('customer'))).toHaveLength(2);
    expect(links.some((href) => href?.includes('payable'))).toBe(false);
    expect(region('moduleMap.reportCategories.books')).toBeNull();
  });

  it('leaves out a report the viewer may not open, such as the other regime', () => {
    renderPage(<AllReportsPage />, deny(['accountingDayBook']));
    expect(hrefs(region('moduleMap.reportCategories.books')!)).toHaveLength(3);
  });
});
