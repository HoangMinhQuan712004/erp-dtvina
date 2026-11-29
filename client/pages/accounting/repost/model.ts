import type { TaskProgressStatus } from '#components/task-progress';

import type { LineDraft } from '../../catalogs/form-model.js';

/** The state of the repost a document holds (`repostStatus`) as the progress bar's status. */
export function taskStatusOf(repostStatus: string): TaskProgressStatus {
  switch (repostStatus) {
    case 'inProgress':
      return 'running';
    case 'completed':
      return 'completed';
    case 'failed':
    case 'partiallyReposted':
      return 'failed';
    case 'cancelled':
      return 'canceled';
    default:
      return 'queued';
  }
}

/**
 * Whether the run button is offered: an approved document whose repost has not ended (`Start Reposting` of ERPNext shows unless
 * Completed or Cancelled; a Repost Payment Ledger only while Queued or Failed, which is what its own states are).
 */
export function canStartRepost(
  documentStatus: string,
  repostStatus: string,
): boolean {
  return (
    documentStatus === 'approved' &&
    repostStatus !== 'completed' &&
    repostStatus !== 'cancelled' &&
    repostStatus !== 'inProgress'
  );
}

/** "Thử lại" once a run has started and left something behind, "Chạy" the first time. */
export function isRetry(repostStatus: string): boolean {
  return repostStatus === 'failed' || repostStatus === 'partiallyReposted';
}

export interface RowCounts {
  readonly total: number;
  /** Rows no longer waiting: reposted, skipped or failed. */
  readonly done: number;
  readonly failed: number;
}

export function rowCounts(rows: readonly LineDraft[]): RowCounts {
  let done = 0;
  let failed = 0;
  for (const row of rows) {
    const status = row.values.status ?? 'pending';
    if (status === 'reposted' || status === 'skipped' || status === 'failed')
      done += 1;
    if (status === 'failed') failed += 1;
  }
  return { total: rows.length, done, failed };
}

/** The rows that name a voucher, for the save: a row with no voucher is an empty row and is not sent. */
export function filledRows(rows: readonly LineDraft[]): readonly LineDraft[] {
  return rows.filter((row) => (row.values.voucherNo ?? '').trim() !== '');
}
