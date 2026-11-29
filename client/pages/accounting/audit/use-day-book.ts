import { useState } from 'react';

import { usePagedReport, type PagedReport } from '../reports/use-report.js';

import type { DayBookPage, DayBookVoucher } from './audit-model.js';

export interface DayBookRead extends Pick<PagedReport<never>, 'status' | 'failure' | 'retry' | 'stop'> {
  /** The vouchers of the page asked for. */
  readonly vouchers: readonly DayBookVoucher[];
  readonly total: DayBookPage['total'] | undefined;
  readonly immutable: boolean;
  /** A voucher stands after this page. */
  readonly hasNext: boolean;
}

/**
 * The Day Book by whole vouchers, one page at a time by number (`usePagedReport`, like the ledgers): the page is on the URL, the
 * cursor of the neighbour page the server gave is kept for this query so a turn of the page is one keyset statement, and the totals
 * of the whole period come with every page. `body: null` reads nothing.
 */
export function useDayBook(
  body: Readonly<Record<string, unknown>> | null,
  page: number,
  pageSize: number,
): DayBookRead {
  const read = usePagedReport<DayBookPage>('accounting/reports/dayBook', body, page, { post: { limit: pageSize } });
  const data = read.pages[0];
  // The switch for reversal lines depends on the ledger, not on the page: it stays while another page or filter is read.
  const [immutable, setImmutable] = useState(false);
  if (data && data.immutable !== immutable) setImmutable(data.immutable);
  return {
    status: read.status,
    ...(read.failure ? { failure: read.failure } : {}),
    retry: read.retry,
    stop: read.stop,
    vouchers: data?.vouchers ?? [],
    total: data?.total,
    immutable,
    hasNext: Boolean(data?.nextCursor),
  };
}
