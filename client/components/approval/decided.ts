import { inboxKeys } from '@nocobase/app-plugin-notification-in-app/client/inbox';
import type { QueryClient } from '@tanstack/react-query';

import { announceDataChange } from '#hooks/use-data-changes';

import { WORK_QUERY } from '#components/assignment/model';
import { APPROVAL_QUERY } from '../../pages/approval/inbox-model.js';

/**
 * A decision the server took. A level that passes leaves the document's own status alone, so nothing else tells the
 * screens: the road, the lists behind the drawer, the Inbox and the numbers are read again from here (bug #158).
 * Without a type (several documents at once) every document view reads again.
 */
export function announceDecision(
  queryClient: QueryClient,
  type?: string,
): void {
  announceDataChange({
    scopes: [type ? `documents/${type}` : 'documents', 'approvals'],
  });
  void queryClient.invalidateQueries({ queryKey: APPROVAL_QUERY });
  void queryClient.invalidateQueries({ queryKey: WORK_QUERY });
  // The message of a decided task reads itself: the bell is read again.
  void queryClient.invalidateQueries({ queryKey: inboxKeys.all });
}
