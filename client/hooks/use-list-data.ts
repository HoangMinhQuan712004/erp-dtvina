import { ApiClientError, useApiClient } from '@nocobase/app-client';
import { replaceEqualDeep } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  dataChangeEpoch,
  useDataChange,
  type DataChange,
  type DataScope,
} from './use-data-changes.js';
import { peekRead } from '#lib/read-ahead';
import { recall, remember as keep } from '#lib/remembered-answers';

export interface ListDataOptions<T> {
  keepPreviousData?: boolean;
  /**
   * Show the last answer for this path at once when the view mounts again, while it is asked anew
   * (`#lib/remembered-answers`). For small summaries a person comes back to, not for lists they edit.
   */
  remember?: boolean;
  /** A covered view keeps its data, defers reads and reads again on return. */
  active?: boolean;
  /**
   * What this view reads. An announced change overlapping one of them updates
   * it: a view declaring exactly one scope takes that scope's confirmed result
   * without a request; every other affected view reads again, now when
   * active, otherwise on return.
   */
  scopes?: readonly DataScope[];
  /**
   * Applies a change's confirmed results to the shown data before the
   * verification read, such as adding a created row or dropping a deleted one.
   * Return `undefined` to keep the data until that read.
   */
  merge?: (current: T, change: DataChange) => T | undefined;
}

/**
 * A list's request path with its query: empty values left out and the keys in a fixed order, so the same search,
 * filter, sort and page always make the same path. `useListData` reads once per distinct path, which is what keeps
 * "one request per applied filter" (build-plan.md, 6i): re-applying an equal filter changes nothing.
 */
export function buildListPath(
  path: string,
  query: Readonly<Record<string, string | number | null | undefined>>,
): string {
  const params = new URLSearchParams();
  for (const key of Object.keys(query).sort()) {
    const value = query[key];
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

/**
 * First reads of the same path that start together share one request (perf-client.md section 11: three components of
 * "Cài đặt kế toán" each asked for the roles, three identical requests in 50 ms). Only a read that starts while an
 * identical one started at most `JOIN_WINDOW_MS` ago and no write was announced since: a read that follows a write (a
 * reload) always asks the server again, so nothing older than the write is ever shown. The request is cancelled only when
 * every view that joined it has left.
 */
const JOIN_WINDOW_MS = 100;
interface SharedRead {
  readonly promise: Promise<unknown>;
  readonly controller: AbortController;
  readonly epoch: number;
  readonly startedAt: number;
  users: number;
}
const shared = new WeakMap<object, Map<string, SharedRead>>();

/**
 * Reads asked before the view that shows them exists (`routing/create-warmup.ts`: the add drawer of the list on screen).
 * A first read of the same path takes the answer while it is young and no write was announced since; a reload asks the
 * server as usual.
 */
export const WARM_READ_MS = 30_000;
interface WarmRead {
  readonly promise: Promise<unknown>;
  readonly epoch: number;
  readonly at: number;
}
const warm = new WeakMap<object, Map<string, WarmRead>>();

function warmed(api: object, path: string): Promise<unknown> | undefined {
  const entry = warm.get(api)?.get(path);
  if (
    !entry ||
    entry.epoch !== dataChangeEpoch() ||
    Date.now() - entry.at > WARM_READ_MS
  )
    return undefined;
  return entry.promise;
}

export function warmRead(
  api: ReturnType<typeof useApiClient>,
  path: string,
): void {
  if (warmed(api, path)) return;
  let reads = warm.get(api);
  if (!reads) warm.set(api, (reads = new Map<string, WarmRead>()));
  const promise = api.request<unknown>({ path });
  reads.set(path, { promise, epoch: dataChangeEpoch(), at: Date.now() });
  // A failure is dropped: the view asks for itself.
  promise.catch(() => reads.delete(path));
}

function startRead<T>(
  api: ReturnType<typeof useApiClient>,
  path: string,
  join: boolean,
  signal: AbortSignal,
): Promise<T> {
  if (!join) return api.request<T>({ path, signal });
  const early = warmed(api, path);
  if (early)
    return (early as Promise<T>).catch(() => api.request<T>({ path, signal }));
  let reads = shared.get(api);
  if (!reads) shared.set(api, (reads = new Map<string, SharedRead>()));
  let read = reads.get(path);
  const now = Date.now();
  if (
    !read ||
    read.epoch !== dataChangeEpoch() ||
    now - read.startedAt > JOIN_WINDOW_MS
  ) {
    const controller = new AbortController();
    const made: SharedRead = {
      promise: api.request<T>({ path, signal: controller.signal }),
      controller,
      epoch: dataChangeEpoch(),
      startedAt: now,
      users: 0,
    };
    reads.set(path, made);
    void made.promise
      .finally(() => {
        if (reads.get(path) === made) reads.delete(path);
      })
      .catch(() => undefined);
    read = made;
  }
  const mine = read;
  mine.users += 1;
  signal.addEventListener('abort', () => {
    mine.users -= 1;
    if (mine.users > 0) return;
    // Nobody waits for it any more: it is cancelled and no later read joins it.
    if (reads.get(path) === mine) reads.delete(path);
    mine.controller.abort();
  });
  return mine.promise as Promise<T>;
}

/** `GET documents/:type`, the type's description. */
const DESCRIPTION = /^documents\/[^/?]+$/u;

/** What a view reading a record shows once a confirmed write removed it. */
function removedError(path: string): ApiClientError {
  return new ApiClientError('The record no longer exists.', {
    status: 404,
    reason: 'RECORD_REMOVED',
    method: 'GET',
    url: path,
  });
}

/**
 * Asks the server for `path` ahead of the view that will show it and keeps the answer for `remember: true` views
 * (`#lib/remembered-answers`). A failure is dropped silently: the view will ask for itself.
 */
export function prefetchRemembered(
  api: ReturnType<typeof useApiClient>,
  path: string,
  signal: AbortSignal,
): Promise<void> {
  return api.request<unknown>({ path, signal }).then(
    (data) => {
      if (!signal.aborted) keep(api, path, data);
    },
    () => undefined,
  );
}

/**
 * Records deleted in this session, by their API path. A drawer stays mounted while it closes, and the change a delete
 * announces made its process, activity and page reads ask for the record again: three 404s in the console (qt-mold re-check,
 * item 10). A read of a deleted record, or of anything under it, is not made.
 */
const goneRecords = new Set<string>();

export function markRecordGone(path: string): void {
  goneRecords.add(path);
}

const isGone = (path: string): boolean => {
  if (!goneRecords.size) return false;
  const bare = path.split('?')[0] ?? path;
  for (const gone of goneRecords)
    if (bare === gone || bare.startsWith(`${gone}/`)) return true;
  return false;
};

/** A successful result belongs to one query and refresh generation only. */
export function useListData<T>(
  path: string,
  options: boolean | ListDataOptions<T> = false,
) {
  const {
    keepPreviousData = false,
    active = true,
    scopes,
    merge,
    remember: asked = false,
  } = typeof options === 'boolean' ? { keepPreviousData: options } : options;
  // What a kind of paper is made of is read on every opening of it; seen before, it stands in the first pass.
  const remember = asked || DESCRIPTION.test(path);
  const api = useApiClient();
  const [revision, setRevision] = useState(0);
  const key = useMemo(
    () => ({ path, revision, active }),
    [path, revision, active],
  );
  const generationRef = useRef(0);
  /** Whether a view has asked `loading`: only then is an answer equal to the one shown worth a draw. */
  const watchesLoadingRef = useRef(false);
  const controllerRef = useRef<AbortController | undefined>(undefined);
  const [result, setResult] = useState<{
    path: string;
    key?: typeof key;
    data?: T;
    error?: unknown;
  }>(() => {
    // What arrived with the record's page draws on the first render, with no waiting frame (`#lib/read-ahead`).
    const early = active ? peekRead<T>(path) : undefined;
    return {
      path,
      key: early?.current ? key : undefined,
      data: early?.data ?? (remember ? recall<T>(api, path) : undefined),
    };
  });
  // A view that starts asking later (a right known only now) takes what came with the record's page while it draws,
  // so the answer of its read changes nothing.
  if (active && result.data === undefined && result.error === undefined) {
    const early = result.path === path ? peekRead<T>(path) : undefined;
    if (early?.current) setResult({ path, key, data: early.data });
  }
  useEffect(() => {
    if (!active || isGone(path)) return;
    const request = new AbortController();
    controllerRef.current = request;
    const ticket = generationRef.current;
    void startRead<T>(api, path, revision === 0, request.signal).then(
      (data) => {
        if (remember && !request.signal.aborted) keep(api, path, data);
        if (!request.signal.aborted && ticket === generationRef.current)
          // perf-client.md C2: parts equal to what is shown keep their references (structural sharing, as React
          // Query does by default), so a re-read with unchanged rows draws no row again and an edited row draws
          // alone. The value is the server's answer either way.
          setResult((old) => {
            const next =
              old.data === undefined
                ? data
                : replaceEqualDeep<T>(old.data, data);
            // The same answer for the same question keeps the same object, so nothing is drawn again for it: what
            // came with a record's page is read once more here, and on a form each such draw was 100 ms.
            return old.path === path &&
              (old.key === key || !watchesLoadingRef.current) &&
              old.data === next &&
              old.error === undefined
              ? old
              : { path, key, data: next };
          });
      },
      (error: unknown) => {
        if (request.signal.aborted || ticket !== generationRef.current) return;
        if (
          remember &&
          error instanceof ApiClientError &&
          [401, 403, 404].includes(error.status)
        )
          keep(api, path, undefined);
        setResult((old) => ({
          ...(old.path === path &&
          !(
            error instanceof ApiClientError &&
            [401, 403, 404].includes(error.status)
          )
            ? old
            : {}),
          path,
          key,
          error,
        }));
      },
    );
    return () => request.abort();
  }, [api, path, key, active, revision, remember]);
  const invalidate = useCallback(() => {
    // Invalidate synchronously, before React commits the next request effect.
    generationRef.current += 1;
    controllerRef.current?.abort();
  }, []);
  const reload = useCallback(() => {
    invalidate();
    setRevision((value) => value + 1);
  }, [invalidate]);
  const replaceData = useCallback(
    (data: T) => {
      invalidate();
      if (remember) keep(api, path, data);
      setResult({ path, key, data });
    },
    [api, path, key, invalidate, remember],
  );
  useDataChange(scopes, (change) => {
    const exact =
      scopes?.length === 1 ? change.results?.[scopes[0]] : undefined;
    if (exact !== undefined) {
      // The confirmed server outcome is newer than any read in flight.
      if (exact !== null) replaceData(exact as T);
      else {
        // The record is gone: drop its data now rather than waiting for a
        // read, so neither a slow read nor a failed one can show it again.
        invalidate();
        setResult({ path, key, error: removedError(path) });
      }
      return;
    }
    if (merge) {
      invalidate();
      // Merge into the latest state so changes announced together accumulate.
      setResult((old) => {
        const current = old.path === path && !old.error ? old.data : undefined;
        const merged =
          current === undefined ? undefined : merge(current, change);
        return merged === undefined ? old : { ...old, data: merged };
      });
    }
    reload();
  });
  return {
    path: result.path,
    // A view that stays mounted while its path changes (a role to another role) shows the remembered answer of
    // the new path at once, as a view that mounts does, while the new read is on its way.
    data:
      result.path === path
        ? // A view that was not asking yet (waiting to know the right) still draws what came with the record's page.
          (result.data ??
          (result.error === undefined ? peekRead<T>(path)?.data : undefined))
        : (peekRead<T>(path)?.data ??
          (keepPreviousData
            ? result.data
            : remember
              ? recall<T>(api, path)
              : undefined)),
    get loading() {
      watchesLoadingRef.current = true;
      return !active || result.path !== path || result.key !== key;
    },
    error: result.path === path ? result.error : undefined,
    revision,
    reload,
    replaceData,
  };
}
