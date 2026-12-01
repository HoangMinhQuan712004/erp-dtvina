import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRegistry, DocumentType } from '../documents/registry.js';
import { searchWords } from '../documents/search.js';
import { PROJECT_TYPE } from './dimension-types.js';
import { dimensionSourceTypes } from './dimension-sources.js';
import { readDimensions } from './dimensions.js';
import { text } from './records.js';

/** One value a dimension cell can take: a record of the catalog the dimension names, as the pickers of the forms list it. */
export interface DimensionOption {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly active: boolean;
}

const PAGE = 20;

type Input = {
  readonly search?: string | undefined;
  readonly ids?: readonly string[] | undefined;
};

/** The records in use of one catalog by code and name, twenty at a time, or the `ids` asked for whatever their state. */
async function valuesOf(
  connection: DatabaseConnection,
  target: DocumentType,
  input: Input,
): Promise<DimensionOption[]> {
  let query = connection.query
    .selectFrom(target.collection)
    .select(['id', 'code', 'name', 'active']);
  if (input.ids?.length) query = query.where('id', 'in', [...input.ids]);
  else {
    query = query.where('active', '=', true);
    // A tree offers its leaves only (`accounting_dimension_filter.js`: `filters["is_group"] = 0` for a tree doctype).
    if (target.tree) query = query.where(target.tree.groupField, '=', false);
    for (const word of searchWords(input.search))
      query = query.where('searchText', 'like', `%${word}%`);
    query = query.orderBy('name').limit(PAGE);
  }
  const rows = await query.execute<Record<string, unknown>>();
  return rows.map((row) => ({
    id: String(row.id),
    code: text(row.code) ?? '',
    name: text(row.name) ?? text(row.code) ?? String(row.id),
    active: row.active === true || row.active === 1 || row.active === '1',
  }));
}

/**
 * The values of one dimension (the cell `fieldname` of a voucher): the records of its catalog. `undefined` when no dimension has
 * that `fieldname` or the dimension is off and no ids were asked for (a disabled dimension has no cell on a form, `get_accounting_dimensions`
 * leaves it out).
 */
export async function dimensionOptions(
  connection: DatabaseConnection,
  registry: DocumentRegistry,
  fieldname: string,
  input: Input,
): Promise<DimensionOption[] | undefined> {
  const dimension = (await readDimensions(connection)).find(
    (entry) => entry.fieldname === fieldname,
  );
  const target = dimension ? registry.get(dimension.documentType) : undefined;
  if (!dimension || !target) return undefined;
  if (!dimension.active && !input.ids?.length) return undefined;
  return valuesOf(connection, target, input);
}

/**
 * The values of a catalog a dimension, a default or a filter can name (the "Dimension" box of the filter offers Cost Center,
 * Project and the catalog of each dimension): any catalog a dimension can be made of, or the cost centre or the project.
 * `undefined` for any other type.
 */
export async function sourceValues(
  connection: DatabaseConnection,
  registry: DocumentRegistry,
  type: string,
  input: Input,
): Promise<DimensionOption[] | undefined> {
  const allowed =
    type === 'costCenter' ||
    type === PROJECT_TYPE ||
    dimensionSourceTypes(registry).some((source) => source.type === type);
  const target = allowed ? registry.get(type) : undefined;
  return target ? valuesOf(connection, target, input) : undefined;
}
