import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Folder,
  Inbox,
  X,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';
import { capCount } from '#extensions/nocobase-inbox/use-inbox-data';

import { IconTile } from '#components/icon-tile';
import { Button } from '#components/ui/button';
import { SidebarContent, useSidebar } from '#components/ui/sidebar';
import type { Tone } from '#components/tone';
import { routeTone, SHELL_PAGE_TONES } from '#lib/module-tone';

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
 * Application change (phone navigation, docs/design/sidebar.md "Điện thoại: hai tầng", .agents/rules/shell.md#phone-
 * navigation): below 768px the shell has no rail, and the sheet used to list every page of every module in one column.
 * It now has the desktop's two tiers.
 *
 * - Tier 1: the top-level pages (Home) and the inbox as links, then every module, System settings first, each a row
 *   that drills in without navigating.
 * - Tier 2: one module's pages, the list the desktop's module sidebar shows, under a back button and the module's
 *   title. Choosing a page closes the sheet (`NavigationMenu` closes the phone's sheet on navigation).
 *
 * The sheet unmounts while closed, so every opening starts on the module holding the page on screen, or on tier 1
 * outside every module. Escape closes the whole sheet. Nothing here has a tooltip: a finger cannot hover, and the brand
 * mark's tooltip used to pop up over the sheet as it opened.
 */
export function PhoneNavigation({
  model,
  inbox,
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
  /** The accessible name of tier 1's list. */
  readonly label: string;
}): ReactElement {
  const [open, setOpen] = useState<string | undefined>(model.current);
  // Where focus goes after a change of tier: tier 2's back button, or the tier-1 row of the module just left.
  const [focus, setFocus] = useState<string | undefined>(undefined);
  // A module that left the navigation while open (a permission change) shows tier 1 instead.
  const module = model.modules.find((entry) => entry.key === open);
  return module ? (
    <ModuleTier
      key={module.key}
      module={module}
      inbox={inbox}
      focusBack={focus === 'back'}
      onBack={() => {
        setFocus(module.key);
        setOpen(undefined);
      }}
    />
  ) : (
    <RootTier
      model={model}
      inbox={inbox}
      label={label}
      focusRow={focus}
      onOpenModule={(key) => {
        setFocus('back');
        setOpen(key);
      }}
    />
  );
}

/** Tier 1: the top-level pages and the inbox, then every module the viewer may open. */
function RootTier({
  model,
  inbox,
  label,
  focusRow,
  onOpenModule,
}: {
  readonly model: PhoneNavigationModel;
  readonly inbox?: {
    readonly path: string;
    readonly active: boolean;
    readonly unread: number;
  };
  readonly label: string;
  readonly focusRow: string | undefined;
  readonly onOpenModule: (key: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { setOpenMobile } = useSidebar();
  const listRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!focusRow) return;
    listRef.current
      ?.querySelector<HTMLElement>(
        `[data-module-key="${CSS.escape(focusRow)}"]`,
      )
      ?.focus();
  }, [focusRow]);
  const unread = inbox?.unread ?? 0;
  const unreadText = capCount(unread);
  const close = () => setOpenMobile(false);
  return (
    <div data-slot='phone-navigation' data-tier='root' className={TIER}>
      <TierHeader>
        <h2 className='min-w-0 flex-1 px-2 text-[17px] leading-6 font-semibold'>
          {t('navigation.phoneTitle', { defaultValue: 'Navigation' })}
        </h2>
      </TierHeader>
      <SidebarContent className='px-3 pb-4'>
        <nav ref={listRef} aria-label={label}>
          <ul className={LIST}>
            {model.pages.map((item) => (
              <PageRow
                key={routeKey(item.route)}
                item={item}
                selectedKey={model.selectedKey}
                onNavigate={close}
              />
            ))}
            {inbox ? (
              <li>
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
                  data-active={inbox.active || undefined}
                  className={ROW}
                  onClick={close}
                >
                  <IconTile icon={Inbox} tone={SHELL_PAGE_TONES.inbox} />
                  <span className={ROW_LABEL}>
                    {t('navigation.inbox', { defaultValue: 'Inbox' })}
                  </span>
                  {unread > 0 ? (
                    <span
                      aria-hidden
                      className='shrink-0 rounded-full bg-primary px-1.5 text-xs leading-5 font-semibold text-primary-foreground tabular-nums'
                    >
                      {unreadText}
                    </span>
                  ) : null}
                </Link>
              </li>
            ) : null}
          </ul>
          {model.modules.length > 0 ? (
            <section aria-labelledby='phone-navigation-modules'>
              <h3
                id='phone-navigation-modules'
                className='mt-3 mb-1 px-2 text-xs leading-5 font-medium text-sidebar-foreground/60'
              >
                {t('navigation.modules', { defaultValue: 'Modules' })}
              </h3>
              <ul className={LIST}>
                {model.modules.map((module) => (
                  <ModuleRow
                    key={module.key}
                    module={module}
                    current={module.key === model.current}
                    onOpen={() => onOpenModule(module.key)}
                  />
                ))}
              </ul>
            </section>
          ) : null}
        </nav>
      </SidebarContent>
    </div>
  );
}

/** Tier 2: one module's pages under a back button and the module's title. */
function ModuleTier({
  module,
  inbox,
  focusBack,
  onBack,
}: {
  readonly module: PhoneModule;
  readonly inbox?: { readonly name: string; readonly unread: number };
  /** Drilled in from tier 1, so focus follows to the back button. */
  readonly focusBack: boolean;
  readonly onBack: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const title = useItemTitle(module.item);
  const backRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusBack) backRef.current?.focus();
  }, [focusBack]);
  const badges: NavigationBadges = inbox ? { [inbox.name]: inbox.unread } : {};
  return (
    <div
      data-slot='phone-navigation'
      data-tier='module'
      data-module-key={module.key}
      // Application change (owner, 2026-11-22): a module's menu appears at once, without sliding in, as on the desktop.
      className={TIER}
    >
      <TierHeader>
        <Button
          ref={backRef}
          variant='ghost'
          aria-label={t('navigation.backToModules', {
            defaultValue: 'Back to all modules',
          })}
          className='h-11 gap-1 pr-3 pl-1.5 text-[15px] font-medium text-sidebar-foreground hover:bg-sidebar-accent'
          onClick={onBack}
        >
          <ChevronLeft aria-hidden className='size-5' />
          {t('navigation.modules', { defaultValue: 'Modules' })}
        </Button>
        <span className='flex-1' />
      </TierHeader>
      <div className='flex shrink-0 items-center gap-3 px-4 pt-1 pb-3'>
        <IconTile
          icon={module.item.route.navigation?.icon ?? Folder}
          tone={routeTone(module.item.route)}
        />
        <h2 className='min-w-0 flex-1 text-[17px] leading-6 font-semibold break-words'>
          {title}
        </h2>
      </div>
      <SidebarContent className='app-navigation'>
        <NavigationMenu
          items={module.entries}
          label={title}
          selectedKey={module.selectedKey}
          sections={module.sections}
          badges={badges}
        />
      </SidebarContent>
    </div>
  );
}

/** The sheet's top row: the tier's own controls on the left, the close button on the right. */
function TierHeader({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const { setOpenMobile } = useSidebar();
  return (
    <div className='flex h-14 shrink-0 items-center gap-2 px-2'>
      {children}
      <Button
        data-navigation-close
        aria-label={t('navigation.close', { defaultValue: 'Close navigation' })}
        className='size-11 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
        onClick={() => setOpenMobile(false)}
        size='icon'
        variant='ghost'
      >
        <X />
      </Button>
    </div>
  );
}

/** A top-level page (Home): a link, marked while it is the page on screen. */
function PageRow({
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
  const selected = routeKey(target) === selectedKey;
  return (
    <li>
      <Link
        to={target.path}
        aria-current={selected ? 'page' : undefined}
        data-active={selected || undefined}
        className={ROW}
        onClick={onNavigate}
      >
        <IconTile
          icon={item.route.navigation?.icon ?? Folder}
          tone={routeTone(item.route)}
        />
        <span className={ROW_LABEL}>{title}</span>
      </Link>
    </li>
  );
}

/** A module: a button that opens its tier 2, marked while the page on screen belongs to it. */
function ModuleRow({
  module,
  current,
  onOpen,
}: {
  readonly module: PhoneModule;
  readonly current: boolean;
  readonly onOpen: () => void;
}): ReactElement {
  const title = useItemTitle(module.item);
  return (
    <li>
      <button
        type='button'
        data-module-key={module.key}
        aria-current={current ? 'true' : undefined}
        data-active={current || undefined}
        className={ROW}
        onClick={onOpen}
      >
        <IconTile
          icon={module.item.route.navigation?.icon ?? Folder}
          tone={routeTone(module.item.route)}
        />
        <span className={ROW_LABEL}>{title}</span>
        <ChevronRight
          aria-hidden
          className='size-4 shrink-0 text-muted-foreground'
        />
      </button>
    </li>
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

// Tier-1 rows: at least 44px whatever the pointer, a 32px tone tile, the label wrapping rather than cut, the row on
// screen marked as the second tier marks its entry (white cell, hairline, weight 600).
const TIER = 'flex h-full w-full flex-col';
const LIST = 'flex flex-col gap-0.5';
const ROW =
  'flex min-h-11 w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-[15px] leading-5 text-sidebar-foreground transition-colors outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring data-active:bg-sidebar-primary data-active:font-semibold data-active:text-sidebar-primary-foreground data-active:shadow-[inset_0_0_0_1px_var(--sidebar-border)]';
const ROW_LABEL = 'min-w-0 flex-1 break-words';

function useItemTitle(item: RouteNavigationItem): string {
  const { t } = useTranslation(item.route.packageName);
  const title = item.route.navigation?.title ?? '';
  return t(title, { defaultValue: title });
}
