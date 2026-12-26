import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDown, ChevronRight, Folder, Search, X } from 'lucide-react';
import { useState, type ComponentType, type ReactElement } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { capCount } from '#extensions/nocobase-inbox/use-inbox-data';

import { useCommandPalette } from '#components/command-palette';
import { IconTile } from '#components/icon-tile';
import { Button } from '#components/ui/button';
import { SidebarContent, useSidebar } from '#components/ui/sidebar';
import { toneVariables, type Tone } from '#components/tone';
import { routeTone } from '#lib/module-tone';
import { cn } from 'cn';

import {
  routeKey,
  type RouteNavigationItem,
} from '../../routing/route-navigation.js';
import {
  railTarget,
  type PhoneModule,
  type PhoneNavigationModel,
} from '../module-navigation.js';
import { NavigationMenu, type NavigationBadges } from './navigation-menu.js';

type Icon = ComponentType<{ readonly className?: string }>;

/**
 * Application change (phone navigation, docs/design/quy-hoach-erp.md màn 10, .agents/rules/shell.md#phone-navigation):
 * below 768px the shell has no rail. The sheet slides up from the bottom with:
 *
 * - a row of the subsystems, one tap to change which column shows, without navigating;
 * - a row with search, the inbox, the top-level pages (Home) and System settings;
 * - the column of the subsystem shown, the list the desktop's module sidebar shows, under the same headings.
 *   Choosing a page closes the sheet (`NavigationMenu` closes the phone's sheet on navigation).
 *
 * The sheet unmounts while closed, so every opening starts on the module holding the page on screen, or on the first.
 * Nothing here has a tooltip: a finger cannot hover.
 */
export function PhoneNavigation({
  model,
  inbox,
  work,
  label,
}: {
  readonly model: PhoneNavigationModel;
  /** The inbox page, when the application registers one, with its unread count. */
  readonly inbox?: {
    readonly path: string;
    readonly name: string;
    readonly active: boolean;
    readonly unread: number;
  };
  /** "Công việc" with how much waits there. */
  readonly work?: {
    readonly path: string;
    readonly active: boolean;
    readonly total: number;
  };
  /** The accessible name of the two rows above the column. */
  readonly label: string;
}): ReactElement {
  const { t } = useTranslation();
  const { setOpenMobile } = useSidebar();
  const search = useCommandPalette();
  // Every module but System settings is a tile of the top row.
  const tiles = model.modules.filter((module) => !module.settings);
  const settings = model.modules.find((module) => module.settings);
  const [open, setOpen] = useState<string | undefined>(model.current);
  // A module that left the navigation while open (a permission change) shows the first instead.
  const shown =
    model.modules.find((module) => module.key === open) ?? tiles[0] ?? settings;
  const unread = inbox?.unread ?? 0;
  const unreadText = capCount(unread);
  const close = () => setOpenMobile(false);
  const navigate = useNavigate();
  const badges: NavigationBadges = inbox ? { [inbox.name]: inbox.unread } : {};
  return (
    <div
      data-slot='phone-navigation'
      data-module-key={shown?.key}
      className='flex h-full w-full flex-col'
    >
      <div className='relative flex h-11 shrink-0 items-center justify-center'>
        <h2 className='sr-only'>
          {t('navigation.phoneTitle', { defaultValue: 'Navigation' })}
        </h2>
        <span aria-hidden className='h-1 w-10 rounded-full bg-sidebar-border' />
        <Button
          data-navigation-close
          aria-label={t('navigation.close', {
            defaultValue: 'Close navigation',
          })}
          className='absolute top-0 right-1 size-11 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
          onClick={close}
          size='icon'
          variant='ghost'
        >
          <X />
        </Button>
      </div>
      <nav aria-label={label} className='shrink-0'>
        <ul className='flex gap-1 overflow-x-auto border-b border-sidebar-border px-2 pb-2'>
          {tiles.map((module) => (
            <ModuleTile
              key={module.key}
              module={module}
              shown={module === shown}
              onShow={() => {
                setOpen(module.key);
                // A subsystem with no overview for this viewer opens its first page at once.
                if (module.item.route.componentLoader) return;
                const target = railTarget(module.item);
                if (!target) return;
                close();
                void navigate(target.path);
              }}
            />
          ))}
        </ul>
        <div className='flex items-center gap-1 border-b border-sidebar-border px-2'>
          <div className='min-w-0 flex-1'>
            {search ? (
              <button
                type='button'
                className={cn(SHORTCUT, 'w-full justify-start')}
                onClick={() => {
                  close();
                  search.open();
                }}
              >
                <Search aria-hidden className='size-4 shrink-0' />
                <span className='truncate'>{t('search.open')}</span>
              </button>
            ) : null}
          </div>
          {inbox ? (
            <Link
              to={inbox.path}
              aria-current={inbox.active ? 'page' : undefined}
              aria-label={
                unread > 0
                  ? t('navigation.inboxUnread', {
                      total: unreadText,
                      defaultValue: `Inbox, ${unreadText} unread`,
                    })
                  : undefined
              }
              className={SHORTCUT}
              onClick={close}
            >
              {t('navigation.inbox', { defaultValue: 'Inbox' })}
              {unread > 0 ? (
                <span
                  aria-hidden
                  className='rounded-full bg-primary px-1.5 text-xs leading-5 font-semibold text-primary-foreground tabular-nums'
                >
                  {unreadText}
                </span>
              ) : null}
            </Link>
          ) : null}
          {work ? (
            <Link
              to={work.path}
              aria-current={work.active ? 'page' : undefined}
              aria-label={
                work.total > 0
                  ? t('navigation.workCount', { total: capCount(work.total) })
                  : undefined
              }
              className={SHORTCUT}
              onClick={close}
            >
              {t('navigation.work')}
              {work.total > 0 ? (
                <span
                  aria-hidden
                  className='rounded-full bg-tone-rose-foreground px-1.5 text-xs leading-5 font-semibold text-card tabular-nums'
                >
                  {capCount(work.total)}
                </span>
              ) : null}
            </Link>
          ) : null}
          {model.pages.map((item) => (
            <PageShortcut
              key={routeKey(item.route)}
              item={item}
              selectedKey={model.selectedKey}
              onNavigate={close}
            />
          ))}
          {settings ? (
            <SettingsShortcut
              module={settings}
              shown={settings === shown}
              onShow={() => setOpen(settings.key)}
            />
          ) : null}
        </div>
      </nav>
      {shown ? <ModuleColumn module={shown} badges={badges} /> : null}
    </div>
  );
}

/** One subsystem of the top row: its icon over its name, in its tone while its column shows. */
function ModuleTile({
  module,
  shown,
  onShow,
}: {
  readonly module: PhoneModule;
  readonly shown: boolean;
  readonly onShow: () => void;
}): ReactElement {
  const title = useItemTitle(module.item);
  const Icon = module.item.route.navigation?.icon ?? Folder;
  return (
    <li className='min-w-16 flex-1'>
      <button
        type='button'
        data-module-key={module.key}
        aria-pressed={shown}
        style={shown ? toneVariables(routeTone(module.item.route)) : undefined}
        className={cn(
          'flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-lg px-1 text-xs leading-4 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring',
          shown
            ? 'bg-(--tone-current-surface) font-semibold text-(--tone-current-foreground)'
            : 'text-muted-foreground',
        )}
        onClick={onShow}
      >
        <Icon aria-hidden className='size-5' />
        <span className='max-w-full truncate'>{title}</span>
      </button>
    </li>
  );
}

/** A top-level page (Home): a link, marked while it is the page on screen. */
function PageShortcut({
  item,
  selectedKey,
  onNavigate,
}: {
  readonly item: RouteNavigationItem;
  readonly selectedKey: string | undefined;
  readonly onNavigate: () => void;
}): ReactElement | null {
  const title = useItemTitle(item);
  const target = railTarget(item);
  if (!target) return null;
  return (
    <Link
      to={target.path}
      aria-current={routeKey(target) === selectedKey ? 'page' : undefined}
      className={SHORTCUT}
      onClick={onNavigate}
    >
      {title}
    </Link>
  );
}

/** System settings: shows its column in place of a subsystem's. */
function SettingsShortcut({
  module,
  shown,
  onShow,
}: {
  readonly module: PhoneModule;
  readonly shown: boolean;
  readonly onShow: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <button
      type='button'
      data-module-key={module.key}
      aria-pressed={shown}
      className={SHORTCUT}
      onClick={onShow}
    >
      {/* The full name would leave the search entry no room. */}
      {t('moduleMap.settingsShort')}
    </button>
  );
}

/** The pages of the module shown. */
function ModuleColumn({
  module,
  badges,
}: {
  readonly module: PhoneModule;
  readonly badges: NavigationBadges;
}): ReactElement {
  const { pathname } = useLocation();
  const atHome = pathname === module.item.route.path;
  const title = useItemTitle(module.item);
  const { setOpenMobile } = useSidebar();
  return (
    <SidebarContent key={module.key} className='app-navigation pt-1'>
      <NavigationMenu
        items={module.entries}
        label={title}
        selectedKey={module.selectedKey}
        badges={badges}
        lead={
          // System settings has a page of its own, which its name leads to; a subsystem lists it as "Tổng quan".
          module.settings ? (
            <Link
              to={module.item.route.path}
              aria-current={atHome ? 'page' : undefined}
              className='mx-2 mb-1 flex min-h-11 items-center justify-between gap-2 rounded-md px-2 text-sm font-semibold outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring aria-[current=page]:bg-sidebar-primary aria-[current=page]:text-sidebar-primary-foreground'
              onClick={() => setOpenMobile(false)}
            >
              <span className='truncate'>{title}</span>
              <ChevronRight
                aria-hidden
                className='size-4 shrink-0 opacity-60'
              />
            </Link>
          ) : null
        }
      />
    </SidebarContent>
  );
}

/** What the phone's header shows of the place on screen. */
export interface PhoneNavigationCurrent {
  /** The module's title, translated; empty outside every module. */
  readonly title: string;
  readonly icon?: Icon;
  readonly tone: Tone;
  /** Unread messages wait in the inbox: a dot on the button, since a phone shows no rail. */
  readonly unread?: boolean;
}

/**
 * The header's way into navigation on a phone, in place of the sidebar button: the tile of the module on screen (its
 * icon in its tone) with a chevron, or a neutral menu tile outside every module. A dot marks unread messages. No
 * tooltip. Its inner spacing is tight (2026-11-22) so the page title beside it has room on a 390px phone.
 */
export function PhoneNavigationButton({
  current,
}: {
  readonly current: PhoneNavigationCurrent;
}): ReactElement {
  const { t } = useTranslation();
  const { openMobile, toggleSidebar } = useSidebar();
  const name = current.title
    ? t('navigation.openAt', {
        module: current.title,
        defaultValue: `Open navigation, in ${current.title}`,
      })
    : t('navigation.open', { defaultValue: 'Open navigation' });
  return (
    <Button
      variant='ghost'
      data-slot='phone-navigation-button'
      aria-label={
        current.unread
          ? `${name}, ${t('navigation.unreadMessages', { defaultValue: 'unread messages waiting' })}`
          : name
      }
      aria-haspopup='dialog'
      aria-expanded={openMobile}
      className='relative h-11 shrink-0 gap-0.5 pr-1 pl-1 text-muted-foreground hover:text-foreground'
      onClick={toggleSidebar}
    >
      <IconTile icon={current.icon ?? Folder} tone={current.tone} />
      <ChevronDown aria-hidden className='size-4' />
      {current.unread ? (
        <span
          aria-hidden
          data-slot='phone-navigation-dot'
          className='absolute top-1 left-8 size-2.5 rounded-full bg-primary ring-2 ring-background'
        />
      ) : null}
    </Button>
  );
}

// The second row's entries: at least 44px whatever the pointer.
const SHORTCUT =
  'inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg px-1.5 text-sm whitespace-nowrap text-muted-foreground outline-none hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring aria-[current=page]:font-semibold aria-[current=page]:text-sidebar-foreground aria-pressed:font-semibold aria-pressed:text-sidebar-foreground';

function useItemTitle(item: RouteNavigationItem): string {
  const { t } = useTranslation(item.route.packageName);
  const title = item.route.navigation?.title ?? '';
  return t(title, { defaultValue: title });
}
