import { InboxIcon } from 'lucide-react';
import type { ReactElement } from 'react';

import { InboxPage as InboxBlock } from '#extensions/nocobase-inbox/inbox-page';
import { SHELL_PAGE_TONES } from '#lib/module-tone';

import {
  defaultInboxCategories,
  type InboxRegistry,
} from '#extensions/nocobase-inbox/registry';
import { approvalCategory, approvalFeed } from './approval/inbox-registry.js';
import { workCategory, workFeed } from './assignment/inbox-registry.js';

/**
 * What the application adds to the Inbox, composed here so each feature keeps its own file: approvals (feed and the
 * Duyệt category) after the default categories.
 */
const INBOX_REGISTRY: InboxRegistry = {
  renderers: [],
  feeds: [approvalFeed, workFeed],
  categories: [...defaultInboxCategories, approvalCategory, workCategory],
};

/**
 * Route `/inbox`: the UI Library's inbox block over the in-app notification plugin, reached from the header's inbox
 * button. Every message reads as a notification; to add decisions that wait on the viewer, pass a `source` and a
 * `registry`, as `client/extensions/nocobase-inbox/source.ts` describes.
 *
 * Application change (docs/design/visual-language.md, bước 3): the header and the empty states carry the inbox's
 * identity, its icon in rose, the tone of its rail cell. There is no stat strip: the page is a full-height list and
 * detail whose tabs already count what is unread and what waits; the home page shows both figures.
 *
 * Application change (approval.md, "Giao diện: chi tiết"): the approval tasks waiting on the viewer are a feed at the
 * top (`?approvalTask=`), and "Duyệt" in the kind filter lists pending, handled and sent approvals (`?approvalItem=`);
 * see `client/pages/approval/inbox-registry.tsx` and `.agents/rules/approval.md`.
 *
 * Application change (assignment.md, "Giao diện"): the work assigned to the viewer is a feed beside them
 * (`?workItem=`), and "Phân việc" in the kind filter lists mine, Hàng chờ and done (`?workEntry=`); see
 * `client/pages/assignment/inbox-registry.tsx` and `.agents/rules/assignment.md`.
 */
export default function InboxPage(): ReactElement {
  return (
    <InboxBlock
      icon={InboxIcon}
      tone={SHELL_PAGE_TONES.inbox}
      registry={INBOX_REGISTRY}
    />
  );
}
