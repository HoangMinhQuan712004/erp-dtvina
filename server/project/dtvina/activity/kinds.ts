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

/** Face to face: what "lần gặp" counts. */
export const MET: readonly ActivityKind[] = ['meeting', 'survey'];

/** The papers a piece of work may be about, all of its own customer. */
export const ACTIVITY_PAPERS = ['quotation', 'salesOrder', 'contract'] as const;
export type ActivityPaper = (typeof ACTIVITY_PAPERS)[number];

export const LEAST_MINUTES = 5;
export const MOST_MINUTES = 1440;

/** A paper; its number is null for who may not open it. */
export interface PaperRef {
  readonly id: string;
  readonly number: string | null;
}

export interface ActivityFile {
  readonly id: string;
  readonly name: string;
  readonly size: number;
}

/** One piece of work as `GET /api/dtv/activities` answers it. */
export interface Activity {
  readonly id: string;
  /** `LH-0001`. */
  readonly code: string;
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
  /** How long it takes, or took. */
  readonly minutes: number | null;
  readonly place: string | null;
  readonly content: string;
  readonly status: ActivityStatus;
  readonly result: string | null;
  readonly nextStep: string | null;
  /** `yyyy-mm-dd`. */
  readonly nextDay: string | null;
  readonly papers: Readonly<Record<ActivityPaper, PaperRef | null>>;
  readonly files: readonly ActivityFile[];
  /** The reader may edit it, say what came of it or cancel it. */
  readonly canEdit: boolean;
  /** The reader may plan more work with this customer. */
  readonly canPlan: boolean;
}
