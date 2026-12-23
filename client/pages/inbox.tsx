import { InboxIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { Navigate, useSearchParams } from 'react-router';

import { InboxPage as InboxBlock } from '#extensions/nocobase-inbox/inbox-page';
import { SHELL_PAGE_TONES } from '#lib/module-tone';

/**
 * Route `/inbox`: approvals and assigned work waiting on the viewer and the notifications sent to them, as one list by
 * day with a drawer for the detail (docs/design/inbox-redo.md, direction A; `.agents/rules/inbox.md`). The header and
 * the empty states carry the inbox's identity, its icon in rose, the tone of its rail cell.
 *
 * The links of every notice keep working: `?item=` a message, `?approvalTask=` a task, `?workItem=` a work item, and
 * the older `?view=todo`, `?kind=` and `?approvalItem=` / `?workEntry=` open the same tab, chip and drawer.
 */
export default function InboxPage(): ReactElement {
  const [params] = useSearchParams();
  // A work item is opened where the work lives ("Công việc"); old links and notices keep working.
  const workItem = params.get('workItem') ?? params.get('workEntry');
  if (workItem)
    return (
      <Navigate to={`/work?workItem=${encodeURIComponent(workItem)}`} replace />
    );
  return (
    <InboxBlock icon={InboxIcon} tone={SHELL_PAGE_TONES.inbox} />
  );
}
