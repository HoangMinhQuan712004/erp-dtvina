import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * `budgets.budgetAgainst` was created as `varchar(16)` for `costCenter` and `project`. Since `202612010400_accounting_dimension_columns`
 * it also holds the `fieldname` of an Accounting Dimension, up to 40 characters (its own column is 64 wide). SQLite does not
 * enforce a length; PostgreSQL refuses a budget against a dimension whose name is longer than 16 ("value too long for type
 * character varying(16)"), found when the budget test ran on PostgreSQL. The column takes the width of `fieldname`.
 * The column stays `NOT NULL DEFAULT 'costCenter'`; an alteration states it again, or it is lost. Self-contained.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612030400_budget_against_length',
  async up({ builder }) {
    await builder.alterCollection('budgets', (c) => {
      c.alterField('budgetAgainst', {
        type: 'string',
        length: 64,
        nullable: false,
        defaultValue: 'costCenter',
      });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('budgets', (c) => {
      c.alterField('budgetAgainst', {
        type: 'string',
        length: 16,
        nullable: false,
        defaultValue: 'costCenter',
      });
    });
  },
});
export default migration;
