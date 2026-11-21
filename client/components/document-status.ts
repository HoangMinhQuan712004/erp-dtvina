/**
 * A document's statuses, each drawn in its own bright colour by `StatusBadge` (docs/design/table.md, item 4). A new
 * status takes a bright colour no other status has: add its `--status-<name>` tokens to `client/theme/themes/*.css`,
 * list it here and in table.md.
 */
export const DOCUMENT_STATUSES = [
  'draft',
  'review',
  'returned',
  'approved',
  'active',
  'paused',
  'completed',
  'closed',
  'cancelled',
] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];
