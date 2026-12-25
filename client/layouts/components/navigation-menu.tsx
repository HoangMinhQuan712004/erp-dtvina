import { badgeCount, type AppClientBadge } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronLeft, ChevronRight, TriangleAlert } from 'lucide-react';
import {
  createContext,
  Fragment,
  memo,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';
import { Link } from 'react-router';

import { ModuleFlyout } from '#components/module-flyout';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#components/ui/collapsible';
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '#components/ui/popover';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from '#components/ui/sidebar';
import {
  GROUP_ROW_CELLS,
  useModuleFlyout,
  type FlyoutCellHandlers,
} from '#hooks/use-module-flyout';
import { linkState } from '#lib/subsystem';

import {
  routeKey,
  type RouteNavigationItem,
} from '../../routing/route-navigation.js';

// The selected entry uses the theme's `--sidebar-primary` pair (`theme.md`), where shadcn's menu buttons use the
// hover color; the class is passed in, the primitive stays unchanged.
const SELECTED =
  'data-active:bg-sidebar-primary data-active:text-sidebar-primary-foreground data-active:hover:bg-sidebar-primary data-active:hover:text-sidebar-primary-foreground';

/**
 * A count the layout passes for a menu entry, in place of the one its route declares (`navigation.badge`). A number is
 * what waits on the viewer, such as unread messages or requests to decide; `live` is work under way, such as runs in
 * progress, with `hint` as its words for the tooltip and screen readers. Zero shows nothing.
 */
export type NavigationBadge =
  | number
  | { readonly count: number; readonly live: true; readonly hint: string }
  /**
   * A small warning icon, no number (ca-nhan-v4, the personal settings menu): the page has something to do. `hint` is the
   * words a screen reader hears. The count belongs to the page the entry opens; the menu only points to it.
   */
  | { readonly flag: 'warn'; readonly hint: string };

/** Counts keyed by the route name of the entry they stand beside. */
export type NavigationBadges = Readonly<Record<string, NavigationBadge>>;

/** One object for "no counts", so the context below it does not change on every draw of the menu. */
const NO_BADGES: NavigationBadges = {};

const NavigationBadgesContext = createContext<NavigationBadges>(NO_BADGES);

/**
 * True inside a menu that is drawn open whatever the sidebar's state says: the tablet's module drawer. The sidebar provider
 * reports `collapsed` there (the rail is in icon mode while the drawer is a sheet), and from 768px `isMobile` is false, so
 * without this the drawer drew its rows as the icon mode does, with hover tooltips, dots and popovers (U11-P1).
 * Application change: the drawer wraps its menu in `ExpandedNavigation`.
 */
const ExpandedNavigationContext = createContext(false);
export function ExpandedNavigation({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  return (
    <ExpandedNavigationContext.Provider value>
      {children}
    </ExpandedNavigationContext.Provider>
  );
}

/**
 * What a group's row (`panel`) does: under a mouse it opens a panel beside the column; in the tablet's drawer and the
 * phone's sheet, where nothing hovers, the menu slides over to the group's list (`drill`).
 */
const GroupRowsContext = createContext<{
  readonly cellProps: ((key: string) => FlyoutCellHandlers) | undefined;
  readonly openKey: string | undefined;
  readonly drill: (key: string) => void;
}>({ cellProps: undefined, openKey: undefined, drill: () => {} });

const noBadge = (): AppClientBadge | undefined => undefined;

/**
 * The entry's count: the one the layout passes for it, else the one its route declares. The declared hook is called on
 * every render either way, so the hooks of an entry stay the same while the layout's counts come and go.
 */
function useNavigationBadge(item: RouteNavigationItem): {
  readonly count: number;
  readonly live: boolean;
  readonly attention: boolean;
  readonly text: string;
  /** Words of the warning icon, when the entry carries one. */
  readonly flag?: string;
} {
  const useDeclaredBadge = item.route.navigation?.badge ?? noBadge;
  const declared = useDeclaredBadge();
  const badge = useContext(NavigationBadgesContext)[item.route.name];
  if (typeof badge === 'object' && 'flag' in badge)
    return {
      count: 0,
      live: false,
      attention: false,
      text: badge.hint,
      flag: badge.hint,
    };
  if (typeof badge === 'object')
    return {
      count: badge.count,
      live: true,
      attention: false,
      text: badge.hint,
    };
  const count = badge ?? badgeCount(declared);
  return {
    count,
    live: false,
    attention: badge === undefined && declared?.tone === 'attention',
    text: String(count),
  };
}

/**
 * A permission-filtered route tree as the sidebar's menu, drawn with shadcn's Sidebar primitives. A `panel` group
 * (every group of a subsystem's column and of System settings') is one row that opens its pages beside the column,
 * or in the drawer and the phone's sheet slides over to them (owner, 2026-12-11: no folds, and not every page listed).
 * Any other top-level group with no page of its own is a section: a sidebar group under a small heading, its entries
 * always shown. Nested groups and parents with a page are collapsible sub-menus. In the desktop icon mode the labels and headings hide, every entry
 * carries its label as a tooltip, and an entry with children opens them in a popover.
 */
export function NavigationMenu({
  items,
  label,
  selectedKey,
  sections = true,
  badges = NO_BADGES,
  title,
  lead,
}: {
  readonly items: readonly RouteNavigationItem[];
  readonly label: string;
  /** Above the first row, and gone while a group's list is open. */
  readonly lead?: ReactNode;
  /** The module's name, on the button that leads back from a group's list; `label` by default. */
  readonly title?: string;
  readonly selectedKey: string | undefined;
  /** `false` draws top-level groups as collapsible sub-menus too. */
  readonly sections?: boolean;
  /**
   * Counts beside page entries, keyed by route name, at any depth. A route usually declares its own
   * (`navigation.badge`); a count given here, 0 included, replaces it.
   */
  readonly badges?: NavigationBadges;
}): ReactElement {
  // A group already divided into `section`s by the navigation stays one collapsible entry over them.
  const isSection = (item: RouteNavigationItem): boolean =>
    sections &&
    !item.panel &&
    item.children.length > 0 &&
    !item.route.componentLoader &&
    !item.children.some((child) => child.section);
  // Consecutive plain entries share one sidebar group; each section is a group of its own.
  const runs: (RouteNavigationItem | RouteNavigationItem[])[] = [];
  for (const item of items) {
    const last = runs.at(-1);
    if (isSection(item)) runs.push(item);
    else if (Array.isArray(last) && !item.startGroup) last.push(item);
    else runs.push([item]);
  }
  const { isMobile } = useSidebar();
  const drills = useContext(ExpandedNavigationContext) || isMobile;
  const flyout = useModuleFlyout(undefined, GROUP_ROW_CELLS);
  const [drilled, setDrilled] = useState<string>();
  const panels = new Map(
    items
      .filter((item) => item.panel)
      .map((item) => [routeKey(item.route), item] as const),
  );
  const inside = drills && drilled ? panels.get(drilled) : undefined;
  const ref = useSelectedInView(selectedKey, countEntries(items), inside);
  useDrillFocus(ref, inside ? drilled : undefined);
  // Stable while no panel opens or closes; the rows are memoized, so opening one redraws the group rows alone
  // (.agents/rules/performance.md, browser item 13).
  const cellProps = drills ? undefined : flyout.cellProps;
  const openKey = flyout.open?.key;
  const groupRows = useMemo(
    () => ({ cellProps, openKey, drill: setDrilled }),
    [cellProps, openKey],
  );
  return (
    <NavigationBadgesContext value={badges}>
      <GroupRowsContext value={groupRows}>
        <nav ref={ref} aria-label={label}>
          {inside ? (
            // The one motion of the menu: the group's list comes in from the side it was opened to.
            <div
              key={drilled}
              data-slot='navigation-drill'
              className='animate-in duration-150 slide-in-from-right-8 motion-reduce:animate-none'
            >
              <DrillBack
                title={title ?? label}
                onBack={() => setDrilled(undefined)}
              />
              <NavigationGroup item={inside} selectedKey={selectedKey} />
            </div>
          ) : (
            [
              lead ? <Fragment key='lead'>{lead}</Fragment> : null,
              ...runs.map((run, index) =>
                Array.isArray(run) ? (
                  <SidebarGroup
                    key={routeKey(run[0].route)}
                    // A row on its own after a headed group (a group with one page the viewer may open) is set apart by
                    // a line, so it does not read as part of that group; so are the group rows from the pages above.
                    className={
                      index > 0 &&
                      (!Array.isArray(runs[index - 1]) ||
                        run[0].panel ||
                        run[0].startGroup)
                        ? 'border-t border-sidebar-border pt-2!'
                        : undefined
                    }
                  >
                    <SidebarGroupContent>
                      <SidebarMenu>
                        {run.map((item) => (
                          <NavigationItem
                            key={routeKey(item.route)}
                            item={item}
                            selectedKey={selectedKey}
                          />
                        ))}
                      </SidebarMenu>
                    </SidebarGroupContent>
                  </SidebarGroup>
                ) : (
                  <NavigationGroup
                    key={routeKey(run.route)}
                    item={run}
                    selectedKey={selectedKey}
                  />
                ),
              ),
            ]
          )}
        </nav>
        {/* Keyed by row, so the panel prepared hidden is the one that shows. */}
        {drills
          ? null
          : [flyout.open, flyout.prepared].map((place) => {
              const group = place ? panels.get(place.key) : undefined;
              return place && group ? (
                <ModuleFlyout
                  key={place.key}
                  flyout={flyout}
                  anchor={place.anchor}
                  shown={place === flyout.open}
                  item={group}
                  groups={group.children}
                  selectedKey={selectedKey}
                  single
                />
              ) : null;
            })}
      </GroupRowsContext>
    </NavigationBadgesContext>
  );
}

/** A group's row, told only what concerns it, so opening a panel redraws one row. */
function GroupRow({
  item,
  selectedKey,
}: {
  readonly item: RouteNavigationItem;
  readonly selectedKey: string | undefined;
}): ReactElement {
  const { cellProps, openKey, drill } = useContext(GroupRowsContext);
  return (
    <GroupRowButton
      item={item}
      selectedKey={selectedKey}
      cellProps={cellProps}
      expanded={openKey === routeKey(item.route)}
      drill={drill}
    />
  );
}

/** One row for a group: its icon, its name and a chevron; marked while it holds the page on screen. */
const GroupRowButton = memo(function GroupRowButton({
  item,
  selectedKey,
  cellProps,
  expanded,
  drill,
}: {
  readonly item: RouteNavigationItem;
  readonly selectedKey: string | undefined;
  readonly cellProps: ((key: string) => FlyoutCellHandlers) | undefined;
  readonly expanded: boolean;
  readonly drill: (key: string) => void;
}): ReactElement {
  const label = useItemLabel(item);
  const Icon = item.route.navigation?.icon;
  const key = routeKey(item.route);
  const active = containsSelection(item, selectedKey);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        type='button'
        isActive={active}
        aria-current={active ? 'true' : undefined}
        data-group-row={key}
        {...(cellProps
          ? { ...cellProps(key), 'aria-expanded': expanded }
          : { onClick: () => drill(key) })}
        className={`${SELECTED} aria-expanded:bg-sidebar-accent data-active:aria-expanded:bg-sidebar-primary`}
      >
        {Icon ? <Icon /> : null}
        <span>{label}</span>
        <ChevronRight aria-hidden className='ml-auto opacity-60' />
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
});

/** The way back from a group's list to the column: "‹ Kế toán". */
function DrillBack({
  title,
  onBack,
}: {
  readonly title: string;
  readonly onBack: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    // Stays on top while the list scrolls under it.
    <SidebarGroup className='sticky top-0 z-10 border-b border-sidebar-border bg-sidebar before:absolute before:inset-x-0 before:bottom-full before:h-1 before:bg-sidebar'>
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton
            type='button'
            data-drill-back
            aria-label={t('moduleMap.backTo', { module: title })}
            onClick={onBack}
          >
            <ChevronLeft aria-hidden />
            <span>{title}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarGroup>
  );
}

/** Focus follows the slide: to the way back, and returning, to the row that was left. */
function useDrillFocus(
  ref: RefObject<HTMLElement | null>,
  drilled: string | undefined,
): void {
  const before = useRef<string | undefined>(undefined);
  useEffect(() => {
    const left = before.current;
    before.current = drilled;
    if (drilled)
      // Without scrolling: the list may already be at the page on screen (`useSelectedInView`).
      ref.current
        ?.querySelector<HTMLElement>('[data-drill-back]')
        ?.focus({ preventScroll: true });
    else if (left)
      Array.from(
        ref.current?.querySelectorAll<HTMLElement>('[data-group-row]') ?? [],
      )
        .find((row) => row.dataset.groupRow === left)
        ?.focus();
  }, [drilled, ref]);
}

const countEntries = (items: readonly RouteNavigationItem[]): number =>
  items.reduce((sum, item) => sum + 1 + countEntries(item.children), 0);

/**
 * A long column scrolls inside itself, so the page on screen's row is brought into view when the menu appears and when
 * the page changes (owner, 2026-12-11). Only the column scrolls, and only when the row is outside it: a row the person
 * just clicked stays where it is. `entries` re-runs it when rows arrive late (permissions, the accounting regime),
 * `list` when the menu slides to a group's list or back, which starts at its top.
 */
function useSelectedInView(
  selectedKey: string | undefined,
  entries: number,
  list: RouteNavigationItem | undefined,
) {
  const ref = useRef<HTMLElement>(null);
  const listKey = list ? routeKey(list.route) : '';
  const shown = useRef(listKey);
  useLayoutEffect(() => {
    const column = ref.current?.closest('[data-slot="sidebar-content"]');
    if (!column) return;
    if (shown.current !== listKey) {
      shown.current = listKey;
      column.scrollTop = 0;
    }
    // The page's own row, or the row of the group that holds it.
    const row = ref.current?.querySelector(
      '[aria-current="page"], [aria-current="true"]',
    );
    if (!row) return;
    const at = row.getBoundingClientRect();
    const view = column.getBoundingClientRect();
    if (at.top < view.top || at.bottom > view.bottom)
      column.scrollTop += at.top - view.top - (view.height - at.height) / 2;
  }, [selectedKey, entries, listKey]);
  return ref;
}

/**
 * A top-level group with no page of its own, as a sidebar group under a heading, its entries always shown. A section
 * the navigation marks deeper in the tree (`section`) is a `NavigationSection` inside its menu instead.
 */
const NavigationGroup = memo(function NavigationGroup({
  item,
  selectedKey,
}: {
  readonly item: RouteNavigationItem;
  readonly selectedKey: string | undefined;
}): ReactElement {
  const label = useItemLabel(item);
  return (
    <SidebarGroup aria-label={label}>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {item.children.map((child) => (
            <Fragment key={routeKey(child.route)}>
              <SubHeading item={child} />
              <NavigationItem item={child} selectedKey={selectedKey} />
            </Fragment>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
});

/** Navigation sections are labels with direct links, rather than another collapsible menu level. */
function NavigationSection({
  item,
  selectedKey,
  onNavigate,
  inPopover = false,
}: ItemProps): ReactElement {
  const label = useItemLabel(item);
  return (
    <SidebarMenuItem>
      <SidebarGroup role='group' aria-label={label} className='p-0'>
        <SidebarGroupLabel
          className={
            inPopover
              ? 'text-sidebar-foreground/50 group-data-[collapsible=icon]:mt-0 group-data-[collapsible=icon]:opacity-100'
              : 'text-sidebar-foreground/50'
          }
        >
          {label}
        </SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu>
            {item.children.map((child) => (
              <NavigationSubItem
                key={routeKey(child.route)}
                item={child}
                selectedKey={selectedKey}
                onNavigate={onNavigate}
              />
            ))}
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </SidebarMenuItem>
  );
}

function useItemLabel(item: RouteNavigationItem): string {
  const { t } = useTranslation(item.route.packageName);
  const title = item.route.navigation?.title ?? '';
  return t(title, { defaultValue: title });
}

/** Closes the phone's sheet once an entry is chosen; the desktop sidebar stays as it is. */
function useCloseOnNavigate(): () => void {
  const { isMobile, setOpenMobile } = useSidebar();
  return () => {
    if (isMobile) setOpenMobile(false);
  };
}

interface ItemProps {
  readonly item: RouteNavigationItem;
  readonly selectedKey: string | undefined;
  /** Rendered inside the icon mode's popover, where tooltips and the icon mode's popovers do not apply. */
  readonly inPopover?: boolean;
  readonly onNavigate?: () => void;
}

/** One top-level entry of a menu: a link, a collapsible sub-menu, or in the icon mode a popover of its children. */
const NavigationItem = memo(function NavigationItem({
  item,
  selectedKey,
  inPopover = false,
  onNavigate,
}: ItemProps): ReactElement | null {
  const { state, isMobile } = useSidebar();
  const expandedMenu = useContext(ExpandedNavigationContext);
  const iconMode =
    state === 'collapsed' && !isMobile && !inPopover && !expandedMenu;
  const closeSheet = useCloseOnNavigate();
  const navigate = onNavigate ?? closeSheet;
  const label = useItemLabel(item);
  const Icon = item.route.navigation?.icon;
  const isSelected = routeKey(item.route) === selectedKey;
  const children = item.children;
  const disclosure = useDisclosure(item, selectedKey);
  const badge = useNavigationBadge(item);
  // The accessible name joins label and count in one string; the visible tooltip shows them as separate pieces
  // (owner rule 2026-11-20: no dot separators in what is drawn).
  const counted = badge.count > 0 ? `${label} · ${badge.text}` : null;
  const countedTooltip =
    badge.count > 0 ? (
      <span className='flex items-center gap-2'>
        <span>{label}</span>
        <span className='tabular-nums'>{badge.text}</span>
      </span>
    ) : null;
  // Only the icon mode shows a tooltip; a column lists dozens of rows, so the others mount none.
  const tooltip = iconMode
    ? { children: label, role: 'tooltip', sideOffset: 8 }
    : undefined;

  if (item.section)
    return (
      <NavigationSection
        item={item}
        selectedKey={selectedKey}
        onNavigate={navigate}
        inPopover={inPopover}
      />
    );

  if (item.panel) return <GroupRow item={item} selectedKey={selectedKey} />;

  if (children.length > 0 && iconMode)
    return (
      <SidebarMenuItem>
        <NavigationPopover
          item={item}
          label={label}
          name={counted ?? label}
          selectedKey={selectedKey}
        />
        {badge.count > 0 && <EntryBadge {...badge} dot />}
      </SidebarMenuItem>
    );

  if (children.length === 0 && !item.route.componentLoader) return null;

  const link = item.route.componentLoader ? (
    <Link
      to={item.route.path}
      state={linkState(item)}
      onClick={navigate}
      aria-current={isSelected ? 'page' : undefined}
    />
  ) : undefined;

  if (children.length === 0)
    return (
      // `data-has-badge` is what styles.css reads to leave room for the count (it was a `:has()` rule, perf-client4a).
      <SidebarMenuItem
        data-has-badge={badge.count > 0 || badge.flag ? '' : undefined}
      >
        <SidebarMenuButton
          render={link}
          isActive={isSelected}
          // A counted entry is named with its count, as its tooltip shows it; a flagged one with its warning.
          aria-label={
            badge.flag ? `${label}, ${badge.flag}` : (counted ?? undefined)
          }
          tooltip={
            tooltip && countedTooltip
              ? { ...tooltip, children: countedTooltip }
              : tooltip
          }
          className={SELECTED}
        >
          {Icon ? <Icon /> : null}
          <span>{label}</span>
        </SidebarMenuButton>
        {badge.count > 0 && <EntryBadge {...badge} dot={iconMode} />}
        {badge.flag ? <EntryFlag hint={badge.flag} /> : null}
      </SidebarMenuItem>
    );

  return (
    <Collapsible
      open={disclosure.expanded}
      onOpenChange={disclosure.setExpanded}
      // Template 2.0.0-beta.11 leaves room for the expand button (and a count beside it) with `:has()` rules; this
      // application keeps `:has()` out of styles.css (perf-client4a), so the item carries the markers they read.
      render={
        <SidebarMenuItem
          data-has-action={link ? '' : undefined}
          data-has-badge={link && badge.count > 0 ? '' : undefined}
        />
      }
    >
      {link ? (
        <>
          <SidebarMenuButton
            render={link}
            isActive={isSelected}
            aria-label={counted ?? undefined}
            tooltip={
              tooltip && countedTooltip
                ? { ...tooltip, children: countedTooltip }
                : tooltip
            }
            // `styles.css` leaves room for the count left of the disclosure arrow.
            className={SELECTED}
          >
            {Icon ? <Icon /> : null}
            <span>{label}</span>
          </SidebarMenuButton>
          {counted ? <EntryBadge {...badge} dot={false} beside /> : null}
          <SidebarMenuAction
            render={<CollapsibleTrigger />}
            aria-label={label}
            className='data-panel-open:rotate-90'
          >
            <ChevronRight />
          </SidebarMenuAction>
        </>
      ) : (
        <SidebarMenuButton render={<CollapsibleTrigger />} tooltip={tooltip}>
          {Icon ? <Icon /> : null}
          <span>{label}</span>
          <ChevronRight className='ml-auto transition-transform group-data-panel-open/menu-button:rotate-90' />
        </SidebarMenuButton>
      )}
      <CollapsibleContent>
        <SidebarMenuSub>
          {children.map((child) => (
            <NavigationSubItem
              key={routeKey(child.route)}
              item={child}
              selectedKey={selectedKey}
              onNavigate={navigate}
            />
          ))}
        </SidebarMenuSub>
      </CollapsibleContent>
    </Collapsible>
  );
});

/** The caption above a row inside a group ("Danh mục", "Cuối kỳ"), drawn as the module flyout draws it. */
function SubHeading({
  item,
}: {
  readonly item: RouteNavigationItem;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!item.heading) return null;
  return (
    <li
      data-slot='navigation-heading'
      className='px-2 pt-2 pb-0.5 text-xs leading-4 text-muted-foreground'
    >
      {t(item.heading)}
    </li>
  );
}

/**
 * An entry's count at the row's end, on a round ground of its own; work under way in the primary color behind a
 * pulsing dot. The primitive hides it in the icon mode, where a dot on the icon's corner keeps it noticed and the
 * tooltip carries the count. The words are the entry's, so this is hidden from screen readers.
 */
function EntryBadge({
  count,
  live,
  attention,
  text,
  dot,
  beside = false,
}: {
  readonly count: number;
  readonly live: boolean;
  /** A declared badge's `attention` tone: the count on the primary color. */
  readonly attention: boolean;
  readonly text: string;
  readonly dot: boolean;
  /** The row also has a disclosure arrow at its end, so the count sits left of it. */
  readonly beside?: boolean;
}): ReactElement {
  return (
    <>
      <SidebarMenuBadge
        aria-hidden
        title={live ? text : undefined}
        className={`${badgeTone({ live, attention })}${beside ? ' right-8' : ''}`}
      >
        <BadgeCount count={count} live={live} />
      </SidebarMenuBadge>
      {dot && (
        <span
          aria-hidden
          data-slot='navigation-badge-dot'
          className={`pointer-events-none absolute top-1 right-1 size-2 rounded-full bg-primary ${live ? PULSE : ''}`}
        />
      )}
    </>
  );
}

/**
 * The warning icon of an entry that has something to do (`{ flag: 'warn' }`): 14px, at the row's end in the slot the
 * entry's right padding already keeps (`data-has-badge`), so the label never moves when it appears. It is orange,
 * the selected entry included, as the approved mock draws it, and has no number. The words are on the link
 * (`aria-label`), so it is hidden.
 */
function EntryFlag({ hint }: { readonly hint: string }): ReactElement {
  return (
    <span
      aria-hidden
      data-slot='navigation-flag'
      data-hint={hint}
      className='pointer-events-none absolute top-1.5 right-2 flex h-5 w-5 items-center justify-center text-[color-mix(in_srgb,var(--tone-orange),var(--tone-orange-foreground))] group-data-[collapsible=icon]:hidden'
    >
      <TriangleAlert className='size-3.5' />
    </span>
  );
}

/**
 * A sub-menu entry's count, at the end of its row inside the link, in the same colors as a top-level entry's. The
 * words are the entry's, so this is hidden from screen readers.
 */
function SubEntryBadge({
  count,
  live,
  attention,
  text,
}: {
  readonly count: number;
  readonly live: boolean;
  readonly attention: boolean;
  readonly text: string;
}): ReactElement {
  return (
    <span
      aria-hidden
      data-slot='navigation-sub-badge'
      title={live ? text : undefined}
      className={`ml-auto flex h-5 min-w-5 shrink-0 items-center justify-center px-1 text-xs font-medium tabular-nums ${badgeTone({ live, attention })}`}
    >
      <BadgeCount count={count} live={live} />
    </span>
  );
}

const PULSE = 'animate-pulse motion-reduce:animate-none';

/** The colors of an entry's count: work under way, a declared `attention` tone, or a neutral count. */
function badgeTone({
  live,
  attention,
}: {
  readonly live: boolean;
  readonly attention: boolean;
}): string {
  if (live)
    return 'gap-1 rounded-full bg-primary/10 px-1.5 text-primary dark:bg-primary/20';
  if (attention)
    return 'rounded-full bg-primary px-1.5 text-primary-foreground peer-hover/menu-button:text-primary-foreground peer-data-active/menu-button:text-primary-foreground';
  return 'rounded-full bg-foreground/8 px-1.5 dark:bg-foreground/15';
}

function BadgeCount({
  count,
  live,
}: {
  readonly count: number;
  readonly live: boolean;
}): ReactElement {
  return (
    <>
      {live && <span className={`size-1.5 rounded-full bg-primary ${PULSE}`} />}
      {count > 99 ? '99+' : count}
    </>
  );
}

/** An entry inside a sub-menu: a link, or a collapsible sub-menu of its own. */
function NavigationSubItem({
  item,
  selectedKey,
  onNavigate,
}: ItemProps): ReactElement | null {
  const label = useItemLabel(item);
  const Icon = item.route.navigation?.icon;
  const isSelected = routeKey(item.route) === selectedKey;
  const disclosure = useDisclosure(item, selectedKey);
  const badge = useNavigationBadge(item);
  const children = item.children;
  if (item.section)
    return (
      <NavigationSection
        item={item}
        selectedKey={selectedKey}
        onNavigate={onNavigate}
      />
    );
  if (children.length === 0 && !item.route.componentLoader) return null;

  const link = item.route.componentLoader ? (
    <Link
      to={item.route.path}
      state={linkState(item)}
      onClick={onNavigate}
      aria-current={isSelected ? 'page' : undefined}
    />
  ) : undefined;
  // A page entry, with or without a sub-menu of its own, carries its count at the end of the link.
  const counted = link && badge.count > 0 ? `${label} · ${badge.text}` : null;
  const content = (
    <>
      {Icon ? <Icon /> : null}
      {counted ? (
        <>
          <span className='min-w-0 truncate'>{label}</span>
          <SubEntryBadge {...badge} />
        </>
      ) : (
        <span>{label}</span>
      )}
    </>
  );

  if (children.length === 0)
    return (
      <SidebarMenuSubItem>
        <SidebarMenuSubButton
          render={link}
          isActive={isSelected}
          // A counted entry is named with its count, as a top-level entry is.
          aria-label={counted ?? undefined}
          className={SELECTED}
        >
          {content}
        </SidebarMenuSubButton>
      </SidebarMenuSubItem>
    );

  return (
    <Collapsible
      open={disclosure.expanded}
      onOpenChange={disclosure.setExpanded}
      render={<SidebarMenuSubItem />}
    >
      {link ? (
        <>
          <SidebarMenuSubButton
            render={link}
            isActive={isSelected}
            aria-label={counted ?? undefined}
            className={`${SELECTED} pr-8!`}
          >
            {content}
          </SidebarMenuSubButton>
          <SidebarMenuAction
            render={<CollapsibleTrigger />}
            aria-label={label}
            className='top-1 data-panel-open:rotate-90'
          >
            <ChevronRight />
          </SidebarMenuAction>
        </>
      ) : (
        <SidebarMenuSubButton render={<CollapsibleTrigger />}>
          {Icon ? <Icon /> : null}
          <span>{label}</span>
          <ChevronRight className='ml-auto transition-transform in-data-panel-open:rotate-90' />
        </SidebarMenuSubButton>
      )}
      <CollapsibleContent>
        <SidebarMenuSub>
          {children.map((child) => (
            <NavigationSubItem
              key={routeKey(child.route)}
              item={child}
              selectedKey={selectedKey}
              onNavigate={onNavigate}
            />
          ))}
        </SidebarMenuSub>
      </CollapsibleContent>
    </Collapsible>
  );
}

/**
 * A disclosure that opens when the selection moves into it and otherwise keeps what the person chose, so navigating
 * elsewhere does not discard other groups' state.
 */
function useDisclosure(
  item: RouteNavigationItem,
  selectedKey: string | undefined,
): { expanded: boolean; setExpanded: (expanded: boolean) => void } {
  const selected = containsSelection(item, selectedKey);
  const [disclosure, setDisclosure] = useState(() => ({
    key: selectedKey,
    expanded: selected,
  }));
  if (disclosure.key !== selectedKey)
    setDisclosure({
      key: selectedKey,
      expanded: selected || disclosure.expanded,
    });
  return {
    expanded: disclosure.expanded,
    setExpanded: (expanded) => setDisclosure({ key: selectedKey, expanded }),
  };
}

function containsSelection(
  item: RouteNavigationItem,
  id: string | undefined,
): boolean {
  return (
    routeKey(item.route) === id ||
    item.children.some((child) => containsSelection(child, id))
  );
}

/**
 * The icon mode's entry with children: the icon opens its children in a popover on hover or keyboard focus, as a
 * tooltip cannot hold links. A parent with a page of its own stays a link, and a group holding the selected page is
 * highlighted.
 */
function NavigationPopover({
  item,
  label,
  name,
  selectedKey,
}: {
  readonly item: RouteNavigationItem;
  readonly label: string;
  /** The entry's accessible name: its label, with its count when it has one. */
  readonly name: string;
  readonly selectedKey: string | undefined;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const restoringFocusRef = useRef(false);
  const Icon = item.route.navigation?.icon;
  const page = Boolean(item.route.componentLoader);
  const close = () => setOpen(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <SidebarMenuButton
        isActive={containsSelection(item, selectedKey)}
        className={`${SELECTED} data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground`}
        render={
          <PopoverTrigger
            openOnHover
            delay={0}
            closeDelay={0}
            onClick={
              page
                ? (event) => {
                    event.preventBaseUIHandler();
                    close();
                  }
                : undefined
            }
            onFocus={(event) => {
              if (restoringFocusRef.current) {
                restoringFocusRef.current = false;
                return;
              }
              if (event.currentTarget.matches(':focus-visible')) setOpen(true);
            }}
            nativeButton={!page}
            role={page ? 'link' : undefined}
            render={
              page ? (
                <Link
                  to={item.route.path}
                  state={linkState(item)}
                  aria-current={
                    routeKey(item.route) === selectedKey ? 'page' : undefined
                  }
                />
              ) : (
                <button type='button' />
              )
            }
          />
        }
        aria-label={name}
      >
        {Icon ? <Icon /> : <span>{label}</span>}
      </SidebarMenuButton>
      <PopoverContent
        side='right'
        align='start'
        sideOffset={8}
        initialFocus={false}
        // Returning focus after Escape must not reopen the popup.
        finalFocus={(interaction) => {
          restoringFocusRef.current = interaction === 'keyboard';
          return interaction === 'keyboard';
        }}
        className='max-h-(--available-height) w-max min-w-40 max-w-sm gap-0.5 overflow-y-auto border border-sidebar-border bg-sidebar p-1.5 text-sidebar-foreground shadow-lg'
      >
        <PopoverTitle className='px-2 pt-1 pb-0.5 text-xs font-medium whitespace-nowrap text-muted-foreground'>
          {label}
        </PopoverTitle>
        <SidebarMenu>
          {item.children.map((child) => (
            <NavigationItem
              key={routeKey(child.route)}
              item={child}
              selectedKey={selectedKey}
              inPopover
              onNavigate={close}
            />
          ))}
        </SidebarMenu>
      </PopoverContent>
    </Popover>
  );
}
