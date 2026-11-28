import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Step B7b of the accounting plan (docs/design/accounting-plan.md; docs/design/accounting-fields/so-va-thanh-toan.md, 6.1 and
 * 6.2): the unreconcile payment document (Gỡ đối trừ) with its table of the vouchers it lets go of. The reconciliation tool (5)
 * keeps no record, so it has no table.
 *
 * - `unreconcilePayments` carries the common columns of a document table (`.agents/rules/documents.md`, `process.md`) and the fields
 *   of 6.1: the voucher type (`paymentEntry` or `journalEntry`) and the voucher it is about. `company` is no column (one company);
 *   `amended_from` is not made. It has no `postingStatus`: it posts nothing, it rewrites what points at what.
 * - `unreconcilePaymentEntries` is 6.2: one row for each invoice (or order) the voucher stops paying, with the amount it had paid and
 *   `unlinked`, which the approval sets once it let go. `account_currency` is the stage-3 column kept from stage 1.
 * - One numbering pattern is the type's own (`GDT-{YYYY}-{#####}`, set in the type declaration), so no series row.
 * - Indexes: the newest-first list order, the status, the voucher and the invoice a row names; on PostgreSQL the trigram GIN
 *   indexes of the five scope lists and of the search text. Nothing has a foreign key.
 *
 * Self-contained: every column is written out here, never imported from the type declaration. `down` drops the two tables and the
 * counters of the type.
 */

const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, { precision: 21, scale: 9 }).nullable();
};

type Builder = Parameters<MigrationDefinition['up']>[0]['builder'];

async function createEntries(builder: Builder): Promise<void> {
  await builder.createCollection('unreconcilePaymentEntries', (c) => {
    c.string('id', { length: 64 }).notNull();
    c.string('documentId', { length: 64 }).notNull();
    c.integer('sort').nullable();
    c.string('referenceDoctype', { length: 32 }).nullable();
    c.string('referenceName', { length: 64 }).nullable();
    money(c, 'allocatedAmount');
    c.boolean('unlinked').notNull().defaultTo(false);
    c.string('account', { length: 64 }).nullable();
    c.string('partyType', { length: 32 }).nullable();
    c.string('party', { length: 64 }).nullable();
    c.string('accountCurrency', { length: 8 }).nullable();
    c.primary('id', { name: 'pk_unreconcile_payment_entries' });
    c.index(['documentId'], { name: 'ix_unreconcile_payment_entries_document' });
    c.index(['referenceDoctype', 'referenceName'], {
      name: 'ix_unreconcile_payment_entries_target',
    });
  });
}

async function createPayments(builder: Builder): Promise<void> {
  await builder.createCollection('unreconcilePayments', (c) => {
    c.string('id', { length: 64 }).notNull();
    c.string('number', { length: 64 }).nullable();
    c.string('numberingSeriesId', { length: 64 }).nullable();
    c.string('referenceNo', { length: 64 }).nullable();
    c.string('unitId', { length: 64 }).nullable();
    c.string('status', { length: 32 }).notNull().defaultTo('draft');
    c.text('scopeUsers').nullable();
    c.text('scopeUnits').nullable();
    c.text('viewerUsers').nullable();
    c.text('approverUsers').nullable();
    c.text('workUnits').nullable();
    c.string('paramVersionId', { length: 64 }).nullable();
    c.integer('lifecycleVersion').nullable();
    c.datetimeTz('statusChangedAt').nullable();
    c.string('processDefinition', { length: 100 }).nullable();
    c.string('ownerId', { length: 64 }).nullable();
    c.string('createdById', { length: 64 }).nullable();
    c.string('updatedById', { length: 64 }).nullable();
    c.text('searchText').nullable();
    c.string('voucherType', { length: 32 }).nullable();
    c.string('voucherNo', { length: 64 }).nullable();
    c.datetime('createdAt').notNull();
    c.datetime('updatedAt').notNull();
    c.hasMany('allocations', 'unreconcilePaymentEntries', {
      foreignKey: 'documentId',
      sourceKey: 'id',
      constraints: false,
    });
    c.primary('id', { name: 'pk_unreconcile_payments' });
    c.index(['createdAt', 'id'], { name: 'ix_unreconcile_payments_created' });
    c.index(['status'], { name: 'ix_unreconcile_payments_status' });
    c.index(['number'], { name: 'ix_unreconcile_payments_number' });
    c.index(['ownerId'], { name: 'ix_unreconcile_payments_owner_id' });
    c.index(['unitId'], { name: 'ix_unreconcile_payments_unit_id' });
    c.index(['voucherType', 'voucherNo'], { name: 'ix_unreconcile_payments_voucher' });
  });
}

const TABLES = ['unreconcilePayments', 'unreconcilePaymentEntries'] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202611281500_accounting_unreconcile_payment',
  async up({ builder, connection }) {
    await createEntries(builder);
    await createPayments(builder);
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      const found = await knex.raw<{ rows: { schema: string }[] }>(
        "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
      );
      const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
      for (const column of [
        'scope_users',
        'scope_units',
        'viewer_users',
        'approver_users',
        'work_units',
        'search_text',
      ])
        await knex.raw(
          `CREATE INDEX IF NOT EXISTS ix_unreconcile_payments_${column} ON ?? USING gin (?? ${ops})`,
          ['unreconcile_payments', column],
        );
    }
  },
  async down({ builder, query }) {
    // The counters of the type (a number may have been issued) and its setting go with the tables.
    await query
      .deleteFrom('numberingCounters')
      .where('seriesId', 'like', 'unreconcilePayment:%')
      .execute();
    await query
      .deleteFrom('numberingSeries')
      .where('type', '=', 'unreconcilePayment')
      .execute();
    await query
      .deleteFrom('numberingSettings')
      .where('type', '=', 'unreconcilePayment')
      .execute();
    for (const table of TABLES) await builder.dropCollection(table);
  },
});
export default migration;
