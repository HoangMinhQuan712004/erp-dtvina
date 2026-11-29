import { useApiClient } from '@nocobase/app-client';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  failureOf,
  type ReportFailure,
  type ReportStatus,
} from '../reports/use-report.js';

export interface Amounts {
  readonly budget: number;
  readonly actual: number;
  readonly variance: number;
}

/** `GET /api/accounting/budgetVariance` (budget-report.ts). */
export interface VarianceResult {
  readonly against: string;
  readonly againstLabel: string;
  readonly periods: readonly { fiscalYear: string; from: string; to: string }[];
  readonly rows: readonly {
    readonly value: string;
    readonly valueLabel: string;
    readonly account: string;
    readonly accountLabel: string;
    readonly periods: readonly Amounts[];
    readonly total: Amounts | null;
  }[];
  readonly total: number;
  readonly chart: readonly Amounts[];
}

/**
 * One page of the report, read by the numbers the person asked for (`limit`, `offset` from the page on the URL). A new query or page
 * reads again and aborts the read in flight; the page shown stays, dimmed by the screen, until the next one arrives.
 */
export function useBudgetVariance(
  query: Readonly<Record<string, string>> | null,
): {
  readonly status: ReportStatus;
  readonly data: VarianceResult | undefined;
  readonly failure?: ReportFailure;
  readonly retry: () => void;
  readonly stop: () => void;
} {
  const api = useApiClient();
  const key = query ? JSON.stringify(query) : '';
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    readonly key: string;
    readonly attempt: number;
    readonly status: ReportStatus;
    readonly data?: VarianceResult;
    readonly failure?: ReportFailure;
  }>({ key: '', attempt: 0, status: 'idle' });
  const controller = useRef<AbortController | undefined>(undefined);
  const queryRef = useRef(query);
  useEffect(() => {
    queryRef.current = query;
  });
  useEffect(() => {
    const current = queryRef.current;
    if (!current) {
      setState({ key, attempt, status: 'idle' });
      return;
    }
    const abort = new AbortController();
    controller.current = abort;
    setState((was) => ({
      key,
      attempt,
      status: 'loading',
      ...(was.data !== undefined ? { data: was.data } : {}),
    }));
    void api
      .request<{ data: VarianceResult }>({
        path: 'accounting/budgetVariance',
        query: current,
        signal: abort.signal,
      })
      .then(
        ({ data }) => {
          if (!abort.signal.aborted) setState({ key, attempt, status: 'ready', data });
        },
        (error: unknown) => {
          if (abort.signal.aborted) return;
          setState({ key, attempt, status: 'error', failure: failureOf(error) });
        },
      );
    return () => abort.abort();
  }, [api, key, attempt]);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const stop = useCallback(() => {
    controller.current?.abort();
    setState((was) => ({ ...was, status: 'stopped' }));
  }, []);
  const fresh = state.key === key && state.attempt === attempt;
  return {
    status: query ? (fresh ? state.status : 'loading') : 'idle',
    data: state.status === 'error' && fresh ? undefined : state.data,
    ...(fresh && state.failure ? { failure: state.failure } : {}),
    retry,
    stop,
  };
}
