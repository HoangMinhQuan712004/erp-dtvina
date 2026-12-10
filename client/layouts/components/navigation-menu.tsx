import { badgeCount, type AppClientBadge } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronRight } from 'lucide-react';
import {
  createContext,
  Fragment,
  useContext,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';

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
import { openState } from '#lib/subsystem';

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
  | { readonly count: number; readonly live: true; readonly hint: string };

/** Counts keyed by the route name of the entry they stand beside. */
export type NavigationBadges = Readonly<Record<string, NavigationBadge>>;

const NavigationBadgesContext = createContext<NavigationBadges>({});

/**
 * True inside a menu that is drawn open whatever the sidebar's state says: the tablet's module drawer. The sidebar provider
 * reports `collapsed` there (the rail is in icon mode while the drawer is a sheet), and from 768px `isMobile` is false, so the
 * drawer drew each group as the icon mode's hover popover: nothing to fold, so a folded group was never remembered
 * (U11-P1: Kế toán at 1024 and 768). Application change: the drawer wraps its menu in `ExpandedNavigation`.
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
 * Application change (quy-hoach-erp.md, L9): whose open groups are remembered on this machine; the App layout gives the
 * signed-in person's id.
 */
// eslint-disable-next-line react-refresh/only-export-components -- the menu and the context it reads belong together
export const NavigationOwnerContext = createContext('');

/** A link of a subsystem's column opens its page from that subsystem (`#lib/subsystem`). */
const linkState = (item: RouteNavigationItem) =>
  item.subsystem ? openState(item.subsystem) : undefined;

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
} {
  const useDeclaredBadge = item.route.navigation?.badge ?? noBadge;
  const declared = useDeclaredBadge();
  const badge = useContext(NavigationBadgesContext)[item.route.name];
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
 * A permission-filtered route tree as the sidebar's menu, drawn with shadcn's Sidebar primitives. A top-level group
 * with no page of its own is a section: a sidebar group under a small heading, its entries always shown. Nested groups
 * and parents with a page are collapsible sub-menus. In the desktop icon mode the labels and headings hide, every entry
 * carries its label as a tooltip, and an entry with children opens them in a popover.
 */
export function NavigationMenu({
  items,
  label,
  selectedKey,
  sections = true,
  badges = {},
}: {
  readonly items: readonly RouteNavigationItem[];
  readonly label: string;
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
    item.children.length > 0 &&
    !item.route.componentLoader &&
    // A group that folds, such as the technical settings, is an entry of its own rather than an open section.
    item.collapsedByDefault === undefined &&
    !item.children.some((child) => child.section);
  // Consecutive plain entries share one sidebar group; each section is a group of its own.
  const runs: (RouteNavigationItem | RouteNavigationItem[])[] = [];
  for (const item of items) {
    const last = runs.at(-1);
    if (isSection(item)) runs.push(item);
    else if (Array.isArray(last) && !item.startGroup) last.push(item);
    else runs.push([item]);
  }
  return (
    <NavigationBadgesContext value={badges}>
      <nav aria-label={label}>
        {runs.map((run) =>
          Array.isArray(run) ? (
            <SidebarGroup key={routeKey(run[0].route)}>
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
        )}
      </nav>
    </NavigationBadgesContext>
  );
}

/**
 * A top-level group with no page of its own, as a sidebar group under a heading, its entries always shown. A section
 * the navigation marks deeper in the tree (`section`) is a `NavigationSection` inside its menu instead.
 */
function NavigationGroup({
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
            <NavigationItem
              key={routeKey(child.route)}
              item={child}
              selectedKey={selectedKey}
            />
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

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
function NavigationItem({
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
  const { t } = useTranslation();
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
  const tooltip = inPopover
    ? undefined
    : { children: label, role: 'tooltip', sideOffset: 8 };

  if (item.section)
    return (
      <NavigationSection
        item={item}
        selectedKey={selectedKey}
        onNavigate={navigate}
        inPopover={inPopover}
      />
    );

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
      <SidebarMenuItem data-has-badge={badge.count > 0 ? '' : undefined}>
        <SidebarMenuButton
          render={link}
          isActive={isSelected}
          // A counted entry is named with its count, as its tooltip shows it.
          aria-label={counted ?? undefined}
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
          {/* A closed module group says what is inside (docs/design/accounting-ui.md, "Làm lại 4", "Thanh bên"). The count
              and the chevron are direct children of the button, as the chevron alone was, so the button keeps one row. */}
          {!disclosure.expanded && item.collapsedByDefault !== undefined ? (
            <span className='ml-auto shrink-0 text-sm leading-5 text-sidebar-foreground/60'>
              {t('catalogList.groups.count', { count: children.length })}
            </span>
          ) : null}
          <ChevronRight
            className={`transition-transform group-data-panel-open/menu-button:rotate-90 ${!disclosure.expanded && item.collapsedByDefault !== undefined ? '' : 'ml-auto'}`}
          />
        </SidebarMenuButton>
      )}
      <CollapsibleContent>
        <SidebarMenuSub>
          {children.map((child) => (
            <Fragment key={routeKey(child.route)}>
              <SubHeading item={child} />
              <NavigationSubItem
                item={child}
                selectedKey={selectedKey}
                onNavigate={navigate}
              />
            </Fragment>
          ))}
        </SidebarMenuSub>
      </CollapsibleContent>
    </Collapsible>
  );
}

/** The caption above a row inside a group ("Danh mục", "Cuối kỳ"). */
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
      className='px-2 pt-2 pb-0.5 text-xs leading-4 text-sidebar-foreground/60'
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
  const { t } = useTranslation();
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
          {!disclosure.expanded && item.collapsedByDefault !== undefined ? (
            <span className='ml-auto shrink-0 text-sm leading-5 text-sidebar-foreground/60'>
              {t('catalogList.groups.count', { count: children.length })}
            </span>
          ) : null}
          <ChevronRight
            className={`transition-transform in-data-panel-open:rotate-90 ${!disclosure.expanded && item.collapsedByDefault !== undefined ? '' : 'ml-auto'}`}
          />
        </SidebarMenuSubButton>
      )}
      <CollapsibleContent>
        <SidebarMenuSub>
          {children.map((child) => (
            <Fragment key={routeKey(child.route)}>
              <SubHeading item={child} />
              <NavigationSubItem
                item={child}
                selectedKey={selectedKey}
                onNavigate={onNavigate}
              />
            </Fragment>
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
  // A module group that starts closed keeps what the person chose across a reload (R4-4), under the group's own route key.
  const remembered = item.collapsedByDefault !== undefined;
  const id = routeKey(item.route);
  const owner = useContext(NavigationOwnerContext);
  const store = owner ? `${GROUP_STATE_KEY}:${owner}` : GROUP_STATE_KEY;
  const [disclosure, setDisclosure] = useState(() => ({
    key: selectedKey,
    expanded:
      selected ||
      ((remembered ? readGroupState(store, id) : undefined) ??
        item.collapsedByDefault === false),
  }));
  if (disclosure.key !== selectedKey)
    setDisclosure({
      key: selectedKey,
      expanded: selected || disclosure.expanded,
    });
  return {
    expanded: disclosure.expanded,
    setExpanded: (expanded) => {
      setDisclosure({ key: selectedKey, expanded });
      if (remembered) writeGroupState(store, id, expanded);
    },
  };
}

const GROUP_STATE_KEY = 'erp2.navigation.groups';

/** Which groups the person opened or closed, by route key; storage can be absent or full, so every touch is guarded. */
function readGroupState(store: string, id: string): boolean | undefined {
  try {
    const stored = JSON.parse(
      window.localStorage.getItem(store) ?? '{}',
    ) as Record<string, unknown>;
    return typeof stored[id] === 'boolean' ? stored[id] : undefined;
  } catch {
    return undefined;
  }
}

function writeGroupState(store: string, id: string, expanded: boolean): void {
  try {
    const stored = JSON.parse(
      window.localStorage.getItem(store) ?? '{}',
    ) as Record<string, unknown>;
    window.localStorage.setItem(
      store,
      JSON.stringify({ ...stored, [id]: expanded }),
    );
  } catch {
    // Nothing to remember it with: the group is closed again after a reload, as before.
  }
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
