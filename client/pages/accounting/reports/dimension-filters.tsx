import { useTranslation } from '@nocobase/i18n/client';
import { FolderKanban, Layers } from 'lucide-react';

import type { ReportFilter } from '#components/accounting-report/filter-bar';
import { ChipList, ChipPicker } from '#components/accounting-report/filters';

import { useDimensions } from '../dimensions/use-dimensions.js';

/**
 * The project and dimension filters of the accounting reports (`general_ledger.js`, `financial_statements.js` offer `project` and
 * every accounting dimension as a multiple choice): `projects` and `dimension1` to `dimension5`, comma lists on the URL and in
 * the report request, the same names on every report.
 */
export const DIMENSION_FILTER_NAMES = [
  'projects',
  'dimension1',
  'dimension2',
  'dimension3',
  'dimension4',
  'dimension5',
] as const;
export type DimensionFilterName = (typeof DIMENSION_FILTER_NAMES)[number];
export type DimensionFilters = Readonly<
  Record<DimensionFilterName, readonly string[]>
>;

export const NO_DIMENSION_FILTERS: DimensionFilters = {
  projects: [],
  dimension1: [],
  dimension2: [],
  dimension3: [],
  dimension4: [],
  dimension5: [],
};

const list = (value: string | null): string[] =>
  value ? value.split(',').filter(Boolean) : [];

export function readDimensionFilters(params: URLSearchParams): DimensionFilters {
  return Object.fromEntries(
    DIMENSION_FILTER_NAMES.map((name) => [name, list(params.get(name))]),
  ) as unknown as DimensionFilters;
}

/** The request's parameters for the filters that are on. */
export function dimensionQuery(
  filters: DimensionFilters,
): Record<string, string> {
  return Object.fromEntries(
    DIMENSION_FILTER_NAMES.flatMap((name) =>
      filters[name].length ? [[name, filters[name].join(',')] as const] : [],
    ),
  );
}

/** How many of the filters are on. */
export const dimensionFilterCount = (filters: DimensionFilters): number =>
  DIMENSION_FILTER_NAMES.filter((name) => filters[name].length > 0).length;

/** Writes the filters to a URL, leaving out the empty ones. */
export function writeDimensionFilters(
  params: URLSearchParams,
  filters: DimensionFilters,
): void {
  for (const name of DIMENSION_FILTER_NAMES) {
    if (filters[name].length) params.set(name, filters[name].join(','));
    else params.delete(name);
  }
}

/** The names of the filters in a request, for the export body (they are lists there). */
export const isDimensionFilterName = (name: string): boolean =>
  (DIMENSION_FILTER_NAMES as readonly string[]).includes(name);

/**
 * The rows of the Filter panel for the project and each dimension in use: the chosen values as chips on the applied line, a
 * picker in the panel. The project is always offered; a dimension only while it is on and active.
 */
export function useDimensionFilters(
  filters: DimensionFilters,
  onChange: (patch: Partial<DimensionFilters>) => void,
): ReportFilter[] {
  const { t } = useTranslation();
  const { active } = useDimensions();
  const set = (name: DimensionFilterName, ids: readonly string[]): void =>
    onChange({ [name]: ids });
  const entry = (
    name: DimensionFilterName,
    label: string,
    source: string,
    icon: typeof Layers,
  ): ReportFilter => ({
    key: name,
    label,
    control: (
      <ChipPicker
        label={label}
        noun={label.toLocaleLowerCase()}
        source={source}
        ids={filters[name]}
        onChange={(ids) => set(name, ids)}
        icon={icon}
        fill
        addText={t('accountingReports.filters.addValue', { name: label })}
      />
    ),
    on: filters[name].length > 0,
    chips: (
      <ChipList
        label={label}
        named
        source={source}
        ids={filters[name]}
        onChange={(ids) => set(name, ids)}
        className='contents'
      />
    ),
  });
  return [
    entry(
      'projects',
      t('accounting.dimension.fields.project'),
      'accounting/reports/dimensionOptions/project',
      FolderKanban,
    ),
    ...active.map((item) =>
      entry(
        `dimension${item.slot}` as DimensionFilterName,
        item.label,
        `accounting/reports/dimensionOptions/dimension${item.slot}`,
        Layers,
      ),
    ),
  ];
}
