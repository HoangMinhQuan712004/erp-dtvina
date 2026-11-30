import { useTranslation } from '@nocobase/i18n/client';

import { useListData } from '#hooks/use-list-data';

import type { Run, RunDetail, RunError } from './model.js';

/**
 * One run with the periods it booked and the rows it could not (`GET /api/accounting/deferredRuns/:id`; the id may be the run's or
 * its document's). Read only while `enabled` (an approved or cancelled document); it reads again when a document or an invoice
 * changes, so a run that finishes in the background shows its result without a reload.
 */
export function useDeferredRun(
  id: string,
  enabled: boolean,
  version = 0,
): {
  readonly run: RunDetail | undefined;
  readonly loading: boolean;
  readonly failed: boolean;
} {
  const read = useListData<{ data: RunDetail }>(
    `accounting/deferredRuns/${encodeURIComponent(id)}${version ? `?v=${version}` : ''}`,
    {
      active: enabled && Boolean(id),
      scopes: [
        'documents/processDeferredAccounting',
        'documents/salesInvoice',
        'documents/purchaseInvoice',
      ],
    },
  );
  return {
    run: read.data?.data,
    loading: read.loading,
    failed: Boolean(read.error),
  };
}

/** The latest runs of the deferral job for the log page (`GET /api/accounting/deferredRuns`). */
export function useDeferredRuns(filter: {
  readonly status?: string;
  readonly type?: string;
}): {
  readonly runs: readonly Run[] | undefined;
  readonly loading: boolean;
  readonly failed: boolean;
  readonly reload: () => void;
} {
  const query = new URLSearchParams({ limit: '100' });
  if (filter.status) query.set('status', filter.status);
  if (filter.type) query.set('type', filter.type);
  const read = useListData<{ data: Run[] }>(
    `accounting/deferredRuns?${query.toString()}`,
    { scopes: ['documents/processDeferredAccounting'] },
  );
  return {
    runs: read.data?.data,
    loading: read.loading,
    failed: Boolean(read.error),
    reload: read.reload,
  };
}

/** The words of a refused row: the reason's own sentence when the app has one, else what the server said. */
export function useErrorText(): (error: RunError) => string {
  const { t } = useTranslation();
  return (error) => {
    const key = `docs.errors.${error.reason}`;
    const said = t(key);
    return said !== key ? said : error.message || error.reason;
  };
}
