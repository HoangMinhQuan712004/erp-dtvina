import type { Knex } from 'knex';
import { z } from 'zod';

import { isDimensionFieldname } from '../dimension-schema.js';

/**
 * The project and dimension filters of the reports (docs/design/accounting-fields/gd2-so-ky-chieu.md 2.1: the reports of ERPNext
 * filter on `project` and on each accounting dimension, each a multiple choice). `projects` are ids of the projects catalog;
 * `dimensions` holds, by the `fieldname` of each dimension, the ids of the values the report keeps (the screen knows the names from
 * `GET /api/accounting/dimensions`). A line matches when its column holds one of the values, for every filter given.
 */
export interface DimensionFilters {
  readonly projects?: readonly string[] | undefined;
  readonly dimensions?:
    | Readonly<Record<string, readonly string[] | undefined>>
    | undefined;
}

/** The (column, values) pairs the filters ask for. Only the name of a dimension becomes a column. */
export function dimensionConditions(
  filters: DimensionFilters,
): { column: string; values: readonly string[] }[] {
  const out: { column: string; values: readonly string[] }[] = [];
  if (filters.projects?.length)
    out.push({ column: 'project', values: filters.projects });
  for (const [column, values] of Object.entries(filters.dimensions ?? {}))
    if (values?.length && isDimensionFieldname(column))
      out.push({ column, values });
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
  return { projects: source.projects, dimensions: source.dimensions };
}

const values = z.union([
  z.array(z.string().max(64)).max(200),
  z
    .string()
    .max(4000)
    .transform((text) => text.split(',').filter(Boolean).slice(0, 200)),
]);

/**
 * A report's input with the dimension filters it takes. The screens and the callers name each dimension by its `fieldname`
 * (`?phongban=a,b`, or a key of the body), which no static schema can list, so the keys that are the `fieldname` of a dimension are
 * moved into `dimensions` before the schema reads the rest; any other key is still refused by it.
 */
const dimensionsShape = {
  dimensions: z
    .record(z.string().regex(/^[a-z][a-z0-9]{0,39}$/u), values)
    .optional(),
};
export function withDimensionFilters<
  S extends z.ZodRawShape,
  C extends z.core.$ZodObjectConfig,
>(schema: z.ZodObject<S, C>) {
  const extended = schema.extend(dimensionsShape);
  return z.preprocess((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
    const input = { ...(raw as Record<string, unknown>) };
    const moved: Record<string, unknown> = {
      ...((input.dimensions as Record<string, unknown> | undefined) ?? {}),
    };
    for (const name of Object.keys(input))
      if (isDimensionFieldname(name)) {
        moved[name] = input[name];
        delete input[name];
      }
    if (Object.keys(moved).length) input.dimensions = moved;
    return input;
  }, extended);
}
