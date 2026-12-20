import {
  useDimensionFilterKey,
  writeDimensionFilters,
  type DimensionFilters,
} from './dimension-filters.js';
import {
  FINANCE_BOOK_NAMES,
  writeFinanceBook,
} from './finance-book-filters.js';
import { useCallback, useMemo, useState } from 'react';

import { usePageSearchParams } from '#hooks/use-page-search';

import { buildLedgerItems } from './ledger-items.js';
import {
  exportFilters,
  ledgerQuery,
  readLedgerFilters,
  readLedgerSort,
  type LedgerFilters,
  type LedgerPage,
  type LedgerSort,
} from './model.js';
import { pathUnder, useReportsBase } from './reports-base.js';
import { usePagedReport } from './use-report.js';
import { backToFirstPage, readPaging } from './use-report-paging.js';

export type LedgerScreenKind = 'generalLedger' | 'partyLedger';

/** The filters of a ledger screen as they stand on the URL, and what changing them does. */
export type LedgerPatch = Partial<LedgerFilters>;

const FLAGS = [
  'showCancelled',
  'showOpeningEntries',
  'excludeClosing',
] as const;
const LISTS = ['accounts', 'parties', 'costCenters', 'projects'] as const;

/**
 * One ledger screen's state (general ledger and party ledger share it): the filters live on the URL so a reload and a
 * link keep them, every change reads the report again, and the pages read so far feed the lines the screen draws.
 */
export function useLedgerScreen(kind: LedgerScreenKind) {
  const base = useReportsBase();
  const [params, setParams] = usePageSearchParams();
  const search = params.toString();
  const dimensionKey = useDimensionFilterKey();
  // Today's date is read once per URL, so a report left open overnight does not change under the person's hands.
  const filters = useMemo(
    () => readLedgerFilters(new URLSearchParams(search), kind),
    [search, kind, dimensionKey],
  );
  const query = useMemo(() => ledgerQuery(filters, kind), [filters, kind]);
  // The sort is the person's view of the lines, on the URL with the filters; the server sorts and pages it by keyset.
  const sort = useMemo(
    () => readLedgerSort(new URLSearchParams(search), filters.groupBy),
    [search, filters.groupBy],
  );
  const { page, pageSize } = useMemo(
    () => readPaging(new URLSearchParams(search)),
    [search],
  );
  const readQuery = useMemo(
    () => ({
      ...query,
      limit: String(pageSize),
      ...(sort ? { sortBy: sort.by, sortDir: sort.dir } : {}),
    }),
    [query, sort, pageSize],
  );
  const read = usePagedReport<LedgerPage>(
    pathUnder(base, `accounting/reports/${kind}`),
    // Party ledger needs its party type; the URL always has one by default.
    readQuery,
    page,
  );
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  const update = useCallback(
    (patch: LedgerPatch) => {
      setParams((current) => {
        const next = new URLSearchParams(current);
        backToFirstPage(next);
        for (const [name, value] of Object.entries(patch)) {
          if (name === 'dimensions') {
            writeDimensionFilters(next, {
              dimensions: value as DimensionFilters['dimensions'],
            });
            continue;
          }
          if (name === 'from' || name === 'to') {
            if (typeof value === 'string' && value) next.set(name, value);
            else next.delete(name);
          } else if ((FINANCE_BOOK_NAMES as readonly string[]).includes(name)) {
            writeFinanceBook(next, { [name]: value });
          } else if (name === 'includeDimensions') {
            // On unless the URL says otherwise, so only "off" is written.
            if (value) next.delete(name);
            else next.set(name, '0');
          } else if (name === 'showReversals') {
            // On unless the URL says otherwise (the server's default), so only "off" is written.
            if (value) next.delete(name);
            else next.set(name, '0');
          } else if ((FLAGS as readonly string[]).includes(name)) {
            if (value) next.set(name, '1');
            else next.delete(name);
          } else if ((LISTS as readonly string[]).includes(name)) {
            const list = value as readonly string[];
            if (list.length) next.set(name, list.join(','));
            else next.delete(name);
          } else if (typeof value === 'string' && value) next.set(name, value);
          else next.delete(name);
        }
        return next;
      });
      setCollapsed(new Set());
    },
    [setParams],
  );
  const setSort = useCallback(
    (next: LedgerSort | null) => {
      setParams((current) => {
        const params = new URLSearchParams(current);
        backToFirstPage(params);
        if (next) {
          params.set('sortBy', next.by);
          params.set('sortDir', next.dir);
        } else {
          params.delete('sortBy');
          params.delete('sortDir');
        }
        return params;
      });
      setCollapsed(new Set());
    },
    [setParams],
  );
  /** Every filter back to its first value, the dates included. */
  const clear = useCallback(() => {
    setParams((current) => {
      const next = new URLSearchParams();
      // The sort is not a filter.
      for (const name of ['sortBy', 'sortDir', 'pageSize']) {
        const value = current.get(name);
        if (value) next.set(name, value);
      }
      // The party type of the party ledger is a choice of the screen, not a filter to drop.
      if (kind === 'partyLedger' && current.get('partyType'))
        next.set('partyType', current.get('partyType')!);
      return next;
    });
    setCollapsed(new Set());
  }, [kind, setParams]);

  const view = useMemo(
    () => buildLedgerItems(read.pages, collapsed),
    [read.pages, collapsed],
  );
  const toggle = useCallback(
    (key: string) =>
      setCollapsed((was) => {
        const next = new Set(was);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
    [],
  );
  const exporting = useMemo(() => exportFilters(query), [query]);
  return {
    filters,
    query,
    read,
    view,
    collapsed,
    toggle,
    update,
    clear,
    exporting,
    sort,
    setSort,
    page,
    pageSize,
  };
}
