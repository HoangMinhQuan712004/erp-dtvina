import { useTranslation } from '@nocobase/i18n/client';
import { PanelLeft, X } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link, useLocation } from 'react-router';
import { cn } from 'cn';

import { Button } from '#components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '#components/ui/sheet';
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarProvider,
  SidebarRail,
  useSidebar,
} from '#components/ui/sidebar';
import { TooltipProvider } from '#components/ui/tooltip';

import { useSidebarPreference } from '../use-sidebar-preference.js';
import { ExpandedNavigation } from './navigation-menu.js';
import {
  PhoneNavigationButton,
  type PhoneNavigationCurrent,
} from './phone-navigation.js';

// The layouts compose shadcn's Sidebar without editing `components/ui/sidebar.tsx`, so the primitive stays as the
// shadcn CLI writes it and can be updated from the registry. Everything the template needs differently is done here.

/**
 * The page keeps at least this much width beside a docked module sidebar (Application change, tablet layout,
 * .agents/rules/shell.md#tablet-layout), so the sidebar docks from a 1280px window up. Below that (an iPad in either
 * orientation, a 1024px window) docking would push pages into their narrow layouts (a 1080px iPad kept only 798px), so
 * the rail stays and the module's list opens in a drawer from the header button.
 */
const MIN_CONTENT_WIDTH = 998;
/** The expanded two-tier width in rem plus its two hairlines, as `--sidebar-width` below. */
const DOCKED_SIDEBAR_REM = 3.5 + 14;
const DOCKED_SIDEBAR_HAIRLINES = 2;

// The root font size is read once and again only after the window resizes or the root's own attributes change (the
// density switch sets them). `useSyncExternalStore` asks for the snapshot on every render, and `getComputedStyle` right
// after the DOM changed forces a style recalculation: switching language drew the shell several times and this call
// alone took about 130ms of it (perf-client4a, docs/design/perf-client.md section 12).
let rootRem: number | null = null;

function dockedSnapshot(): boolean {
  if (typeof window === 'undefined') return true;
  rootRem ??=
    Number.parseFloat(getComputedStyle(document.documentElement).fontSize) ||
    16;
  return (
    window.innerWidth -
      (DOCKED_SIDEBAR_REM * rootRem + DOCKED_SIDEBAR_HAIRLINES) >=
    MIN_CONTENT_WIDTH
  );
}

function subscribeToWidth(notify: () => void): () => void {
  const changed = (): void => {
    rootRem = null;
    notify();
  };
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'data-theme'],
  });
  window.addEventListener('resize', changed);
  return () => {
    observer.disconnect();
    window.removeEventListener('resize', changed);
  };
}

/** Whether the open module's sidebar fits beside the page, leaving it `MIN_CONTENT_WIDTH`. */
function useModuleSidebarDocked(): boolean {
  return useSyncExternalStore(subscribeToWidth, dockedSnapshot, () => true);
}

interface ModuleDrawerState {
  readonly docked: boolean;
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  /** The rail cell whose column the drawer shows, when it is not the module on screen. */
  readonly peek: string | undefined;
  /** Opens the drawer on a rail cell's column (quy-hoach-erp.md, L10: on a tablet a tap opens the column). */
  readonly openFor: (key: string) => void;
}

const ModuleDrawerContext = createContext<ModuleDrawerState>({
  docked: true,
  open: false,
  setOpen: () => {},
  peek: undefined,
  openFor: () => {},
});

/** The module drawer, for the rail: whether the sidebar is docked, and how to open a cell's column when it is not. */
// eslint-disable-next-line react-refresh/only-export-components -- the provider and its hook belong together
export function useModuleDrawer(): ModuleDrawerState {
  return useContext(ModuleDrawerContext);
}

/**
 * The shell's sidebar state: shadcn's provider, with the desktop icon mode kept in the shared sidebar preference
 * (`use-sidebar-preference.ts`) so every layout of this application opens it the same way. Whether the phone's sheet is
 * open stays local to the layout.
 *
 * Application change (tablet layout): where the module sidebar does not fit (`useModuleSidebarDocked`), the sidebar
 * shows the rail only, whatever the preference says, and the header button and the edge open the module's drawer
 * instead. The preference is neither read nor written there, so a wide window opens the way the person left it.
 */
export function AppSidebarProvider({
  children,
  secondary = false,
}: {
  readonly children: ReactNode;
  /** A module's sidebar shows beside the rail (the two-tier shell). */
  readonly secondary?: boolean;
}): ReactElement {
  const [collapsed, setCollapsed] = useSidebarPreference();
  const docked = useModuleSidebarDocked();
  const [drawerShown, setDrawerShown] = useState(false);
  const [peek, setPeek] = useState<string>();
  // Opening from the header button, or closing, goes back to the module on screen.
  const setDrawerOpen = useCallback((open: boolean) => {
    setDrawerShown(open);
    setPeek(undefined);
  }, []);
  const openFor = useCallback((key: string) => {
    setDrawerShown(true);
    setPeek(key);
  }, []);
  useSuppressSidebarShortcut();
  // A drawer left open must not come back once the window is wide enough to dock the sidebar (state adjusted while
  // rendering, as React recommends over an effect).
  const [wasDocked, setWasDocked] = useState(docked);
  if (wasDocked !== docked) {
    setWasDocked(docked);
    if (docked) {
      setDrawerShown(false);
      setPeek(undefined);
    }
  }
  // Application change (docs/design/drawer.md, "Hết khựng"): stable values, so the shell's re-render on a location
  // change (a drawer opening) does not hand every `useSidebar` reader — each menu button and its tooltip — a new one.
  const drawerState = useMemo(
    () => ({
      docked,
      open: drawerShown,
      setOpen: setDrawerOpen,
      peek,
      openFor,
    }),
    [docked, drawerShown, setDrawerOpen, peek, openFor],
  );
  const onOpenChange = useCallback(
    (open: boolean) => (docked ? setCollapsed(!open) : setDrawerOpen(open)),
    [docked, setCollapsed, setDrawerOpen],
  );
  return (
    <ModuleDrawerContext.Provider value={drawerState}>
      <SidebarProvider
        open={docked ? !collapsed : false}
        onOpenChange={onOpenChange}
        // Application change (owner, 2026-11-22; .agents/rules/shell.md "No sidebar motion"): opening a module shows its
        // menu at once. The primitive animates the gap and the panel's width over 200ms (the menu slid in from the
        // left, measured 57px to 282px across 12 frames) and slides group labels in by their margin; both are switched
        // off here rather than in `components/ui/`. Hover colours and the chevrons' rotation keep their transitions.
        className='h-svh bg-background **:data-[sidebar=group-label]:transition-none **:data-[slot=sidebar-container]:transition-none **:data-[slot=sidebar-gap]:transition-none'
        // Application change (docs/design/sidebar.md): the collapsed width is the 56px module rail plus the sidebar's
        // edge; expanded, the rail, its hairline and the 224px module sidebar. Without an open module only the rail
        // shows. In rem, so Compact and Spacious share the density (the provider's documented width override).
        style={
          {
            '--sidebar-width': secondary
              ? 'calc(3.5rem + 14rem + 2px)'
              : 'calc(3.5rem + 1px)',
            '--sidebar-width-icon': 'calc(3.5rem + 1px)',
          } as CSSProperties
        }
      >
        {/* Icon-mode labels appear as soon as the pointer reaches an entry, like the header's hints. */}
        <TooltipProvider delay={0}>{children}</TooltipProvider>
      </SidebarProvider>
    </ModuleDrawerContext.Provider>
  );
}

/**
 * shadcn's provider toggles the sidebar on Ctrl/Cmd+B from a `window` keydown listener. The template has no such
 * shortcut (it is bold in every rich-text editor), so a `document` listener in the bubble phase stops the event
 * before it reaches `window`. Whatever is focused, an editor included, still receives the key first.
 */
function useSuppressSidebarShortcut(): void {
  useEffect(() => {
    const stop = (event: KeyboardEvent) => {
      if (event.key === 'b' && (event.metaKey || event.ctrlKey))
        event.stopPropagation();
    };
    document.addEventListener('keydown', stop);
    return () => document.removeEventListener('keydown', stop);
  }, []);
}

/**
 * Application change: the two-tier sidebar (docs/design/sidebar.md). On a desktop it is shadcn's `Sidebar` in icon mode
 * holding the module rail and, when a module is open, that module's sidebar; collapsing hides the module sidebar and
 * keeps the rail. On a phone it is a Sheet rendered here, because the rail's icons carry no labels on touch and the
 * primitive's own mobile sheet carries an untranslated title; the App layout fills it with the two-tier
 * `PhoneNavigation` (`phone`, .agents/rules/shell.md#phone-navigation).
 */
export interface ModuleColumnContent {
  readonly title: string;
  readonly menu: ReactNode;
  /** The page the title leads to, when it has one of its own. */
  readonly href?: string;
  /** That page is the one on screen. */
  readonly current?: boolean;
}

export function AppSidebar({
  label,
  mobile,
  module,
  moduleFor,
  phone,
  rail,
}: {
  /** The accessible name of the sidebar, and the title of the phone's sheet. */
  readonly label: string;
  /** Tier 1: the module rail. */
  readonly rail: ReactNode;
  /** Tier 2: the open module's title and menu, when the current page belongs to one. */
  readonly module?: ModuleColumnContent;
  /** The column of a rail cell, by its key, for the tablet's drawer opened from the rail. */
  readonly moduleFor?: (key: string) => ModuleColumnContent | undefined;
  /** The phone's labelled list of every entry, under a close button. */
  readonly mobile?: ReactNode;
  /**
   * Application change (phone navigation, .agents/rules/shell.md#phone-navigation): the phone sheet's whole content,
   * its own header and close button included (`PhoneNavigation`), in place of `mobile`.
   */
  readonly phone?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const { isMobile, openMobile, setOpenMobile } = useSidebar();
  const drawer = useContext(ModuleDrawerContext);
  const { pathname } = useLocation();
  // A sheet left open on a phone must not reappear when the window narrows again after widening.
  useEffect(() => {
    if (!isMobile && openMobile) setOpenMobile(false);
  }, [isMobile, openMobile, setOpenMobile]);
  // The module drawer closes once its entry has opened another page.
  const { setOpen: setDrawerOpen } = drawer;
  useEffect(() => setDrawerOpen(false), [pathname, setDrawerOpen]);
  // So does the phone's sheet, also when the route changes under it (the browser's or Android's back gesture).
  useEffect(() => setOpenMobile(false), [pathname, setOpenMobile]);

  const railLabel = t('navigation.toggle', {
    defaultValue: 'Expand or collapse navigation',
  });
  const drawerModule =
    (drawer.peek ? moduleFor?.(drawer.peek) : undefined) ?? module;
  const closeRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  if (isMobile)
    return (
      <Sheet open={openMobile} onOpenChange={setOpenMobile}>
        {/* The attributes and classes of the primitive's own mobile branch, so `sidebar-*` styles apply alike. */}
        <SheetContent
          data-sidebar='sidebar'
          data-slot='sidebar'
          data-mobile='true'
          // Application change (quy-hoach-erp.md, màn 10): the phone's navigation slides up from the bottom, the
          // subsystems across its top within reach of a thumb.
          className={
            phone
              ? 'gap-0 rounded-t-xl bg-sidebar p-0 text-sidebar-foreground data-[side=bottom]:h-[85dvh]'
              : 'w-(--sidebar-width) gap-0 bg-sidebar p-0 text-sidebar-foreground'
          }
          showCloseButton={false}
          side={phone ? 'bottom' : 'left'}
          style={
            phone
              ? undefined
              : ({ '--sidebar-width': '18rem' } as CSSProperties)
          }
          ref={sheetRef}
          // Focus lands on the close button (a finger's opening moves it to the panel, client/lib/touch-dialog-focus.ts).
          // The sheet no longer holds the brand mark, whose tooltip used to pop up over it on opening.
          initialFocus={
            phone
              ? () =>
                  sheetRef.current?.querySelector<HTMLElement>(
                    '[data-navigation-close]',
                  ) ?? true
              : closeRef
          }
        >
          <SheetHeader className='sr-only'>
            <SheetTitle>{label}</SheetTitle>
            <SheetDescription>
              {t('navigation.description', {
                defaultValue: 'Go to a page of this application.',
              })}
            </SheetDescription>
          </SheetHeader>
          {phone ?? (
            <div className='flex h-full w-full flex-col'>
              <SidebarHeader className='h-12 shrink-0 flex-row items-center justify-between gap-2 px-3'>
                <span className='min-w-0 truncate px-1 font-semibold'>
                  {label}
                </span>
                <Button
                  ref={closeRef}
                  aria-label={t('navigation.close', {
                    defaultValue: 'Close navigation',
                  })}
                  className='hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:border-sidebar-ring focus-visible:ring-sidebar-ring dark:hover:bg-sidebar-accent'
                  onClick={() => setOpenMobile(false)}
                  size='icon'
                  variant='ghost'
                >
                  <X />
                </Button>
              </SidebarHeader>
              <SidebarContent className='app-navigation'>
                {mobile}
              </SidebarContent>
            </div>
          )}
        </SheetContent>
      </Sheet>
    );

  return (
    <Sidebar
      collapsible='icon'
      role='complementary'
      aria-label={label}
      // The primitive stacks its inner column; the two tiers sit side by side (shadcn's nested-sidebar pattern).
      className='*:data-[sidebar=sidebar]:flex-row'
    >
      <div
        className={
          module
            ? 'h-full border-r border-sidebar-border group-data-[collapsible=icon]:border-r-0'
            : 'h-full'
        }
      >
        {rail}
      </div>
      {drawerModule && !drawer.docked ? (
        <ModuleDrawer
          title={drawerModule.title}
          href={drawerModule.href}
          current={drawerModule.current}
          open={drawer.open}
          onOpenChange={drawer.setOpen}
        >
          {/* Another column is another menu: it starts at its own top, or at its selected row. */}
          <div key={drawer.peek ?? ''}>{drawerModule.menu}</div>
        </ModuleDrawer>
      ) : null}
      {module && drawer.docked ? (
        <div
          data-slot='app-module-sidebar'
          className='flex min-w-0 flex-1 flex-col group-data-[collapsible=icon]:hidden'
        >
          <div className='app-module-header'>
            {module.href ? (
              <Link
                to={module.href}
                aria-current={module.current ? 'page' : undefined}
                className={cn(TITLE_LINK, 'min-h-8')}
              >
                <span className='truncate'>{module.title}</span>
              </Link>
            ) : (
              <span className='truncate'>{module.title}</span>
            )}
          </div>
          <SidebarContent className='app-navigation'>
            {module.menu}
          </SidebarContent>
        </div>
      ) : null}
      {/* The primitive's edge handle, only while there is a module sidebar to show or hide; its built-in label is
          untranslated, and the props given here replace it. */}
      {module && drawer.docked ? (
        <SidebarRail aria-label={railLabel} title={railLabel} />
      ) : null}
    </Sidebar>
  );
}

/** A column title that leads to a page (System settings'). */
const TITLE_LINK =
  '-mx-2 flex min-w-0 flex-1 items-center rounded-md px-2 outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring aria-[current=page]:bg-sidebar-primary aria-[current=page]:text-sidebar-primary-foreground';

/**
 * Application change (tablet layout): the open module's list where its sidebar does not fit, as a sheet from the left
 * over the page, with the module's title, a close button, and the same rows as the docked sidebar at touch height.
 * Choosing a row closes it, even one for the page already open.
 */
function ModuleDrawer({
  title,
  href,
  current,
  open,
  onOpenChange,
  children,
}: {
  readonly title: string;
  readonly href?: string;
  readonly current?: boolean;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        data-sidebar='sidebar'
        data-slot='sidebar'
        data-mobile='true'
        data-module-drawer='true'
        // 20rem: the sheet's own `w-3/4` is set under `data-[side=left]`, so the width is given under it too.
        // No slide either where the module's menu is a sheet (owner, 2026-11-22: the second level appears at once).
        className='gap-0 bg-sidebar p-0 text-sidebar-foreground data-[side=left]:w-80 data-open:animate-none data-closed:animate-none'
        showCloseButton={false}
        side='left'
      >
        <SheetHeader className='sr-only'>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>
            {t('navigation.description', {
              defaultValue: 'Go to a page of this application.',
            })}
          </SheetDescription>
        </SheetHeader>
        <div
          className='flex h-full w-full flex-col'
          onClickCapture={(event) => {
            if ((event.target as Element).closest('a[href]'))
              onOpenChange(false);
          }}
        >
          <SidebarHeader className='h-14 shrink-0 flex-row items-center justify-between gap-2 px-3'>
            {href ? (
              <Link
                to={href}
                aria-current={current ? 'page' : undefined}
                className={cn(TITLE_LINK, 'min-h-11 text-base font-semibold')}
              >
                <span className='truncate'>{title}</span>
              </Link>
            ) : (
              <span className='min-w-0 truncate text-base font-semibold'>
                {title}
              </span>
            )}
            <Button
              aria-label={t('navigation.close', {
                defaultValue: 'Close navigation',
              })}
              className='size-11 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
              onClick={() => onOpenChange(false)}
              size='icon'
              variant='ghost'
            >
              <X />
            </Button>
          </SidebarHeader>
          <SidebarContent className='app-navigation'>
            <ExpandedNavigation>{children}</ExpandedNavigation>
          </SidebarContent>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/**
 * The header's sidebar button: opens the sheet on a phone, and on a desktop shows or hides the open module's sidebar.
 * With no module open there is nothing to hide, so the desktop shows no button (and no divider after it).
 */
export function AppSidebarToggle({
  secondary = false,
  phone,
}: {
  readonly secondary?: boolean;
  /** Application change (phone navigation): on a phone, the button shows the module on screen instead of a panel icon. */
  readonly phone?: PhoneNavigationCurrent;
}): ReactElement | null {
  const { t } = useTranslation();
  const { isMobile, state, toggleSidebar } = useSidebar();
  const drawer = useContext(ModuleDrawerContext);
  if (isMobile && phone) return <PhoneNavigationButton current={phone} />;
  if (!isMobile && !secondary) return null;
  const collapsed = state === 'collapsed';
  // A sheet (the phone's whole navigation, or a tablet's module drawer) opens; a docked sidebar shows or hides.
  const opensSheet = isMobile || !drawer.docked;
  const label = opensSheet
    ? t('navigation.open', { defaultValue: 'Open navigation' })
    : collapsed
      ? t('navigation.expand', { defaultValue: 'Expand navigation' })
      : t('navigation.collapse', { defaultValue: 'Collapse navigation' });
  return (
    <>
      <Button
        aria-label={label}
        aria-pressed={opensSheet ? undefined : collapsed}
        aria-expanded={!isMobile && !drawer.docked ? drawer.open : undefined}
        // 32px under a mouse, 44px under a finger (Application change, tablet layout).
        className='size-8 text-muted-foreground hover:text-foreground pointer-coarse:size-11'
        onClick={toggleSidebar}
        size='icon'
        variant='ghost'
      >
        <PanelLeft />
      </Button>
      <div className='h-4 w-px shrink-0 bg-border' />
    </>
  );
}
