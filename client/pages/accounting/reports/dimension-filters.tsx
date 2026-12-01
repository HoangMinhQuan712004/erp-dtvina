import { useTranslation } from '@nocobase/i18n/client';
import { FolderKanban, Layers } from 'lucide-react';

import type { ReportFilter } from '#components/accounting-report/filter-bar';
import { ChipList, ChipPicker } from '#components/accounting-report/filters';

import {
  knownDimensionFieldnames,
  useDimensions,
} from '../dimensions/use-dimensions.js';

/**
 * The project and dimension filters of the accounting reports (`general_ledger.js`, `financial_statements.js` offer `project` and
 * every accounting dimension as a multiple choice): `projects` and one list per dimension, named by the dimension's `fieldname`,
 * comma lists on the URL and in the report request, the same names on every report. The dimensions are as many as the company made,
 * so they sit in one record; the names the URL may carry are the project and the dimensions the last read of them named.
 */
export interface DimensionFilters {
  readonly projects: readonly string[];
  readonly dimensions: Readonly<Record<string, readonly string[]>>;
}

export const NO_DIMENSION_FILTERS: DimensionFilters = {
  projects: [],
  dimensions: {},
};

const list = (value: string | null): string[] =>
  value ? value.split(',').filter(Boolean) : [];

/** The names of the dimension filters a URL or a request may carry. */
export const dimensionFilterNames = (): readonly string[] =>
  knownDimensionFieldnames();

/**
 * Changes when the dimensions the screen knows change (they load after the page opens), so a filter read from the URL is read
 * again once the names are known.
 */
export function useDimensionFilterKey(): string {
  useDimensions();
  return dimensionFilterNames().join(',');
}

export function readDimensionFilters(params: URLSearchParams): DimensionFilters {
  return {
    projects: list(params.get('projects')),
    dimensions: Object.fromEntries(
      dimensionFilterNames().flatMap((name) => {
        const ids = list(params.get(name));
        return ids.length ? [[name, ids] as const] : [];
      }),
    ),
  };
}

/** The request's parameters for the filters that are on. */
export function dimensionQuery(
  filters: DimensionFilters,
): Record<string, string> {
  return {
    ...(filters.projects.length ? { projects: filters.projects.join(',') } : {}),
    ...Object.fromEntries(
      Object.entries(filters.dimensions)
        .filter(([, ids]) => ids.length)
        .map(([name, ids]) => [name, ids.join(',')]),
    ),
  };
}

/** The filters as the body of a request (lists), for the screens that post it. */
export const dimensionBody = (
  filters: DimensionFilters,
): Record<string, string[]> => ({
  ...(filters.projects.length ? { projects: [...filters.projects] } : {}),
  ...Object.fromEntries(
    Object.entries(filters.dimensions)
      .filter(([, ids]) => ids.length)
      .map(([name, ids]) => [name, [...ids]]),
  ),
});

/** How many of the filters are on. */
export const dimensionFilterCount = (filters: DimensionFilters): number =>
  (filters.projects.length ? 1 : 0) +
  Object.values(filters.dimensions).filter((ids) => ids.length).length;

/** Writes a patch of the filters to a URL, leaving out the empty ones. */
export function writeDimensionFilters(
  params: URLSearchParams,
  patch: Partial<DimensionFilters>,
): void {
  const put = (name: string, ids: readonly string[]): void => {
    if (ids.length) params.set(name, ids.join(','));
    else params.delete(name);
  };
  if (patch.projects) put('projects', patch.projects);
  for (const [name, ids] of Object.entries(patch.dimensions ?? {}))
    put(name, ids);
}

/** The names of the filters in a request, for the export body (they are lists there). */
export const isDimensionFilterName = (name: string): boolean =>
  name === 'projects' || dimensionFilterNames().includes(name);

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
  const set = (name: string, ids: readonly string[]): void =>
    onChange(
      name === 'projects'
        ? { projects: ids }
        : { dimensions: { ...filters.dimensions, [name]: ids } },
    );
  const idsOf = (name: string): readonly string[] =>
    name === 'projects' ? filters.projects : (filters.dimensions[name] ?? []);
  const entry = (
    name: string,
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
        ids={idsOf(name)}
        onChange={(ids) => set(name, ids)}
        icon={icon}
        fill
        addText={t('accountingReports.filters.addValue', { name: label })}
      />
    ),
    on: idsOf(name).length > 0,
    chips: (
      <ChipList
        label={label}
        named
        source={source}
        ids={idsOf(name)}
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
        item.fieldname,
        item.label,
        `accounting/reports/dimensionOptions/${item.fieldname}`,
        Layers,
      ),
    ),
  ];
}
