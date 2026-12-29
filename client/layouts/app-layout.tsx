import { AppAsideOutlet, AppLayoutProviders } from '@nocobase/app-client';
import { useSyncServerLocale } from '@nocobase/app-plugin-i18n/client';
import { useWorkBadge } from '#hooks/use-work-badge';
import {
  useInboxRefresh,
  useInboxUnreadCount,
} from '@nocobase/app-plugin-notification-in-app/client/inbox';
import { LayoutDashboard, Menu } from 'lucide-react';
import { useCallback, useMemo, type ReactElement } from 'react';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { matchPath, Outlet, useLocation } from 'react-router';

import { Breadcrumbs } from '#components/breadcrumbs';
import { PageStripExtras } from '#components/page-strip-extras';
import { PageTabs } from '#components/page-tabs';
import { RecordModifiedDialog } from '#components/record-modified-dialog';
import { PendingDecisionsRecovery } from '#extensions/nocobase-inbox/deferred-decisions';
import { SubmissionQueueNotices } from '#components/submission-queue/notices';
import {
  CommandPaletteButton,
  CommandPaletteProvider,
} from '#components/command-palette';
import { SETTINGS_HOME } from '#lib/navigation-transform';
import {
  ALL_REPORTS_ROUTE,
  inSettingsRegion,
  moduleByKey,
  offersPage,
  pageOfTrail,
} from '#lib/module-map';
import { settingsRegionPages } from '#lib/settings-arrangement';
import {
  ActiveSubsystemContext,
  selectedRow,
  useActiveSubsystem,
} from '#lib/subsystem';
import { SubsystemToneContext } from '#lib/subsystem-tone';
import { EMPTY_ARRAY } from '#lib/constants';
import { ReturnFocus } from '#lib/return-focus';
import { isPersonalSettingsPath } from '../routing/settings-shell.js';
import { routeTone } from '#lib/module-tone';

import { TransferDoneBar } from '#components/owner-transfer/done-bar';
import { RouteTreeProvider } from '../routing/route-context.js';
import { RouteLeaveBoundary } from '../routing/route-leave-boundary.js';

import { PageBreadcrumbProvider } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { LayoutHeader } from './components/layout-header.js';
import {
  ShellSidebar,
  ShellSidebarToggle,
  SINGLE_COLUMN,
} from '../project/dtvina/shell/index.js';
import { AppSidebarProvider } from './components/app-sidebar.js';
import { HeaderActions } from './components/header-actions.js';
import { ModuleRail } from './components/module-rail.js';
import { NavigationMenu } from './components/navigation-menu.js';
import { PersonalSettingsMenu } from './components/personal-settings-menu.js';
import { PersonalSettingsIdentity } from './components/personal-settings-identity.js';
import {
  PhoneNavigation,
  type PhoneNavigationCurrent,
} from './components/phone-navigation.js';
import {
  findRoute,
  moduleEntries,
  phoneNavigation,
  settingsSidebar,
  splitShellNavigation,
} from './module-navigation.js';
import {
  buildPersonalSettingsNavigation,
  buildSettingsCatalog,
  matchRouteTree,
  routeKey,
  useRouteNavigation,
  selectedNavigationId,
} from '../routing/route-navigation.js';

export interface AppLayoutProps {
  readonly routes: readonly AppClientRegisteredRoute[];
}

/**
 * Application change: the two-tier shell (docs/design/sidebar.md, .agents/rules/shell.md#two-tier-navigation). The
 * template's single sidebar and 64px header became a module rail, the open module's sidebar beside it, and a 48px
 * header: the sidebar button and the breadcrumb on the left, the account avatar on the right.
 */
/** The route names of pages that fill the width and hide the second column (see `workspace` below). */
const WORKSPACE_PAGES: ReadonlySet<string> = new Set(['processDefinition']);

export function AppLayout({ routes }: AppLayoutProps): ReactElement {
  // The browser decides what it renders; this tells the server the same language so its messages match.
  useSyncServerLocale();

  const { t } = useTranslation();
  const location = useLocation();
  const { pathname, search } = location;
  const { items: menuItems, denied, loading } = useRouteNavigation(routes);
  const access = useMemo(() => ({ denied, loading }), [denied, loading]);
  const navigationSelection = selectedNavigationId(routes, pathname, denied);
  const navigationLabel = t('navigation.label', {
    defaultValue: 'Application navigation',
  });

  // The inbox route declares no navigation (routes.ts): the shell gives it a rail icon with the unread count.
  const inboxRoute = findRoute(routes, 'inbox');
  const workRoute = findRoute(routes, 'work');
  const inboxActive = Boolean(
    inboxRoute && matchPath({ path: inboxRoute.path, end: false }, pathname),
  );
  const workActive = Boolean(
    workRoute && matchPath({ path: workRoute.path, end: false }, pathname),
  );
  const workCount = useWorkBadge()?.total ?? 0;
  const unreadQuery = useInboxUnreadCount();
  useInboxRefresh();
  const unread = typeof unreadQuery.data === 'number' ? unreadQuery.data : 0;
  // Application change (quy-hoach-erp.md, L4): the subsystem on screen is where the page was opened from, and the
  // rail, the column and the breadcrumb all show that one. A settings page that belongs to a subsystem shows in it; the
  // few listed beside a settings module (`SETTINGS_REGION`) show in System settings.
  const matched = (matchRouteTree(routes, pathname) ?? []).map(
    (match) => match.route,
  );
  const names = matched.map((route) => route.name);
  const page = pageOfTrail(names);
  const opened = useActiveSubsystem(names, location);
  const inSettings = inSettingsRegion(names);
  const column =
    page === undefined || inSettings
      ? undefined
      : (menuItems.find((item) => opened && item.subsystem === opened) ??
        menuItems.find(
          (item) => item.subsystem && offersPage(item.subsystem, page),
        ));
  const subsystem = column?.subsystem;
  // Before the permissions arrive there is no column yet; the address already says which subsystem.
  const activeSubsystem = subsystem ?? (inSettings ? undefined : opened);
  const row =
    column && page !== undefined
      ? (selectedRow(column, page, search) ??
        // A report with no row of its own sits under "All reports".
        selectedRow(column, ALL_REPORTS_ROUTE, search) ??
        column)
      : undefined;
  const settingsItem = menuItems.find(
    (item) => item.route.name === SETTINGS_HOME,
  );
  const selectedKey =
    inboxActive && inboxRoute
      ? routeKey(inboxRoute)
      : inSettings && settingsItem
        ? routeKey(settingsItem.route)
        : row
          ? routeKey(row.route)
          : navigationSelection;

  // Application change (docs/design/drawer.md, "Hết khựng"): this layout re-renders on every location change, a drawer
  // opening included. The navigation below is memoised on what it shows (the selection, the menu, the language), so
  // a child route coming and going does not re-render the rail, the module menu or the phone navigation.
  const { rail, foot, activeModule } = useMemo(
    () => splitShellNavigation(menuItems, selectedKey),
    [menuItems, selectedKey],
  );
  const moduleTitle = activeModule?.route.navigation?.title ?? '';
  const { t: tModule } = useTranslation(activeModule?.route.packageName);
  const moduleHome = t('moduleMap.overview');

  // Application change, at the owner's request (2026-11-21): System settings opens a second tier of its own, built
  // from the same catalog as its page (`settingsSidebar`, docs/design/sidebar.md#cài-đặt-hệ-thống).
  const settingsEntry = foot.find(
    (item) => routeKey(item.route) === selectedKey,
  );
  const settingsHomeRoute = findRoute(routes, SETTINGS_HOME);
  const settingsCatalog = useMemo(
    () => buildSettingsCatalog(routes, denied),
    [routes, denied],
  );
  // System settings' second tier, built whenever the viewer may open it: the desktop shows it on a settings page, the
  // phone's navigation lets the person drill into it from anywhere.
  const settingsOpenable = foot.length > 0;
  // The business pages the viewer may open, for those listed in the settings column.
  const pageOf = useMemo(
    () =>
      settingsRegionPages(
        routes,
        (route) => !loading && !denied.has(routeKey(route)),
      ),
    [routes, denied, loading],
  );
  const settingsSelection = useMemo(
    () =>
      settingsHomeRoute && settingsOpenable
        ? settingsSidebar(
            settingsHomeRoute,
            settingsCatalog,
            (matchRouteTree(routes, pathname) ?? []).map(
              (match) => match.route,
            ),
            pathname,
            pageOf,
          )
        : undefined,
    [
      settingsHomeRoute,
      settingsOpenable,
      settingsCatalog,
      routes,
      pathname,
      pageOf,
    ],
  );
  // The entries do not depend on the location, only the selection does: keep them while the selection stays.
  const settingsMenu = useMemo(
    () =>
      settingsHomeRoute && settingsOpenable
        ? settingsSidebar(settingsHomeRoute, settingsCatalog, [], '', pageOf)
        : undefined,
    [settingsHomeRoute, settingsOpenable, settingsCatalog, pageOf],
  );
  const settingsSelectedKey = settingsSelection?.selectedKey;
  const settingsNavigation = useMemo(
    () =>
      settingsMenu && settingsMenu.items.length > 0
        ? {
            items: settingsMenu.items,
            groups: settingsMenu.groups,
            selectedKey: settingsSelectedKey,
          }
        : undefined,
    [settingsMenu, settingsSelectedKey],
  );
  // Someone whose only settings are a subsystem's finds them there: System settings would be an empty page.
  const settingsFoot = settingsNavigation ? foot : EMPTY_ARRAY;
  const settingsTier = settingsEntry ? settingsNavigation : undefined;
  // Application change (template 2.0.0-beta.11): the person's own settings (`/me`) take the second tier too, with the
  // person's identity above their menu; the rail keeps no module selected there.
  const inPersonalSettings =
    isPersonalSettingsPath(pathname) &&
    routes.some((route) => route.surface === 'personalSettings');
  const personalItems = useMemo(
    () =>
      inPersonalSettings && !loading
        ? buildPersonalSettingsNavigation(routes, denied)
        : [],
    [inPersonalSettings, loading, routes, denied],
  );
  const personalTier = useMemo(
    () =>
      personalItems.length > 0
        ? {
            items: personalItems,
            selectedKey: selectedNavigationId(
              routes,
              pathname,
              denied,
              personalItems,
            ),
          }
        : undefined,
    [personalItems, routes, pathname, denied],
  );
  const settingsTitle = settingsEntry?.route.navigation?.title ?? '';
  // Application change (.agents/rules/shell.md, "Workspace pages"): a working screen such as the flow editor takes the
  // whole width, so the second column (the module's or Settings' menu) is left out and only the rail stays. The built-in
  // mechanism (a settings page under its module's menu) cannot express "this page needs the width", so the shell checks
  // the page names in `WORKSPACE_PAGES`.
  const workspace = names.some((name) => WORKSPACE_PAGES.has(name));
  // Project edition: dtvina, one column that is always there (`ShellSidebar` below).
  const secondary =
    SINGLE_COLUMN ||
    (!workspace && Boolean(activeModule ?? settingsTier ?? personalTier));

  // Application change (phone navigation, .agents/rules/shell.md#phone-navigation): below 768px the sheet has the
  // desktop's two tiers, a list of modules that drills into one module's pages, instead of every page in one list.
  const phoneModel = useMemo(
    () =>
      phoneNavigation({
        rail,
        foot: settingsFoot,
        selectedKey,
        moduleHome: { title: moduleHome, icon: LayoutDashboard },
        settings: settingsNavigation,
      }),
    [rail, settingsFoot, selectedKey, moduleHome, settingsNavigation],
  );
  const placeEntry = activeModule ?? settingsEntry;
  const placeTitle = placeEntry?.route.navigation?.title ?? '';
  const { t: tPlace } = useTranslation(placeEntry?.route.packageName);
  const placeName = placeEntry
    ? tPlace(placeTitle, { defaultValue: placeTitle })
    : '';
  // The header's way into navigation shows the module on screen in its tone; outside every module (Home, the inbox,
  // search) a neutral menu icon, so a house with a chevron is not read as "go home".
  const phoneCurrent: PhoneNavigationCurrent = placeEntry
    ? {
        title: placeName,
        icon: placeEntry.route.navigation?.icon,
        tone: routeTone(placeEntry.route),
        unread: unread > 0,
      }
    : { title: '', icon: Menu, tone: 'slate', unread: unread > 0 };

  // Elements kept between renders, so the sidebar's re-render on a location change reuses them (see above).
  const inboxPath = inboxRoute?.path;
  const inboxName = inboxRoute?.name;
  const workPath = workRoute?.path;
  const railElement = useMemo(
    () => (
      <ModuleRail
        settings={settingsFoot}
        settingsMenu={settingsNavigation}
        inbox={
          inboxPath
            ? { path: inboxPath, active: inboxActive, unread }
            : undefined
        }
        work={
          workPath
            ? { path: workPath, active: workActive, total: workCount }
            : undefined
        }
        rail={rail}
        selectedKey={selectedKey}
      />
    ),
    [
      settingsFoot,
      settingsNavigation,
      inboxPath,
      inboxActive,
      unread,
      workPath,
      workActive,
      workCount,
      rail,
      selectedKey,
    ],
  );
  const moduleMenuTitle = activeModule
    ? tModule(moduleTitle, { defaultValue: moduleTitle })
    : settingsTier
      ? t(settingsTitle, { defaultValue: settingsTitle })
      : personalTier
        ? t('settings.personal.title')
        : '';
  const settingsHomePath = settingsHomeRoute?.path;
  const settingsHomeKey = settingsHomeRoute
    ? routeKey(settingsHomeRoute)
    : undefined;
  const moduleElement = useMemo(
    () =>
      activeModule
        ? {
            title: moduleMenuTitle,
            menu: (
              <NavigationMenu
                items={moduleEntries(activeModule, moduleHome, LayoutDashboard)}
                label={navigationLabel}
                title={moduleMenuTitle}
                selectedKey={selectedKey}
              />
            ),
          }
        : settingsTier
          ? {
              title: moduleMenuTitle,
              // The column's title is the way to System settings' page.
              href: settingsHomePath,
              current: settingsTier.selectedKey === settingsHomeKey,
              menu: (
                <NavigationMenu
                  items={settingsTier.items}
                  label={navigationLabel}
                  title={moduleMenuTitle}
                  selectedKey={settingsTier.selectedKey}
                />
              ),
            }
          : personalTier
            ? {
                title: moduleMenuTitle,
                menu: (
                  <>
                    <PersonalSettingsIdentity />
                    <PersonalSettingsMenu
                      items={personalTier.items}
                      label={t('settings.personal.navigation')}
                      selectedKey={personalTier.selectedKey}
                    />
                  </>
                ),
              }
            : undefined,
    [
      activeModule,
      personalTier,
      moduleMenuTitle,
      moduleHome,
      navigationLabel,
      selectedKey,
      settingsTier,
      settingsHomePath,
      settingsHomeKey,
      t,
    ],
  );
  const phoneElement = useMemo(
    () => (
      <PhoneNavigation
        model={phoneModel}
        inbox={
          inboxPath && inboxName
            ? { path: inboxPath, name: inboxName, active: inboxActive, unread }
            : undefined
        }
        work={
          workPath
            ? { path: workPath, active: workActive, total: workCount }
            : undefined
        }
        label={navigationLabel}
      />
    ),
    [
      phoneModel,
      inboxPath,
      inboxName,
      inboxActive,
      unread,
      workPath,
      workActive,
      workCount,
      navigationLabel,
    ],
  );

  // The tablet's drawer opened from the rail shows the tapped cell's column.
  const moduleFor = useCallback(
    (key: string) => {
      const module = phoneModel.modules.find((entry) => entry.key === key);
      if (!module) return undefined;
      const { navigation, packageName } = module.item.route;
      const title = navigation?.title ?? '';
      const name = t(title, { ns: packageName, defaultValue: title });
      return {
        title: name,
        ...(module.settings
          ? {
              href: module.item.route.path,
              current: module.selectedKey === settingsHomeKey,
            }
          : {}),
        menu: (
          <NavigationMenu
            items={module.entries}
            label={name}
            selectedKey={module.selectedKey}
          />
        ),
      };
    },
    [phoneModel, settingsHomeKey, t],
  );

  // The page's title tile takes its subsystem's tone (`HeadTile`), from the address until the menu is there.
  // A page of System settings takes its group's, as the settings page lists it.
  const subsystemTone = activeSubsystem
    ? moduleByKey(activeSubsystem).tone
    : settingsSelection?.tone;

  return (
    // The shell owns the business route tree used by its pages and navigation.
    // The plugins' layout providers (such as the Agent panel's) wrap all of it (template 2.0.0-beta.11).
    <AppLayoutProviders>
      <RouteTreeProvider routes={routes} access={access}>
        <ActiveSubsystemContext value={activeSubsystem}>
          <SubsystemToneContext value={subsystemTone}>
            {/* Frappe's `notify` of a background submit or cancel: a request that ended within a minute shows here at once. */}
            <SubmissionQueueNotices />
            {/* "Đã chuyển … Hoàn tác" outlives the box, the drawer and the page that started the transfer. */}
            <TransferDoneBar />
            {/* Application change (phase 6l, docs/design/sidebar.md "Tìm kiếm chung"): global search. The palette reads the
          route tree and page access above, so it lists the pages the menu does; the rail and the phone header open it,
          as does Ctrl+K anywhere below. See .agents/rules/shell.md#global-search. */}
            <CommandPaletteProvider>
              <PageBreadcrumbProvider>
                <AppSidebarProvider secondary={secondary}>
                  {/* Application change: the template's sidebar footer (`AppSidebarFooter`: "AI + NocoBase", the slogan and the
              version) is removed at the owner's request. See .agents/rules/shell.md#sidebar-footer. */}
                  <ShellSidebar
                    wide={workspace}
                    label={navigationLabel}
                    rail={railElement}
                    module={workspace ? undefined : moduleElement}
                    moduleFor={moduleFor}
                    phone={phoneElement}
                  />
                  <div className='flex min-w-0 flex-1 flex-col'>
                    {/* Below 768px the gaps are tighter (2026-11-22, phone header): every control there is a 44px target with
                  its own padding, and the page title needs the width. See .agents/rules/shell.md#phone-navigation. */}
                    <LayoutHeader className='sticky top-0 z-40 justify-between gap-1 md:gap-3'>
                      {/* Takes the header's free width, so the trail can measure whether every level fits (tablet layout). */}
                      <div className='flex min-w-0 flex-1 items-center md:gap-2'>
                        <ShellSidebarToggle
                          wide={workspace}
                          secondary={secondary}
                          phone={phoneCurrent}
                        />
                        {/* The current page's trail: the route tree's, or the one the page declares (`usePageBreadcrumb`).
                      On a phone the module's name sits over the page title (phone navigation). */}
                        <Breadcrumbs denied={denied} caption={placeName} />
                      </div>
                      <div className='flex shrink-0 items-center md:gap-1'>
                        <CommandPaletteButton />
                        <HeaderActions />
                      </div>
                    </LayoutHeader>
                    {/* Application change (.agents/rules/inbox.md, "Focus and Esc after a record"): closing a record opened from
                elsewhere puts focus back on the row that opened it, or on this region when that row is gone. */}
                    <ReturnFocus />
                    {/* Application change (agents plugin): the content row holds the page and the plugins' aside (the Agent chat
                  panel) side by side; `AppAsideOutlet` renders nothing when no plugin has an aside open. See .agents/rules/agents.md. */}
                    <div className='flex min-h-0 min-w-0 flex-1'>
                      <main
                        tabIndex={-1}
                        className='app-brand-surface relative isolate min-w-0 flex-1 overflow-hidden outline-none'
                      >
                        {/* Application change: the template's faint NocoBase watermark (`BrandWatermark`) is removed from the
                  page background at the owner's request. See .agents/rules/shell.md#brand-watermark. */}
                        {/* main only positions; the page scrolls in here, so a child page layer laid over main is neither
            moved by the page's scrolling nor stretched by its height. */}
                        {/* The common tab strip (docs/design/cai-dat-gon.md) stands over the scrolling page, so a page of full
            height such as the inbox keeps to the screen under it. Both places stay in the tree with or without a
            strip, so the page is never remounted. */}
                        <div className='flex h-full flex-col'>
                          <PageTabs />
                          <RecordModifiedDialog />
                          <PendingDecisionsRecovery />
                          <div className='min-h-0 flex-1 overflow-y-auto'>
                            {/* Application change (docs/design/lam-lai-ai.md): the AI strip's "Bắt đầu" band. */}
                            <PageStripExtras />
                            <RouteLeaveBoundary hidden={loading}>
                              <Outlet />
                            </RouteLeaveBoundary>
                          </div>
                        </div>
                      </main>
                      <AppAsideOutlet />
                    </div>
                  </div>
                </AppSidebarProvider>
              </PageBreadcrumbProvider>
            </CommandPaletteProvider>
          </SubsystemToneContext>
        </ActiveSubsystemContext>
      </RouteTreeProvider>
    </AppLayoutProviders>
  );
}
