import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * K1a, the core of the stock ledger (docs/design/kho-fields/k1-loi.md 2, 8; k1-phuong-phap.md 2; k-thiet-lap.md).
 *
 * New tables: `stockLedgerEntries` (the book every figure of stock comes from), `stockBins` (the balance of an item in a
 * warehouse, and the lock and the counter `seq` of that pair), `repostItemValuations` (the orders to value again), `stockClosingEntries`
 * (the closing voucher of stock), `warehouseTypes` (with the one kind the code knows, `transit`) and `stockRepostingSettings` (one
 * row, `main`). New columns: on `items`, `warehouses`, `companies`, `stockSettings`, `itemDefaultRows` and `itemGroupDefaultRows`.
 *
 * Data. `items.isStockItem` starts as `itemType = 'goods'` (D3). A company that has loaded a chart gets `defaultInventoryAccount`
 * (156) and `stockAdjustmentAccount` (632) from the account of that number when the account is a ledger account (both charts
 * number them the same), and the default item groups get the account of their kind (Nguyên vật liệu 152; Vật tư tiêu hao 152, since the
 * circulars count fuel and auxiliary materials as vật liệu (TT99 TK152 1.a) and 153 is for tư liệu lao động; Sản phẩm 155; Bán thành phẩm
 * 155 under TT99 only, whose TK155 "Sản phẩm" includes semi-finished products, while TT133's TK155 is "Thành phẩm" only). Every column is written out here, never imported, since the model may change after this migration.
 *
 * Unique keys: `(itemCode, warehouse, seq)` of the ledger, `(itemCode, warehouse)` of the bins, `name` of the warehouse types,
 * `number` of the closing vouchers, `dedupeKey` of the orders still Queued (one waiting order per target).
 *
 * `down` drops the tables and the columns; the ledger rows are lost with their table, which only a rollback of a test database does.
 */

const AMOUNT = { precision: 21, scale: 9 } as const;
const ITEM_GROUP_ACCOUNTS: Readonly<Record<string, string>> = {
  'Nguyên vật liệu': '152',
  'Vật tư tiêu hao': '152',
  'Sản phẩm': '155',
};
const TT99_ITEM_GROUP_ACCOUNTS: Readonly<Record<string, string>> = { 'Bán thành phẩm': '155' };

function amount(c: CollectionDefinitionBuilder, name: string, required = true): void {
  const column = c.decimal(name, AMOUNT);
  if (required) column.notNull().defaultTo(0);
  else column.nullable();
}

const migration: MigrationDefinition = defineMigration({
  name: '202612160900_stock_core',
  async up({ builder, connection, query }) {
    // ------------------------------------------------------------------------------------------ the ledger
    await builder.createCollection('stockLedgerEntries', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('itemCode', { length: 64 }).notNull();
      c.string('warehouse', { length: 64 }).notNull();
      c.date('postingDate').notNull();
      c.string('postingTime', { length: 8 }).notNull().defaultTo('00:00:00');
      c.datetime('postingDatetime').notNull();
      c.string('voucherType', { length: 64 }).notNull();
      c.string('voucherNo', { length: 64 }).notNull();
      c.string('voucherNumber', { length: 140 }).nullable();
      c.string('voucherDetailNo', { length: 64 }).nullable();
      amount(c, 'actualQty');
      amount(c, 'incomingRate');
      amount(c, 'outgoingRate');
      c.string('stockUom', { length: 64 }).nullable();
      amount(c, 'qtyAfterTransaction');
      amount(c, 'valuationRate');
      amount(c, 'stockValue');
      amount(c, 'stockValueDifference');
      c.text('stockQueue').nullable();
      c.string('project', { length: 64 }).nullable();
      c.string('fiscalYear', { length: 64 }).nullable();
      c.boolean('isCancelled').notNull().defaultTo(false);
      c.string('dependantSleVoucherDetailNo', { length: 64 }).nullable();
      c.boolean('recalculateRate').notNull().defaultTo(false);
      c.boolean('isAdjustmentEntry').notNull().defaultTo(false);
      // Serial and batch columns (K6; K1b for the batch): made now so the ledger needs no second migration.
      c.text('serialNo').nullable();
      c.string('batchNo', { length: 140 }).nullable();
      c.boolean('hasBatchNo').notNull().defaultTo(false);
      c.boolean('hasSerialNo').notNull().defaultTo(false);
      c.string('serialAndBatchBundle', { length: 64 }).nullable();
      c.boolean('autoCreatedSerialAndBatchBundle').notNull().defaultTo(false);
      // The columns erp2 adds (k1-loi.md 2, k1-phuong-phap.md 2).
      c.bigInt('seq').notNull();
      c.datetime('createdAt').notNull();
      c.boolean('isProvisionalRate').notNull().defaultTo(false);
      c.string('valuationMethod', { length: 40 }).nullable();
      amount(c, 'retailPrice', false);
      amount(c, 'bookRate', false);
      amount(c, 'bookValueDifference', false);
      c.string('returnAgainstDetailNo', { length: 64 }).nullable();
      c.primary('id', { name: 'pk_stock_ledger_entries' });
      c.unique(['itemCode', 'warehouse', 'seq'], { name: 'uq_stock_ledger_entries_pair_seq' });
      c.index(['itemCode', 'warehouse', 'postingDatetime', 'seq'], {
        name: 'ix_stock_ledger_entries_pair_time',
      });
      c.index(['voucherType', 'voucherNo'], { name: 'ix_stock_ledger_entries_voucher' });
      c.index(['postingDatetime', 'createdAt'], { name: 'ix_stock_ledger_entries_time' });
      c.index(['warehouse'], { name: 'ix_stock_ledger_entries_warehouse' });
    });
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw(
        'CREATE INDEX IF NOT EXISTS ix_stock_ledger_entries_pair_live ON stock_ledger_entries (item_code, warehouse, posting_datetime, seq) WHERE is_cancelled = false',
      );
    }

    await builder.createCollection('stockBins', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('itemCode', { length: 64 }).notNull();
      c.string('warehouse', { length: 64 }).notNull();
      amount(c, 'actualQty');
      amount(c, 'projectedQty');
      c.string('stockUom', { length: 64 }).nullable();
      amount(c, 'valuationRate');
      amount(c, 'stockValue');
      // The counter that numbers the ledger rows of this pair, raised under the row lock (D5).
      c.bigInt('lastSeq').notNull().defaultTo(0);
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_stock_bins' });
      c.unique(['itemCode', 'warehouse'], { name: 'uq_stock_bins_pair' });
      c.index(['warehouse'], { name: 'ix_stock_bins_warehouse' });
    });

    await builder.createCollection('repostItemValuations', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('basedOn', { length: 32 }).notNull().defaultTo('Transaction');
      c.string('itemCode', { length: 64 }).nullable();
      c.string('warehouse', { length: 64 }).nullable();
      c.date('postingDate').notNull();
      c.string('postingTime', { length: 8 }).nullable();
      c.string('status', { length: 16 }).notNull().defaultTo('Queued');
      c.text('errorLog').nullable();
      c.string('voucherType', { length: 64 }).nullable();
      c.string('voucherNo', { length: 64 }).nullable();
      c.boolean('allowNegativeStock').notNull().defaultTo(true);
      c.boolean('viaLandedCostVoucher').notNull().defaultTo(false);
      c.boolean('allowZeroRate').notNull().defaultTo(false);
      c.integer('glRepostingIndex').notNull().defaultTo(0);
      c.integer('totalRepostingCount').nullable();
      c.boolean('recreateStockLedgers').notNull().defaultTo(false);
      c.string('repostingReference', { length: 64 }).nullable();
      c.boolean('repostOnlyAccountingLedgers').notNull().defaultTo(false);
      c.integer('totalVouchers').nullable();
      c.integer('vouchersPosted').nullable();
      c.boolean('recalculateValuationRate').notNull().defaultTo(false);
      // The cursor that lets a stopped run go on (replaces ERPNext's data file), and why the order was made.
      c.string('cursorItemCode', { length: 64 }).nullable();
      c.string('cursorWarehouse', { length: 64 }).nullable();
      c.datetime('cursorPostingDatetime').nullable();
      c.bigInt('cursorSeq').nullable();
      c.string('reason', { length: 32 }).nullable();
      c.string('dedupeKey', { length: 200 }).nullable();
      c.string('createdById', { length: 64 }).nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_repost_item_valuations' });
      c.unique(['dedupeKey'], { name: 'uq_repost_item_valuations_waiting' });
      c.index(['status', 'createdAt'], { name: 'ix_repost_item_valuations_status' });
      c.index(['itemCode', 'warehouse', 'status'], { name: 'ix_repost_item_valuations_pair' });
      c.index(['voucherType', 'voucherNo'], { name: 'ix_repost_item_valuations_voucher' });
    });

    await builder.createCollection('stockClosingEntries', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('number', { length: 64 }).nullable();
      c.string('namingSeries', { length: 64 }).nullable();
      c.string('status', { length: 16 }).notNull().defaultTo('Draft');
      c.date('fromDate').nullable();
      c.date('toDate').notNull();
      c.string('createdById', { length: 64 }).nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_stock_closing_entries' });
      c.unique(['number'], { name: 'uq_stock_closing_entries_number' });
      c.index(['status', 'toDate'], { name: 'ix_stock_closing_entries_status' });
    });

    await builder.createCollection('warehouseTypes', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('name', { length: 140 }).notNull();
      c.text('description').nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_warehouse_types' });
      c.unique(['name'], { name: 'uq_warehouse_types_name' });
    });

    await builder.createCollection('stockRepostingSettings', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.boolean('limitRepostingTimeslot').notNull().defaultTo(false);
      c.string('startTime', { length: 8 }).nullable();
      c.string('endTime', { length: 8 }).nullable();
      c.string('limitsDontApplyOn', { length: 16 }).nullable();
      c.string('notifyRepostingErrorToRole', { length: 64 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_stock_reposting_settings' });
    });

    // ------------------------------------------------------------------------------------------ columns on what exists
    await builder.alterCollection('items', (c) => {
      c.boolean('isStockItem').notNull().defaultTo(true);
      amount(c, 'valuationRate', false);
      c.date('endOfLife').nullable();
      c.string('valuationMethod', { length: 40 }).nullable();
      c.boolean('allowNegativeStock').notNull().defaultTo(false);
    });
    for (const table of ['itemDefaultRows', 'itemGroupDefaultRows'])
      await builder.alterCollection(table, (c) => {
        c.string('defaultInventoryAccount', { length: 64 }).nullable();
      });
    await builder.alterCollection('warehouses', (c) => {
      c.string('account', { length: 64 }).nullable();
      c.string('warehouseType', { length: 64 }).nullable();
      c.string('defaultInTransitWarehouse', { length: 64 }).nullable();
    });
    await builder.alterCollection('companies', (c) => {
      c.string('defaultInventoryAccount', { length: 64 }).nullable();
      c.string('stockAdjustmentAccount', { length: 64 }).nullable();
      c.string('stockReceivedButNotBilled', { length: 64 }).nullable();
      c.string('defaultInTransitWarehouse', { length: 64 }).nullable();
      c.string('defaultWarehouse', { length: 64 }).nullable();
      c.string('inventoryAccountingMethod', { length: 16 }).notNull().defaultTo('perpetual');
      c.boolean('enableItemWiseInventoryAccount').notNull().defaultTo(false);
      c.string('valuationMethod', { length: 40 }).notNull().defaultTo('FIFO');
    });
    await builder.alterCollection('stockSettings', (c) => {
      c.string('valuationMethod', { length: 40 }).nullable();
      c.boolean('allowNegativeStock').notNull().defaultTo(false);
      c.date('stockFrozenUpto').nullable();
      c.integer('stockFrozenUptoDays').nullable();
      c.string('stockAuthRole', { length: 64 }).nullable();
      c.string('roleAllowedToCreateEditBackDatedTransactions', { length: 64 }).nullable();
    });

    // ------------------------------------------------------------------------------------------ data
    const now = new Date();
    await query
      .insertInto('warehouseTypes')
      .values({
        id: 'transit',
        name: 'Kho đang đi đường',
        description: 'Hàng đã xuất khỏi kho nguồn, chưa nhập vào kho đích.',
        createdAt: now,
        updatedAt: now,
      })
      .execute();
    await query
      .insertInto('stockRepostingSettings')
      .values({ id: 'main', limitRepostingTimeslot: false, updatedAt: now })
      .execute();
    await query
      .updateTable('items')
      .set({ isStockItem: false })
      .where('itemType', '=', 'service')
      .execute();

    // A company that has loaded a chart: the stock accounts the chart's defaults file names (156, 632).
    const company = await query
      .selectFrom('companies')
      .select(['id', 'chartOfAccounts'])
      .where('id', '=', 'main')
      .executeTakeFirst<{ id: string; chartOfAccounts: string | null }>();
    if (company?.chartOfAccounts) {
      const ledger = async (number: string): Promise<string | null> => {
        const row = await query
          .selectFrom('accounts')
          .select(['id', 'isGroup'])
          .where('accountNumber', '=', number)
          .executeTakeFirst<{ id: string; isGroup: unknown }>();
        return row && row.isGroup !== true && row.isGroup !== 1 ? row.id : null;
      };
      const inventory = await ledger('156');
      const adjustment = await ledger('632');
      const values: Record<string, unknown> = {};
      if (inventory) values.defaultInventoryAccount = inventory;
      if (adjustment) values.stockAdjustmentAccount = adjustment;
      if (Object.keys(values).length)
        await query.updateTable('companies').set(values).where('id', '=', 'main').execute();
      const groups = await query
        .selectFrom('itemGroups')
        .select(['id', 'name'])
        .where('id', 'like', 'default-itemgroup-%')
        .execute<{ id: string; name: string }>();
      for (const group of groups) {
        const number =
          ITEM_GROUP_ACCOUNTS[group.name] ??
          (company.chartOfAccounts === 'vn_tt99_2025' ? TT99_ITEM_GROUP_ACCOUNTS[group.name] : undefined);
        const account = number ? await ledger(number) : null;
        if (!account) continue;
        const has = await query
          .selectFrom('itemGroupDefaultRows')
          .select('id')
          .where('documentId', '=', group.id)
          .executeTakeFirst();
        if (has)
          await query
            .updateTable('itemGroupDefaultRows')
            .set({ defaultInventoryAccount: account })
            .where('documentId', '=', group.id)
            .where('defaultInventoryAccount', 'is', null)
            .execute();
        else
          await query
            .insertInto('itemGroupDefaultRows')
            .values({
              id: `default-igd-${group.id}`.slice(0, 64),
              documentId: group.id,
              sort: 0,
              defaultInventoryAccount: account,
            })
            .execute();
      }
    }
  },

  async down({ builder, query }) {
    // The default rows this migration made carry the id prefix; a row a person made is kept (it loses the new column only).
    await query.deleteFrom('itemGroupDefaultRows').where('id', 'like', 'default-igd-%').execute();
    await builder.alterCollection('stockSettings', (c) => {
      c.dropFields(
        'valuationMethod',
        'allowNegativeStock',
        'stockFrozenUpto',
        'stockFrozenUptoDays',
        'stockAuthRole',
        'roleAllowedToCreateEditBackDatedTransactions',
      );
    });
    await builder.alterCollection('companies', (c) => {
      c.dropFields(
        'defaultInventoryAccount',
        'stockAdjustmentAccount',
        'stockReceivedButNotBilled',
        'defaultInTransitWarehouse',
        'defaultWarehouse',
        'inventoryAccountingMethod',
        'enableItemWiseInventoryAccount',
        'valuationMethod',
      );
    });
    await builder.alterCollection('warehouses', (c) => {
      c.dropFields('account', 'warehouseType', 'defaultInTransitWarehouse');
    });
    for (const table of ['itemDefaultRows', 'itemGroupDefaultRows'])
      await builder.alterCollection(table, (c) => {
        c.dropFields('defaultInventoryAccount');
      });
    await builder.alterCollection('items', (c) => {
      c.dropFields(
        'isStockItem',
        'valuationRate',
        'endOfLife',
        'valuationMethod',
        'allowNegativeStock',
      );
    });
    for (const name of [
      'stockRepostingSettings',
      'warehouseTypes',
      'stockClosingEntries',
      'repostItemValuations',
      'stockBins',
      'stockLedgerEntries',
    ])
      await builder.dropCollection(name);
  },
});

export default migration;
