import { ApiClientError } from '@nocobase/app-client';
import { useEffect } from 'react';

import { buildListPath, useListData } from '#hooks/use-list-data';

/**
 * What the accounting document frame reads of the ledger (docs/design/accounting-ui.md, section 4): the entries a draft
 * would post (`GET /api/accounting/ledger/preview/:type/:id`) and the ones a document did post (`…/entries/:type/:id`).
 * Both name the account, the party and the cost centre of every line.
 */
export interface LedgerLineView {
  readonly account: string;
  readonly accountNumber: string | null;
  readonly accountName: string | null;
  readonly partyName: string | null;
  readonly costCenterName: string | null;
  readonly debit: number;
  readonly credit: number;
  readonly remarks: string | null;
  /** Of a cancelled document: written by its cancel, drawn dimmed. */
  readonly reversal?: boolean;
}

export interface PostingIssue {
  readonly reason: string;
  readonly message: string;
  /** 1-based line of the builder, when the issue is about one. */
  readonly line?: number;
  /** What the refusal knows (the budget a voucher would go over). */
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface LedgerPreview {
  readonly lines: readonly LedgerLineView[];
  readonly issues: readonly PostingIssue[];
  readonly totalDebit: number;
  readonly totalCredit: number;
  readonly postingDate: string | null;
}

export interface LedgerEntriesView {
  readonly postingStatus: 'pending' | 'posted' | 'reversed' | 'failed' | null;
  readonly lines: readonly LedgerLineView[];
  readonly totalDebit: number;
  readonly totalCredit: number;
}

/** The entries the draft would post; read again whenever `version` changes (a save, a step). */
export function useLedgerPreview(
  type: string,
  id: string,
  options: { readonly active: boolean; readonly version: number },
) {
  const path = buildListPath(
    `accounting/ledger/preview/${encodeURIComponent(type)}/${encodeURIComponent(id)}`,
    { v: options.version },
  );
  return useListData<{ data: LedgerPreview }>(path, {
    active: options.active,
  });
}

/**
 * The entries the document posted. While the posting waits for its background job (`pending`) the entries are read
 * again every few seconds, so the tab and the head change as soon as the job has run.
 */
export function useLedgerEntries(
  type: string,
  id: string,
  options: { readonly active: boolean; readonly version: number },
) {
  const path = buildListPath(
    `accounting/ledger/entries/${encodeURIComponent(type)}/${encodeURIComponent(id)}`,
    { v: options.version },
  );
  const read = useListData<{ data: LedgerEntriesView }>(path, {
    active: options.active,
  });
  const waiting = options.active && read.data?.data.postingStatus === 'pending';
  const { reload } = read;
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(reload, 3000);
    return () => window.clearInterval(timer);
  }, [waiting, reload]);
  return read;
}

/**
 * The preview of a draft the posting path refuses (unbalanced, a missing party…) is answered with the rule's own error, not
 * with entries: its reason, its words and the line it names (`metadata.location.row`) are what the tab shows in place of
 * the table. Other failures (the network, a permission) are not issues of the document.
 */
export function issuesOfError(error: unknown): PostingIssue[] | undefined {
  if (!(error instanceof ApiClientError)) return undefined;
  const payload = (error.payload ?? {}) as {
    error?: {
      reason?: string;
      message?: string;
      metadata?: { location?: { row?: number } };
    };
  };
  const reason = payload.error?.reason;
  if (!reason?.startsWith('ACCOUNTING_')) return undefined;
  const row = payload.error?.metadata?.location?.row;
  return [
    {
      reason,
      message: payload.error?.message ?? reason,
      ...(typeof row === 'number' ? { line: row } : {}),
    },
  ];
}

/**
 * How many entries a document's "Bút toán" tab holds, for the number on the tab (rule 5). It is read when the screen opens
 * and again after a save or a step (`version`): the posted entries of an approved or cancelled document, the preview of a
 * draft. A preview the posting path refuses has no number (undefined), as has a read that has not come back.
 */
export function useLedgerCount(
  type: string,
  id: string,
  status: string,
  version: number,
  enabled = true,
): number | undefined {
  const draft = status === 'draft' || status === 'returned';
  const preview = useLedgerPreview(type, id, {
    active: enabled && draft,
    version,
  });
  const entries = useLedgerEntries(type, id, {
    active: enabled && !draft,
    version,
  });
  if (!enabled) return undefined;
  return draft
    ? preview.data?.data.lines.length
    : entries.data?.data.lines.length;
}
