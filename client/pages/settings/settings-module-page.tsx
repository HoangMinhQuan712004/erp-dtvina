import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { useTranslation } from '@nocobase/i18n/client';
import {
  type ComponentType,
  useEffect,
  useMemo,
  useRef,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate } from 'react-router';

import { PageContainer } from '#components/page-container';
import {
  CompactPrimaryAction,
  PageHeader,
  PrimaryAction,
  type PageHeaderPrimaryAction,
} from '#components/page-header';
import type { Tone } from '#components/tone';
import { ScrollTabs } from '#components/scroll-tabs';
import { Tabs, TabsContent } from '#components/ui/tabs';
import { cn } from 'cn';
import { declaredTone } from '#lib/module-tone';
import { pageTabsOf } from '#lib/page-tabs';
import { settingsHomeRoute } from '#lib/navigation-transform';

import { useRouteAccess, useRouteTrail } from '../../routing/route-context.js';
import { routeKey } from '../../routing/route-navigation.js';
import { settingsModuleTone } from './module-tones.js';

const TAB_NAVIGATION = 'settingsTabNavigation';

interface SettingsModuleTabsState {
  /** The module group: its pages are the tabs. */
  readonly module?: AppClientRegisteredRoute;
  /** The tabs the viewer may open, in route order. */
  readonly tabs: readonly AppClientRegisteredRoute[];
  /** The tab page the current URL is on. */
  readonly active?: AppClientRegisteredRoute;
}

/**
 * The module the current page belongs to, read from the route trail: a settings module registered as a group has its
 * menu pages as tabs. A direct child group of the settings group is a category rather than a module, so a page placed
 * straight in a category has no tabs.
 */
function useSettingsModuleTabs(): SettingsModuleTabsState {
  const trail = useRouteTrail();
  const { denied } = useRouteAccess();
  return useMemo(() => {
    const pageIndex = trail.findIndex((entry) => entry.route.componentLoader);
    const page = trail[pageIndex]?.route;
    const group = pageIndex > 0 ? trail[pageIndex - 1].route : undefined;
    const parent = pageIndex > 1 ? trail[pageIndex - 2].route : undefined;
    if (!page || !group || group.componentLoader || settingsHomeRoute(group))
      return { tabs: [], active: page };
    if (parent && settingsHomeRoute(parent)) return { tabs: [], active: page };
    const tabs = (group.children ?? []).filter(
      (child) =>
        child.componentLoader &&
        child.navigation &&
        !denied.has(routeKey(child)),
    );
    return { module: group, tabs, active: page };
  }, [trail, denied]);
}

/** Modules whose page head is a plain title (cai-dat-5-man-v2: Công ty, Tổ chức, Người dùng, Vai trò, Thông báo). */
const PLAIN_HEAD: ReadonlySet<string> = new Set([
  'accountingCompany',
  'settingsFeatures',
  'settingsOrganization',
  'settingsUsers',
  'settingsPermissions',
  'notificationManagement',
]);

/**
 * The frame of a settings module page. When the module has several views it is a route group whose pages are its tabs:
 * each tab is its own URL, so refresh, bookmarks and Back keep the view, and a tab the viewer may not open is not
 * shown. A module with one view the viewer may open shows no tab bar.
 *
 * Application change (docs/design/cai-dat-gon.md): a page may stand on its own inside a module (`ownPage`: its own name
 * and icon, no tab bar), a module may show some of its pages only as tabs (`moduleTabs`), and a page that is a tab of a
 * common strip (`#lib/page-tabs`) draws none of its own.
 *
 * Application change (docs/design/visual-language.md, visual redo A2): the header shows the module's icon on a 40px
 * tile in the module's identity tone. The tone comes from `SETTINGS_MODULE_TONES` by the module's route name and the
 * icon from the module's own navigation entry, so every module page gets its tile without passing anything; a module
 * that is not listed there keeps the plain header.
 */
export function SettingsModulePage({
  title,
  description,
  actions,
  primaryAction,
  icon,
  tone,
  layout = 'full',
  headerEnd,
  ownPage = false,
  moduleTabs,
  toolbar,
  bare = false,
  wide = false,
  children,
}: {
  /** Defaults to the module group's navigation title. */
  readonly title?: string;
  readonly description?: ReactNode;
  readonly actions?: ReactNode;
  /** The page's one primary action, which a phone shows as a 44px icon button (see `PageHeader`). */
  readonly primaryAction?: PageHeaderPrimaryAction;
  /** Overrides the module's navigation icon on the header tile. */
  readonly icon?: ComponentType<{ readonly className?: string }>;
  /** Overrides the module's tone from `SETTINGS_MODULE_TONES`. */
  readonly tone?: Tone;
  /**
   * `form` is the frame of a settings page made of a form (docs/design/accounting-ui.md, "Khung trang"): the header, the
   * tab row and the content share one centred column at most 70rem wide, which is also the container the settings rows
   * measure (`@container/settings`). `full`, the default, changes nothing.
   */
  readonly layout?: 'full' | 'form';
  /** Beside the header's actions, before them: the settings search. Form layout only. */
  readonly headerEnd?: ReactNode;
  /** The page is not a view of its module: it is named and marked by its own route, and has no tab bar. */
  readonly ownPage?: boolean;
  /** The route names of the module's pages that are its tabs, in order; every one by default. */
  readonly moduleTabs?: readonly string[];
  /**
   * Application change (docs/design/lam-lai-5-module.md, "Phần chung"): the content's toolbar (search, filters), shown only
   * when the page has no head block. `actions` and `primaryAction` sit at its right end, so the page's one primary
   * action is on the same row as the controls it goes with. Ignored while the head block shows.
   */
  readonly toolbar?: ReactNode;
  /** Draws no head block although the page is not in a headless strip (a module of one view such as Đánh số chứng từ). */
  readonly bare?: boolean;
  /**
   * Form layout without the 70rem cap: the column takes the whole content area (cai-dat-5-man-v2/01-cong-ty-*.png: form
   * card on the left, the preview on the right, to the page's edges at 1440 and 1858). Only the Công ty page uses it.
   */
  readonly wide?: boolean;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { module, tabs: pages, active } = useSettingsModuleTabs();
  const tabs = useMemo(
    () =>
      ownPage
        ? []
        : moduleTabs
          ? moduleTabs.flatMap(
              (name) => pages.find((page) => page.name === name) ?? [],
            )
          : pages,
    [ownPage, moduleTabs, pages],
  );
  const strip = active ? pageTabsOf([active.name])?.strip : undefined;
  const inCommonStrip = Boolean(strip);
  const headless = bare || Boolean(strip?.headless);
  const { loading } = useRouteAccess();
  // The strip's box: the selected tab is found inside it (ScrollTabs owns the buttons).
  const stripRef = useRef<HTMLDivElement>(null);
  const focusedRef = useRef(false);
  const moduleTitle = module?.navigation
    ? t(module.navigation.title, {
        ns: module.packageName,
        defaultValue: module.navigation.title,
      })
    : undefined;
  const ownTitle = active?.navigation
    ? t(active.navigation.title, {
        ns: active.packageName,
        defaultValue: active.navigation.title,
      })
    : undefined;
  // A page in a common strip is headed by the strip's name, whichever of its tabs it is.
  const heading =
    title ?? (strip ? t(strip.title) : ownPage ? ownTitle : moduleTitle);
  // The tone the module's route declares (`withTone`, `#lib/module-tone`) wins; `SETTINGS_MODULE_TONES` covers a route
  // that declares none.
  const moduleTone =
    tone ??
    (module ? declaredTone(module) : undefined) ??
    (active ? declaredTone(active) : undefined) ??
    settingsModuleTone(module?.name, active?.name);
  const moduleIcon =
    icon ??
    (ownPage ? active?.navigation?.icon : module?.navigation?.icon) ??
    active?.navigation?.icon;
  // The five modules of cai-dat-5-man-v2 are drawn with a plain title and no tile (every drawing of them); the other
  // modules keep the tile of visual-language.md.
  const plainHead =
    PLAIN_HEAD.has(module?.name ?? '') || PLAIN_HEAD.has(active?.name ?? '');
  // Until the shell's permission check answers, a tab the viewer may not open could still be listed.
  const showTabs =
    !loading && !inCommonStrip && tabs.length > 1 && active !== undefined;
  // Each tab is a route, so switching remounts the page; keep keyboard focus on the selected tab.
  useEffect(() => {
    if (
      !focusedRef.current &&
      location.state &&
      typeof location.state === 'object' &&
      Reflect.get(location.state, TAB_NAVIGATION) === true &&
      stripRef.current
    ) {
      const frame = requestAnimationFrame(() => {
        const selected = stripRef.current?.querySelector<HTMLElement>(
          '[role="tab"][aria-selected="true"]',
        );
        if (selected) {
          if (
            !selected
              .closest('[role="tablist"]')
              ?.contains(selected.ownerDocument.activeElement)
          )
            selected.focus();
          focusedRef.current = true;
        }
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [location.state, tabs]);
  const form = layout === 'form';
  const header = (
    <PageHeader
      title={heading}
      description={description}
      actions={
        form && headerEnd ? (
          <>
            {headerEnd}
            {actions}
          </>
        ) : (
          actions
        )
      }
      primaryAction={primaryAction}
      icon={moduleTone && !plainHead ? moduleIcon : undefined}
      tone={moduleTone}
    />
  );
  const toolbarRow =
    headless && (toolbar || actions || primaryAction) ? (
      <div
        data-slot='settings-toolbar'
        className='flex min-w-0 flex-wrap items-center gap-2'
      >
        {toolbar ? (
          <div className='flex min-w-0 flex-1 flex-wrap items-center gap-2'>
            {toolbar}
          </div>
        ) : (
          <div className='flex-1' />
        )}
        {actions}
        {primaryAction ? (
          <>
            <PrimaryAction action={primaryAction} />
            <CompactPrimaryAction
              action={primaryAction}
              className='sm:hidden'
            />
          </>
        ) : null}
      </div>
    ) : null;
  // Keep the content under the same frame while permissions reload or the tab count changes.
  const value = active ? routeKey(active) : 'settings-content';
  return (
    <PageContainer>
      <div
        data-slot={form ? 'settings-form-frame' : undefined}
        className={cn(
          form &&
            cn(
              '@container/settings mx-auto w-full space-y-4 sm:space-y-6',
              wide ? 'max-w-none' : 'max-w-[70rem]',
            ),
        )}
      >
        {headless ? null : header}
        <Tabs
          // With no strip of its own (a page under the common strip, or a module of one view) the content would touch the
          // header's description.
          className={cn('gap-6', !showTabs && !form && !headless && 'mt-4')}
          value={value}
          onValueChange={(next) => {
            const tab = tabs.find((candidate) => routeKey(candidate) === next);
            if (tab && tab !== active)
              void navigate(tab.path, { state: { [TAB_NAVIGATION]: true } });
          }}
        >
          {/* Many tabs scroll sideways on a narrow screen instead of widening the page; the › shows that more follow
              (a plain overflow strip cut "Khoá sổ" to "Kh" at 390 with no sign, 2026-12-01 audit). */}
          {showTabs ? (
            <div ref={stripRef} className='min-w-0'>
              <ScrollTabs
                value={value}
                label={heading ?? ''}
                tabs={tabs.map((tab) => ({
                  value: routeKey(tab),
                  label: tab.navigation
                    ? t(tab.navigation.title, {
                        ns: tab.packageName,
                        defaultValue: tab.navigation.title,
                      })
                    : null,
                }))}
              />
            </div>
          ) : null}
          <TabsContent value={value} className='space-y-6'>
            {toolbarRow}
            {children}
          </TabsContent>
        </Tabs>
      </div>
    </PageContainer>
  );
}
