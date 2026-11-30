import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useRef, useState } from 'react';
import { useResolvedPath } from 'react-router';

import { failureOf, type ReportFailure } from '../reports/use-report.js';

import type { RunReport } from './model.js';
import { operationKey } from './operation-key.js';

/** What a run is of: a statement of the account tree, or a template by its name, with the filters of the screen. */
export interface RunRequest {
  readonly report: RunReport;
  readonly template?: string;
  readonly filters: Record<string, unknown>;
}

/** The path of the page of the runs, next to the page the person is on. */
export function useRunsPath(): string {
  const here = useResolvedPath('.').pathname;
  return here.replace(/\/[^/]+\/?$/u, '/report-runs');
}

/**
 * Queues a run in the background (`POST /api/accounting/financial/runs`, an `Idempotency-Key` for each dialog, so a second
 * press of the button is the same run) and says where it will be. Used by the 413 box of a report that is too large to read
 * at once: ERPNext points the same way, it makes a Prepared Report (`make_prepared_report`) that is opened from its list.
 */
export function useQueueRun(request: RunRequest): {
  readonly queue: () => Promise<void>;
  readonly busy: boolean;
  readonly queued: boolean;
  readonly failure: ReportFailure | undefined;
  readonly reset: () => void;
} {
  const api = useApiClient();
  const toaster = useToaster();
  const { t } = useTranslation();
  const key = useRef<string | null>(null);
  const keyOf = (): string => (key.current ??= operationKey());
  const [state, setState] = useState<{
    busy: boolean;
    queued: boolean;
    failure?: ReportFailure;
  }>({ busy: false, queued: false });
  const queue = async (): Promise<void> => {
    setState({ busy: true, queued: false });
    try {
      await api.request({
        path: 'accounting/financial/runs',
        method: 'POST',
        json: request,
        headers: { 'Idempotency-Key': keyOf() },
      });
      setState({ busy: false, queued: true });
      toaster.show({ type: 'success', title: t('financial.runs.queuedToast') });
    } catch (error) {
      setState({ busy: false, queued: false, failure: failureOf(error) });
    }
  };
  const reset = (): void => {
    key.current = null;
    setState({ busy: false, queued: false });
  };
  return {
    queue,
    busy: state.busy,
    queued: state.queued,
    failure: state.failure,
    reset,
  };
}

/** The read was refused because the report is a prepared report (`ACCOUNTING_REPORT_PREPARED`, 409). */
export const isPrepared = (failure: ReportFailure | undefined): boolean =>
  failure?.reason === 'ACCOUNTING_REPORT_PREPARED';
