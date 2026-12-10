import { useTranslation } from '@nocobase/i18n/client';
import { Inbox, Search } from 'lucide-react';
import { resolveAssetUrl } from '@nocobase/app-client';
import { capCount } from '#extensions/nocobase-inbox/use-inbox-data';
import {
  Fragment,
  memo,
  useMemo,
  useState,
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
import { declaredTone, SHELL_PAGE_TONES } from '#lib/module-tone';

import {
  routeKey,
  type RouteNavigationItem,
} from '../../routing/route-navigation.js';
import { containsSelection, railTarget } from '../module-navigation.js';

/**
 * Application change: the first tier of the two-tier shell (docs/design/sidebar.md). From the top: the application's
 * mark (home), the inbox, a hairline, then System settings first, where Frappe's desk keeps its Setup module, and one
 * icon per module or top-level page. The account menu sits at the header's right (`HeaderActions`). Every icon names
 * itself in a tooltip and to assistive technology.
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
  rail,
  selectedKey,
  settings = [],
  settingsMenu,
}: {
  /** System settings' categories and pages, for its panel (`settingsSidebar`). */
  readonly settingsMenu?: {
    readonly items: readonly RouteNavigationItem[];
    readonly selectedKey: string | undefined;
  };
  readonly rail: readonly RouteNavigationItem[];
  /** System settings: the first icon under the hairline, where Frappe's desk keeps its Setup module. */
  readonly settings?: readonly RouteNavigationItem[];
  readonly selectedKey: string | undefined;
  /** The inbox page, when the application registers one, with what waits there. */
  readonly inbox?: {
    readonly path: string;
    readonly active: boolean;
    readonly unread: number;
  };
}): ReactElement {
  const { t } = useTranslation();
  const search = useCommandPalette();
  const unreadText = capCount(inbox?.unread ?? 0);
  const flyout = useModuleFlyout();
  // The same array across renders, so a drawn panel is not drawn again (`FlyoutContent`).
  const categories = useMemo(
    () =>
      (settingsMenu?.items ?? []).filter((group) => group.children.length > 0),
    [settingsMenu?.items],
  );
  // What each cell's panel lists: a module's groups, or the settings categories. A lone page has no panel.
  const panels = new Map(
    [
      ...settings.map((item) => ({
        item,
        groups: categories,
        selectedKey: settingsMenu?.selectedKey,
      })),
      ...rail.map((item) => ({ item, groups: item.children, selectedKey })),
    ]
      .filter((panel) => panel.groups.length > 0)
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
    />
  );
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
            dot={inbox.unread > 0}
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
          <div aria-hidden className='app-rail-divider' />
        </>
      ) : null}
      <nav
        aria-label={t('navigation.modules', { defaultValue: 'Modules' })}
        className='app-rail-list'
      >
        {settings.map((item) => (
          <Fragment key={routeKey(item.route)}>{entry(item)}</Fragment>
        ))}
        {rail.map((item) => (
          <Fragment key={routeKey(item.route)}>
            {item.startGroup ? (
              <div aria-hidden className='app-rail-divider' />
            ) : null}
            {entry(item)}
          </Fragment>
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

/** The application's mark, linking home: the Superb logo (its own purple tile) at the rail's 32px cell. */
export function RailBrand(): ReactElement {
  const { t } = useTranslation();
  return (
    <RailLink
      brand
      label={t('navigation.homeLink', { defaultValue: 'Go to the home page' })}
      to='/'
    >
      <img
        alt=''
        aria-hidden
        className='size-full rounded-lg object-contain'
        src={resolveAssetUrl('/assets/logo-mark.png')}
      />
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
}: {
  readonly item: RouteNavigationItem;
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
      side={side}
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
    </RailLink>
  );
});

function RailLink({
  active = false,
  brand = false,
  cell,
  children,
  current = false,
  dot = false,
  label,
  side = 'right',
  tone,
  to,
}: {
  readonly active?: boolean;
  readonly brand?: boolean;
  /** The handlers of a cell with a panel; its tooltip then shows for the keyboard only. */
  readonly cell?: FlyoutCellProps;
  readonly children: ReactNode;
  /** The link opens the page on screen, not just the module holding it. */
  readonly current?: boolean;
  readonly dot?: boolean;
  readonly label: string;
  readonly side?: 'right' | 'bottom';
  /** The entry's identity tone, drawn only while it is the open module (`data-active`). */
  readonly tone?: Tone;
  readonly to: string;
}): ReactElement {
  // The panel names itself, so a pointer gets no tooltip over it; keyboard focus opens no panel and gets the name.
  const [focused, setFocused] = useState(false);
  return (
    <Tooltip
      {...(cell
        ? {
            open: focused && !cell['aria-expanded'],
            onOpenChange: () => {},
          }
        : {})}
    >
      <TooltipTrigger
        render={
          <Link
            {...cell}
            onBlur={() => setFocused(false)}
            onFocus={(event) =>
              setFocused(isKeyboardFocus(event.currentTarget))
            }
            aria-current={current ? 'page' : active ? 'true' : undefined}
            aria-label={label}
            className='app-rail-item'
            data-active={active || undefined}
            data-brand={brand || undefined}
            data-tone={tone}
            style={tone ? toneVariables(tone) : undefined}
            to={to}
          />
        }
      >
        {children}
        {dot ? <span aria-hidden className='app-rail-dot' /> : null}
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
