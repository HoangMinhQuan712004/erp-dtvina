import { defineMigration, type CollectionDefinitionBuilder, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * K1c, the closing of the period of a company that counts stock at the end of it (docs/design/kho-fields/k1-phuong-phap.md 4.4 to 4.7;
 * TT133 Điều 22 khoản 12b, Điều 60, 61, 62; TT99 khoản 13b).
 *
 * `stockPeriodClosings` is a document ("Kết chuyển cuối kỳ", numbered KC): the period (`startDate`, `endDate`: a month, a quarter or a year of
 * the company's calendar), the state of the run that fills its lines (`runStatus`: Draft, Queued, Running, Completed, Failed, with the counters the
 * progress bar reads) and the totals. Its lines are `stockPeriodClosingItems` (what the run worked out for each item and warehouse: opening, receipts,
 * counted closing, issued, and the part of the issue no voucher shows) and `stockPeriodClosingSplits` (the issued value of each stock account
 * split over the accounts that use it; the accountant reads and edits it before the voucher is posted).
 *
 * No foreign keys (a ledger row outlives the voucher). Self-contained: every column is written out here.
 */

const MONEY = { precision: 21, scale: 9 } as const;
const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, MONEY).nullable();
};

const lineBase = (c: CollectionDefinitionBuilder, table: string): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('documentId', { length: 64 }).notNull();
  c.integer('sort').nullable();
  c.primary('id', { name: `pk_${table}` });
  c.index(['documentId'], { name: `ix_${table}_document` });
};

const migration: MigrationDefinition = defineMigration({
  name: '202612161800_stock_period_closing',
  async up({ builder, connection }) {
    await builder.createCollection('stockPeriodClosingItems', (c) => {
      lineBase(c, 'stock_period_closing_items');
      c.string('itemCode', { length: 64 }).nullable();
      c.string('itemName', { length: 255 }).nullable();
      c.string('warehouse', { length: 64 }).nullable();
      c.string('itemGroup', { length: 255 }).nullable();
      c.string('stockAccount', { length: 64 }).nullable();
      c.string('method', { length: 40 }).nullable();
      money(c, 'openingQty');
      money(c, 'openingValue');
      money(c, 'receiptQty');
      money(c, 'receiptValue');
      money(c, 'closingQty');
      money(c, 'closingValue');
      money(c, 'issueQty');
      money(c, 'issueValue');
      // The part of the issue the vouchers of the period show; the rest (`issueQty` less this) is the loss no voucher has (4.7 step 3).
      money(c, 'voucheredQty');
      money(c, 'lossValue');
      c.unique(['documentId', 'itemCode', 'warehouse'], { name: 'uq_stock_period_closing_items_pair' });
      c.index(['itemCode', 'documentId'], { name: 'ix_stock_period_closing_items_item' });
    });
    await builder.createCollection('stockPeriodClosingSplits', (c) => {
      lineBase(c, 'stock_period_closing_splits');
      c.string('stockAccount', { length: 64 }).nullable();
      c.string('useAccount', { length: 64 }).nullable();
      money(c, 'amount');
      // What the run proposed; the accountant's change shows against it.
      money(c, 'suggestedAmount');
      c.unique(['documentId', 'stockAccount', 'useAccount'], { name: 'uq_stock_period_closing_splits_key' });
    });
    await builder.createCollection('stockPeriodClosings', (c) => {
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
      c.string('postingStatus', { length: 16 }).nullable();
      c.string('ownerId', { length: 64 }).nullable();
      c.string('createdById', { length: 64 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.text('searchText').nullable();
      c.string('periodKind', { length: 8 }).notNull().defaultTo('month');
      c.date('startDate').nullable();
      c.date('endDate').nullable();
      c.date('postingDate').nullable();
      c.string('runStatus', { length: 16 }).notNull().defaultTo('Draft');
      c.integer('itemsTotal').notNull().defaultTo(0);
      c.integer('itemsDone').notNull().defaultTo(0);
      c.text('errorLog').nullable();
      c.string('requestedById', { length: 64 }).nullable();
      c.datetime('requestedAt').nullable();
      c.datetime('startedAt').nullable();
      c.datetime('completedAt').nullable();
      money(c, 'totalOpeningValue');
      money(c, 'totalReceiptValue');
      money(c, 'totalClosingValue');
      money(c, 'totalIssueValue');
      c.text('remarks').nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.hasMany('items', 'stockPeriodClosingItems', { foreignKey: 'documentId', sourceKey: 'id', constraints: false });
      c.hasMany('splits', 'stockPeriodClosingSplits', { foreignKey: 'documentId', sourceKey: 'id', constraints: false });
      c.primary('id', { name: 'pk_stock_period_closings' });
      c.index(['createdAt', 'id'], { name: 'ix_stock_period_closings_created' });
      c.index(['status'], { name: 'ix_stock_period_closings_status' });
      c.index(['number'], { name: 'ix_stock_period_closings_number' });
      c.index(['ownerId'], { name: 'ix_stock_period_closings_owner' });
      c.index(['unitId'], { name: 'ix_stock_period_closings_unit' });
      c.index(['postingStatus'], { name: 'ix_stock_period_closings_posting_status' });
      c.index(['startDate', 'endDate'], { name: 'ix_stock_period_closings_period' });
      c.index(['runStatus'], { name: 'ix_stock_period_closings_run_status' });
    });

    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      const found = await knex.raw<{ rows: { schema: string }[] }>(
        "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
      );
      const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
      for (const column of ['scope_users', 'scope_units', 'viewer_users', 'approver_users', 'work_units', 'search_text'])
        await knex.raw(
          `CREATE INDEX IF NOT EXISTS ix_stock_period_closings_${column} ON ?? USING gin (?? ${ops})`,
          ['stock_period_closings', column],
        );
    }
  },

  async down({ builder }) {
    // The indexes go with the tables.
    await builder.dropCollection('stockPeriodClosings');
    await builder.dropCollection('stockPeriodClosingSplits');
    await builder.dropCollection('stockPeriodClosingItems');
  },
});

export default migration;
