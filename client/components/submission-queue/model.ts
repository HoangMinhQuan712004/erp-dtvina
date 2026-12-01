/**
 * The submission queue on the screen (Frappe's Submission Queue, `core/doctype/submission_queue`): where its page is, what a
 * request looks like, and the one event the page's parts use to tell one another that a request ended.
 */

/** System settings › Kế toán › Hàng đợi duyệt phiếu (`client/pages/settings/accounting/routes.ts`). */
export const QUEUE_PAGE = '/settings/accounting/submission-queue';
export const QUEUE_ROOT = 'accounting/submissionQueues';
/** The realtime topic of a request that ended within a minute (`server/documents/submission-queue.ts`). */
export const SUBMISSION_ENDED_TOPIC = 'submission-queue:ended';
/** Dispatched on `window` when a request ended, so a banner or a record reads again without waiting for its poll. */
export const QUEUE_ENDED_EVENT = 'erp2:submission-queue-ended';
/**
 * Dispatched on `window` when a request was just queued: the document's banner reads again and shows the yellow strip at once, as Frappe's
 * form does after `queue_submission` reloads it, instead of waiting for the end of the request or its poll.
 */
export const QUEUE_QUEUED_EVENT = 'erp2:submission-queue-queued';

export type QueueStatus = 'queued' | 'finished' | 'failed';
export type QueueAction = 'submit' | 'cancel';

export interface QueueRow {
  readonly id: string;
  readonly refType: string;
  readonly refId: string;
  readonly refLabel: string | null;
  readonly action: QueueAction;
  readonly status: QueueStatus;
  readonly enqueuedById: string;
  readonly exception: string | null;
  readonly createdAt: string;
  readonly endedAt: string | null;
  readonly unlockedAt: string | null;
  readonly locked: boolean;
  readonly path: string;
  readonly typeTitle: string;
}

/** What the server publishes to the person who clicked. */
export interface SubmissionEnded {
  readonly queueId: string;
  readonly status: 'finished' | 'failed';
  readonly action: QueueAction;
  readonly refType: string;
  readonly refId: string;
  readonly number: string | null;
  readonly typeTitle: string;
  readonly titleKey: string;
  readonly path: string;
  readonly reason: string;
}

export const queueDetailPath = (id: string): string =>
  `${QUEUE_PAGE}/${encodeURIComponent(id)}`;

/** "All submissions" of a document (`/desk/submission-queue?ref_doctype=…&ref_docname=…`). */
export const queueListPath = (type: string, id: string): string =>
  `${QUEUE_PAGE}?${new URLSearchParams({ refType: type, refId: id })}`;

/**
 * What a failed request stored: a code and its facts as JSON (`encodeFailure` on the server), or only text (older rows). The
 * screen says it in the person's language through `docs.errors.<code>`, and reads the stored text when no words name the code.
 */
export function failureText(
  stored: string | null | undefined,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  const raw = (stored ?? '').trim();
  if (!raw.startsWith('{')) return raw;
  try {
    const parsed = JSON.parse(raw) as {
      code?: string;
      params?: Record<string, unknown>;
      message?: string;
    };
    if (!parsed.code) return parsed.message ?? raw;
    const key = `docs.errors.${parsed.code}`;
    const words = t(key, { ...parsed.params, defaultValue: '' });
    return words || parsed.message || raw;
  } catch {
    return raw;
  }
}

/** `format_tb`: the last line of an error. */
export function lastLine(error: string | null | undefined): string {
  const lines = (error ?? '').trim().split('\n');
  return lines[lines.length - 1] ?? '';
}

/** Frappe's red, yellow and green of the queue's states (`submission_queue.json` `states`), on the app's tones. */
export const QUEUE_TONE = {
  queued: 'warning',
  finished: 'success',
  failed: 'danger',
} as const;
