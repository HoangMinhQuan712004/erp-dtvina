import {
  defineMigration,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Hợp đồng of DT Vina: `dtvContracts` with their lines. `quotation` is the quotation a contract was made from, empty on one written
 * by hand. No column says what was collected: money moves on receipts.
 *
 * Self-contained: every column is written out. No foreign keys. `down` drops exactly what `up` made.
 */
const MONEY = { precision: 21, scale: 9 } as const;
const PERCENT = { precision: 9, scale: 4 } as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612311120_dtv_contracts',
  async up({ builder, connection }) {
    await builder.createCollection('dtvContractItems', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('itemId', { length: 64 }).nullable();
      c.string('uom', { length: 64 }).nullable();
      c.decimal('qty', MONEY).nullable();
      c.decimal('rate', MONEY).nullable();
      c.decimal('vatPercent', PERCENT).nullable();
      c.decimal('amount', MONEY).nullable();
      c.primary('id', { name: 'pk_dtv_contract_items' });
      c.index(['documentId'], { name: 'ix_dtv_contract_items_document' });
      c.index(['itemId', 'documentId'], { name: 'ix_dtv_contract_items_item' });
      c.index(['uom', 'documentId'], { name: 'ix_dtv_contract_items_uom' });
    });
    await builder.createCollection('dtvContracts', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('number', { length: 64 }).nullable();
      c.string('numberingSeriesId', { length: 64 }).nullable();
      c.string('referenceNo', { length: 100 }).nullable();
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
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.string('title', { length: 255 }).nullable();
      c.string('customerId', { length: 64 }).nullable();
      c.belongsTo('customerIdRecord', 'customers', {
        foreignKey: 'customerId',
        targetKey: 'id',
        constraints: false,
      });
      c.string('quotation', { length: 64 }).nullable();
      c.date('signDate').nullable();
      c.date('startDate').nullable();
      c.date('endDate').nullable();
      c.decimal('depositPercent', PERCENT).nullable();
      c.string('buyerRep', { length: 255 }).nullable();
      c.string('sellerRep', { length: 255 }).nullable();
      c.text('deliveryAddress').nullable();
      c.text('terms').nullable();
      c.decimal('goodsAmount', MONEY).nullable();
      c.decimal('discountAmount', MONEY).nullable();
      c.decimal('chargesAmount', MONEY).nullable();
      c.decimal('vatAmount', MONEY).nullable();
      c.decimal('totalAmount', MONEY).nullable();
      c.hasMany('items', 'dtvContractItems', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_dtv_contracts' });
      c.index(['createdAt', 'id'], { name: 'ix_dtv_contracts_created' });
      c.index(['status'], { name: 'ix_dtv_contracts_status' });
      c.index(['number'], { name: 'ix_dtv_contracts_number' });
      c.index(['ownerId'], { name: 'ix_dtv_contracts_owner' });
      c.index(['unitId'], { name: 'ix_dtv_contracts_unit' });
      c.index(['customerId'], { name: 'ix_dtv_contracts_customer' });
      c.index(['quotation'], { name: 'ix_dtv_contracts_quotation' });
      c.index(['signDate', 'id'], { name: 'ix_dtv_contracts_signed' });
      c.index(['endDate', 'id'], { name: 'ix_dtv_contracts_end' });
    });

    if (connection.dialect !== 'postgres') return;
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
        `CREATE INDEX ix_dtv_contracts_${column} ON ?? USING gin (?? ${ops})`,
        ['dtv_contracts', column],
      );
    // A free-text column a list filters on: PostgreSQL compiles "contains" as `lower(col) like lower(?)`.
    await knex.raw(
      `CREATE INDEX ix_dtv_contracts_quotation_trgm ON ?? USING gin (lower(??) ${ops})`,
      ['dtv_contracts', 'quotation'],
    );
  },
  async down({ builder }) {
    // The indexes go with the tables.
    await builder.dropCollection('dtvContracts');
    await builder.dropCollection('dtvContractItems');
  },
});

export default migration;
