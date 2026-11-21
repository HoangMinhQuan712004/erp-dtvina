import type { ReactElement } from 'react';
import { TooltipProvider } from '#components/ui/tooltip';

import { NotificationBell } from './notification-bell.js';
import { UserMenu } from './user-menu.js';

export interface HeaderActionsProps {
  /** The inbox page and its unread count; without it (no inbox registered) there is no bell. */
  readonly inbox?: { readonly path: string; readonly unread: number };
}

/**
 * The header's right-hand actions, shared by every authenticated page. Application change (docs/design/sidebar.md):
 * the account avatar sits in the header's top-right corner; System settings is on the module rail. Application change
 * (2026-11-22, owner request, docs/design/sidebar.md "Chuông thông báo"): the notification bell sits left of the avatar.
 */
export function HeaderActions({
  inbox,
}: HeaderActionsProps = {}): ReactElement {
  return (
    <TooltipProvider>
      {/* No gap below 768px: the bell and avatar are 44px targets there (phone header, 2026-11-22). */}
      <div className='flex shrink-0 items-center md:gap-1'>
        {inbox ? (
          <NotificationBell inboxPath={inbox.path} unread={inbox.unread} />
        ) : null}
        <UserMenu />
      </div>
    </TooltipProvider>
  );
}
