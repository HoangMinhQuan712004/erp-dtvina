import { useInboxUnreadCount } from '@nocobase/app-plugin-notification-in-app/client/inbox';
import type { ReactElement } from 'react';

import { NotificationBell } from './notification-bell.js';

/**
 * The header's notification bell as a registered header action (`client/header-actions.ts`). Application change
 * (template 2.0.0-beta.11): the header renders registered actions instead of taking an `inbox` prop; the plugin's own
 * inbox button is off (`notificationInApp({ headerButton: false })`) because the application's bell lists the latest
 * messages in a panel (docs/design/sidebar.md, "Chuông thông báo"). The unread count is the shell's single
 * `useInboxUnreadCount` query; `AppLayout` keeps it fresh with `useInboxRefresh`.
 */
export function InboxBell(): ReactElement {
  const unread = useInboxUnreadCount().data;
  return (
    <NotificationBell
      inboxPath='/inbox'
      unread={typeof unread === 'number' ? unread : 0}
    />
  );
}
