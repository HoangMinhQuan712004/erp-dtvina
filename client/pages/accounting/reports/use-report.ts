import { ApiClientError, useApiClient } from '@nocobase/app-client';
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Reads one accounting report (`GET /api/accounting/reports/...`, accounting-plan.md B9) for a report screen. A report
 * with `nextCursor` is read a page at a time: the first page when the query changes, the next one on `loadMore`, each
 * page appended. The numbers that run across pages (the running balance) are the server's, so the screen never adds
 * them itself. A new query drops the pages of the old one; a request still in flight for the old query is aborted.
 *
 * `query: null` reads nothing (the screen is waiting for a choice the report cannot run without).
 */

export type ReportStatus = 'idle' | 'loading' | 'ready' | 'error' | 'stopped';

export interface ReportFailure {
  /** The server's reason code, such as `ACCOUNTING_REPORT_TOO_LARGE`; `NETWORK` when no answer came. */
  readonly reason: string;
  readonly status: number;
  readonly message: string;
  readonly metadata: Readonly<Record<string, unknown>>;
}

export function failureOf(error: unknown): ReportFailure {
  if (error instanceof ApiClientError) {
    const payload = error.payload as
      | { error?: { metadata?: Record<string, unknown> } }
      | undefined;
    return {
      reason: error.reason ?? 'UNKNOWN',
      status: error.status ?? 0,
      message: error.message,
      metadata: payload?.error?.metadata ?? {},
    };
  }
  return {
    reason: 'NETWORK',
    status: 0,
    message: error instanceof Error ? error.message : '',
    metadata: {},
  };
}

export interface KeysetReport<P> {
  readonly status: ReportStatus;
  readonly pages: readonly P[];
  readonly failure?: ReportFailure;
  /** The next page is being read. */
  readonly loadingMore: boolean;
  /** The next page could not be read; the pages already read stay. */
  readonly moreFailure?: ReportFailure;
  readonly loadMore: () => void;
  /** Reads the first page again. */
  readonly retry: () => void;
  /** Stops a read that is taking long; the screen offers to run it again. */
  readonly stop: () => void;
}

/** What a screen's state area needs of a read, whatever it reads. */
export type ReportRead = Pick<
  KeysetReport<never>,
  'status' | 'failure' | 'retry' | 'stop'
>;

const cursorOf = (page: object | undefined): string | null | undefined =>
  (page as { readonly nextCursor?: string | null } | undefined)?.nextCursor;

/** What a page of the next read adds to the query, or null when the last page read was the last. */
export type NextPage<P> = (
  pages: readonly P[],
) => Readonly<Record<string, string>> | null;

/** A ledger's pages follow each other by `cursor`. */
const byCursor: NextPage<object> = (pages) => {
  const cursor = cursorOf(pages.at(-1));
  return cursor ? { cursor } : null;
};

export function useKeysetReport<P extends object>(
  path: string,
  query: Readonly<Record<string, string>> | null,
  /** How the page after the last one is asked for; `cursor` from the last page by default (the aging report uses `offset`). */
  next: NextPage<P> = byCursor,
): KeysetReport<P> {
  const api = useApiClient();
  const key = query ? `${path}?${JSON.stringify(query)}` : '';
  const queryRef = useRef(query);
  useEffect(() => {
    queryRef.current = query;
  });
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    readonly key: string;
    readonly attempt: number;
    readonly status: ReportStatus;
    readonly pages: readonly P[];
    readonly failure?: ReportFailure;
    readonly loadingMore: boolean;
    readonly moreFailure?: ReportFailure | undefined;
  }>({ key: '', attempt: 0, status: 'idle', pages: [], loadingMore: false });
  const controllerRef = useRef<AbortController | undefined>(undefined);
  const moreRef = useRef<AbortController | undefined>(undefined);

  useEffect(() => {
    moreRef.current?.abort();
    const current = queryRef.current;
    if (!current) {
      setState({ key, attempt, status: 'idle', pages: [], loadingMore: false });
      return;
    }
    const controller = new AbortController();
    controllerRef.current = controller;
    setState({ key, attempt, status: 'loading', pages: [], loadingMore: false });
    void api
      .request<{ data: P }>({ path, query: current, signal: controller.signal })
      .then(
        ({ data }) => {
          if (controller.signal.aborted) return;
          setState({
            key,
            attempt,
            status: 'ready',
            pages: [data],
            loadingMore: false,
          });
        },
        (error: unknown) => {
          if (controller.signal.aborted) return;
          setState({
            key,
            attempt,
            status: 'error',
            pages: [],
            failure: failureOf(error),
            loadingMore: false,
          });
        },
      );
    return () => controller.abort();
  }, [api, path, key, attempt]);

  const loadMore = useCallback(() => {
    const more = next(state.pages);
    const current = queryRef.current;
    if (!more || !current || state.loadingMore || state.status !== 'ready')
      return;
    const controller = new AbortController();
    moreRef.current = controller;
    const { key: forKey, attempt: forAttempt } = state;
    setState((was) => ({
      ...was,
      loadingMore: true,
      moreFailure: undefined,
    }));
    void api
      .request<{ data: P }>({
        path,
        query: { ...current, ...more },
        signal: controller.signal,
      })
      .then(
        ({ data }) => {
          if (controller.signal.aborted) return;
          setState((was) =>
            was.key === forKey && was.attempt === forAttempt
              ? { ...was, pages: [...was.pages, data], loadingMore: false }
              : was,
          );
        },
        (error: unknown) => {
          if (controller.signal.aborted) return;
          setState((was) =>
            was.key === forKey && was.attempt === forAttempt
              ? {
                  ...was,
                  loadingMore: false,
                  moreFailure: failureOf(error),
                }
              : was,
          );
        },
      );
  }, [api, path, state, next]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const stop = useCallback(() => {
    controllerRef.current?.abort();
    setState((was) => ({ ...was, status: 'stopped' }));
  }, []);

  // A render between a query change and its effect still shows the old state; the key says it is not this query's.
  const fresh = state.key === key && state.attempt === attempt;
  return {
    status: query ? (fresh ? state.status : 'loading') : 'idle',
    pages: fresh ? state.pages : [],
    ...(fresh && state.failure ? { failure: state.failure } : {}),
    loadingMore: fresh && state.loadingMore,
    ...(fresh && state.moreFailure ? { moreFailure: state.moreFailure } : {}),
    loadMore,
    retry,
    stop,
  };
}
