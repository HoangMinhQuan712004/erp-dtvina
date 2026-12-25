import { CutText } from '#components/cut-text';
import { usePageBreadcrumbLevels } from '@nocobase/app-client';
import type { PageBreadcrumbLevel } from '@nocobase/app-client';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { useTranslation } from '@nocobase/i18n/client';
import { ArrowLeftIcon, MoreHorizontalIcon } from 'lucide-react';
import {
  Fragment,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { Link } from 'react-router';

import { useGoOrigin, useReturnOrigin } from '#lib/return-origin';

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '#components/ui/breadcrumb';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import {
  ALL_REPORTS_ROUTE,
  inSettingsRegion,
  moduleByKey,
  moduleOfTrail,
} from '#lib/module-map';
import { PAGE_TABS } from '#lib/page-tabs';
import { settingsRowOfNames } from '#lib/settings-arrangement';
import { ActiveSubsystemContext } from '#lib/subsystem';
import { settingsAreaHomeRoute } from '#lib/navigation-transform';
import { cn } from 'cn';

import {
  useRouteTree,
  useRouteAccess,
  useRouteTrail,
  useRouteSearches,
  type RouteTrailEntry,
} from '../routing/route-context.js';
import { navigationDestination } from '../routing/navigation-destination.js';
import { routeKey } from '../routing/route-navigation.js';


/** The address a level leads to, without a trailing slash. */
const pathOf = (to: unknown): string =>
  (typeof to === 'string'
    ? to
    : ((to as { pathname?: string } | undefined)?.pathname ?? '')
  ).replace(/\/+$/u, '');
/** The subsystem homes that are an overview: their trail says so (mocks `tq-cuoi-*`). */
const OVERVIEW_ROUTES: ReadonlySet<string> = new Set([
  'purchasing',
  'sales',
  'stock',
  'manufacturing',
  'fixedAssetsHome',
]);

export interface BreadcrumbsProps {
  readonly className?: string;
  /** Route keys the viewer may not open (`useRouteNavigation`): the trail names none of them. */
  readonly denied?: ReadonlySet<string>;
  /**
   * Application change (phone navigation, .agents/rules/shell.md#phone-navigation): below 768px, a small line over
   * the current title naming the module the page belongs to. Left out when it repeats the title.
   */
  readonly caption?: string;
}

/**
 * The trail of destinations leading to the current page, which the layout renders in its header after the sidebar
 * toggle. Pages do not place it.
 *
 * By default it is the route trail: a route earns a level by declaring `breadcrumb`, or by being a menu page
 * (`navigation` with a component), and structure that only owns a path segment — a tab, an overlay, a group with
 * neither — is skipped. A page whose trail names records, or does not follow its URL, declares the whole trail with
 * `usePageBreadcrumb` from `@nocobase/app-client`. Earlier levels link where a page sits behind them; the last is the
 * current page.
 *
 * On a phone the current title and a link to the nearest authorized parent show; on a medium screen a trail of three or more levels keeps its
 * first and last and folds the middle into a menu.
 */
export function Breadcrumbs({
  className,
  denied,
  caption,
}: BreadcrumbsProps = {}): ReactElement | null {
  const trail = useRouteTrail();
  const routes = useRouteTree();
  const contextAccess = useRouteAccess();
  const access = denied
    ? {
        ...contextAccess,
        denied: new Set([...contextAccess.denied, ...denied]),
      }
    : contextAccess;
  const searches = useRouteSearches();
  const declared = usePageBreadcrumbLevels();
  const { t } = useTranslation();
  const origin = useReturnOrigin();
  const goOrigin = useGoOrigin();
  // A settings group, system or personal, links to its home page, the way back from any of its pages.
  const areaLevel = (
    entry: RouteTrailEntry,
  ): PageBreadcrumbLevel | undefined => {
    const title = routeLevelTitle(entry);
    const home = settingsAreaHomeRoute(entry.route);
    if (!home || title === undefined || denied?.has(routeKey(entry.route)))
      return undefined;
    return {
      label: t(title, { ns: entry.route.packageName, defaultValue: title }),
      to: { pathname: home.path, search: searches.get(home.path) ?? '' },
    };
  };
  // A page that declares its own trail still sits in its settings area: the area's level leads it, unless the page
  // already starts at the area's home.
  const area = trail.map(areaLevel).find((level) => level !== undefined);
  // Application change (docs/design/dieu-huong-phan-he.md): a business page's first level is its subsystem
  // (`#lib/module-map`), which the URL does not say. It links to the subsystem's home page when it has one.
  // That is the one it was opened from (quy-hoach-erp.md, L4), else its owner.
  const active = useContext(ActiveSubsystemContext);
  const names = trail.map(({ route }) => route.name);
  const subsystem = active ? moduleByKey(active) : moduleOfTrail(names);
  const home = routes.find(
    (route) => route.componentLoader && route.name === subsystem?.home,
  );
  const subsystemLevel: PageBreadcrumbLevel | undefined = subsystem && {
    label: t(subsystem.title, { ns: trail[0]?.route.packageName }),
    ...(home
      ? {
          to: { pathname: home.path, search: searches.get(home.path) ?? '' },
        }
      : {}),
  };
  // A business page listed in System settings' menu is led by System settings, not by its address's module.
  const regionLevel: PageBreadcrumbLevel | undefined = inSettingsRegion(names)
    ? { label: t('settings.title'), to: { pathname: '/settings' } }
    : undefined;
  // A settings page shown in a subsystem is led by the subsystem, not by System settings.
  const lead = subsystemLevel ?? area;
  // Only the two tabs of "Thiết lập kế toán" sit under it. The company, Khoá sổ and the others keep their address in
  // that module and are pages of their own (docs/design/cai-dat-gon.md).
  const inAccountingSettings = names.some(
    (name) =>
      name === 'accountingDefaultAccounts' ||
      name === 'accountingAccountsSettings',
  );
  // Application change (docs/design/cai-dat-gon.md, mục 1): a screen of a row that is several pages (In ấn, Nhật ký, AI,
  // Tình trạng hệ thống) reads "Cài đặt hệ thống › <row> › <screen>", whichever tree the screen is declared in.
  const row =
    !declared && !subsystemLevel ? settingsRowOfNames(names) : undefined;
  const rowTitle = row?.title;
  const rowPaths = row
    ? [
        ...(PAGE_TABS.find((strip) =>
          strip.tabs.some((tab) => names.includes(tab.page)),
        )?.tabs.map((tab) => tab.page) ?? []),
        ...row.pages,
      ]
    : [];
  const rowLanding = rowPaths
    .map((name) => findByName(routes, name))
    .find((route) => route?.componentLoader && !denied?.has(routeKey(route)));
  const rowCandidates: PageBreadcrumbLevel[] | undefined =
    rowTitle && rowLanding
      ? [
          { label: t('settings.title'), to: { pathname: '/settings' } },
          { label: t(rowTitle), to: { pathname: rowLanding.path } },
          ...trail.flatMap((entry): PageBreadcrumbLevel[] => {
            const title = routeLevelTitle(entry);
            if (
              title === undefined ||
              !entry.route.componentLoader ||
              denied?.has(routeKey(entry.route))
            )
              return [];
            // A tab of the row's strip is named as its tab is.
            const tab = PAGE_TABS.flatMap((strip) => strip.tabs).find(
              (candidate) => candidate.page === entry.route.name,
            );
            const label = tab
              ? t(tab.title)
              : t(title, {
                  ns: entry.route.packageName,
                  defaultValue: title,
                });
            return label === t(rowTitle)
              ? []
              : [
                  {
                    label,
                    to: {
                      pathname: entry.pathname,
                      search:
                        searches.get(
                          entry.pathname.replace(/\/+$/u, '') || '/',
                        ) ?? '',
                    },
                  },
                ];
          }),
        ]
      : undefined;
  const candidates = rowCandidates
    ? rowCandidates
    : declared
      ? lead && !startsAt(declared, lead)
        ? [lead, ...declared]
        : declared
      : trail.flatMap((entry, depth): PageBreadcrumbLevel[] => {
          // The route group the page is declared in gives way to the subsystem; "All reports" is a page itself.
          if (depth === 0 && regionLevel) return [regionLevel];
          const first = depth === 0 && subsystemLevel ? [subsystemLevel] : [];
          if (first.length && entry.route.name !== ALL_REPORTS_ROUTE)
            // The purchasing and sales homes name themselves: "Mua hàng > Tổng quan", "Bán hàng > Tổng quan", as the approved designs (trang-chu) draw them.
            // The menu's groups share the home's path and follow it in the trail; they are not pages.
            return OVERVIEW_ROUTES.has(entry.route.name) &&
              trail.slice(1).every((next) => !next.route.componentLoader)
              ? [...first, { label: t('moduleMap.overview') }]
              : first;
          const title =
            entry.route.name === 'accountingSettings'
              ? !inAccountingSettings
                ? undefined
                : subsystemLevel
                  ? 'moduleMap.entries.accountingSettings'
                  : routeLevelTitle(entry)
              : routeLevelTitle(entry);
          if (title === undefined || denied?.has(routeKey(entry.route)))
            return first;
          const level = areaLevel(entry);
          if (level) return subsystemLevel ? first : [level];
          return [
            ...first,
            {
              label: t(title, {
                ns: entry.route.packageName,
                defaultValue: title,
              }),
              ...(entry.route.componentLoader
                ? {
                    to: {
                      pathname: entry.pathname,
                      search:
                        searches.get(
                          entry.pathname.replace(/\/+$/u, '') || '/',
                        ) ?? '',
                    },
                  }
                : {}),
            },
          ];
        });

  // An untitled detail still has a parent while its record is loading or unavailable.
  const leaf = trail.at(-1);
  const untitledDetail =
    !declared &&
    leaf?.route.presentation?.kind === 'child-page' &&
    routeLevelTitle(leaf) === undefined;
  const trailLevels = candidates.flatMap(
    (level, index): PageBreadcrumbLevel[] => {
      // A subsystem's home asks for no grant. Its groups share its path, so a lookup by address finds a group, not the
      // home, and would drop the level.
      if (!level.to || level === subsystemLevel) return [level];
      const to = navigationDestination(level.to, routes, access);
      // Keep the current title during permission checks, but never expose an inaccessible ancestor's name.
      return to
        ? [{ ...level, to }]
        : !untitledDetail && index === candidates.length - 1
          ? [{ label: level.label }]
          : [];
    },
  );

  if (trailLevels.length === 0) return null;
  // Application change (.agents/rules/record-page.md, "Where a record returns to"): a record opened from the Inbox or
  // the bell (a history state, `#lib/return-origin`) is not under its module, so the trail is that place, then the
  // current title; its link goes back through history like the browser's Back.
  const shownLevels =
    origin && trailLevels.length > 0
      ? [
          { label: origin.label, to: origin.to },
          trailLevels[trailLevels.length - 1],
        ]
      : trailLevels;
  // A level is told apart by its depth and label; two levels may share either alone.
  const levels = shownLevels.map((level, depth) => ({
    ...level,
    key: `${depth}:${level.label}`,
  }));
  const leaveTo = (to: unknown) => (event: { preventDefault(): void }) => {
    if (origin && to === levels[0]?.to) {
      event.preventDefault();
      void goOrigin(origin);
    }
  };
  const last = levels.length - 1;
  const folded = levels.slice(1, last);
  const above = (untitledDetail ? levels : levels.slice(0, last)).findLast(
    (level) => level.to,
  );
  // A subsystem's overview shares its home's address: a way back from it would lead to the same page.
  const parent =
    above && leaf && pathOf(above.to) === leaf.pathname.replace(/\/+$/u, '')
      ? undefined
      : above;

  return (
    <FoldingTrail
      label={t('navigation.breadcrumb', { defaultValue: 'Breadcrumb' })}
      className={className}
      trailKey={levels.map((level) => level.key).join('/')}
      canFold={folded.length > 0}
    >
      {(fold) => (
        <BreadcrumbList className='flex-nowrap max-md:gap-0'>
          {parent ? (
            <BreadcrumbItem className='shrink-0 md:hidden'>
              <BreadcrumbLink
                aria-label={t('navigation.backTo', {
                  label: parent.label,
                  defaultValue: `Back to ${parent.label}`,
                })}
                title={parent.label}
                className='inline-flex size-9 items-center justify-center rounded-sm focus-visible:outline-2 focus-visible:outline-ring'
                render={
                  <Link to={parent.to!} replace onClick={leaveTo(parent.to)} />
                }
              >
                <ArrowLeftIcon aria-hidden='true' className='size-4' />
              </BreadcrumbLink>
            </BreadcrumbItem>
          ) : null}
          {levels.map((level, index) => (
            <Fragment key={level.key}>
              {index === 1 && folded.length > 0 ? (
                <>
                  <BreadcrumbItem
                    className={fold ? 'hidden md:inline-flex' : 'hidden'}
                  >
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        aria-label={t('navigation.breadcrumbMore', {
                          defaultValue: 'Show the levels in between',
                        })}
                        className='rounded-sm transition-colors hover:text-foreground'
                      >
                        {/* Not `BreadcrumbEllipsis`: its hidden label is the English "More"; the trigger carries the translated label. */}
                        <span
                          aria-hidden='true'
                          className='flex size-5 items-center justify-center [&>svg]:size-4'
                        >
                          <MoreHorizontalIcon />
                        </span>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align='start'>
                        {folded.map((middle) =>
                          middle.to ? (
                            <DropdownMenuItem
                              key={middle.key}
                              render={<Link to={middle.to} />}
                            >
                              {middle.label}
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem key={middle.key} disabled>
                              {middle.label}
                            </DropdownMenuItem>
                          ),
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator
                    className={fold ? 'hidden md:block' : 'hidden'}
                  />
                </>
              ) : null}
              <BreadcrumbItem
                className={cn(
                  'min-w-0',
                  index === last
                    ? untitledDetail
                      ? 'hidden md:inline-flex'
                      : undefined
                    : index === 0 || !fold
                      ? 'hidden shrink-0 md:inline-flex'
                      : 'hidden',
                )}
              >
                {index === last && !untitledDetail ? (
                  <CurrentTitle
                    label={level.label}
                    caption={
                      caption && caption !== level.label ? caption : undefined
                    }
                  />
                ) : level.to ? (
                  <BreadcrumbLink
                    className='whitespace-nowrap'
                    render={<Link to={level.to} onClick={leaveTo(level.to)} />}
                  >
                    {level.label}
                  </BreadcrumbLink>
                ) : (
                  <span className='whitespace-nowrap'>{level.label}</span>
                )}
              </BreadcrumbItem>
              {index < last ? (
                <BreadcrumbSeparator
                  className={
                    index === 0 || !fold ? 'hidden md:block' : 'hidden'
                  }
                />
              ) : null}
            </Fragment>
          ))}
        </BreadcrumbList>
      )}
    </FoldingTrail>
  );
}

/**
 * The current page's title: one line with an ellipsis at every width (owner, 2026-12-12, docs/design/lam-lai-5-module.md,
 * "Phần chung": "tên trang trên thanh trên cùng một dòng"). It wrapped to two lines on a phone since 2026-11-22; the
 * title now keeps its one line and the module caption stays over it, so the header is 48px (caption 16px + 20px line).
 */
function CurrentTitle({
  label,
  caption,
}: {
  readonly label: string;
  readonly caption?: string;
}): ReactElement {
  const ref = useRef<HTMLSpanElement>(null);

  const title = (
    <BreadcrumbPage ref={ref} className='min-w-0 leading-5 font-medium'>
      {/* A title cut with "…" says the whole text on hover and on a long press (record-layout.md rule 22). */}
      <CutText text={label} lines={1}>
        {label}
      </CutText>
    </BreadcrumbPage>
  );
  if (!caption) return title;
  return (
    <span className='flex min-w-0 flex-col md:contents'>
      <span
        data-slot='breadcrumb-caption'
        className='min-w-0 text-xs leading-4 text-muted-foreground md:hidden'
      >
        <CutText text={caption} lines={1}>
          {caption}
        </CutText>
      </span>
      {title}
    </span>
  );
}

/**
 * Application change (tablet layout, .agents/rules/shell.md#tablet-layout): from 768px up the trail shows every level
 * while it fits, and folds the levels between the first and the last into "…" only when it does not, measured rather
 * than guessed from the window width (a portrait tablet used to see "…" with room to spare). The full width is
 * remembered when it overflows, so the trail unfolds once the header is that wide again. Below 768px the trail is the
 * back button and the current page, as before.
 */
function FoldingTrail({
  label,
  className,
  trailKey,
  canFold,
  children,
}: {
  readonly label: string;
  readonly className?: string;
  /** Changes when the levels change, which measures the trail again. */
  readonly trailKey: string;
  readonly canFold: boolean;
  readonly children: (fold: boolean) => ReactElement;
}): ReactElement {
  const ref = useRef<HTMLElement>(null);
  // The trail's full width when it last overflowed, for the trail it was measured on.
  const fullWidthRef = useRef({ key: trailKey, width: 0 });
  const [fold, setFold] = useState(false);
  // New levels are measured unfolded first (state adjusted while rendering, as React recommends over an effect).
  const [measuredKey, setMeasuredKey] = useState(trailKey);
  if (measuredKey !== trailKey) {
    setMeasuredKey(trailKey);
    setFold(false);
  }

  useLayoutEffect(() => {
    const nav = ref.current;
    if (!nav || !canFold) return;
    const measure = () => {
      const list = nav.firstElementChild as HTMLElement | null;
      const page = nav.querySelector<HTMLElement>(
        '[data-slot="breadcrumb-page"]',
      );
      if (!list) return;
      if (!fold) {
        const overflowing =
          list.scrollWidth > nav.clientWidth + 1 ||
          (page !== null && page.scrollWidth > page.clientWidth + 1);
        if (overflowing) {
          // The width the trail needs is the header's plus what overflows, from the list or from the cut-off page
          // name. Remembering only the list's width made a long name on a phone ("scheduleDefinitions" at 390px)
          // unfold at once, since the list itself fit: fold, unfold, fold… until React stopped the page (2026-11-22).
          const excess = Math.max(
            list.scrollWidth - nav.clientWidth,
            page ? page.scrollWidth - page.clientWidth : 0,
          );
          fullWidthRef.current = {
            key: trailKey,
            width: nav.clientWidth + Math.max(excess, 1),
          };
          setFold(true);
        }
      } else if (
        fullWidthRef.current.key === trailKey &&
        fullWidthRef.current.width &&
        nav.clientWidth >= fullWidthRef.current.width
      )
        setFold(false);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [fold, canFold, trailKey]);

  return (
    <Breadcrumb
      ref={ref}
      aria-label={label}
      className={cn('min-w-0 flex-1', className)}
    >
      {children(fold)}
    </Breadcrumb>
  );
}

/** A route's level title: its `breadcrumb`, else the menu title of a page; `undefined` for structure. */
function routeLevelTitle(entry: RouteTrailEntry): string | undefined {
  const { route } = entry;
  if (route.breadcrumb) return route.breadcrumb.title;
  if (route.navigation && route.componentLoader) return route.navigation.title;
  return undefined;
}

function findByName(
  routes: readonly AppClientRegisteredRoute[],
  name: string,
): AppClientRegisteredRoute | undefined {
  for (const route of routes) {
    if (route.name === name) return route;
    const nested = findByName(route.children ?? [], name);
    if (nested) return nested;
  }
  return undefined;
}

Breadcrumbs.displayName = 'Breadcrumbs';

/** Whether a declared trail already begins at `area`'s home page. */
function startsAt(
  declared: readonly PageBreadcrumbLevel[],
  area: PageBreadcrumbLevel,
): boolean {
  if (declared[0]?.label === area.label) return true;
  const first = declared[0]?.to;
  if (!first || !area.to) return false;
  const path = (to: NonNullable<PageBreadcrumbLevel['to']>) =>
    (typeof to === 'string' ? to : (to.pathname ?? '')).split(/[?#]/u)[0];
  return path(first) === path(area.to);
}
