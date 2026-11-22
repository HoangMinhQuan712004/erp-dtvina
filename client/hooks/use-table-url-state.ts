import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from '@nocobase/i18n/client';
import { usePagePathname } from '../routing/page-route-scope.js';
import { usePageSearchParams } from './use-page-search.js';
import type { SetURLSearchParams } from 'react-router';
import type {
  OnChangeFn,
  PaginationState,
  SortingState,
} from '@tanstack/react-table';

import {
  parseConditions,
  serializeConditions,
  type DataTableFilterField,
  type FilterCondition,
} from '#components/data-table/filter-model';

/** A bounded recovery failed because concurrent writes kept moving the final page. */
export class ListRecoveryError extends Error {}

const sizes = [10, 20, 50, 100] as const;

/** The query keys a table owns: its page, page size and sorting. A list's return target forwards these. */
export const TABLE_URL_KEYS = [
  'page',
  'pageSize',
  'sort',
  'order',
  'orderBy',
] as const;

interface TableUrlOptions {
  defaultPageSize?: number;
  pageSizeOptions?: readonly number[];
  sortColumns: readonly string[];
  defaultSorting?: SortingState;
  /** Match the existing endpoint contract; do not translate URLs on upgrade. */
  sortFormat?: 'sort-order' | 'orderBy';
  rowCount?: number;
  active?: boolean;
  revision?: number;
}

/** One parser for both the visible controls and the request. */
export function readTableUrlState(
  params: URLSearchParams,
  {
    defaultPageSize = 10,
    pageSizeOptions = sizes,
    sortColumns,
    defaultSorting = [],
    sortFormat = 'sort-order',
  }: TableUrlOptions,
) {
  const page = Number(params.get('page'));
  const size = Number(params.get('pageSize'));
  const fallback = defaultSorting.filter((sort) =>
    sortColumns.includes(sort.id),
  );
  const fields =
    sortFormat === 'orderBy'
      ? (params.get('orderBy') ?? '').split(',').map((part) => {
          const [id, direction = 'asc', ...rest] = part.trim().split(/\s+/u);
          return { id, direction: rest.length ? '' : direction };
        })
      : [
          {
            id: params.get('sort') ?? sortColumns[0],
            direction: params.get('order'),
          },
        ];
  const valid = fields.every(
    ({ id, direction }) =>
      id &&
      sortColumns.includes(id) &&
      (direction === 'asc' || direction === 'desc'),
  );
  const sortingState: SortingState = valid
    ? fields
        .filter(
          (field, index) =>
            fields.findIndex((other) => other.id === field.id) === index,
        )
        .map(({ id, direction }) => ({ id, desc: direction === 'desc' }))
    : fallback;
  return {
    paginationState: {
      pageIndex: Number.isSafeInteger(page) && page > 0 ? page - 1 : 0,
      pageSize: pageSizeOptions.includes(size) ? size : defaultPageSize,
    },
    sortingState,
  };
}

/** Keep list position shareable across overlays, refresh and browser history. */
export function useTableUrlState({
  defaultPageSize = 10,
  pageSizeOptions = sizes,
  sortColumns,
  rowCount,
  active = true,
  revision = 0,
  defaultSorting = [],
  sortFormat = 'sort-order',
}: TableUrlOptions) {
  const [params, setParams] = usePageSearchParams();
  const { paginationState, sortingState } = readTableUrlState(params, {
    defaultPageSize,
    pageSizeOptions,
    sortColumns,
    defaultSorting,
    sortFormat,
  });
  const { pageIndex, pageSize } = paginationState;
  const { t } = useTranslation();
  // The page's own path, not the location's: a drawer opening over the list must not re-render it (drawer.md).
  const pathname = usePagePathname();
  const contextParams = new URLSearchParams(params);
  contextParams.delete('page');
  const context = JSON.stringify([
    pathname,
    contextParams.toString(),
    revision,
  ]);
  const correctionsRef = useRef({ context, attempts: 0, expectedPage: -1 });
  const [blocked, setBlocked] = useState<string>();
  const onPaginationChange: OnChangeFn<PaginationState> = (updater) => {
    const next =
      typeof updater === 'function' ? updater(paginationState) : updater;
    setParams(
      (old) => {
        const result = new URLSearchParams(old);
        const size = pageSizeOptions.includes(next.pageSize)
          ? next.pageSize
          : defaultPageSize;
        const index =
          size !== pageSize ||
          !Number.isSafeInteger(next.pageIndex) ||
          next.pageIndex < 0
            ? 0
            : next.pageIndex;
        result.set('page', String(index + 1));
        result.set('pageSize', String(size));
        return result;
      },
      { replace: false },
    );
  };
  const onSortingChange: OnChangeFn<SortingState> = (updater) => {
    const next =
      typeof updater === 'function' ? updater(sortingState) : updater;
    setParams(
      (old) => {
        const result = new URLSearchParams(old);
        result.delete('page');
        if (sortFormat === 'orderBy') {
          const valid = next.filter((sort) => sortColumns.includes(sort.id));
          if (valid.length)
            result.set(
              'orderBy',
              valid
                .map((sort) => `${sort.id}${sort.desc ? ' desc' : ''}`)
                .join(','),
            );
          else result.delete('orderBy');
        } else if (next[0] && sortColumns.includes(next[0].id)) {
          result.set('sort', next[0].id);
          result.set('order', next[0].desc ? 'desc' : 'asc');
        } else {
          result.delete('sort');
          result.delete('order');
        }
        return result;
      },
      { replace: true },
    );
  };
  // Only pass a count for the current, successfully loaded query.
  useEffect(() => {
    if (
      !active ||
      rowCount === undefined ||
      !Number.isSafeInteger(rowCount) ||
      rowCount < 0
    )
      return;
    if (
      correctionsRef.current.context !== context ||
      (correctionsRef.current.expectedPage !== -1 &&
        correctionsRef.current.expectedPage !== pageIndex)
    )
      correctionsRef.current = { context, attempts: 0, expectedPage: -1 };
    const lastPage = Math.max(0, Math.ceil(rowCount / pageSize) - 1);
    if (pageIndex <= lastPage) {
      correctionsRef.current.attempts = 0;
      return;
    }
    if (correctionsRef.current.attempts >= 2) {
      setBlocked(`${context}:${pageIndex}`);
      return;
    }
    correctionsRef.current.attempts += 1;
    correctionsRef.current.expectedPage = lastPage;
    setParams(
      (old) => {
        const result = new URLSearchParams(old);
        result.set('page', String(lastPage + 1));
        return result;
      },
      { replace: true },
    );
  }, [rowCount, pageSize, pageIndex, setParams, active, context]);
  return {
    error:
      blocked === `${context}:${pageIndex}`
        ? new ListRecoveryError(t('settings.listChanged'))
        : undefined,
    paginationState,
    onPaginationChange,
    sortingState,
    onSortingChange,
    // Spread into DataTable, this limits its headers and sort menu to the columns the URL accepts.
    sortableColumns: sortColumns,
    pageSizeOptions,
  };
}

/** The query an earlier write of this same task left, while React Router's own copy is still the old one. */
let pendingQuery: URLSearchParams | null = null;

/**
 * A filter write that builds on any write made earlier in the same task. React Router hands an updater the query of
 * the last render, so two writes of one action (the conditions and a field the page keeps as its own parameter, such
 * as the Users list's role) would lose the first; here the second starts from the first's result and replaces its
 * history entry, leaving one entry for one action.
 */
export function writeListQuery(
  setParams: SetURLSearchParams,
  change: (query: URLSearchParams) => void,
  { replace = false }: { readonly replace?: boolean } = {},
): void {
  const chained = pendingQuery !== null;
  setParams(
    (old) => {
      const result = new URLSearchParams(pendingQuery ?? old);
      change(result);
      if (pendingQuery === null)
        queueMicrotask(() => {
          pendingQuery = null;
        });
      pendingQuery = result;
      return result;
    },
    { replace: replace || chained },
  );
}

/**
 * The query keys of a list's advanced filter and search (docs/design/table.md, "Lọc nâng cao" item 6 and "Tìm trong
 * danh sách" item 5): `filter` holds the conditions as JSON, with a date range by its name (`last30days`) and "Me" as
 * `@me`, never as days or a person's id; `q` holds the search text.
 */
export const TABLE_FILTER_URL_KEYS = ['filter', 'q'] as const;

interface TableFilterUrlOptions {
  /** The fields the table offers; a condition on any other field, or an unfinished one, is ignored. */
  readonly fields?: readonly DataTableFilterField[];
  /** The conditions' query key; a list shown over another list's URL takes its own, such as `invitationFilter`. */
  readonly key?: string;
  /** Keys a change of the conditions removes, such as the page (the default) or a picked row. */
  readonly resetKeys?: readonly string[];
  /**
   * The presets an older link may still carry (`?preset=failedSignIn`; the owner dropped presets on 2026-11-22), each
   * the conditions it now stands for, and the key they were under. On opening such a link the conditions join the
   * filter and the key leaves the address; a key not listed is dropped quietly.
   */
  readonly legacyPresets?: {
    readonly key?: string;
    readonly conditions: Readonly<Record<string, readonly FilterCondition[]>>;
  };
}

/**
 * A list's conditions and search text on the URL. A new set of conditions is a new history entry, so the browser's
 * Back returns to the previous filter; the search box, which writes as the person types, replaces the entry. Both go
 * back to the first page.
 */
export function useTableFilterUrlState({
  fields,
  key = 'filter',
  resetKeys = ['page'],
  legacyPresets,
}: TableFilterUrlOptions = {}) {
  const [params, setParams] = usePageSearchParams();
  const raw = params.get(key);
  const conditions = useMemo(() => parseConditions(raw, fields), [raw, fields]);
  const q = (params.get('q') ?? '').trim();
  const resetKey = resetKeys.join(',');
  const setConditions = useCallback(
    (next: readonly FilterCondition[]) =>
      writeListQuery(setParams, (result) => {
        const value = serializeConditions(next);
        if (value) result.set(key, value);
        else result.delete(key);
        for (const reset of resetKey.split(','))
          if (reset) result.delete(reset);
      }),
    [setParams, key, resetKey],
  );
  const legacyKey = legacyPresets?.key ?? 'preset';
  const legacy = legacyPresets ? params.get(legacyKey) : null;
  const legacyRef = useRef(legacyPresets?.conditions);
  useEffect(() => {
    legacyRef.current = legacyPresets?.conditions;
  });
  useEffect(() => {
    if (legacy === null) return;
    const added = legacy
      .split(',')
      .flatMap((name) => legacyRef.current?.[name.trim()] ?? []);
    writeListQuery(
      setParams,
      (result) => {
        result.delete(legacyKey);
        const merged = [...parseConditions(result.get(key)), ...added];
        const value = serializeConditions(merged);
        if (value) result.set(key, value);
      },
      { replace: true },
    );
  }, [legacy, legacyKey, key, setParams]);
  const setSearch = useCallback(
    (text: string) =>
      setParams(
        (old) => {
          const result = new URLSearchParams(old);
          if (text.trim()) result.set('q', text.trim());
          else result.delete('q');
          result.delete('page');
          return result;
        },
        { replace: true },
      ),
    [setParams],
  );
  /** "Clear search and filters": one history entry, so Back brings both back. */
  const clear = useCallback(
    () =>
      // Through `writeListQuery`, so a page that also clears keys of its own in the same click keeps both changes.
      writeListQuery(setParams, (result) => {
        for (const name of [key, 'q', 'page']) result.delete(name);
      }),
    [setParams, key],
  );
  return {
    conditions,
    setConditions,
    q,
    setSearch,
    clear,
    filtered: conditions.length > 0 || q !== '',
  };
}
