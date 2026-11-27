import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The tables of step B2 of the accounting plan (docs/design/accounting-plan.md): the three catalogs of the Kế toán module,
 * the company and the accounting settings (docs/design/accounting-fields/khai-bao.md: Account, Cost Center, Fiscal Year,
 * Company, Accounts Settings).
 *
 * - `accounts`, `costCenters`, `fiscalYears`: catalog tables with the framework's common columns, an index on
 *   `(createdAt, id)`, a unique `code` and an index on every column the list filters on. The accounts and the cost centres
 *   are trees with a root per root type: `isGroup`, the parent column (no foreign key, with its `belongsTo`), the nested set
 *   `lft` and `rgt` and `oldParent`, indexed on the parent and on `(lft, rgt)` (migration `202611270900_catalog_trees`
 *   spells the tree columns out). They start empty: the roots come from the chart loader and the company's setup. The
 *   account number is unique (account.py 401 to 415), and a fiscal year's `name` is unique (autoname `field:year`).
 * - `companies`: the one company (accounting.md 1), a table of at most one row, `id` `main`, which this migration creates. It
 *   holds the 26 columns of Company that belong to the first stage and the name and tax code the app had no place for. The
 *   accounts it names are ids of `accounts` rows (no foreign key: deleting a default is refused by the account's rules).
 *   `paymentTerms` is the id of a payment terms template (B3 builds the catalog; the column is plain until then).
 * - `accountSettings`: Accounts Settings, one row `main` with the defaults of accounts_settings.json.
 *
 * On PostgreSQL `name`, the account number and the cost centre number get trigram indexes on `lower(column)`, and
 * `searchText` one on the column. `down` drops every table, the two single rows with them.
 *
 * Self-contained: every field is written out here, never imported from the type declarations.
 */

const CATALOGS = [
  ['accounts', 'accounts'],
  ['costCenters', 'cost_centers'],
  ['fiscalYears', 'fiscal_years'],
] as const;

const TREES = [
  ['accounts', 'accounts', 'parentAccount', 'parent_account'],
  ['costCenters', 'cost_centers', 'parentCostCenter', 'parent_cost_center'],
] as const;

/** The Company columns that hold an account (ids of `accounts`). */
const COMPANY_ACCOUNTS = [
  'defaultBankAccount',
  'defaultCashAccount',
  'defaultReceivableAccount',
  'roundOffAccount',
  'writeOffAccount',
  'bankChargesAccount',
  'defaultPayableAccount',
  'defaultIncomeAccount',
  'defaultDiscountAccount',
  'defaultAdvanceReceivedAccount',
  'defaultAdvancePaidAccount',
  'roundOffForOpening',
] as const;

/** `accounts_settings.json`: every first-stage Check and its default. */
const SETTINGS_CHECKS: readonly (readonly [string, boolean])[] = [
  ['checkSupplierInvoiceUniqueness', false],
  ['unlinkPaymentOnCancellationOfInvoice', true],
  ['addTaxesFromItemTaxTemplate', true],
  ['enableOverdueBillingThreshold', false],
  ['showBalanceInCoa', true],
  ['bookTaxDiscountLoss', false],
  ['mergeSimilarAccountHeads', false],
  ['roundRowWiseTax', false],
  ['ignoreIsOpeningCheckForReporting', false],
  ['confirmBeforeResettingPostingDate', true],
  ['addTaxesFromTaxesAndChargesTemplate', false],
  ['enableDiscountsAndMargin', false],
  ['previewMode', false],
];

const migration: MigrationDefinition = defineMigration({
  name: '202611271000_accounting_setup',
  async up({ builder, connection, query }) {
    for (const [collection, table] of CATALOGS)
      await builder.createCollection(collection, (c) => {
        c.string('id', { length: 64 }).notNull();
        c.string('code', { length: 100 }).nullable();
        c.boolean('active').notNull().defaultTo(true);
        c.string('ownerId', { length: 64 }).nullable();
        c.string('createdById', { length: 64 }).nullable();
        c.string('updatedById', { length: 64 }).nullable();
        c.text('searchText').nullable();
        c.datetime('createdAt').notNull();
        c.datetime('updatedAt').notNull();
        c.string('name', { length: 255 }).notNull();
        if (collection === 'accounts') {
          c.string('accountNumber', { length: 140 }).nullable();
          c.string('rootType', { length: 32 }).nullable();
          c.string('reportType', { length: 32 }).nullable();
          c.string('accountCurrency', { length: 8 }).nullable();
          c.string('accountType', { length: 64 }).nullable();
          c.decimal('taxRate', { precision: 9, scale: 4 }).nullable();
          c.string('freezeAccount', { length: 8 }).nullable();
          c.string('balanceMustBe', { length: 8 }).nullable();
        }
        if (collection === 'costCenters')
          c.string('costCenterNumber', { length: 140 }).nullable();
        if (collection === 'fiscalYears') {
          c.date('yearStartDate').notNull();
          c.date('yearEndDate').notNull();
          c.boolean('isShortYear').notNull().defaultTo(false);
          c.boolean('autoCreated').notNull().defaultTo(false);
        }
        const tree = TREES.find(([name]) => name === collection);
        if (tree) {
          c.boolean('isGroup').notNull().defaultTo(false);
          c.string(tree[2], { length: 64 }).nullable();
          c.integer('lft').notNull().defaultTo(0);
          c.integer('rgt').notNull().defaultTo(0);
          c.string('oldParent', { length: 64 }).nullable();
          c.belongsTo(`${tree[2]}Record`, collection, {
            foreignKey: tree[2],
            targetKey: 'id',
            constraints: false,
          });
        }
        c.primary('id', { name: `pk_${table}` });
        c.index(['createdAt', 'id'], { name: `ix_${table}_created` });
        c.unique(['code'], { name: `uq_${table}_code` });
        c.index(['active'], { name: `ix_${table}_active` });
        c.index(['ownerId'], { name: `ix_${table}_owner` });
        c.index(['name'], { name: `ix_${table}_name` });
        if (tree) {
          c.index([tree[2]], { name: `ix_${table}_parent` });
          c.index(['isGroup'], { name: `ix_${table}_is_group` });
          c.index(['lft', 'rgt'], { name: `ix_${table}_lft_rgt` });
        }
        if (collection === 'accounts') {
          // account.py 401 to 415: the number is unique; a missing one is not a number.
          c.unique(['accountNumber'], { name: 'uq_accounts_account_number' });
          c.index(['rootType'], { name: 'ix_accounts_root_type' });
          c.index(['reportType'], { name: 'ix_accounts_report_type' });
          c.index(['accountCurrency'], { name: 'ix_accounts_currency' });
          c.index(['accountType'], { name: 'ix_accounts_account_type' });
          c.index(['freezeAccount'], { name: 'ix_accounts_freeze' });
          c.index(['balanceMustBe'], { name: 'ix_accounts_balance_must_be' });
        }
        if (collection === 'costCenters')
          c.index(['costCenterNumber'], { name: 'ix_cost_centers_number' });
        if (collection === 'fiscalYears') {
          // The name is the year (fiscal_year.json, autoname `field:year`): unique.
          c.unique(['name'], { name: 'uq_fiscal_years_name' });
          c.index(['yearStartDate'], { name: 'ix_fiscal_years_start' });
          c.index(['yearEndDate'], { name: 'ix_fiscal_years_end' });
          c.index(['isShortYear'], { name: 'ix_fiscal_years_short' });
          c.index(['autoCreated'], { name: 'ix_fiscal_years_auto' });
        }
      });

    await builder.createCollection('companies', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('companyName', { length: 255 }).notNull();
      c.string('taxId', { length: 32 }).nullable();
      c.string('defaultCurrency', { length: 8 }).notNull().defaultTo('VND');
      c.string('createChartOfAccountsBasedOn', { length: 32 }).nullable();
      c.string('chartOfAccounts', { length: 100 }).nullable();
      for (const column of COMPANY_ACCOUNTS)
        c.string(column, { length: 64 }).nullable();
      c.string('roundOffCostCenter', { length: 64 }).nullable();
      c.string('costCenter', { length: 64 }).nullable();
      c.decimal('creditLimit', { precision: 18, scale: 2 }).nullable();
      c.string('paymentTerms', { length: 64 }).nullable();
      c.boolean('bookAdvancePaymentsInSeparatePartyAccount')
        .notNull()
        .defaultTo(false);
      c.boolean('reconcileOnAdvancePaymentDate').notNull().defaultTo(false);
      c.string('reconciliationTakesEffectOn', { length: 40 })
        .notNull()
        .defaultTo('oldestOfInvoiceOrAdvance');
      c.date('accountsFrozenTillDate').nullable();
      c.string('roleAllowedForFrozenEntries', { length: 64 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_companies' });
    });

    await builder.createCollection('accountSettings', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('creditController', { length: 64 }).nullable();
      for (const [column, initial] of SETTINGS_CHECKS)
        c.boolean(column).notNull().defaultTo(initial);
      c.string('roleAllowedToBypassOverdueBilling', { length: 64 }).nullable();
      c.integer('generalLedgerRemarksLength').notNull().defaultTo(0);
      c.integer('receivablePayableRemarksLength').notNull().defaultTo(0);
      c.string('defaultAgeingRange', { length: 100 })
        .notNull()
        .defaultTo('30, 60, 90, 120');
      c.string('updatedById', { length: 64 }).nullable();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_account_settings' });
    });

    const now = new Date();
    await query
      .insertInto('companies')
      .values({
        id: 'main',
        companyName: 'Công ty',
        defaultCurrency: 'VND',
        bookAdvancePaymentsInSeparatePartyAccount: false,
        reconcileOnAdvancePaymentDate: false,
        reconciliationTakesEffectOn: 'oldestOfInvoiceOrAdvance',
        updatedAt: now,
      })
      .execute();
    await query
      .insertInto('accountSettings')
      .values({
        id: 'main',
        ...Object.fromEntries(SETTINGS_CHECKS),
        generalLedgerRemarksLength: 0,
        receivablePayableRemarksLength: 0,
        defaultAgeingRange: '30, 60, 90, 120',
        updatedAt: now,
      })
      .execute();

    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    // The operator class is named with the extension's schema, which need not be on the search path.
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const [, table] of CATALOGS) {
      await knex.raw(
        `CREATE INDEX ix_${table}_name_trgm ON ?? USING gin (lower(??) ${ops})`,
        [table, 'name'],
      );
      await knex.raw(
        `CREATE INDEX ix_${table}_search_text ON ?? USING gin (search_text ${ops})`,
        [table],
      );
    }
    await knex.raw(
      `CREATE INDEX ix_accounts_account_number_trgm ON ?? USING gin (lower(??) ${ops})`,
      ['accounts', 'account_number'],
    );
    await knex.raw(
      `CREATE INDEX ix_cost_centers_number_trgm ON ?? USING gin (lower(??) ${ops})`,
      ['cost_centers', 'cost_center_number'],
    );
  },
  async down({ builder }) {
    await builder.dropCollection('accountSettings');
    await builder.dropCollection('companies');
    for (const [collection] of [...CATALOGS].reverse())
      await builder.dropCollection(collection);
  },
});
export default migration;
