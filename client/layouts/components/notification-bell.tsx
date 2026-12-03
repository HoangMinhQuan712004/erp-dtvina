import {
  useInboxActions,
  useInboxItems,
  type InboxItem,
} from '@nocobase/app-plugin-notification-in-app/client/inbox';
import { BellIcon, CheckCheckIcon, InboxIcon } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';

import { originState } from '#lib/return-origin';

import { relativeTime } from '#extensions/nocobase-inbox/model';
import { capCount } from '#extensions/nocobase-inbox/use-inbox-data';
import { Button } from '#components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { Skeleton } from '#components/ui/skeleton';
import { cn } from 'cn';

/** How many of the latest messages the panel lists; the rest are one click away in the inbox. */
const BELL_PAGE_SIZE = 8;

export interface NotificationBellProps {
  /** The inbox page's path, where a message opens and "all messages" goes. */
  readonly inboxPath: string;
  /** Unread messages, from the shell's single `useInboxUnreadCount`. */
  readonly unread: number;
}

/** The same cap as every other badge of the shell ("99+"), so the bell never reads differently from the sidebar. */
const bellCount = capCount;

/**
 * The header's notification bell (docs/design/sidebar.md, "Chuông thông báo"): the unread count on the bell, and a
 * panel of the latest messages, unread ones first in weight and tint. Choosing one marks it read and opens it
 * what it is about (a record, a document; the inbox's drawer for a task or a message with no page); "Đọc hết" marks every message read; the footer opens the inbox.
 * The list mounts only while the panel is open, so a closed bell costs the one unread-count query the shell already has.
 */
export function NotificationBell({
  inboxPath,
  unread,
}: NotificationBellProps): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const label =
    unread > 0
      ? t('notificationBell.labelUnread', { total: bellCount(unread) })
      : t('notificationBell.label');
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={label}
        title={label}
        className='relative flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-muted data-popup-open:text-foreground pointer-coarse:size-11'
      >
        <BellIcon className='size-[1.125rem]' aria-hidden />
        {unread > 0 ? (
          <span
            aria-hidden
            data-testid='notification-bell-count'
            className='absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-tone-rose-foreground px-1 text-[0.625rem] leading-none font-semibold text-card tabular-nums ring-2 ring-background pointer-coarse:top-1.5 pointer-coarse:right-1.5'
          >
            {bellCount(unread)}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent
        align='end'
        sideOffset={6}
        className='w-[min(24rem,calc(100vw-1rem))] gap-0 p-0'
      >
        {open ? (
          <BellPanel
            inboxPath={inboxPath}
            unread={unread}
            close={() => setOpen(false)}
          />
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function BellPanel({
  inboxPath,
  unread,
  close,
}: NotificationBellProps & { readonly close: () => void }): ReactElement {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const pages = useInboxItems(BELL_PAGE_SIZE);
  const actions = useInboxActions();
  const items: readonly InboxItem[] = (pages.data?.pages[0]?.data ?? []).slice(
    0,
    BELL_PAGE_SIZE,
  );

  function openItem(item: InboxItem): void {
    // The inbox marks a message read when it is chosen there, not when it arrives selected through `?item=`.
    if (!item.readAt) void actions.mark(item.id, 'read').catch(() => undefined);
    close();
    // One action to what a message is about (owner 2026-12-04): a message about an approval or a work item opens that
    // task or item in the inbox, where it is decided; a message with a page of its own (a record, a document) goes
    // straight there; only a message with no route opens itself in the inbox.
    const path = item.target?.type === 'route' ? item.target.path : null;
    const own = !path
      ? `${inboxPath}?item=${encodeURIComponent(item.id)}`
      : path === inboxPath || path.startsWith('/excel/')
        ? `${inboxPath}?item=${encodeURIComponent(item.id)}`
        : path;
    // A record opened from the bell returns here, to the page the person was on (`#lib/return-origin`).
    void navigate(
      own,
      own === path
        ? {
            state: originState(
              location,
              location.pathname === inboxPath
                ? t('inboxPage.title')
                : t('returnOrigin.previous'),
            ),
          }
        : undefined,
    );
  }

  return (
    <>
      <div className='flex items-center justify-between gap-2 border-b border-border px-3 py-2'>
        <div className='flex min-w-0 flex-col'>
          <h2 className='font-heading text-sm font-semibold'>
            {t('notificationBell.title')}
          </h2>
          <p className='text-xs text-muted-foreground'>
            {unread > 0
              ? t('notificationBell.unreadSummary', { total: unread })
              : t('notificationBell.allRead')}
          </p>
        </div>
        <Button
          variant='ghost'
          size='sm'
          disabled={unread === 0 || actions.pending}
          onClick={() => void actions.readAll().catch(() => undefined)}
        >
          <CheckCheckIcon aria-hidden />
          {t('notificationBell.readAll')}
        </Button>
      </div>
      <div className='max-h-[min(26rem,calc(100dvh-10rem))] overflow-y-auto p-1'>
        {pages.isPending ? (
          <ul aria-busy className='flex flex-col gap-1 p-1'>
            {[0, 1, 2].map((key) => (
              <li key={key} className='flex flex-col gap-1.5 p-2'>
                <Skeleton className='h-4 w-2/3' />
                <Skeleton className='h-3 w-full' />
              </li>
            ))}
          </ul>
        ) : pages.isError ? (
          <p
            role='alert'
            className='p-4 text-center text-sm text-muted-foreground'
          >
            {t('notificationBell.loadFailed')}
          </p>
        ) : items.length === 0 ? (
          <div className='flex flex-col items-center gap-2 px-4 py-8 text-center'>
            <span className='grid size-10 place-items-center rounded-lg bg-tone-rose-surface text-tone-rose-foreground'>
              <BellIcon className='size-5' aria-hidden />
            </span>
            <p className='text-sm font-medium'>{t('notificationBell.empty')}</p>
            <p className='text-xs text-muted-foreground'>
              {t('notificationBell.emptyHint')}
            </p>
          </div>
        ) : (
          <ul className='flex flex-col gap-0.5'>
            {items.map((item) => {
              const fresh = !item.readAt;
              return (
                <li key={item.id}>
                  <button
                    type='button'
                    onClick={() => openItem(item)}
                    className={cn(
                      'flex w-full cursor-pointer items-start gap-2.5 rounded-md px-2.5 py-2 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11',
                      fresh && 'bg-tone-rose-surface/50',
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        'mt-1.5 size-2 shrink-0 rounded-full',
                        fresh ? 'bg-tone-rose-foreground' : 'bg-transparent',
                      )}
                    />
                    <span className='flex min-w-0 flex-1 flex-col gap-0.5'>
                      <span className='flex items-baseline justify-between gap-2'>
                        <span
                          className={cn(
                            'line-clamp-2 text-sm',
                            fresh ? 'font-semibold' : 'font-medium',
                          )}
                        >
                          {item.title}
                        </span>
                        <time
                          dateTime={item.createdAt}
                          className='shrink-0 text-xs text-muted-foreground tabular-nums'
                        >
                          {relativeTime(item.createdAt, i18n.language)}
                        </time>
                      </span>
                      {item.body ? (
                        <span className='line-clamp-2 text-xs text-muted-foreground'>
                          {item.body}
                        </span>
                      ) : null}
                      <span className='sr-only'>
                        {fresh
                          ? t('notificationBell.unread')
                          : t('notificationBell.read')}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className='border-t border-border p-1'>
        <Link
          to={inboxPath}
          onClick={close}
          className='flex w-full items-center justify-center gap-1.5 rounded-md px-2 py-2 text-sm font-medium text-primary outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11'
        >
          <InboxIcon className='size-4' aria-hidden />
          {t('notificationBell.openInbox')}
        </Link>
      </div>
    </>
  );
}
