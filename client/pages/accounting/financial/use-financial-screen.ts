import {
  FINANCE_BOOK_NAMES,
  writeFinanceBook,
} from '../reports/finance-book-filters.js';
import { useCallback, useMemo } from 'react';

import {
  useDimensionFilterKey,
  writeDimensionFilters,
  type DimensionFilters,
} from '../reports/dimension-filters.js';

import { usePageSearchParams } from '#hooks/use-page-search';

import {
  ACCUMULATED_BY_DEFAULT,
  readFinancialFilters,
  type FinancialFilters,
  type StatementKind,
} from './model.js';

export type FinancialPatch = Partial<{
  -readonly [K in keyof FinancialFilters]: FinancialFilters[K];
}>;

/**
 * The URL side of a financial report screen: the filters read from it under the server's own names, and one function that
 * writes a change. A value that is the report's first value is left off the URL, so a link says only what departs from it
 * (the same rule as the trial balance's switches).
 */
export function useFinancialScreen(kind: StatementKind | 'template'): {
  readonly filters: FinancialFilters;
  readonly update: (patch: FinancialPatch) => void;
  readonly clear: () => void;
  /** The filters as the URL has them, for a link to another screen. */
  readonly search: string;
} {
  const [params, setParams] = usePageSearchParams();
  const search = params.toString();
  const dimensionKey = useDimensionFilterKey();
  const filters = useMemo(
    () => readFinancialFilters(new URLSearchParams(search), kind),
    [search, kind, dimensionKey],
  );
  const update = useCallback(
    (patch: FinancialPatch) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        for (const [name, value] of Object.entries(patch)) {
          if (name === 'dimensions') {
            writeDimensionFilters(next, {
              dimensions: value as DimensionFilters['dimensions'],
            });
            continue;
          }
          if (name === 'accumulatedValues') {
            const first =
              kind === 'template' ? false : ACCUMULATED_BY_DEFAULT[kind];
            if (Boolean(value) === first) next.delete(name);
            else next.set(name, value ? '1' : '0');
          } else if ((FINANCE_BOOK_NAMES as readonly string[]).includes(name)) {
            writeFinanceBook(next, { [name]: value });
          } else if (
            name === 'showZeroValues' ||
            name === 'showOpeningAndClosingBalance'
          ) {
            if (value) next.set(name, '1');
            else next.delete(name);
          } else if (Array.isArray(value)) {
            if (value.length) next.set(name, value.join(','));
            else next.delete(name);
          } else if (
            value === undefined ||
            value === '' ||
            value === 'yearly' ||
            value === 'report' ||
            value === 'summary' ||
            (name === 'filterBasedOn' && value === 'fiscalYear')
          ) {
            next.delete(name);
          } else {
            // A dimension filter is a record and is written by `writeDimensionFilters` above; only scalars reach here.
            // eslint-disable-next-line @typescript-eslint/no-base-to-string
            next.set(name, String(value));
          }
        }
        return next;
      }),
    [setParams, kind],
  );
  const clear = useCallback(
    () => setParams(new URLSearchParams()),
    [setParams],
  );
  return { filters, update, clear, search };
}
