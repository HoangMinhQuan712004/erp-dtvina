// Phone navigation in two tiers (.agents/rules/shell.md#phone-navigation, docs/design/sidebar.md "Điện thoại: hai
// tầng"), proven at the scale the owner named: 10 subsystems of 5 pages each, one page denied. The tree is synthetic and
// lives only in this test; the application registers no demo routes.
import {
  createAppSidebarPreferenceStore,
  SidebarPreferenceProvider,
} from '../../client/layouts/use-sidebar-preference.js';
import {
  apiClientToken,
  realtimeClientToken,
  ClientApplicationContext,
  NavigationGuardProvider,
  type ClientApplication,
  createAppClientConfig,
} from '@nocobase/app-client';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import {
  AuthenticationProvider,
  authenticationClientToken,
} from '@nocobase/app-plugin-authentication/client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Boxes } from 'lucide-react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  phoneNavigation,
  splitShellNavigation,
} from '../../client/layouts/module-navigation.ts';
import {
  buildRouteNavigation,
  routeKey,
} from '../../client/routing/route-navigation.ts';
import { AppRouter } from '../../client/routing/app-router.tsx';
import { AppThemeProvider } from '../../client/theme/index.ts';

const MODULES = 10;
const PAGES = 5;
/** The one page the viewer may not open. */
const DENIED = 'm4p3';

const PACKAGE = '@nocobase/app-plugin-test';

function page(
  name: string,
  path: string,
  title: string,
): AppClientRegisteredRoute {
  return {
    auth: 'required',
    componentLoader: async () => ({
      default: () => <h2>{`${title} page`}</h2>,
    }),
    id: `${PACKAGE}:${name}`,
    name,
    packageName: PACKAGE,
    path,
    source: 'plugin',
    navigation: { title },
    authz: { resource: { type: 'page', id: name }, action: 'access' },
  };
}

/** Ten modules, each a group of five pages: "Module 3" holds "Page 3.1" to "Page 3.5" under /m3. */
function syntheticModules(): AppClientRegisteredRoute[] {
  return Array.from({ length: MODULES }, (_, index) => {
    const m = index + 1;
    return {
      auth: 'required',
      id: `${PACKAGE}:m${m}`,
      name: `m${m}`,
      packageName: PACKAGE,
      path: `/m${m}`,
      source: 'plugin',
      navigation: { title: `Module ${m}`, icon: Boxes },
      children: Array.from({ length: PAGES }, (_, p) =>
        page(`m${m}p${p + 1}`, `/m${m}/p${p + 1}`, `Page ${m}.${p + 1}`),
      ),
    } satisfies AppClientRegisteredRoute;
  });
}

function home(): AppClientRegisteredRoute {
  return {
    auth: 'required',
    componentLoader: async () => ({ default: () => <h2>Home page</h2> }),
    id: '@nocobase/app-template-default:home',
    name: 'home',
    packageName: '@nocobase/app-template-default',
    path: '/',
    source: 'application',
    navigation: { title: 'Home' },
    authz: 'skip',
  };
}

describe('phoneNavigation model at 10 modules × 5 pages', () => {
  const routes = [home(), ...syntheticModules()];
  const denied = new Set([routeKey(routes[4].children![2])]);
  const model = (selected: string | undefined) => {
    const items = buildRouteNavigation(routes, denied);
    const { rail, foot } = splitShellNavigation(items, selected);
    return phoneNavigation({
      rail,
      foot,
      selectedKey: selected,
      moduleHome: { title: 'Home', icon: Boxes },
    });
  };

  it('lists every module in tier 1 and only its own pages in each tier 2', () => {
    const result = model(undefined);
    expect(result.current).toBeUndefined();
    expect(result.pages.map((item) => item.route.name)).toEqual(['home']);
    expect(result.modules.map((module) => module.item.route.name)).toEqual(
      Array.from({ length: MODULES }, (_, index) => `m${index + 1}`),
    );
    for (const module of result.modules) {
      const prefix = `${module.item.route.name}p`;
      const names = module.entries.map((entry) => entry.route.name);
      expect(names.every((name) => name.startsWith(prefix))).toBe(true);
      expect(names).toHaveLength(module.item.route.name === 'm4' ? 4 : 5);
    }
    expect(
      result.modules.flatMap((module) =>
        module.entries.map((entry) => entry.route.name),
      ),
    ).not.toContain(DENIED);
  });

  it('opens on the module holding the page on screen, with that page selected', () => {
    const selected = routeKey(routes[7].children![4]);
    const result = model(selected);
    expect(result.current).toBe(routeKey(routes[7]));
    const module = result.modules.find((entry) => entry.key === result.current);
    expect(module?.selectedKey).toBe(selected);
    expect(module?.entries.map((entry) => routeKey(entry.route))).toContain(
      selected,
    );
  });
});

describe('phone navigation sheet', () => {
  beforeEach(() => {
    vi.stubGlobal('innerWidth', 390);
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  const sheet = () =>
    screen.getByRole('dialog', { name: 'Application navigation' });

  it('opens on the page module, goes back to every module and drills into another', async () => {
    renderApplication('/m7/p5');
    expect(
      await screen.findByRole('heading', { name: 'Page 7.5 page' }),
    ).toBeVisible();

    // The header names the module on screen.
    const open = await screen.findByRole('button', {
      name: 'Open navigation, in Module 7',
    });
    fireEvent.click(open);
    await screen.findByRole('dialog', { name: 'Application navigation' });

    // Tier 2 of Module 7, its five pages, the current one selected.
    expect(
      within(sheet()).getByRole('heading', { name: 'Module 7' }),
    ).toBeVisible();
    const tier2 = within(sheet()).getByRole('navigation', { name: 'Module 7' });
    expect(within(tier2).getAllByRole('link')).toHaveLength(PAGES);
    expect(
      within(tier2).getByRole('link', { name: 'Page 7.5' }),
    ).toHaveAttribute('aria-current', 'page');
    expect(within(sheet()).queryByText('Page 6.1')).toBeNull();

    // Back: tier 1 with all ten modules, Module 7 marked.
    fireEvent.click(
      within(sheet()).getByRole('button', { name: 'Back to all modules' }),
    );
    const modules = within(sheet()).getAllByRole('button', {
      name: /^Module \d+$/,
    });
    expect(modules).toHaveLength(MODULES);
    expect(
      within(sheet()).getByRole('button', { name: 'Module 7' }),
    ).toHaveAttribute('aria-current', 'true');
    expect(within(sheet()).getByRole('link', { name: 'Home' })).toBeVisible();
    // Focus returns to the row of the module just left.
    await waitFor(() =>
      expect(
        within(sheet()).getByRole('button', { name: 'Module 7' }),
      ).toHaveFocus(),
    );

    // Drill into Module 4: four pages, the denied one is never shown; the URL does not change.
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Module 4' }));
    const tier4 = within(sheet()).getByRole('navigation', { name: 'Module 4' });
    expect(within(tier4).getAllByRole('link')).toHaveLength(PAGES - 1);
    expect(within(tier4).queryByRole('link', { name: 'Page 4.3' })).toBeNull();
    // The page under the modal sheet is hidden from assistive technology, but still the one on screen.
    expect(
      screen.getByRole('heading', { name: 'Page 7.5 page', hidden: true }),
    ).toBeInTheDocument();

    // Choosing a page navigates and closes the sheet; opening again lands on Module 4 with that page selected.
    fireEvent.click(within(tier4).getByRole('link', { name: 'Page 4.2' }));
    expect(
      await screen.findByRole('heading', { name: 'Page 4.2 page' }),
    ).toBeVisible();
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Application navigation' }),
      ).toBeNull(),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Open navigation, in Module 4' }),
    );
    await screen.findByRole('dialog', { name: 'Application navigation' });
    expect(
      within(
        within(sheet()).getByRole('navigation', { name: 'Module 4' }),
      ).getByRole('link', { name: 'Page 4.2' }),
    ).toHaveAttribute('aria-current', 'page');
  });

  it('opens on tier 1 outside every module, without tooltips', async () => {
    renderApplication('/');
    expect(
      await screen.findByRole('heading', { name: 'Home page' }),
    ).toBeVisible();
    fireEvent.click(
      await screen.findByRole('button', { name: /^Open navigation/ }),
    );
    await screen.findByRole('dialog', { name: 'Application navigation' });
    await waitFor(() =>
      expect(
        within(sheet()).getAllByRole('button', { name: /^Module \d+$/ }),
      ).toHaveLength(MODULES),
    );
    expect(within(sheet()).getByRole('link', { name: 'Home' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(sheet()).getByRole('link', { name: /Inbox/ })).toBeVisible();
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(
      within(sheet()).queryByRole('link', { name: 'Go to the home page' }),
    ).toBeNull();
  });
});

function renderApplication(initialEntry: string): void {
  const clientRoutes = [
    home(),
    {
      auth: 'required',
      componentLoader: async () => ({ default: () => <h2>Inbox page</h2> }),
      id: '@nocobase/app-template-default:inbox',
      name: 'inbox',
      packageName: '@nocobase/app-template-default',
      path: '/inbox',
      source: 'application',
      authz: 'skip',
    } satisfies AppClientRegisteredRoute,
    ...syntheticModules(),
  ];
  const authorizationClient = new AuthorizationClient({
    request: vi.fn(),
  } as never);
  vi.spyOn(authorizationClient, 'can').mockImplementation((request) =>
    Promise.resolve(
      (request as { resource?: { id?: string } }).resource?.id !== DENIED,
    ),
  );
  const authClient = {
    getSession: vi.fn().mockResolvedValue({
      data: {
        session: { id: 'session-1' },
        user: {
          email: 'alice@example.com',
          id: '1',
          image: null,
          name: 'Alice',
        },
      },
    }),
    signOut: vi.fn().mockResolvedValue({ data: null }),
  };
  const apiClient = {
    request: vi.fn().mockImplementation((request: { path?: string }) =>
      Promise.resolve({
        data: String(request.path).endsWith('/unreadCount')
          ? { count: 0 }
          : { fallback: false, locale: 'en-US', requestedLocale: 'en-US' },
      }),
    ),
  };
  const realtime = {
    state: 'open',
    onStateChange: () => () => {},
    watch: (_topic: string, handlers: { onReady?: () => void }) => {
      queueMicrotask(() => handlers.onReady?.());
      return { close: () => {} };
    },
  };
  const registered = new Map<unknown, unknown>([
    [apiClientToken, apiClient],
    [realtimeClientToken, realtime],
    [authenticationClientToken, authClient],
    [authorizationClientToken, authorizationClient],
  ]);
  const app = {
    config: createAppClientConfig({ rawConfig: {} }),
    // Template 2.0.0-beta.11: the layout and the header read the application's runtime contributions.
    runtime: { headerActions: [], routes: clientRoutes },
    services: {
      has: (token: unknown) => registered.has(token),
      resolveIfCreated: (token: unknown) => registered.get(token),
      resolve: (token: unknown) => {
        if (registered.has(token)) return registered.get(token);
        throw new Error(`Unexpected service token: ${String(token)}`);
      },
    },
  } as unknown as ClientApplication;
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <ClientApplicationContext.Provider value={app}>
        <AuthenticationProvider>
          <MemoryRouter initialEntries={[initialEntry]}>
            <AppThemeProvider>
              <SidebarPreferenceProvider
                value={createAppSidebarPreferenceStore('/main')}
              >
                <NavigationGuardProvider>
                  <AppRouter clientRoutes={clientRoutes} />
                </NavigationGuardProvider>
              </SidebarPreferenceProvider>
            </AppThemeProvider>
          </MemoryRouter>
        </AuthenticationProvider>
      </ClientApplicationContext.Provider>
    </QueryClientProvider>,
  );
}
