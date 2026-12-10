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
import type { ComponentType, ReactElement } from 'react';
import { Link, Outlet, MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BackButton } from '#components/back-button';
import { AppRouter } from '../../client/routing/app-router.tsx';
import { AppThemeProvider } from '../../client/theme/index.ts';

afterEach(() => vi.unstubAllGlobals());

/** The sidebar's entries; the header's breadcrumb names the current page as well. */
const sidebar = (): HTMLElement =>
  document.querySelector<HTMLElement>('[data-slot=sidebar]') ?? document.body;
/** Application change (docs/design/sidebar.md): tier 1, the module rail, and tier 2, the open module's sidebar. */
const rail = (): HTMLElement =>
  document.querySelector<HTMLElement>('[data-slot=app-rail]') ?? document.body;
const moduleSidebar = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('[data-slot=app-module-sidebar]');
const header = (): HTMLElement =>
  document.querySelector<HTMLElement>('header') ?? document.body;

/** An Orders module: its own page, and a Reports page inside it. */
function ordersModule(): AppClientRegisteredRoute {
  const reports = {
    ...createRoute('reports', '/orders/reports', 'required', () => (
      <h3>Reports page</h3>
    )),
    navigation: { title: 'Reports' },
  };
  return {
    ...createRoute('orders', '/orders', 'required', () => (
      <>
        <h2>Orders layout</h2>
        <Outlet />
      </>
    )),
    navigation: { title: 'Orders' },
    children: [reports],
  };
}

describe('application shell', () => {
  beforeEach(() => {
    // A desktop window: the module sidebar docks beside the page only from a 1280px window (tablet layout).
    vi.stubGlobal('innerWidth', 1440);
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      addEventListener: vi.fn(),
      addListener: vi.fn(),
      dispatchEvent: vi.fn(),
      matches:
        query === '(prefers-color-scheme: dark)' ||
        query === '(min-width: 768px)',
      media: query,
      onchange: null,
      removeEventListener: vi.fn(),
      removeListener: vi.fn(),
    }));
  });

  it('wraps authenticated application pages with the module rail and the header actions', async () => {
    renderApplication('/', true);

    expect(
      await screen.findByRole('navigation', { name: 'Modules' }),
    ).toBeVisible();
    const home = await waitFor(() =>
      within(rail()).getByRole('link', { name: 'Home' }),
    );
    expect(home).toHaveAttribute('aria-current', 'page');
    expect(home).toHaveAttribute('data-active');
    expect(home).toHaveClass('app-rail-item');
    // The application's mark, its initial on a tile, leads home.
    expect(
      within(rail()).getByRole('link', { name: 'Go to the home page' }),
    ).toHaveAttribute('href', '/');
    expect(
      screen
        .getByRole('complementary', { name: 'Application navigation' })
        .querySelector('[data-sidebar="sidebar"]'),
    ).toHaveClass('bg-sidebar');
    // A top-level page is not a module: no second tier, so no button to show or hide it.
    expect(moduleSidebar()).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Collapse navigation' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Expand or collapse navigation' }),
    ).not.toBeInTheDocument();
    // The account menu sits in the header's top-right corner, without a native tooltip.
    const account = await within(header()).findByRole('button', {
      name: 'Open account menu',
    });
    expect(account).not.toHaveAttribute('title');
    expect(
      within(rail()).queryByRole('button', { name: 'Open account menu' }),
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Theme' }),
    ).not.toBeInTheDocument();
    // Application change: the sidebar has no footer (slogan, NocoBase link and version were removed).
    expect(
      screen.queryByText('Build reliable business systems'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'NocoBase' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Default Template')).not.toBeInTheDocument();
    expect(screen.queryByText('v0.0.0')).not.toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: 'App client is ready' }),
    ).toBeVisible();
  });

  it('puts the inbox on the rail with its unread count, and nothing but the account menu in the header', async () => {
    renderApplication('/', true, [
      createRoute('inbox', '/inbox', 'required', () => <h2>Inbox page</h2>),
    ]);
    await screen.findByRole('heading', { name: 'App client is ready' });
    expect(
      await within(rail()).findByRole('link', { name: 'Inbox, 3 unread' }),
    ).toHaveAttribute('href', '/inbox');
    // The header's only link-like element is the breadcrumb's current page.
    expect(
      within(header()).queryByRole('link', { name: /Inbox|System settings/ }),
    ).toBeNull();
    expect(
      within(header()).getByRole('button', { name: 'Open account menu' }),
    ).toBeVisible();
  });

  it('renders nested pages through manual outlets and selects the nearest menu ancestor', async () => {
    const child = createRoute('detail', '/orders/42', 'required', () => (
      <h3>Order detail</h3>
    ));
    const parent = {
      ...createRoute('orders', '/orders', 'required', () => (
        <>
          <h2>Orders layout</h2>
          <Outlet />
        </>
      )),
      navigation: { title: 'Orders' },
      children: [child],
    };
    renderApplication('/orders/42', true, [parent]);
    expect(await screen.findByText('Order detail')).toBeVisible();
    expect(screen.getByText('Orders layout')).toBeVisible();
    expect(
      within(sidebar())
        .getByRole('link', { name: 'Orders' })
        .querySelector('svg'),
    ).toBeNull();
    expect(
      within(sidebar()).getByRole('link', { name: 'Orders' }),
    ).toHaveAttribute('aria-current', 'page');
  });

  it('opens a module in the second tier, its own page first, and keeps the rail on it', async () => {
    renderApplication('/orders', true, [ordersModule()]);
    expect(await screen.findByText('Orders layout')).toBeVisible();
    const tier2 = await waitFor(() => {
      const element = moduleSidebar();
      if (!element) throw new Error('No module sidebar yet');
      return element;
    });
    expect(tier2).toHaveTextContent('Orders');
    expect(
      within(tier2).getByRole('link', { name: 'moduleMap.overview' }),
    ).toHaveAttribute('aria-current', 'page');
    expect(
      within(rail()).getByRole('link', { name: 'Orders' }),
    ).toHaveAttribute('data-active');
    fireEvent.click(within(tier2).getByRole('link', { name: 'Reports' }));
    expect(await screen.findByText('Reports page')).toBeVisible();
    expect(
      within(tier2).getByRole('link', { name: 'Reports' }),
    ).toHaveAttribute('aria-current', 'page');
    // The rail marks the module, not the page inside it.
    expect(
      within(rail()).getByRole('link', { name: 'Orders' }),
    ).toHaveAttribute('aria-current', 'true');
  });

  it('shows a module menu at once, without animating the sidebar width or sliding its labels', async () => {
    renderApplication('/orders', true, [ordersModule()]);
    expect(await screen.findByText('Orders layout')).toBeVisible();
    // The owner (2026-11-22): no motion when a module opens (.agents/rules/shell.md, "No sidebar motion").
    const wrapper = document.querySelector('[data-slot="sidebar-wrapper"]');
    expect(wrapper).toHaveClass(
      '**:data-[slot=sidebar-gap]:transition-none',
      '**:data-[slot=sidebar-container]:transition-none',
      '**:data-[sidebar=group-label]:transition-none',
    );
  });

  it('collapses the module sidebar to the rail and expands it again', async () => {
    renderApplication('/orders', true, [ordersModule()]);

    const sidebar = await screen.findByRole('complementary', {
      name: 'Application navigation',
    });

    // The toggle writes the shared sidebar preference, an external store the shell only re-renders from once its
    // subscription effect has run; after a lazily loaded mount that effect can still be pending when the click lands,
    // so the collapsed shell is awaited rather than read synchronously.
    fireEvent.click(
      await screen.findByRole('button', { name: 'Collapse navigation' }),
    );
    await waitFor(() =>
      expect(sidebar.closest('[data-state]')).toHaveAttribute(
        'data-state',
        'collapsed',
      ),
    );
    expect(
      await screen.findByRole('button', { name: 'Expand navigation' }),
    ).toHaveAttribute('aria-pressed', 'true');
    // The rail stays; the module sidebar is hidden by the icon mode's styles.
    expect(screen.getByRole('navigation', { name: 'Modules' })).toBeVisible();
    expect(moduleSidebar()).toHaveClass('group-data-[collapsible=icon]:hidden');

    // The edge handle switches the mode back.
    fireEvent.click(
      screen.getByRole('button', { name: 'Expand or collapse navigation' }),
    );
    await waitFor(() =>
      expect(sidebar.closest('[data-state]')).toHaveAttribute(
        'data-state',
        'expanded',
      ),
    );
  });

  it.each([810, 1180])(
    "opens a tablet's module list in a drawer at %ipx and leaves the sidebar preference alone",
    async (width) => {
      vi.stubGlobal('innerWidth', width);
      renderApplication('/orders', true, [ordersModule()]);
      expect(await screen.findByText('Orders layout')).toBeVisible();
      // The rail stays; the module sidebar is not docked, so the page keeps the width.
      expect(screen.getByRole('navigation', { name: 'Modules' })).toBeVisible();
      expect(moduleSidebar()).toBeNull();
      expect(
        screen.queryByRole('button', { name: 'Expand or collapse navigation' }),
      ).not.toBeInTheDocument();

      const preference = () =>
        Object.entries(localStorage)
          .filter(([key]) => key.startsWith('nocobase:sidebar:collapsed:'))
          .join();
      const before = preference();
      const open = screen.getByRole('button', { name: 'Open navigation' });
      expect(open).toHaveAttribute('aria-expanded', 'false');
      fireEvent.click(open);
      const drawer = await screen.findByRole('dialog', { name: 'Orders' });
      expect(
        within(drawer).getByRole('link', { name: 'moduleMap.overview' }),
      ).toHaveAttribute('aria-current', 'page');
      // Choosing an entry opens it and closes the drawer.
      fireEvent.click(within(drawer).getByRole('link', { name: 'Reports' }));
      expect(await screen.findByText('Reports page')).toBeVisible();
      await waitFor(() =>
        expect(screen.queryByRole('dialog', { name: 'Orders' })).toBeNull(),
      );
      expect(preference()).toBe(before);
    },
  );

  it('opens and closes the mobile navigation without changing the route', async () => {
    vi.stubGlobal('innerWidth', 390);
    vi.mocked(window.matchMedia).mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    renderApplication('/', true);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Open navigation' }),
    );
    expect(
      await screen.findByRole('dialog', { name: 'Application navigation' }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Close navigation' }));
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Application navigation' }),
      ).toBeNull(),
    );
  });

  it('keeps guest pages outside the application shell', async () => {
    renderApplication('/login', false, [
      createRoute('login', '/login', 'guest', GuestPage),
    ]);

    expect(await screen.findByText('Guest login page')).toBeVisible();
    expect(
      screen.queryByRole('navigation', { name: 'Application navigation' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Theme' }),
    ).not.toBeInTheDocument();
  });

  it('redirects a signed-out visitor from a standalone page to sign in', async () => {
    const route = standaloneReport();
    renderApplication('/report?format=print', false, [
      route,
      createRoute('login', '/login', 'guest', () => {
        const { pathname, search } = useLocation();
        return <p>{pathname + search}</p>;
      }),
    ]);

    expect(await screen.findByText(/^\/login\?/)).toHaveTextContent(
      encodeURIComponent('/report?format=print'),
    );
    expect(route.componentLoader).not.toHaveBeenCalled();
  });

  it('denies access to a protected standalone page before loading it', async () => {
    const route = standaloneReport();
    renderApplication('/report', true, [route], {
      authorization: { can: async () => false },
    });

    expect(
      await screen.findByRole('heading', { name: 'Access denied' }),
    ).toBeVisible();
    // Application change (perf-server.md "Đợt 4", client-route.tsx): the module is requested while the permission
    // snapshot is on its way, so the loader may have run; what a denied viewer must never get is the page itself.
    expect(
      screen.queryByRole('heading', { name: 'Print report' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
  });

  it('shows the standalone page and restores the application shell on an ordinary route', async () => {
    const route = standaloneReport();
    renderApplication('/report', true, [route], {
      authorization: { can: async () => true },
    });

    expect(
      await screen.findByRole('heading', { name: 'Print report' }),
    ).toBeVisible();
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('complementary', { name: 'Application navigation' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Back to home' }));
    expect(await screen.findByText('App client is ready')).toBeVisible();
    expect(screen.getByRole('banner')).toBeVisible();
    expect(
      screen.getByRole('complementary', { name: 'Application navigation' }),
    ).toBeVisible();
  });

  it('lets a child page of a standalone page go back without the application shell', async () => {
    const parent = standaloneReport();
    const child = {
      ...createRoute('report-detail', '/report/detail', 'required', () => (
        <>
          <h2>Report detail</h2>
          <BackButton />
        </>
      )),
      layout: 'none' as const,
    };
    const page = {
      ...parent,
      componentLoader: async () => ({
        default: () => (
          <>
            <h2>Print report</h2>
            <Outlet />
          </>
        ),
      }),
      children: [child],
    };
    renderApplication('/report/detail', true, [page], {
      authorization: { can: async () => true },
    });

    const back = await screen.findByRole('link', { name: 'Back' });
    expect(
      screen.getByRole('heading', { name: 'Report detail' }),
    ).toBeVisible();
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('complementary', { name: 'Application navigation' }),
    ).not.toBeInTheDocument();
    fireEvent.click(back);
    expect(
      await screen.findByRole('heading', { name: 'Print report' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('heading', { name: 'Report detail' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
  });
});

function standaloneReport() {
  const report = createRoute('report', '/report', 'required', () => (
    <>
      <h2>Print report</h2>
      <Link to='/'>Back to home</Link>
    </>
  ));
  return {
    ...report,
    layout: 'none' as const,
    authz: { resource: { type: 'page', id: 'report' }, action: 'access' },
    componentLoader: vi.fn(report.componentLoader),
  };
}

function renderApplication(
  initialEntry: string,
  authenticated: boolean,
  routes: readonly AppClientRegisteredRoute[] = [],
  options: {
    readonly authorization?: Pick<AuthorizationClient, 'can'>;
  } = {},
): void {
  const clientRoutes = [
    createRoute('home', '/', 'required', HomePage, 'application'),
    ...routes,
  ];
  const authClient = createTestAuthClient(authenticated);
  const authorizationClient = new AuthorizationClient({
    request: vi.fn(),
  } as never);
  vi.spyOn(authorizationClient, 'can').mockImplementation(
    (request) => options.authorization?.can(request) ?? Promise.resolve(true),
  );
  const apiClient = {
    request: vi.fn().mockImplementation((request: { path?: string }) => {
      return Promise.resolve({
        data: String(request.path).endsWith('/unreadCount')
          ? { count: 3 }
          : { fallback: false, locale: 'en-US', requestedLocale: 'en-US' },
      });
    }),
  };
  // The rail's inbox reads the unread count once the inbox topic is ready; this realtime client acknowledges at once.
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
  // The application client provides React Query in the browser; the rail's inbox count reads through it.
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

function createTestAuthClient(authenticated: boolean) {
  return {
    getSession: vi.fn().mockResolvedValue({
      data: authenticated
        ? {
            session: { id: 'session-1' },
            user: {
              email: 'alice@example.com',
              id: '1',
              image: null,
              name: 'Alice',
            },
          }
        : null,
    }),
    signOut: vi.fn().mockResolvedValue({ data: null }),
  };
}

function createRoute(
  name: string,
  path: string,
  auth: AppClientRegisteredRoute['auth'],
  Component: ComponentType,
  source: AppClientRegisteredRoute['source'] = 'plugin',
  navigationTitle?: string,
  protectedRoute: boolean = false,
): AppClientRegisteredRoute {
  const packageName =
    source === 'application'
      ? '@nocobase/app-template-default'
      : '@nocobase/app-plugin-test';
  return {
    auth,
    ...(name === 'home' ? { navigation: { title: 'Home' } } : {}),
    componentLoader: async () => ({ default: Component }),
    id: `${packageName}:${name}`,
    name,
    packageName,
    path,
    source,
    ...(navigationTitle ? { navigation: { title: navigationTitle } } : {}),
    ...(protectedRoute
      ? { authz: { resource: { type: 'page', id: name }, action: 'access' } }
      : { authz: 'skip' as const }),
  };
}

function HomePage(): ReactElement {
  return <h2>App client is ready</h2>;
}

function GuestPage(): ReactElement {
  return <div>Guest login page</div>;
}
