import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type {
  DocumentFieldDefinition,
  DocumentFieldOption,
  DocumentRegistry,
} from '../documents/registry.js';
import { AccountingError } from './errors.js';

/**
 * The columns of the accounting dimensions, added and dropped while the application runs (ERPNext
 * `accounting_dimension.py:make_dimension_in_accounting_doctypes` / `delete_accounting_dimension`). A dimension is a row of
 * `accountingDimensions` with its own `fieldname`; the column of that name is added to every table in {@link DIMENSION_TABLES} when
 * the row is created and dropped when it is deleted, through the Collection Builder, in the transaction that saves the row. The
 * builder changes the metadata version every transaction reads (.agents/rules/database.md), so a second process sees the new column
 * without a restart; {@link syncDimensionFields} is what makes it see the new FIELD: it gives the registered voucher types a cell for
 * each dimension whose column exists in every table.
 */

/**
 * Where a dimension has a column: `get_doctypes_with_dimensions` (ERPNext `hooks.py:accounting_dimension_doctypes`) as far as this
 * application has the doctype. `GL Entry`, `Payment Ledger Entry` and `Account Closing Balance` are the books; the rest are vouchers,
 * their lines, the asset card and the budget.
 */
export const DIMENSION_TABLES: readonly string[] = [
  'glEntries',
  'paymentLedgerEntries',
  'accountClosingBalances',
  'salesInvoices',
  'salesInvoiceItems',
  'salesInvoiceTaxes',
  'purchaseInvoices',
  'purchaseInvoiceItems',
  'purchaseInvoiceTaxes',
  'paymentEntries',
  'paymentEntryDeductions',
  'advanceTaxesAndCharges',
  'journalEntryAccounts',
  'openingInvoiceRuns',
  'assets',
  'budgets',
];

/** The ledger table the budget check reads: each dimension gets the partial index of its column (migration 202611300400). */
const LEDGER_TABLE = 'gl_entries';
const INDEX_PREFIX = 'gle_budget_';
/** The longest `fieldname`: `gle_budget_` plus it stays under the 63 characters PostgreSQL gives a name. */
export const FIELDNAME_MAX = 40;
export const DIMENSION_CELL_LENGTH = 140;

/** The columns no dimension may take: the ones the tables already have, whatever they hold. */
const RESERVED = new Set(['id', 'name', 'code', 'status', 'sort', 'documentId']);

/**
 * `frappe.scrub(label)` for a column of this application: lower case ASCII letters and digits, no separator, starting with a
 * letter (a Vietnamese name keeps its letters without the marks: "Phòng ban" is `phongban`). Empty when nothing is left.
 */
export function scrubLabel(label: string): string {
  return label
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gu, 'd')
    .replace(/Đ/gu, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]/gu, '')
    .replace(/^[0-9]+/u, '')
    .slice(0, FIELDNAME_MAX);
}

const snake = (name: string): string =>
  name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

/**
 * The cell a voucher carries for a dimension: the id of a record of the catalog the dimension names. Its title is a key of its own
 * (`accounting.dimension.fields.cell.<fieldname>`) that the client fills with the dimension's name (`useDimensions`), as ERPNext
 * titles the field of a voucher by the dimension's label.
 */
export const dimensionCell = (fieldname: string): DocumentFieldDefinition => ({
  type: 'string',
  maxLength: DIMENSION_CELL_LENGTH,
  title: `accounting.dimension.fields.cell.${fieldname}`,
});

type Row = Record<string, unknown>;

/** The `fieldname` of every dimension row, with the label and whether it is on. Empty when the table is not there. */
export async function readFieldnames(
  connection: DatabaseConnection,
): Promise<{ fieldname: string; label: string; active: boolean }[]> {
  try {
    const rows = await connection.query
      .selectFrom('accountingDimensions')
      .select(['fieldname', 'name', 'active'])
      .execute<Row>();
    return rows
      .filter((row) => typeof row.fieldname === 'string' && row.fieldname)
      .map((row) => ({
        fieldname: String(row.fieldname),
        label: String(row.name),
        active: row.active === true || row.active === 1,
      }));
  } catch {
    return [];
  }
}

/** The fields of a table, by name: what the builder and the metadata say it has. */
async function fieldsOf(
  connection: DatabaseConnection,
  table: string,
): Promise<ReadonlySet<string> | undefined> {
  const collection = await connection.collections.get(table);
  return collection
    ? new Set((collection.fields ?? []).map((field) => field.name))
    : undefined;
}

/**
 * The `fieldname` of a new dimension: {@link scrubLabel} of its name. A name with no letter, one that a table already has as a
 * column, or one another dimension uses is refused: ERPNext only warns (`validate_fieldname_conflict`) and then writes the
 * dimension into the existing field, which here would put a dimension value into a column of another meaning.
 */
export async function fieldnameFor(
  tx: DatabaseConnection,
  label: string,
): Promise<string> {
  const fieldname = scrubLabel(label);
  const conflict = (reason: string): AccountingError =>
    new AccountingError(
      'ACCOUNTING_DIMENSION_FIELDNAME_CONFLICT',
      `The name ${label} cannot be a dimension: ${reason}`,
      'name',
      { name: label, fieldname },
    );
  if (!fieldname) throw conflict('it has no letter to name the column.');
  if (RESERVED.has(fieldname)) throw conflict(`${fieldname} is reserved.`);
  const used = (await readFieldnames(tx)).some(
    (dimension) => dimension.fieldname === fieldname,
  );
  if (used) throw conflict(`another dimension already uses ${fieldname}.`);
  for (const table of DIMENSION_TABLES) {
    const fields = await fieldsOf(tx, table);
    if (fields?.has(fieldname))
      throw conflict(`${table} already has a column ${fieldname}.`);
  }
  return fieldname;
}

/**
 * Adds the column of a dimension to every table that has not got it (the `create_custom_field` loop of
 * `make_dimension_in_accounting_doctypes`, which skips a doctype that has the fieldname), and the ledger index the budget check
 * reads. Inside the transaction `tx` that saves the dimension row.
 */
export async function addDimensionColumns(
  tx: DatabaseConnection,
  fieldname: string,
): Promise<void> {
  for (const table of DIMENSION_TABLES) {
    const fields = await fieldsOf(tx, table);
    if (!fields || fields.has(fieldname)) continue;
    await tx.builder.alterCollection(table, (c) => {
      c.string(fieldname, { length: DIMENSION_CELL_LENGTH }).nullable();
    });
  }
  const knex = await tx.client<Knex>();
  const carried = tx.dialect === 'postgres' ? ' INCLUDE (debit, credit)' : '';
  await knex.raw(
    `CREATE INDEX IF NOT EXISTS ${INDEX_PREFIX}${fieldname} ON ${LEDGER_TABLE} (account, ${snake(fieldname)}, posting_date)${carried} WHERE is_cancelled = false AND ${snake(fieldname)} IS NOT NULL`,
  );
}

/** `delete_accounting_dimension`: the column goes from every table it is in, with the ledger index. */
export async function dropDimensionColumns(
  tx: DatabaseConnection,
  fieldname: string,
): Promise<void> {
  const knex = await tx.client<Knex>();
  await knex.raw(`DROP INDEX IF EXISTS ${INDEX_PREFIX}${fieldname}`);
  for (const table of DIMENSION_TABLES) {
    const fields = await fieldsOf(tx, table);
    if (!fields?.has(fieldname)) continue;
    await tx.builder.alterCollection(table, (c) => {
      c.dropFields(fieldname);
    });
  }
}

/** The `fieldname` of every dimension this process saw at its last read (on or off, column ready or not). */
let known: ReadonlySet<string> = new Set();
/** Whether `name` is the `fieldname` of a dimension: a report filter or a route parameter that may name a column. */
export const isDimensionFieldname = (name: string): boolean => known.has(name);
export const dimensionFieldnames = (): readonly string[] => [...known];

interface Applied {
  signature: string;
  checkedAt: number;
  generation: number;
  /** The `dimensions` stamp this registry was last brought in line with; absent where the database has no stamp. */
  stamp?: number;
}
/**
 * Raised by the rules of the dimension catalog when they change the columns: the next {@link syncDimensionFields} in this process
 * reads again whatever the time since the last read. The write is still inside its transaction when the rule raises it, but the
 * next request starts after the response, so after the commit.
 */
let generation = 0;
export const dimensionsChanged = (): void => {
  generation += 1;
};
const applied = new WeakMap<DocumentRegistry, Applied>();

/**
 * The `dimensions` row of `erp_cache_stamps` (migration `202612141100_dimension_stamp`): its number rises, in the transaction that
 * writes a dimension, whenever a dimension is added, removed or changes its name or switch. One read by primary key; requests that
 * arrive together share one read. `undefined` where the database has no such row (a dialect without the triggers).
 */
let stampRead: Promise<number | undefined> | undefined;
function readStamp(connection: DatabaseConnection): Promise<number | undefined> {
  stampRead ??= connection.query
    .selectFrom('erpCacheStamps')
    .select('version')
    .where('key', '=', 'dimensions')
    .executeTakeFirst<{ version: unknown }>()
    .then((row) => (row ? Number(row.version) : undefined))
    .catch(() => undefined)
    .finally(() => {
      stampRead = undefined;
    });
  return stampRead;
}
/** How long a process trusts what it last read (milliseconds): at most one read of the dimension table per second. */
export const SYNC_TTL_MS = 1000;

/**
 * Gives the registered types the cells of the dimensions whose column exists in every table, and takes away the ones of a dimension
 * that is gone. Cheap when nothing changed: one read of the dimension table, at most once per {@link SYNC_TTL_MS} per process unless
 * `force` is set (the process that just changed a dimension). A dimension whose column is not in every table yet (its transaction is
 * still open elsewhere, so its row is not visible either) is left out until it is.
 */
export async function syncDimensionFields(
  connection: DatabaseConnection,
  registry: DocumentRegistry,
  options: { readonly force?: boolean } = {},
): Promise<void> {
  const before = applied.get(registry);
  const now = Date.now();
  // With a stamp the number is the whole answer: a process that changed a dimension itself sees it rise at its next request, so
  // the local `generation` is not consulted. Without one (another dialect) the old rule stands: at most one read a second.
  let stamp: number | undefined;
  if (!options.force && before) {
    if (before.stamp !== undefined) {
      stamp = await readStamp(connection);
      if (stamp === before.stamp) return;
    } else if (
      before.generation === generation &&
      now - before.checkedAt < SYNC_TTL_MS
    )
      return;
  }
  // Read before the rows: a dimension written in between raises the number again, and the next request syncs once more.
  stamp ??= await readStamp(connection);
  const dimensions = await readFieldnames(connection);
  known = new Set(dimensions.map((dimension) => dimension.fieldname));
  // The fields of each table are read once per sync, not once per dimension: every read copies the table's whole resolution
  // (`CollectionRegistry.getResolution` is a `structuredClone`), so reading them inside the dimension loop cost
  // dimensions × tables copies (about 300 ms of blocked event loop a second with 18 dimensions, measured 2026-12-13).
  const present = new Map<string, ReadonlySet<string> | undefined>();
  // In a transaction: the root registry keeps a table's fields as it first read them, while a transaction checks the metadata
  // version first, so only a transaction sees the column another process just added (database.md, "Raw DDL from another
  // process"). Read at the root, a second process never saw a new dimension (measured on two processes over PostgreSQL).
  if (dimensions.length)
    await connection.transaction(async (tx) => {
      for (const table of DIMENSION_TABLES)
        present.set(table, await fieldsOf(tx, table));
    });
  const ready: typeof dimensions = [];
  for (const dimension of dimensions) {
    let everywhere = true;
    for (const fields of present.values())
      if (fields && !fields.has(dimension.fieldname)) everywhere = false;
    if (everywhere) ready.push(dimension);
  }
  const signature = ready
    .map((dimension) => `${dimension.fieldname}:${dimension.label}`)
    .sort()
    .join('|');
  // A dimension whose column is not everywhere yet keeps the stamp unrecorded, so the next request looks again.
  const settled = ready.length === dimensions.length ? stamp : undefined;
  if (before && before.signature === signature) {
    before.checkedAt = now;
    before.generation = generation;
    if (settled !== undefined) before.stamp = settled;
    else delete before.stamp;
    return;
  }
  const extras = new Map<
    string,
    {
      fields: Record<string, DocumentFieldDefinition>;
      options?: Record<string, readonly DocumentFieldOption[]>;
    }
  >();
  for (const table of DIMENSION_TABLES)
    extras.set(table, {
      fields: Object.fromEntries(
        ready.map((dimension) => [
          dimension.fieldname,
          dimensionCell(dimension.fieldname),
        ]),
      ),
      ...(table === 'budgets'
        ? {
            options: {
              budgetAgainst: ready.map((dimension) => ({
                value: dimension.fieldname,
                title: dimension.label,
              })),
            },
          }
        : {}),
    });
  registry.applyExtras(extras);
  applied.set(registry, {
    signature,
    checkedAt: now,
    generation,
    ...(settled !== undefined ? { stamp: settled } : {}),
  });
}
