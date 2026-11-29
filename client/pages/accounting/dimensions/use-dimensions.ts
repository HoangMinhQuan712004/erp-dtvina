import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useRef, useState } from 'react';

/** One dimension as `GET /api/accounting/dimensions` gives it. */
export interface DimensionDefinition {
  readonly id: string;
  /** 1 to 5: a voucher cell is `dimension<slot>`. */
  readonly slot: number;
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

/** One read for every form open in the page; a form does not wait on it (the cells appear when it arrives). */
let cache: { readonly at: number; readonly view: Promise<DimensionsView> } | undefined;
const FRESH_MS = 20_000;

/**
 * The accounting dimensions in use: a voucher form shows its dimension cells only when the company has them on and one is
 * active (`enabled` and `active`, as ERPNext shows a dimension field only for an enabled dimension). While it loads, or when
 * the read fails, there are none and the form is the plain one.
 */
export function useDimensions(): {
  readonly enabled: boolean;
  /** Dimensions that are active, by slot; empty when the company has the feature off. */
  readonly active: readonly DimensionDefinition[];
  readonly ready: boolean;
} {
  const api = useApiClient();
  const { i18n } = useTranslation();
  const [view, setView] = useState<DimensionsView>();
  useEffect(() => {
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
      // A dimension is called by its own name wherever its cell is named: the cell's title is rewritten to the label (ERPNext
      // titles the field of a voucher by the dimension's label).
      for (const item of next.dimensions ?? [])
        i18n.addResource(
          i18n.language,
          (i18n.options.defaultNS as string | undefined) ?? 'translation',
          `accounting.dimension.fields.dimension${item.slot}`,
          item.label,
        );
      if (live) setView(next);
    });
    return () => {
      live = false;
    };
  }, [api, i18n]);
  const current = view ?? NONE;
  return {
    enabled: current.enabled,
    active: current.enabled
      ? (current.dimensions ?? []).filter((item) => item.active)
      : [],
    ready: view !== undefined,
  };
}

/** The cell names of a voucher for the dimensions in use: `dimension1`.. */
export const dimensionCell = (slot: number): string => `dimension${slot}`;

/** Whether a field name is a dimension cell. */
export const isDimensionCell = (name: string): boolean =>
  /^dimension[1-5]$/u.test(name);

/** Drops the cache; the test and the settings screen call it after a change. */
export function resetDimensionsCache(): void {
  cache = undefined;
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
      const name = `dimension${item.slot}`;
      const value = item.defaults?.defaultDimension;
      if (value && hasCell(name) && !values[name]) set(name, value);
    }
    // Once per form: the values and the setter are read as they are when the dimensions arrive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, isNew, active]);
}
