import { useSyncServerLocale } from '@nocobase/app-plugin-i18n/client';
import {
  useInboxRefresh,
  useInboxUnreadCount,
} from '@nocobase/app-plugin-notification-in-app/client/inbox';
import { House, Inbox, LayoutGrid } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { matchPath, Outlet, useLocation } from 'react-router';

import { Breadcrumbs } from '#components/breadcrumbs';
import {
  CommandPaletteButton,
  CommandPaletteProvider,
} from '#components/command-palette';
import { SETTINGS_HOME } from '#lib/navigation-transform';

import { RouteTreeProvider } from '../routing/route-context.js';
import { RouteLeaveBoundary } from '../routing/route-leave-boundary.js';

import { PageBreadcrumbProvider } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { LayoutHeader } from './components/layout-header.js';
import {
  AppSidebar,
  AppSidebarProvider,
  AppSidebarToggle,
} from './components/app-sidebar.js';
import { HeaderActions } from './components/header-actions.js';
import { ModuleRail } from './components/module-rail.js';
import { NavigationMenu } from './components/navigation-menu.js';
import {
  findRoute,
  moduleEntries,
  settingsSidebar,
  splitShellNavigation,
} from './module-navigation.js';
import {
  buildSettingsCatalog,
  matchRouteTree,
  routeKey,
  useRouteNavigation,
  selectedNavigationId,
  type RouteNavigationItem,
} from '../routing/route-navigation.js';

export interface AppLayoutProps {
  readonly routes: readonly AppClientRegisteredRoute[];
}

/**
 * Application change: the two-tier shell (docs/design/sidebar.md, .agents/rules/shell.md#two-tier-navigation). The
 * template's single sidebar and 64px header became a module rail, the open module's sidebar beside it, and a 48px
 * header: the sidebar button and the breadcrumb on the left, the account avatar on the right.
 */
export function AppLayout({ routes }: AppLayoutProps): ReactElement {
  // The browser decides what it renders; this tells the server the same language so its messages match.
  useSyncServerLocale();

  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { items: menuItems, denied, loading } = useRouteNavigation(routes);
  const access = useMemo(() => ({ denied, loading }), [denied, loading]);
  const navigationSelection = selectedNavigationId(routes, pathname, denied);
  const navigationLabel = t('navigation.label', {
    defaultValue: 'Application navigation',
  });

  // The inbox route declares no navigation (routes.ts): the shell gives it a rail icon with the unread count.
  const inboxRoute = findRoute(routes, 'inbox');
  const inboxActive = Boolean(
    inboxRoute && matchPath({ path: inboxRoute.path, end: false }, pathname),
  );
  const unreadQuery = useInboxUnreadCount();
  useInboxRefresh();
  const unread = typeof unreadQuery.data === 'number' ? unreadQuery.data : 0;
  const selectedKey =
    inboxActive && inboxRoute ? routeKey(inboxRoute) : navigationSelection;

  const { rail, foot, activeModule } = splitShellNavigation(
    menuItems,
    selectedKey,
  );
  const moduleTitle = activeModule?.route.navigation?.title ?? '';
  const { t: tModule } = useTranslation(activeModule?.route.packageName);
  const moduleHome = t('navigation.moduleHome', { defaultValue: 'Home' });

  // Application change, at the owner's request (2026-11-21): System settings opens a second tier of its own, built
  // from the same catalog as its card home (`settingsSidebar`, docs/design/sidebar.md#cài-đặt-hệ-thống).
  const settingsEntry = foot.find(
    (item) => routeKey(item.route) === selectedKey,
  );
  const settingsHome = settingsEntry
    ? findRoute(routes, SETTINGS_HOME)
    : undefined;
  const settingsOverview = t('navigation.settingsOverview', {
    defaultValue: 'Overview',
  });
  const settingsCatalog = useMemo(
    () => buildSettingsCatalog(routes, denied),
    [routes, denied],
  );
  const settingsTier = useMemo(
    () =>
      settingsHome
        ? settingsSidebar(
            settingsHome,
            settingsCatalog,
            (matchRouteTree(routes, pathname) ?? []).map(
              (match) => match.route,
            ),
            pathname,
            { title: settingsOverview, icon: LayoutGrid },
          )
        : undefined,
    [settingsHome, settingsCatalog, routes, pathname, settingsOverview],
  );
  const settingsTitle = settingsEntry?.route.navigation?.title ?? '';
  const secondary = Boolean(activeModule ?? settingsTier);

  // The phone's sheet lists everything with labels, the inbox right after the first entry.
  const mobileItems = inboxRoute
    ? [
        ...menuItems.slice(0, 1),
        {
          route: {
            ...inboxRoute,
            navigation: {
              title: t('navigation.inbox', { defaultValue: 'Inbox' }),
              icon: Inbox,
            },
          },
          children: [],
        },
        ...menuItems.slice(1),
      ]
    : menuItems;
  // Application change (tablet layout, .agents/rules/shell.md#tablet-layout): the phone has no second tier, so its
  // sheet lists System settings as a section of its modules (the overview first), one tap away rather than through
  // the card home.
  const settingsHomeRoute = findRoute(routes, SETTINGS_HOME);
  const footKeys = new Set(foot.map((item) => routeKey(item.route)));
  const phoneItems = mobileItems.map((item): RouteNavigationItem =>
    settingsHomeRoute && footKeys.has(routeKey(item.route))
      ? {
          route: item.route,
          section: true,
          children: [
            {
              route: {
                ...settingsHomeRoute,
                navigation: { title: settingsOverview, icon: LayoutGrid },
              },
              children: [],
            },
            ...settingsCatalog.flatMap((category) =>
              category.modules.map((module) => ({
                route: {
                  ...module.target,
                  navigation: module.route.navigation,
                },
                children: [],
              })),
            ),
          ],
        }
      : item,
  );

  return (
    // The shell owns the business route tree used by its pages and navigation.
    <RouteTreeProvider routes={routes} access={access}>
      {/* Application change (phase 6l, docs/design/sidebar.md "Tìm kiếm chung"): global search. The palette reads the
          route tree and page access above, so it lists the pages the menu does; the rail and the phone header open it,
          as does Ctrl+K anywhere below. See .agents/rules/shell.md#global-search. */}
      <CommandPaletteProvider>
        <PageBreadcrumbProvider>
          <AppSidebarProvider secondary={secondary}>
            {/* Application change: the template's sidebar footer (`AppSidebarFooter`: "AI + NocoBase", the slogan and the
              version) is removed at the owner's request. See .agents/rules/shell.md#sidebar-footer. */}
            <AppSidebar
              label={navigationLabel}
              rail={
                <ModuleRail
                  settings={foot}
                  inbox={
                    inboxRoute
                      ? { path: inboxRoute.path, active: inboxActive, unread }
                      : undefined
                  }
                  rail={rail}
                  selectedKey={selectedKey}
                />
              }
              module={
                activeModule
                  ? {
                      title: tModule(moduleTitle, {
                        defaultValue: moduleTitle,
                      }),
                      menu: (
                        <NavigationMenu
                          items={moduleEntries(activeModule, moduleHome, House)}
                          label={navigationLabel}
                          sections={false}
                          selectedKey={selectedKey}
                        />
                      ),
                    }
                  : settingsTier
                    ? {
                        title: t(settingsTitle, {
                          defaultValue: settingsTitle,
                        }),
                        menu: (
                          <NavigationMenu
                            items={settingsTier.items}
                            label={navigationLabel}
                            selectedKey={settingsTier.selectedKey}
                          />
                        ),
                      }
                    : undefined
              }
              mobile={
                <NavigationMenu
                  badges={inboxRoute ? { [inboxRoute.name]: unread } : {}}
                  items={phoneItems}
                  label={navigationLabel}
                  selectedKey={settingsTier?.selectedKey ?? selectedKey}
                />
              }
            />
            <div className='flex min-w-0 flex-1 flex-col'>
              <LayoutHeader className='sticky top-0 z-40 justify-between gap-3'>
                {/* Takes the header's free width, so the trail can measure whether every level fits (tablet layout). */}
                <div className='flex min-w-0 flex-1 items-center gap-2'>
                  <AppSidebarToggle secondary={secondary} />
                  {/* The current page's trail: the route tree's, or the one the page declares (`usePageBreadcrumb`). */}
                  <Breadcrumbs denied={denied} />
                </div>
                <div className='flex shrink-0 items-center gap-1'>
                  <CommandPaletteButton />
                  <HeaderActions />
                </div>
              </LayoutHeader>
              <main className='app-brand-surface relative isolate min-w-0 flex-1 overflow-hidden'>
                {/* Application change: the template's faint NocoBase watermark (`BrandWatermark`) is removed from the
                  page background at the owner's request. See .agents/rules/shell.md#brand-watermark. */}
                {/* main only positions; the page scrolls in here, so a child page layer laid over main is neither
            moved by the page's scrolling nor stretched by its height. */}
                <div className='h-full overflow-y-auto'>
                  <RouteLeaveBoundary hidden={loading}>
                    <Outlet />
                  </RouteLeaveBoundary>
                </div>
              </main>
            </div>
          </AppSidebarProvider>
        </PageBreadcrumbProvider>
      </CommandPaletteProvider>
    </RouteTreeProvider>
  );
}
