import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useFeatures } from '#lib/features';

/** One dimension as `GET /api/accounting/dimensions` gives it. */
export interface DimensionDefinition {
  readonly id: string;
  /** The cell of a voucher and the column of the ledger; the server names it from the label when the dimension is made. */
  readonly fieldname: string;
  readonly label: string;
  readonly documentType: string;
  readonly active: boolean;
  readonly defaults: {
    readonly defaultDimension: string | null;
    readonly mandatoryForBs: boolean;
    readonly mandatoryForPl: boolean;
  } | null;
}

export interface DimensionsView {
  readonly enabled: boolean;
  readonly dimensions: readonly DimensionDefinition[];
}

const NONE: DimensionsView = { enabled: false, dimensions: [] };

/** The `fieldname` of every dimension the last read named (on or off): `isDimensionCell` reads it outside a component. */
let known: ReadonlySet<string> = new Set();

/** The `fieldname` of every dimension the last read named: the names of the report filters the URL may carry. */
export const knownDimensionFieldnames = (): readonly string[] => [...known];

/** One read for every form open in the page; a form does not wait on it (the cells appear when it arrives). */
let cache:
  { readonly at: number; readonly view: Promise<DimensionsView> } | undefined;
const FRESH_MS = 20_000;

/**
 * The accounting dimensions in use: a voucher form shows its dimension cells only when the company has them on and one is
 * active (`enabled` and `active`, as ERPNext shows a dimension field only for an enabled dimension). While it loads, or when
 * the read fails, there are none and the form is the plain one.
 */
export function useDimensions(): {
  readonly enabled: boolean;
  /** Dimensions that are active, in the order they were made; empty when the company has the feature off. */
  readonly active: readonly DimensionDefinition[];
  readonly ready: boolean;
  /** Whether a field name is the cell of a dimension (on or off). */
  readonly isCell: (name: string) => boolean;
} {
  const api = useApiClient();
  const { i18n } = useTranslation();
  const [view, setView] = useState<DimensionsView>();
  // Kế toán off: there are no dimensions and the path is closed (.agents/rules/features.md).
  const { status, answer } = useFeatures();
  const off = answer.disabled.includes('accounting');
  const skip = off || status === 'pending';
  useEffect(() => {
    if (skip) return;
    let live = true;
    if (!cache || Date.now() - cache.at > FRESH_MS)
      cache = {
        at: Date.now(),
        view: api
          .request<{ data: DimensionsView }>({ path: 'accounting/dimensions' })
          .then((response) => response.data)
          .catch(() => NONE),
      };
    void cache.view.then((next) => {
      known = new Set((next.dimensions ?? []).map((item) => item.fieldname));
      // A dimension is called by its own name wherever its cell is named: the cell's title is rewritten to the label (ERPNext
      // titles the field of a voucher by the dimension's label).
      for (const item of next.dimensions ?? [])
        i18n.addResource(
          i18n.language,
          (i18n.options.defaultNS as string | undefined) ?? 'translation',
          `accounting.dimension.fields.cell.${item.fieldname}`,
          item.label,
        );
      if (live) setView(next);
    });
    return () => {
      live = false;
    };
  }, [api, i18n, skip]);
  const current = skip ? NONE : (view ?? NONE);
  // Kept by the answer they come from: a form whose line cells list what they read (`DocLines` `cellDeps`) draws its old lines
  // again only when this changes, so a new array on every draw would defeat it.
  const active = useMemo(
    () =>
      current.enabled
        ? (current.dimensions ?? []).filter((item) => item.active)
        : [],
    [current],
  );
  const isCell = useCallback(
    (name: string) =>
      (current.dimensions ?? []).some((item) => item.fieldname === name),
    [current],
  );
  return {
    enabled: current.enabled,
    active,
    ready: off || view !== undefined,
    isCell,
  };
}

/**
 * Whether a field name is the cell of a dimension, by the last read of the dimensions (any component that draws a dimension has
 * called {@link useDimensions}, so the read has arrived or is on its way; before it, nothing is a dimension).
 */
export const isDimensionCell = (name: string): boolean => known.has(name);

/** Drops the cache; the test and the settings screen call it after a change. */
export function resetDimensionsCache(): void {
  cache = undefined;
  known = new Set();
}

/**
 * A new voucher starts with each dimension's default for the company (`update_dimension` of `dimension_tree_filter.js` sets them
 * on a new document only): once, when the dimensions have arrived and the head cell is still empty. A saved voucher is left as it
 * is. A line left without a value takes the head's at posting (the server's `get_gl_dict`), so rows are not filled here.
 */
export function useDimensionDefaults(options: {
  /** Whether the voucher is new (not saved yet). */
  readonly isNew: boolean;
  readonly values: Readonly<Record<string, string>>;
  readonly hasCell: (name: string) => boolean;
  readonly set: (name: string, value: string) => void;
}): void {
  const { active, ready } = useDimensions();
  const doneRef = useRef(false);
  const { isNew, values, hasCell, set } = options;
  useEffect(() => {
    if (doneRef.current || !ready || !isNew) return;
    doneRef.current = true;
    for (const item of active) {
      const name = item.fieldname;
      const value = item.defaults?.defaultDimension;
      if (value && hasCell(name) && !values[name]) set(name, value);
    }
    // Once per form: the values and the setter are read as they are when the dimensions arrive.
    // eslint-disable-next-line @eslint-react/exhaustive-deps, react-hooks/exhaustive-deps
  }, [ready, isNew, active]);
}
