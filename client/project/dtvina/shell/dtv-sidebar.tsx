import './dtv-sidebar.css';

import { useTranslation } from '@nocobase/i18n/client';
import { useInboxUnreadCount } from '@nocobase/app-plugin-notification-in-app/client/inbox';
import { cn } from 'cn';
import { Search, X } from 'lucide-react';
import {
  useEffect,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useLocation } from 'react-router';

import { useCommandPalette } from '#components/command-palette';
import { Button } from '#components/ui/button';
import { Kbd } from '#components/ui/kbd';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '#components/ui/sheet';
import { Sidebar, SidebarRail, useSidebar } from '#components/ui/sidebar';
import { useWorkBadge } from '#hooks/use-work-badge';

import { AppBrand } from '../../../layouts/components/app-brand.js';
import {
  AppSidebar,
  useModuleDrawer,
} from '../../../layouts/components/app-sidebar.js';
import { isPersonalSettingsPath } from '../../../routing/settings-shell.js';
import { DtvMenu } from './dtv-menu.js';

/**
 * The side of the shell at DT Vina, in the place of the core's rail and column (`client/layouts/app-layout.tsx`): one column,
 * beside the page from the width the core docks its own (1280px), in a sheet from the left below that and over a page that takes
 * the whole width, and on a phone in the sheet the core slides up. Its ground is solid (`--sidebar`): the page stands beside it, so there is nothing under it to
 * show through.
 */
export function DtvSidebar({
  wide = false,
  ...props
}: ComponentProps<typeof AppSidebar> & {
  /** The page takes the whole width: the menu is a sheet, whatever the width. */
  readonly wide?: boolean;
}): ReactElement {
  const { label, module } = props;
  const { t } = useTranslation();
  const { isMobile, setOpenMobile } = useSidebar();
  const drawer = useModuleDrawer();
  const { pathname } = useLocation();
  const unread = useInboxUnreadCount().data;
  const badges = {
    work: useWorkBadge()?.total ?? 0,
    inbox: typeof unread === 'number' ? unread : 0,
  };
  // The sheet closes once a row has opened its page.
  const { setOpen } = drawer;
  useEffect(() => setOpen(false), [pathname, setOpen]);
  // The person's own settings have a menu of their own, which the core draws in its column.
  const personal =
    module && isPersonalSettingsPath(pathname) ? (
      <section
        aria-label={module.title}
        className='app-navigation mb-3 border-b border-sidebar-border pb-3'
      >
        {module.menu}
      </section>
    ) : null;

  if (isMobile)
    return (
      <AppSidebar
        {...props}
        phone={
          <SheetBody grip onClose={() => setOpenMobile(false)}>
            <SearchRow onOpen={() => setOpenMobile(false)} />
            <DtvMenu
              label={label}
              badges={badges}
              touch
              onNavigate={() => setOpenMobile(false)}
            />
          </SheetBody>
        }
      />
    );

  if (wide || !drawer.docked)
    return (
      <Sheet open={drawer.open} onOpenChange={setOpen}>
        <SheetContent
          data-sidebar='sidebar'
          data-slot='sidebar'
          data-mobile='true'
          className='gap-0 bg-sidebar p-0 text-sidebar-foreground data-open:animate-none data-closed:animate-none data-[side=left]:w-80'
          showCloseButton={false}
          side='left'
        >
          <SheetHeader className='sr-only'>
            <SheetTitle>{label}</SheetTitle>
            <SheetDescription>{t('navigation.description')}</SheetDescription>
          </SheetHeader>
          <SheetBody onClose={() => setOpen(false)}>
            <SearchRow onOpen={() => setOpen(false)} />
            {personal}
            <DtvMenu
              label={label}
              badges={badges}
              touch
              onNavigate={() => setOpen(false)}
            />
          </SheetBody>
        </SheetContent>
      </Sheet>
    );

  return (
    <Sidebar collapsible='icon' role='complementary' aria-label={label}>
      <div
        data-slot='dtv-sidebar'
        className='flex h-full min-w-0 flex-col group-data-[collapsible=icon]:hidden'
      >
        <div className='flex h-14 shrink-0 items-center px-4'>
          <AppBrand />
        </div>
        <SearchRow beside />
        <div className='min-h-0 flex-1 overflow-y-auto'>
          {personal}
          <DtvMenu label={label} badges={badges} />
        </div>
      </div>
      <SidebarRail
        aria-label={t('navigation.toggle')}
        title={t('navigation.toggle')}
      />
    </Sidebar>
  );
}

/** What a sheet holds: the mark and a close button over the menu. */
function SheetBody({
  grip = false,
  onClose,
  children,
}: {
  /** The bar at the top of a sheet that slides up. */
  readonly grip?: boolean;
  readonly onClose: () => void;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div data-slot='dtv-sidebar' className='flex h-full w-full flex-col'>
      {grip ? (
        <span
          aria-hidden
          className='mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-sidebar-border'
        />
      ) : null}
      <div className='flex h-14 shrink-0 items-center justify-between gap-2 pr-1.5 pl-4'>
        <AppBrand />
        <Button
          data-navigation-close
          aria-label={t('navigation.close')}
          className='size-[44px] hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
          onClick={onClose}
          size='icon'
          variant='ghost'
        >
          <X />
        </Button>
      </div>
      <div className='min-h-0 flex-1 overflow-y-auto'>{children}</div>
    </div>
  );
}

/** Search over the menu, in the place of the button the core's rail and its sheet have. */
function SearchRow({
  beside = false,
  onOpen,
}: {
  /** In the column beside the page: a lower box, with the keys that open it. */
  readonly beside?: boolean;
  readonly onOpen?: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const search = useCommandPalette();
  return search ? (
    <div className='shrink-0 px-2.5 pb-2'>
      <button
        type='button'
        aria-haspopup='dialog'
        aria-keyshortcuts='Control+K Meta+K'
        className={cn(
          'flex w-full items-center rounded-lg border bg-card text-left text-muted-foreground outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-sidebar-ring',
          beside
            ? 'min-h-[34px] gap-2 pr-1.5 pl-2.5 text-13 pointer-coarse:min-h-[44px]'
            : 'min-h-[44px] gap-2.5 px-3 text-sm',
        )}
        onClick={() => {
          onOpen?.();
          search.open();
        }}
      >
        <Search aria-hidden className='size-4 shrink-0' />
        <span className='min-w-0 flex-1 truncate'>{t('search.open')}</span>
        {beside ? <Kbd aria-hidden>{search.shortcut}</Kbd> : null}
      </button>
    </div>
  ) : null;
}
