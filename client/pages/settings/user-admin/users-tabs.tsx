import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { useNavigate } from 'react-router';

import { ScrollTabs } from '#components/scroll-tabs';
import { Tabs } from '#components/ui/tabs';

export type UsersTab = 'users' | 'invitations';

/**
 * "Người dùng | Lời mời" (03-loi-moi-1440.png): the two tabs of the Users screen. Each is a page with its own address
 * (the list at `settings/users`, the invitations at `settings/users/invitations`, which an old link still opens), so
 * the strip is drawn by both pages and switching is a navigation. Lời mời shows only to someone who may invite, and
 * carries the count of invitations still open. The strip does not show at all when only one tab remains.
 */
export function UsersTabs({
  active,
  usersPath,
  invitationsPath,
  usersCount,
  invitationsCount,
  canInvite,
}: {
  readonly active: UsersTab;
  /** Where each tab goes, with the query string the viewer should keep. */
  readonly usersPath: { readonly pathname: string; readonly search?: string };
  readonly invitationsPath: {
    readonly pathname: string;
    readonly search?: string;
  };
  readonly usersCount?: number;
  readonly invitationsCount?: number;
  readonly canInvite: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const navigate = useNavigate();
  if (!canInvite) return null;
  return (
    <div data-slot='users-tabs'>
      <Tabs
        value={active}
        onValueChange={(next) => {
          if (next === active) return;
          void navigate(next === 'users' ? usersPath : invitationsPath);
        }}
      >
        <ScrollTabs
          value={active}
          label={t('usersRedo.tabs.label')}
          tabs={[
            {
              value: 'users',
              label: t('usersRedo.tabs.users'),
              count: usersCount,
            },
            {
              value: 'invitations',
              label: t('usersRedo.tabs.invitations'),
              count: invitationsCount,
            },
          ]}
        />
      </Tabs>
    </div>
  );
}
