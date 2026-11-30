import { companyToday } from '#lib/company-day';
import { useApiClient } from '@nocobase/app-client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  failureOf,
  type ReportFailure,
  type ReportStatus,
} from '../reports/use-report.js';

/**
 * Reads a financial report that is a POST (the filters are long): the statements of ERPNext's financial reports and the
 * three TT99 statements. Same states as `usePagedReport`, so `ReportState` draws them: reading, taking long (with a stop),
 * stopped, 413, refused, failed. A new body or a retry reads again and a request still in flight is aborted; the figures
 * shown stay (dimmed by the screen) until the next ones arrive.
 *
 * `body: null` reads nothing.
 */
export interface FinancialRead<T> {
  readonly status: ReportStatus;
  readonly data: T | undefined;
  readonly failure?: ReportFailure;
  readonly retry: () => void;
  readonly stop: () => void;
}

export function useFinancialRead<T>(
  path: string,
  body: Readonly<Record<string, unknown>> | null,
  method: 'POST' | 'GET' = 'POST',
): FinancialRead<T> {
  const api = useApiClient();
  const key = body ? `${path}:${JSON.stringify(body)}` : '';
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    readonly key: string;
    readonly attempt: number;
    readonly status: ReportStatus;
    readonly data?: T;
    readonly failure?: ReportFailure;
  }>({ key: '', attempt: 0, status: 'idle' });
  const controller = useRef<AbortController | undefined>(undefined);
  const bodyRef = useRef(body);
  useEffect(() => {
    bodyRef.current = body;
  });

  useEffect(() => {
    const current = bodyRef.current;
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
      .request<{ data: T }>({
        path,
        method,
        ...(method === 'POST' ? { json: current } : {}),
        signal: abort.signal,
      })
      .then(
        ({ data }) => {
          if (abort.signal.aborted) return;
          setState({ key, attempt, status: 'ready', data });
        },
        (error: unknown) => {
          if (abort.signal.aborted) return;
          setState((was) => ({
            key,
            attempt,
            status: 'error',
            failure: failureOf(error),
            ...(was.data !== undefined ? { data: was.data } : {}),
          }));
        },
      );
    return () => abort.abort();
  }, [api, path, key, attempt, method]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const stop = useCallback(() => {
    controller.current?.abort();
    setState((was) => ({ ...was, status: 'stopped' }));
  }, []);
  const fresh = state.key === key && state.attempt === attempt;
  return {
    status: body ? (fresh ? state.status : 'loading') : 'idle',
    // An answer of an earlier body stays on screen, dimmed, until this one comes; an error leaves the screen to the alert.
    data: state.status === 'error' && fresh ? undefined : state.data,
    ...(fresh && state.failure ? { failure: state.failure } : {}),
    retry,
    stop,
  };
}

export interface FiscalYear {
  readonly id: string;
  readonly name: string;
  readonly start: string;
  readonly end: string;
}

interface FiscalYearRecord {
  readonly id: string;
  readonly name: string;
  readonly yearStartDate: string;
  readonly yearEndDate: string;
  readonly active: boolean;
}

/** The fiscal years the person may choose, oldest first, with the one that holds today (or the last one). */
export function useFiscalYears(): {
  readonly years: readonly FiscalYear[];
  readonly current: FiscalYear | undefined;
  readonly ready: boolean;
} {
  const api = useApiClient();
  const [years, setYears] = useState<readonly FiscalYear[] | undefined>();
  useEffect(() => {
    let live = true;
    void api
      .request<{ data: { items: FiscalYearRecord[] } }>({
        path: 'documents/fiscalYear/records',
        query: { limit: '60' },
      })
      .then(({ data }) => {
        if (!live) return;
        setYears(
          data.items
            .filter((item) => item.active)
            .map((item) => ({
              id: item.id,
              name: item.name,
              start: item.yearStartDate,
              end: item.yearEndDate,
            }))
            .sort((a, b) => a.start.localeCompare(b.start)),
        );
      })
      .catch(() => {
        if (live) setYears([]);
      });
    return () => {
      live = false;
    };
  }, [api]);
  return useMemo(() => {
    const list = years ?? [];
    const today = companyToday();
    const current =
      list.find((year) => year.start <= today && today <= year.end) ??
      list.at(-1);
    return { years: list, current, ready: years !== undefined };
  }, [years]);
}
