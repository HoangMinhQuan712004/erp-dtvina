import { ApiClientError, useApiClient } from '@nocobase/app-client';
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Reads one accounting report (`GET /api/accounting/reports/...`, accounting-plan.md B9) for a report screen, one page at a
 * time by number (docs/design/accounting-ui.md, "Phân trang báo cáo bằng số trang"): the page is on the URL, a new query or a
 * new page number reads again, and the page asked for replaces the one shown. The numbers that run across pages (the
 * running balance) are the server's, so the screen never adds them itself; a request still in flight for the old page is
 * aborted.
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
      { error?: { metadata?: Record<string, unknown> } } | undefined;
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

export interface PagedReport<P> {
  readonly status: ReportStatus;
  /** The page read: one element, kept as a list so a screen's builder takes it as it always did. */
  readonly pages: readonly P[];
  readonly failure?: ReportFailure;
  /** Reads the page again. */
  readonly retry: () => void;
  /** Stops a read that is taking long; the screen offers to run it again. */
  readonly stop: () => void;
}

/** What a screen's state area needs of a read, whatever it reads. */
export type ReportRead = Pick<
  PagedReport<never>,
  'status' | 'failure' | 'retry' | 'stop'
>;

/** The cursors a ledger answer says about its neighbours: the next page's and the previous page's. */
interface Neighbours {
  readonly nextCursor?: string | null;
  readonly prevCursor?: string | null;
  readonly page?: number;
}

/**
 * One page of a report by number. `page` goes to the server; when the neighbour page was read a moment ago its cursor goes
 * too, which is the cheap way for a server to the page (one indexed statement) instead of searching for where the page
 * starts. The cursors known are kept for this query only; a link or a reload has none and the server finds the page itself.
 */
export function usePagedReport<P extends object>(
  path: string,
  query: Readonly<Record<string, unknown>> | null,
  page: number,
  /** `post`: the query goes in a JSON body (a report whose filters are lists and flags), with `limit` the page size. */
  options?: { readonly post?: { readonly limit: number } },
): PagedReport<P> {
  const api = useApiClient();
  const postLimit = options?.post?.limit;
  const key = query ? `${path}?${JSON.stringify(query)}|${postLimit ?? ''}` : '';
  const cursorsRef = useRef<{ key: string; byPage: Map<number, string> }>({
    key: '',
    byPage: new Map(),
  });
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    readonly key: string;
    readonly page: number;
    readonly attempt: number;
    readonly status: ReportStatus;
    readonly data?: P;
    readonly failure?: ReportFailure;
  }>({ key: '', page: 1, attempt: 0, status: 'idle' });
  const controllerRef = useRef<AbortController | undefined>(undefined);
  const queryRef = useRef(query);
  useEffect(() => {
    queryRef.current = query;
  });

  useEffect(() => {
    const current = queryRef.current;
    if (!current) {
      setState({ key, page, attempt, status: 'idle' });
      return;
    }
    if (cursorsRef.current.key !== key)
      cursorsRef.current = { key, byPage: new Map() };
    const known = cursorsRef.current.byPage.get(page);
    const controller = new AbortController();
    controllerRef.current = controller;
    // The page shown stays until the next one arrives, so the table does not blink between two pages.
    setState((was) => ({
      key,
      page,
      attempt,
      status: 'loading',
      ...(was.key === key && was.data ? { data: was.data } : {}),
    }));
    void api
      .request<{ data: P & Neighbours }>({
        path,
        ...(postLimit !== undefined
          ? {
              method: 'POST' as const,
              json: {
                ...current,
                limit: postLimit,
                ...(page > 1 ? { page } : {}),
                ...(known ? { cursor: known } : {}),
              },
            }
          : {
              query: {
                ...(current as Readonly<Record<string, string>>),
                ...(page > 1 ? { page: String(page) } : {}),
                ...(known ? { cursor: known } : {}),
              },
            }),
        signal: controller.signal,
      })
      .then(
        ({ data }) => {
          if (controller.signal.aborted) return;
          const number = data.page ?? page;
          if (data.nextCursor)
            cursorsRef.current.byPage.set(number + 1, data.nextCursor);
          if (data.prevCursor)
            cursorsRef.current.byPage.set(number - 1, data.prevCursor);
          setState({ key, page, attempt, status: 'ready', data });
        },
        (error: unknown) => {
          if (controller.signal.aborted) return;
          setState({
            key,
            page,
            attempt,
            status: 'error',
            failure: failureOf(error),
          });
        },
      );
    return () => controller.abort();
  }, [api, path, key, page, attempt, postLimit]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const stop = useCallback(() => {
    controllerRef.current?.abort();
    setState((was) => ({ ...was, status: 'stopped' }));
  }, []);

  // A render between a change of the query and its effect still holds the old state: its key says it is not this query's.
  const fresh =
    state.key === key && state.page === page && state.attempt === attempt;
  const showing = state.key === key ? state.data : undefined;
  return {
    status: query ? (fresh ? state.status : 'loading') : 'idle',
    pages: showing ? [showing] : [],
    ...(fresh && state.failure ? { failure: state.failure } : {}),
    retry,
    stop,
  };
}
