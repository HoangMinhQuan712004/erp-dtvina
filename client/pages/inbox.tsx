import { InboxIcon } from 'lucide-react';
import type { ReactElement } from 'react';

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
  return (
    <InboxBlock icon={InboxIcon} tone={SHELL_PAGE_TONES.inbox} />
  );
}
