import type { TaskProgressStatus } from '#components/task-progress';

import type { LineDraft } from '../../catalogs/form-model.js';
import { textOf } from '../doc-screen/text.js';

export type MergeStatus = 'pending' | 'success' | 'partialSuccess' | 'error';

/** The state of the merge as the progress bar's status; a pending merge that has started is running. */
export function mergeTaskStatus(
  status: string,
  started: boolean,
): TaskProgressStatus {
  if (status === 'success') return 'completed';
  if (status === 'partialSuccess' || status === 'error') return 'failed';
  return started ? 'running' : 'queued';
}

/** "Start Merge" for a merge not run yet, "Retry" once it ended short of success; nothing after success or while it runs. */
export function mergeAction(
  status: string,
  started: boolean,
): 'start' | 'retry' | undefined {
  if (status === 'pending') return started ? undefined : 'start';
  if (status === 'partialSuccess' || status === 'error') return 'retry';
  return undefined;
}

/** Whether the saved merge may still be changed (ERPNext disables Save on a Success merge). */
export function mergeEditable(record: Readonly<Record<string, unknown>>): boolean {
  const status = textOf(record.status, 'pending');
  return status !== 'success' && !(status === 'pending' && Boolean(record.mergeStartedAt));
}

export interface MergeCounts {
  readonly total: number;
  readonly merged: number;
  readonly failed: number;
}

export function mergeCounts(rows: readonly LineDraft[]): MergeCounts {
  let merged = 0;
  let failed = 0;
  for (const row of rows) {
    if (row.values.merged === 'true') merged += 1;
    else if ((row.values.error ?? '').trim()) failed += 1;
  }
  return { total: rows.length, merged, failed };
}

/**
 * What the account cell of a row may offer (`get_accounts` of ledger_merge.js): the target's root type and group flag and, for a
 * ledger account, its account type, none of the accounts already chosen. `undefined` until a target is chosen.
 */
export function rowQuery(
  values: Readonly<Record<string, string>>,
  rows: readonly LineDraft[],
  ownKey: string,
): Record<string, string> | undefined {
  if (!values.account || !values.rootType) return undefined;
  const taken = [
    values.account,
    ...rows
      .filter((row) => row.key !== ownKey)
      .map((row) => row.values.account ?? '')
      .filter(Boolean),
  ];
  return {
    rootType: values.rootType,
    isGroup: values.isGroup === 'true' ? 'true' : 'false',
    ...(values.isGroup !== 'true' && values.accountType
      ? { accountType: values.accountType }
      : {}),
    exclude: taken.join(','),
  };
}

/**
 * The reason a row of the merge was refused, in the viewer's language: the server keeps "CODE: message" for a refusal of the rules
 * (`ledger-merge.ts`), and the code has its words under `docs.errors`; a text with no code (an old row, an unexpected failure) is shown as it is.
 */
export function mergeErrorText(
  raw: string,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  const match = /^(ACCOUNTING_[A-Z0-9_]+): ([\s\S]*)$/u.exec(raw);
  if (!match) return raw;
  const key = `docs.errors.${match[1]}`;
  const words = t(key, { defaultValue: match[2] });
  return words === key ? (match[2] ?? raw) : words;
}
