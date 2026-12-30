/** The eight kinds of work of the demo, and what becomes of one. Pure data: the browser reads it too. */
export const ACTIVITY_KINDS = [
  'call',
  'meeting',
  'email',
  'quote',
  'drawing',
  'survey',
  'aftercare',
  'other',
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export const ACTIVITY_STATUSES = ['planned', 'done', 'cancelled'] as const;
export type ActivityStatus = (typeof ACTIVITY_STATUSES)[number];

/** One piece of work as `GET /api/dtv/activities` answers it. */
export interface Activity {
  readonly id: string;
  readonly customerId: string;
  /** The short name when the customer has one. */
  readonly customerName: string;
  readonly salesUserId: string;
  readonly salesUserName: string;
  readonly kind: ActivityKind;
  /** `yyyy-mm-dd`. */
  readonly day: string;
  /** `HH:MM`. */
  readonly time: string;
  readonly place: string | null;
  readonly content: string;
  readonly status: ActivityStatus;
  readonly result: string | null;
  /** The reader may edit it, say what came of it or cancel it. */
  readonly canEdit: boolean;
}
