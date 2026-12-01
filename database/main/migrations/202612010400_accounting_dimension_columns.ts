import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Accounting dimensions without fixed slots (docs/design/accounting-completion-plan.md, log 2026-12-01; ERPNext
 * `accounting_dimension.py:make_dimension_in_accounting_doctypes`). Until now every table below carried the five columns
 * `dimension1..5` and a dimension took the first free `slot`; ERPNext instead adds one column to every doctype for each dimension,
 * with no limit. From here a dimension row holds its own `fieldname` and the column of that name is added to (and dropped from) the
 * tables below while the application runs, through the Collection Builder (`server/accounting/dimension-schema.ts`).
 *
 * `up`, for every dimension row that exists: derive its `fieldname` from its name (ASCII, lower case, no separators, at most 40
 * characters; `dimension<slot>` when that is empty, taken, or the name of a column a table already has), add the column to each
 * table, copy `dimension<slot>` into it, point the filters (`accountingDimensionFilters.fieldname`) and the budgets
 * (`budgets.budgetAgainst`) at it, replace the partial ledger indexes `gle_budget_dimension1..5` by one per dimension, then drop the
 * five fixed columns (a dimension that kept the name `dimension<slot>` keeps that column) and the `slot` column with its unique
 * constraint. Self-contained: the table list and the name rule are written out here, never imported.
 *
 * `down`: add `dimension1..5` and `slot` back, give the first five dimensions (by creation) slots 1 to 5 and copy their values into
 * the fixed columns, delete the dimensions beyond five (a fixed schema cannot hold them; the values are test data), drop the columns
 * `up` added and `fieldname`.
 */

/** Every table that carried `dimension1..5` (ERPNext's `accounting_dimension_doctypes` as far as this application has them). */
const TABLES = [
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
] as const;

const FIXED = [
  'dimension1',
  'dimension2',
  'dimension3',
  'dimension4',
  'dimension5',
] as const;

const snake = (name: string): string =>
  name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

/** `frappe.scrub` of the name, folded to ASCII and without separators: the column and the key everywhere. */
function scrub(label: string): string {
  const folded = label
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gu, 'd')
    .replace(/Đ/gu, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]/gu, '');
  return folded.replace(/^[0-9]+/u, '').slice(0, 40);
}

const INDEX_PREFIX = 'gle_budget_';

type Row = Record<string, unknown>;

const migration: MigrationDefinition = defineMigration({
  name: '202612010400_accounting_dimension_columns',
  async up({ builder, connection }) {
    const knex = await connection.client<Knex>();
    await builder.alterCollection('accountingDimensions', (c) => {
      c.string('fieldname', { length: 64 }).nullable();
    });
    const dimensions = (await knex('accounting_dimensions')
      .select('id', 'slot', 'name')
      .orderBy('slot')) as Row[];

    // The columns every table already has: a dimension must not take one of them.
    const taken = new Set<string>();
    for (const table of TABLES)
      for (const name of Object.keys(await knex(snake(table)).columnInfo()))
        taken.add(name);
    const names = new Map<number, string>();
    const used = new Set<string>();
    for (const row of dimensions) {
      const slot = Number(row.slot);
      let name = scrub(String(row.name));
      if (
        !name ||
        used.has(name) ||
        (taken.has(name) && !FIXED.includes(name as (typeof FIXED)[number]))
      )
        name = `dimension${slot}`;
      // `dimension<other>` as a derived name would collide with another row's fallback.
      if (used.has(name)) name = `dimension${slot}`;
      used.add(name);
      names.set(slot, name);
    }

    for (const row of dimensions) {
      await knex('accounting_dimensions')
        .where({ id: String(row.id) })
        .update({ fieldname: names.get(Number(row.slot)) });
    }
    await builder.alterCollection('accountingDimensions', (c) => {
      c.unique(['fieldname'], { name: 'uq_accounting_dimensions_fieldname' });
    });

    // The new columns, with the values of the fixed ones.
    for (const table of TABLES) {
      const renamed = dimensions.filter(
        (row) => names.get(Number(row.slot)) !== `dimension${Number(row.slot)}`,
      );
      if (renamed.length)
        await builder.alterCollection(table, (c) => {
          for (const row of renamed)
            c.string(names.get(Number(row.slot)) as string, {
              length: 140,
            }).nullable();
        });
      for (const row of renamed) {
        const slot = Number(row.slot);
        await knex(snake(table))
          .whereNotNull(`dimension${slot}`)
          .update({
            [snake(names.get(slot) as string)]: knex.ref(`dimension${slot}`),
          });
      }
    }

    // The ledger indexes of the budget check (202611300400), one per dimension from here.
    for (const slot of [1, 2, 3, 4, 5])
      await knex.raw(`DROP INDEX IF EXISTS ${INDEX_PREFIX}dimension${slot}`);
    for (const row of dimensions) {
      const name = names.get(Number(row.slot)) as string;
      const carried = connection.dialect === 'postgres' ? ' INCLUDE (debit, credit)' : '';
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ${INDEX_PREFIX}${name} ON gl_entries (account, ${name}, posting_date)${carried} WHERE is_cancelled = false AND ${name} IS NOT NULL`,
      );
    }

    // What named a slot now names the column.
    for (const row of dimensions) {
      const slot = Number(row.slot);
      const name = names.get(slot) as string;
      if (name === `dimension${slot}`) continue;
      await knex('accounting_dimension_filters')
        .where({ fieldname: `dimension${slot}` })
        .update({ fieldname: name });
      await knex('budgets')
        .where({ budget_against: `dimension${slot}` })
        .update({ budget_against: name });
    }

    // The fixed columns go, except the ones a dimension kept.
    const kept = new Set(
      dimensions
        .map((row) => names.get(Number(row.slot)) as string)
        .filter((name) => (FIXED as readonly string[]).includes(name)),
    );
    const dropped = FIXED.filter((name) => !kept.has(name));
    for (const table of TABLES)
      await builder.alterCollection(table, (c) => {
        c.dropFields(...dropped);
      });
    await builder.alterCollection('accountingDimensions', (c) => {
      c.dropConstraint('uq_accounting_dimensions_slot');
    });
    await builder.alterCollection('accountingDimensions', (c) => {
      c.dropFields('slot');
    });
  },

  async down({ builder, connection }) {
    const knex = await connection.client<Knex>();
    const dimensions = (await knex('accounting_dimensions')
      .select('id', 'fieldname')
      .orderBy('created_at')
      .orderBy('id')) as Row[];
    const kept = dimensions.slice(0, 5);
    for (const row of dimensions.slice(5)) {
      await knex('accounting_dimension_defaults')
        .where({ document_id: String(row.id) })
        .delete();
      await knex('accounting_dimensions').where({ id: String(row.id) }).delete();
    }
    const slotOf = new Map<string, number>(
      kept.map((row, index) => [String(row.fieldname), index + 1]),
    );

    for (const table of TABLES) {
      const existing = new Set(Object.keys(await knex(snake(table)).columnInfo()));
      const missing = FIXED.filter((name) => !existing.has(name));
      if (missing.length)
        await builder.alterCollection(table, (c) => {
          for (const name of missing) c.string(name, { length: 140 }).nullable();
        });
      for (const [name, slot] of slotOf) {
        if (name === `dimension${slot}`) continue;
        if (!existing.has(name)) continue;
        await knex(snake(table))
          .whereNotNull(snake(name))
          .update({ [`dimension${slot}`]: knex.ref(snake(name)) });
      }
    }

    for (const [name, slot] of slotOf) {
      await knex('accounting_dimension_filters')
        .where({ fieldname: name })
        .update({ fieldname: `dimension${slot}` });
      await knex('budgets')
        .where({ budget_against: name })
        .update({ budget_against: `dimension${slot}` });
    }
    // Filters and budgets of a dimension that is gone refer to nothing.
    const gone = dimensions.slice(5).map((row) => String(row.fieldname));
    if (gone.length) {
      await knex('accounting_dimension_filters').whereIn('fieldname', gone).delete();
      await knex('budgets').whereIn('budget_against', gone).delete();
    }

    // `gle_asset_card` (202611302100) was made after the five budget indexes: it goes and comes back after them.
    await knex.raw('DROP INDEX IF EXISTS gle_asset_card');
    for (const row of dimensions)
      await knex.raw(`DROP INDEX IF EXISTS ${INDEX_PREFIX}${String(row.fieldname)}`);
    for (const slot of [1, 2, 3, 4, 5]) {
      const carried = connection.dialect === 'postgres' ? ' INCLUDE (debit, credit)' : '';
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ${INDEX_PREFIX}dimension${slot} ON gl_entries (account, dimension${slot}, posting_date)${carried} WHERE is_cancelled = false AND dimension${slot} IS NOT NULL`,
      );
    }
    await knex.raw(
      "CREATE INDEX IF NOT EXISTS gle_asset_card ON gl_entries (against_voucher, account, posting_date) WHERE against_voucher_type = 'asset' AND is_cancelled = false",
    );

    // The columns `up` made.
    for (const table of TABLES) {
      const existing = new Set(Object.keys(await knex(snake(table)).columnInfo()));
      const made = dimensions
        .map((row) => String(row.fieldname))
        .filter(
          (name) =>
            existing.has(name) && !(FIXED as readonly string[]).includes(name),
        );
      if (made.length)
        await builder.alterCollection(table, (c) => {
          c.dropFields(...made);
        });
    }

    // `slot` was NOT NULL: it comes back with a default of 0 (an existing table cannot take a NOT NULL column without one), every row is
    // given its slot, then the unique constraint goes on. The default is the only difference from the original column.
    await builder.alterCollection('accountingDimensions', (c) => {
      c.integer('slot').notNull().defaultTo(0);
    });
    for (const [name, slot] of slotOf)
      await knex('accounting_dimensions').where({ fieldname: name }).update({ slot });
    await builder.alterCollection('accountingDimensions', (c) => {
      c.dropConstraint('uq_accounting_dimensions_fieldname');
    });
    // The unique constraints come back in their first order (slot, then document type): the schema snapshot lists them by creation.
    await builder.alterCollection('accountingDimensions', (c) => {
      c.dropFields('fieldname');
      c.dropConstraint('uq_accounting_dimensions_document_type');
    });
    await builder.alterCollection('accountingDimensions', (c) => {
      c.unique(['slot'], { name: 'uq_accounting_dimensions_slot' });
    });
    await builder.alterCollection('accountingDimensions', (c) => {
      c.unique(['documentType'], { name: 'uq_accounting_dimensions_document_type' });
    });
  },
});

export default migration;
