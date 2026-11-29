import type { Knex } from 'knex';

import { DIMENSION_COLUMNS } from '../posting-types.js';

/**
 * The project and dimension filters of the reports (docs/design/accounting-fields/gd2-so-ky-chieu.md 2.1: the reports of ERPNext
 * filter on `project` and on each accounting dimension, each a multiple choice). `projects` are ids of the projects catalog;
 * `dimension1` to `dimension5` are the ids of the values of the dimension in that slot (the screen knows the slots from
 * `GET /api/accounting/dimensions`). A line matches when its column holds one of the values, for every filter given.
 */
export interface DimensionFilters {
  readonly projects?: readonly string[] | undefined;
  readonly dimension1?: readonly string[] | undefined;
  readonly dimension2?: readonly string[] | undefined;
  readonly dimension3?: readonly string[] | undefined;
  readonly dimension4?: readonly string[] | undefined;
  readonly dimension5?: readonly string[] | undefined;
}

/** The (column, values) pairs the filters ask for. */
export function dimensionConditions(
  filters: DimensionFilters,
): { column: string; values: readonly string[] }[] {
  const out: { column: string; values: readonly string[] }[] = [];
  if (filters.projects?.length)
    out.push({ column: 'project', values: filters.projects });
  for (const column of DIMENSION_COLUMNS) {
    const values = filters[column];
    if (values?.length) out.push({ column, values });
  }
  return out;
}

/** Keeps only what the filters match; `table` qualifies the columns when the query joins another table. */
export function applyDimensionFilters<T extends Knex.QueryBuilder>(
  query: T,
  filters: DimensionFilters,
  table?: string,
): T {
  for (const { column, values } of dimensionConditions(filters))
    query.whereIn(table ? `${table}.${column}` : column, [...values]);
  return query;
}

/** The filters only, of a bigger object (a report's own filters). */
export function dimensionFiltersOf(source: DimensionFilters): DimensionFilters {
  return {
    projects: source.projects,
    dimension1: source.dimension1,
    dimension2: source.dimension2,
    dimension3: source.dimension3,
    dimension4: source.dimension4,
    dimension5: source.dimension5,
  };
}

/** The keys of {@link DimensionFilters}, for a route's schema. */
export const DIMENSION_FILTER_KEYS = [
  'projects',
  ...DIMENSION_COLUMNS,
] as const;
