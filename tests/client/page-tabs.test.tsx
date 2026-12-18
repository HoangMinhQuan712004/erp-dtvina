// docs/design/cai-dat-gon.md, "Dải tab chung": the strip is declared in one list, drawn once by the App layout, shows
// only the tabs the viewer may open, and stays while a tab is switched.
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import { Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PageTabs } from '../../client/components/page-tabs.js';
import { PAGE_TABS, pageTabsOf } from '../../client/lib/page-tabs.js';
import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';
import zhCN from '../../client/locales/zh-CN.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import { routeKey } from '../../client/routing/route-navigation.js';
import { renderRouteTree } from '../../client/routing/route-tree.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const routes: AppClientRegisteredRoute[] = [
  ['inbox', '/inbox', 'Inbox page'],
  ['todos', '/todos', 'Todos page'],
  ['home', '/home', 'Home page'],
].map(
  ([name, path, text]) =>
    ({
      id: `test:${name}`,
      name,
      path,
      auth: 'required',
      authz: 'skip',
      packageName: packageMetadata.name,
      source: 'application',
      componentLoader: async () => ({ default: () => <p>{text}</p> }),
    }) as AppClientRegisteredRoute,
);

const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

async function show(route: string, denied: readonly string[] = []) {
  const closed = new Set(
    routes.filter((r) => denied.includes(r.name)).map(routeKey),
  );
  return renderWithApp(
    <RouteTreeProvider
      routes={routes}
      access={{ denied: closed, loading: false }}
    >
      <PageTabs />
      <Routes>{renderRouteTree(routes)}</Routes>
    </RouteTreeProvider>,
    {
      route,
      namespace: packageMetadata.name,
      namespaces: {
        [packageMetadata.name]: { 'en-US': async () => ({ default: enUS }) },
      },
      services,
      fetch: answerApi(() => new Response(null, { status: 404 })),
    },
  );
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe('the common tab strips', () => {
  it('are declared once, name pages that exist in the three languages and share no page', () => {
    const pages = PAGE_TABS.flatMap((strip) =>
      strip.tabs.map((tab) => tab.page),
    );
    expect(new Set(pages).size).toBe(pages.length);
    expect(PAGE_TABS.map((strip) => strip.key)).toEqual([
      'exchangeRates',
      'quotes',
      'inbox',
      'print',
      'process',
      'audit',
      'system',
      'ai',
    ]);
    expect(PAGE_TABS.map((strip) => strip.tabs.map((tab) => tab.page))).toEqual(
      [
        ['accountingCurrencyExchanges', 'accountingExchangeRates'],
        ['purchasingRfqs', 'purchasingQuotations'],
        ['inbox', 'todos'],
        [
          'printTemplates',
          'accountingLetterHeads',
          'accountingTermsAndConditions',
          'accountingPrintHeadings',
          'printTags',
          'printLog',
        ],
        ['processDefinitions', 'processDelegations', 'processRuns'],
        ['auditEvents', 'excelAdminHistory', 'auditRetention'],
        [
          'systemStatus',
          'backgroundJobs',
          'schedules',
          'fileStorage',
          'authenticationSettings',
          'apiKeysSystem',
          'databaseExplorer',
          'plugins',
        ],
        ['agents', 'runtimes', 'skills', 'usage'],
      ],
    );
    const word = (tree: Record<string, unknown>, key: string): unknown =>
      key
        .split('.')
        .reduce<unknown>(
          (at, part) => (at as Record<string, unknown>)?.[part],
          tree,
        );
    for (const strip of PAGE_TABS)
      for (const key of [strip.title, ...strip.tabs.map((tab) => tab.title)])
        for (const language of [viVN, enUS, zhCN])
          expect(word(language as never, key)).toBeTruthy();
  });

  it('find the strip a trail is on, a record drawer over a tab included', () => {
    expect(pageTabsOf(['home', 'todos'])?.strip.key).toBe('inbox');
    expect(
      pageTabsOf(['accounting', 'accountingCurrencyExchanges', 'drawer'])?.page,
    ).toBe('accountingCurrencyExchanges');
    expect(pageTabsOf(['home'])).toBeUndefined();
  });

  it('draw the tabs of the strip the page is in, the page selected', async () => {
    await show('/todos');
    const strip = await screen.findByRole('tablist', {
      name: 'Inbox and my tasks',
    });
    const tabs = within(strip).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Inbox', 'My tasks']);
    expect(
      within(strip).getByRole('tab', { name: 'My tasks' }),
    ).toHaveAttribute('aria-selected', 'true');
  });

  it("switch to the other tab's own address and stay mounted", async () => {
    const user = userEvent.setup();
    await show('/inbox');
    const before = await screen.findByRole('tablist');
    await user.click(screen.getByRole('tab', { name: 'My tasks' }));
    expect(await screen.findByText('Todos page')).toBeInTheDocument();
    // The same strip element, only its selection moved: nothing blinked.
    expect(screen.getByRole('tablist')).toBe(before);
    expect(screen.getByRole('tab', { name: 'My tasks' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('show nothing when one tab is left, or on a page in no strip', async () => {
    await show('/inbox', ['todos']);
    await screen.findByText('Inbox page');
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('show nothing on a page in no strip', async () => {
    await show('/home');
    await waitFor(() =>
      expect(screen.getByText('Home page')).toBeInTheDocument(),
    );
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('opens the AI usage tab grouped by person (docs/design/lam-lai-ai.md, mục 2.1)', () => {
    const ai = PAGE_TABS.find((strip) => strip.key === 'ai');
    expect(ai?.tabs.find((tab) => tab.page === 'usage')?.search).toBe(
      'groupBy=person',
    );
  });
});
