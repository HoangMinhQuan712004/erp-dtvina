import { useApiClient } from '@nocobase/app-client';
import { useCallback, useEffect, useRef, useState } from 'react';

import { failureOf, type ReportFailure, type ReportStatus } from '../reports/use-report.js';

import type { DayBookPage, DayBookVoucher } from './audit-model.js';

export interface DayBookRead {
  readonly status: ReportStatus;
  readonly vouchers: readonly DayBookVoucher[];
  readonly total: DayBookPage['total'] | undefined;
  readonly immutable: boolean;
  readonly failure?: ReportFailure;
  /** The next page is being read (the rows already read stay on screen). */
  readonly loadingMore: boolean;
  readonly hasMore: boolean;
  readonly loadMore: () => void;
  readonly retry: () => void;
  readonly stop: () => void;
}

const PAGE = 100;

/**
 * The Day Book by whole vouchers, a page after the other: the first read when the filters change, the next with the `nextCursor` the
 * last page gave (the screen asks for it when its end comes into view). The totals of the whole period come with the first page.
 * `body: null` reads nothing.
 */
export function useDayBook(body: Readonly<Record<string, unknown>> | null): DayBookRead {
  const api = useApiClient();
  const key = body ? JSON.stringify(body) : '';
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    readonly key: string;
    readonly status: ReportStatus;
    readonly vouchers: readonly DayBookVoucher[];
    readonly total: DayBookPage['total'] | undefined;
    readonly immutable: boolean;
    readonly cursor: string | null;
    readonly failure?: ReportFailure;
  }>({ key: '', status: 'idle', vouchers: [], total: undefined, immutable: false, cursor: null });
  const [loadingMore, setLoadingMore] = useState(false);
  const bodyRef = useRef(body);
  const moving = useRef(false);
  const controller = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    bodyRef.current = body;
  });

  useEffect(() => {
    const current = bodyRef.current;
    moving.current = false;
    // A new query starts again from the first page.
    // eslint-disable-next-line react-hooks/set-state-in-effect, @eslint-react/set-state-in-effect
    setLoadingMore(false);
    if (!current) {
      setState({ key, status: 'idle', vouchers: [], total: undefined, immutable: false, cursor: null });
      return;
    }
    const abort = new AbortController();
    controller.current = abort;
    setState((was) => ({ ...was, key, status: 'loading', cursor: null, failure: undefined }));
    void api
      .request<{ data: DayBookPage }>({
        path: 'accounting/reports/dayBook',
        method: 'POST',
        json: { ...current, limit: PAGE },
        signal: abort.signal,
      })
      .then(
        ({ data }) => {
          if (abort.signal.aborted) return;
          setState({
            key,
            status: 'ready',
            vouchers: data.vouchers,
            total: data.total,
            immutable: data.immutable,
            cursor: data.nextCursor,
          });
        },
        (error: unknown) => {
          if (abort.signal.aborted) return;
          setState({
            key,
            status: 'error',
            vouchers: [],
            total: undefined,
            immutable: false,
            cursor: null,
            failure: failureOf(error),
          });
        },
      );
    return () => abort.abort();
  }, [api, key, attempt]);

  const loadMore = useCallback(() => {
    const current = bodyRef.current;
    if (!current || !state.cursor || moving.current || state.key !== key) return;
    moving.current = true;
    setLoadingMore(true);
    const cursor = state.cursor;
    const abort = new AbortController();
    controller.current = abort;
    void api
      .request<{ data: DayBookPage }>({
        path: 'accounting/reports/dayBook',
        method: 'POST',
        json: { ...current, limit: PAGE, cursor },
        signal: abort.signal,
      })
      .then(
        ({ data }) => {
          if (abort.signal.aborted) return;
          moving.current = false;
          setLoadingMore(false);
          setState((was) =>
            was.key !== key
              ? was
              : {
                  ...was,
                  vouchers: [...was.vouchers, ...data.vouchers],
                  cursor: data.nextCursor,
                },
          );
        },
        (error: unknown) => {
          if (abort.signal.aborted) return;
          moving.current = false;
          setLoadingMore(false);
          setState((was) => ({ ...was, status: 'error', failure: failureOf(error) }));
        },
      );
  }, [api, state.cursor, state.key, key]);

  const stop = useCallback(() => {
    controller.current?.abort();
    moving.current = false;
    setLoadingMore(false);
    setState((was) => ({ ...was, status: 'stopped' }));
  }, []);

  const fresh = state.key === key;
  return {
    status: body ? (fresh ? state.status : 'loading') : 'idle',
    vouchers: fresh ? state.vouchers : [],
    total: fresh ? state.total : undefined,
    immutable: state.immutable,
    ...(fresh && state.failure ? { failure: state.failure } : {}),
    loadingMore,
    hasMore: fresh && state.cursor !== null,
    loadMore,
    retry: useCallback(() => setAttempt((n) => n + 1), []),
    stop,
  };
}
