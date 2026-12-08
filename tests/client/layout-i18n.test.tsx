import foundation from '@nocobase/app-plugin-foundation/client/plugin';
import {
  ClientApplicationContext,
  NavigationGuardProvider,
  type ClientApplication,
  createAppClientConfig,
} from '@nocobase/app-client';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { I18nRuntime } from '@nocobase/i18n';
import { I18nProvider } from '@nocobase/i18n/client';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import locales from '../../client/locales/index.js';
import { AppLayout } from '../../client/layouts/app-layout.js';
import {
  createAppSidebarPreferenceStore,
  SidebarPreferenceProvider,
} from '../../client/layouts/use-sidebar-preference.js';
vi.mock('@nocobase/app-plugin-i18n/client', () => ({
  useSyncServerLocale: () => {},
}));

// The rail's inbox count needs React Query and a realtime client; this suite is about translations only.
vi.mock('@nocobase/app-plugin-notification-in-app/client/inbox', () => ({
  useInboxUnreadCount: () => ({ data: 0 }),
  useInboxRefresh: () => {},
}));

// The queue notices need the toaster and a realtime topic of a mounted application; submission-queue tests cover them.
vi.mock('#components/submission-queue/notices', () => ({
  SubmissionQueueNotices: () => null,
}));

// Template 2.0.0-beta.11: the header's actions read the signed-in session, which this harness does not mount.
vi.mock('@nocobase/app-plugin-authentication/client', () => ({
  useAuthentication: () => ({
    session: {
      user: { id: 'u1', name: 'Ada Lovelace', email: 'ada@example.com' },
    },
  }),
}));
vi.mock('../../client/theme/index.js', () => ({ ThemeSettings: () => null }));
// The palette reads the signed-in session, which this shell harness does not mount; command-palette.test.tsx covers it.
vi.mock('#components/command-palette', () => ({
  CommandPaletteProvider: ({ children }: { children: ReactNode }) => children,
  CommandPaletteButton: () => null,
  useCommandPalette: () => null,
  useRegisterListSearch: () => undefined,
}));
vi.mock('../../client/layouts/components/user-menu.js', () => ({
  UserMenu: () => null,
}));
vi.mock('../../client/routing/route-navigation.js', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../../client/routing/route-navigation.js')
  >()),
  useRouteNavigation: (routes: readonly AppClientRegisteredRoute[]) => ({
    items: routes.map((route) => ({ route, children: [] })),
    loading: false,
    denied: new Set<string>(),
  }),
}));

afterEach(() => vi.unstubAllGlobals());

/** The page the shell opens on: the header names it. */
const overview: AppClientRegisteredRoute = {
  id: 'overview',
  name: 'overview',
  path: '/',
  packageName: 'test',
  source: 'application',
  auth: 'optional',
  breadcrumb: { title: 'Overview' },
  componentLoader: async () => ({ default: () => null }),
};

async function setup(children: ReactNode) {
  const sidebarPreference = createAppSidebarPreferenceStore('/test-app');
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const runtime = new I18nRuntime({
    defaultLocale: 'en-US',
    locales: ['en-US', 'zh-CN'],
    applicationNamespace: 'test-app',
  });
  runtime.registerApplicationNamespace('test-app', locales);
  runtime.registerNamespace(
    '@nocobase/app-plugin-foundation',
    foundation().locales!,
  );
  await runtime.init('en-US');
  const app = {
    config: createAppClientConfig({ rawConfig: {} }),
    runtime: {},
  } as unknown as ClientApplication;
  render(
    <I18nProvider runtime={runtime}>
      <ClientApplicationContext.Provider value={app}>
        <SidebarPreferenceProvider value={sidebarPreference}>
          <MemoryRouter initialEntries={['/']}>
            <NavigationGuardProvider>{children}</NavigationGuardProvider>
          </MemoryRouter>
        </SidebarPreferenceProvider>
      </ClientApplicationContext.Provider>
    </I18nProvider>,
  );
  return runtime;
}

describe('shell translations', () => {
  it('updates the header and the rail labels without remounting', async () => {
    const runtime = await setup(<AppLayout routes={[overview]} />);
    // The header's trail, where a tagline used to be.
    expect(
      screen.getByRole('navigation', { name: 'Breadcrumb' }),
    ).toHaveTextContent('Overview');
    expect(screen.getByRole('navigation', { name: 'Modules' })).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'Go to the home page' }),
    ).toHaveAttribute('href', '/');
    // Application change: the sidebar footer (slogan, NocoBase link) is removed.
    expect(
      screen.queryByText('Build reliable business systems'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'NocoBase' }),
    ).not.toBeInTheDocument();
    await act(() => runtime.changeLanguage('zh-CN'));
    expect(screen.getByRole('navigation', { name: '面包屑' })).toBeVisible();
    expect(screen.getByRole('navigation', { name: '模块' })).toBeVisible();
    expect(screen.getByRole('link', { name: '前往首页' })).toBeVisible();
    await act(() => runtime.changeLanguage('en-US'));
    expect(
      screen.getByRole('navigation', { name: 'Breadcrumb' }),
    ).toBeVisible();
  });
});

it('translates the settings navigation without a separate resources footer', async () => {
  const settings: AppClientRegisteredRoute = {
    ...overview,
    id: 'settings',
    name: 'settings',
    path: '/settings',
    packageName: 'test',
    source: 'application',
    auth: 'required',
    authz: 'skip',
    navigation: { title: 'settings.title' },
  };
  const runtime = await setup(<AppLayout routes={[overview, settings]} />);
  // Application change: top-level entries are module rail icons (docs/design/sidebar.md).
  const navigation = screen.getByRole('navigation', { name: 'Modules' });
  const link = within(navigation).getByRole('link', {
    name: 'System settings',
  });
  expect(link).toHaveAttribute('href', '/settings');
  expect(link.closest('[data-slot="app-rail"]')).not.toBeNull();
  expect(
    screen.queryByRole('navigation', { name: 'Resources' }),
  ).not.toBeInTheDocument();
  fireEvent.click(link);
  await waitFor(() =>
    expect(
      within(navigation).getByRole('link', { name: 'System settings' }),
    ).toHaveAttribute('aria-current', 'page'),
  );
  await act(() => runtime.changeLanguage('zh-CN'));
  expect(
    within(screen.getByRole('navigation', { name: '模块' })).getByRole('link', {
      name: '系统设置',
    }),
  ).toHaveAttribute('href', '/settings');
});

it('closes the mobile sidebar after opening System settings', async () => {
  vi.stubGlobal('innerWidth', 375);
  const settings: AppClientRegisteredRoute = {
    ...overview,
    id: 'settings',
    name: 'settings',
    path: '/settings',
    packageName: 'test',
    source: 'application',
    auth: 'required',
    authz: 'skip',
    navigation: { title: 'settings.title' },
  };
  await setup(<AppLayout routes={[overview, settings]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
  const navigation = await screen.findByRole('navigation', {
    name: 'Application navigation',
  });
  fireEvent.click(
    within(navigation).getByRole('link', { name: 'System settings' }),
  );
  await waitFor(() =>
    expect(
      screen.queryByRole('navigation', { name: 'Application navigation' }),
    ).not.toBeInTheDocument(),
  );
});
