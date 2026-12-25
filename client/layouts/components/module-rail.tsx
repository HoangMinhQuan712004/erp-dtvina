import { useTranslation } from '@nocobase/i18n/client';
import { Inbox, ListChecks, Search } from 'lucide-react';
import { BrandLogo } from '#components/brand-logo';
import { capCount } from '#extensions/nocobase-inbox/use-inbox-data';
import {
  Fragment,
  memo,
  useState,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';
import { Kbd } from '#components/ui/kbd';
import { useCommandPalette } from '#components/command-palette';
import { ModuleFlyout } from '#components/module-flyout';
import { toneVariables, type Tone } from '#components/tone';
import {
  useModuleFlyout,
  type FlyoutCellHandlers,
  type FlyoutCellProps,
} from '#hooks/use-module-flyout';
import { EMPTY_ARRAY } from '#lib/constants';
import { declaredTone, SHELL_PAGE_TONES } from '#lib/module-tone';
import { openState } from '#lib/subsystem';

import {
  routeKey,
  type RouteNavigationItem,
} from '../../routing/route-navigation.js';
import { containsSelection, railTarget } from '../module-navigation.js';
import { useModuleDrawer } from './app-sidebar.js';

/**
 * Application change: the first tier of the two-tier shell (docs/design/sidebar.md). From the top: the application's
 * mark (home), search, the inbox, the top-level pages (Home), a hairline, the subsystems, and System settings at the
 * bottom (docs/design/quy-hoach-erp.md). The account menu sits at the header's right (`HeaderActions`). Every icon names
 * itself in a tooltip and to assistive technology; a subsystem's cell also writes its name under the icon (mockup màn
 * 2 of docs/design/quy-hoach-erp.md).
 *
 * A cell other than the one on screen opens its panel on hover (L10). Where the module sidebar is not docked, a tap
 * opens that cell's column in the drawer.
 *
 * Application change (phase 6l, docs/design/sidebar.md "Tìm kiếm chung"): a search button under the mark opens the
 * command palette, the same as Ctrl+K. It shows when the rail sits inside `CommandPaletteProvider` (the App layout); a
 * phone has no rail, and the header carries the same button there (`CommandPaletteButton` in `app-layout.tsx`).
 *
 * Application change (visual-language.md, bước 3, "Đã chốt khi bắt đầu bước 3"): the open module's cell takes the
 * module's identity tone (its surface, foreground and border, through `toneVariables` and `.app-rail-item[data-tone]`
 * in `client/styles.css`); every other cell stays grey, so colour sits where the person is and the rail does not turn
 * into a rainbow. The tone is the one the route declares (`withTone`, `#lib/module-tone`); the inbox, which declares
 * no navigation, takes `SHELL_PAGE_TONES.inbox`. The template's rail had no colour per entry.
 */
export function ModuleRail({
  inbox,
  work,
  rail,
  selectedKey,
  settings = [],
  settingsMenu,
}: {
  /** System settings' groups and pages, for its panel (`settingsSidebar`). */
  readonly settingsMenu?: {
    readonly groups: readonly RouteNavigationItem[];
    readonly selectedKey: string | undefined;
  };
  readonly rail: readonly RouteNavigationItem[];
  /** System settings: the icon at the bottom. */
  readonly settings?: readonly RouteNavigationItem[];
  readonly selectedKey: string | undefined;
  /** The inbox page, when the application registers one, with what waits there. */
  readonly inbox?: {
    readonly path: string;
    readonly active: boolean;
    readonly unread: number;
  };
  /** "Công việc", under the inbox, with how much waits there. */
  readonly work?: {
    readonly path: string;
    readonly active: boolean;
    readonly total: number;
  };
}): ReactElement {
  const { t } = useTranslation();
  const search = useCommandPalette();
  const unreadText = capCount(inbox?.unread ?? 0);
  const drawer = useModuleDrawer();
  const openDrawer = drawer.docked ? undefined : drawer.openFor;
  const flyout = useModuleFlyout(openDrawer);
  // What each cell's panel lists: a module's groups, or System settings'. A lone page has no panel.
  const panels = new Map(
    [
      ...settings.map((item) => ({
        item,
        // The same array across renders, so a drawn panel is not drawn again (`FlyoutContent`).
        groups: settingsMenu?.groups ?? EMPTY_ARRAY,
        selectedKey: settingsMenu?.selectedKey,
      })),
      ...rail.map((item) => ({ item, groups: item.children, selectedKey })),
    ]
      // The cell on screen has its column beside it already.
      .filter(
        (panel) =>
          panel.groups.length > 0 &&
          !containsSelection(panel.item, selectedKey),
      )
      .map((panel) => [routeKey(panel.item.route), panel] as const),
  );
  const entry = (item: RouteNavigationItem) => (
    <RailEntry
      item={item}
      selectedKey={selectedKey}
      flyoutCell={
        panels.has(routeKey(item.route)) ? flyout.cellProps : undefined
      }
      expanded={flyout.open?.key === routeKey(item.route)}
      onOpenColumn={
        item.children.length > 0 && containsSelection(item, selectedKey)
          ? openDrawer
          : undefined
      }
    />
  );
  const pages = rail.filter((item) => !item.subsystem);
  const subsystems = rail.filter((item) => item.subsystem);
  return (
    <div data-slot='app-rail' className='app-rail'>
      <div className='app-rail-top'>
        <RailBrand />
      </div>
      {search ? (
        <RailSearch onOpen={search.open} shortcut={search.shortcut} />
      ) : null}
      {inbox ? (
        <>
          <RailLink
            active={inbox.active}
            current={inbox.active}
            count={inbox.unread > 0 ? unreadText : undefined}
            tone={SHELL_PAGE_TONES.inbox}
            label={
              inbox.unread > 0
                ? t('navigation.inboxUnread', {
                    total: unreadText,
                    defaultValue: `Inbox, ${unreadText} unread`,
                  })
                : t('navigation.inbox', { defaultValue: 'Inbox' })
            }
            to={inbox.path}
          >
            <Inbox aria-hidden />
          </RailLink>
        </>
      ) : null}
      {work ? (
        <RailLink
          active={work.active}
          current={work.active}
          count={work.total > 0 ? capCount(work.total) : undefined}
          tone='blue'
          label={
            work.total > 0
              ? t('navigation.workCount', { total: capCount(work.total) })
              : t('navigation.work')
          }
          to={work.path}
        >
          <ListChecks aria-hidden />
        </RailLink>
      ) : null}
      <nav
        aria-label={t('navigation.modules', { defaultValue: 'Modules' })}
        className='app-rail-list'
      >
        {pages.map((item) => (
          <Fragment key={routeKey(item.route)}>{entry(item)}</Fragment>
        ))}
        {subsystems.length > 0 ? (
          <div aria-hidden className='app-rail-divider' />
        ) : null}
        {subsystems.map((item) => (
          <Fragment key={routeKey(item.route)}>{entry(item)}</Fragment>
        ))}
        {settings.map((item) => (
          <div key={routeKey(item.route)} className='mt-auto'>
            {entry(item)}
          </div>
        ))}
      </nav>
      {/* Keyed by cell, so the panel prepared hidden is the one that shows. */}
      {[flyout.open, flyout.prepared].map((place) => {
        const panel = place ? panels.get(place.key) : undefined;
        return place && panel ? (
          <ModuleFlyout
            key={place.key}
            flyout={flyout}
            anchor={place.anchor}
            shown={place === flyout.open}
            {...panel}
          />
        ) : null;
      })}
    </div>
  );
}

/** The application's mark, linking home: the diamond 46px wide, or the company's own logo in a 32px tile. */
export function RailBrand(): ReactElement {
  const { t } = useTranslation();
  return (
    <RailLink
      brand
      label={t('navigation.homeLink', { defaultValue: 'Go to the home page' })}
      to='/'
    >
      <BrandLogo size='rail' />
    </RailLink>
  );
}

/** The rail's search button: a button, not a link, since it opens the palette over the current page. */
function RailSearch({
  onOpen,
  shortcut,
}: {
  readonly onOpen: () => void;
  readonly shortcut: string;
}): ReactElement {
  const { t } = useTranslation();
  const label = t('search.open');
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type='button'
            aria-label={label}
            aria-keyshortcuts='Control+K Meta+K'
            aria-haspopup='dialog'
            className='app-rail-item'
            onClick={onOpen}
          />
        }
      >
        <Search aria-hidden />
      </TooltipTrigger>
      <TooltipContent side='right' sideOffset={8}>
        <span className='flex items-center gap-2'>
          {label}
          <Kbd>{shortcut}</Kbd>
        </span>
      </TooltipContent>
    </Tooltip>
  );
}

export const RailEntry = memo(function RailEntry({
  item,
  selectedKey,
  side = 'right',
  flyoutCell,
  expanded = false,
  onOpenColumn,
}: {
  readonly item: RouteNavigationItem;
  /** Opens the cell's column in the drawer instead of navigating, for the module on screen. */
  readonly onOpenColumn?: (key: string) => void;
  readonly selectedKey: string | undefined;
  /** The rail's panel handlers, for a cell that opens one. */
  readonly flyoutCell?: (key: string) => FlyoutCellHandlers;
  readonly expanded?: boolean;
  /** Where the tooltip opens: beside the rail, or below an icon in the header. */
  readonly side?: 'right' | 'bottom';
}): ReactElement | null {
  const { t } = useTranslation(item.route.packageName);
  const title = item.route.navigation?.title ?? '';
  const label = t(title, { defaultValue: title });
  const target = railTarget(item);
  // A one-word name wider than the rail is cut mid-word, so a locale may give a shorter caption (`<title>Rail`, #174);
  // the tooltip and the accessible name keep the full one.
  const caption = t(`${title}Rail`, { defaultValue: label });
  if (!target) return null;
  const Icon = item.route.navigation?.icon;
  return (
    <RailLink
      active={containsSelection(item, selectedKey)}
      current={routeKey(target) === selectedKey}
      cell={
        flyoutCell
          ? { ...flyoutCell(routeKey(item.route)), 'aria-expanded': expanded }
          : undefined
      }
      label={label}
      captioned={Boolean(item.subsystem)}
      onClick={
        onOpenColumn
          ? (event) => {
              event.preventDefault();
              onOpenColumn(routeKey(item.route));
            }
          : undefined
      }
      side={side}
      state={item.subsystem ? openState(item.subsystem) : undefined}
      tone={declaredTone(item.route)}
      to={target.path}
    >
      {Icon ? (
        <Icon aria-hidden />
      ) : (
        <span aria-hidden className='app-rail-initial'>
          {initialOf(label)}
        </span>
      )}
      {item.subsystem ? (
        <span aria-hidden className='app-rail-label'>
          {caption}
        </span>
      ) : null}
    </RailLink>
  );
});

function RailLink({
  active = false,
  brand = false,
  captioned = false,
  cell,
  children,
  count,
  current = false,
  dot = false,
  label,
  onClick,
  side = 'right',
  state,
  tone,
  to,
}: {
  readonly active?: boolean;
  readonly brand?: boolean;
  /** The cell writes its name under the icon. */
  readonly captioned?: boolean;
  /** The handlers of a cell with a panel; its tooltip then shows for the keyboard only. */
  readonly cell?: FlyoutCellProps;
  readonly children: ReactNode;
  /** The link opens the page on screen, not just the module holding it. */
  readonly current?: boolean;
  readonly dot?: boolean;
  /** A number on the icon's corner: what waits behind it. */
  readonly count?: string | undefined;
  readonly label: string;
  readonly onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
  readonly side?: 'right' | 'bottom';
  readonly state?: unknown;
  /** The entry's identity tone, drawn only while it is the open module (`data-active`). */
  readonly tone?: Tone;
  readonly to: string;
}): ReactElement {
  // The panel names itself, so a pointer gets no tooltip over it; keyboard focus opens no panel and gets the name.
  const [focused, setFocused] = useState(false);
  const [hinted, setHinted] = useState(false);
  return (
    // Always controlled: a cell gains and loses its panel as the module on screen changes.
    <Tooltip
      open={cell ? focused && !cell['aria-expanded'] : hinted}
      onOpenChange={setHinted}
    >
      <TooltipTrigger
        render={
          <Link
            {...cell}
            {...(onClick ? { onClick } : {})}
            state={state}
            onBlur={() => setFocused(false)}
            onFocus={(event) =>
              setFocused(isKeyboardFocus(event.currentTarget))
            }
            aria-current={current ? 'page' : active ? 'true' : undefined}
            aria-label={label}
            className='app-rail-item'
            data-active={active || undefined}
            data-brand={brand || undefined}
            data-captioned={captioned || undefined}
            data-tone={tone}
            style={tone ? toneVariables(tone) : undefined}
            to={to}
          />
        }
      >
        {children}
        {dot ? <span aria-hidden className='app-rail-dot' /> : null}
        {count ? (
          <span aria-hidden className='app-rail-count'>
            {count}
          </span>
        ) : null}
      </TooltipTrigger>
      <TooltipContent side={side} sideOffset={8}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

/** `:focus-visible`, where the environment knows it. */
function isKeyboardFocus(element: Element): boolean {
  try {
    return element.matches(':focus-visible');
  } catch {
    return false;
  }
}

function initialOf(text: string): string {
  return (Array.from(text.trim())[0] ?? '·').toLocaleUpperCase();
}
