import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * K2s, the vouchers of stock (docs/design/kho-fields/k2-chung-tu.md; brief storage/ui-workflow/kho/brief-k2s.md).
 *
 * New tables: `stockEntryTypes` (Loại phiếu kho, a catalog named by its name), `stockEntries` and `stockEntryItems` and
 * `stockEntryAdditionalCosts` (Phiếu kho: nhập, xuất, chuyển), `stockReconciliations` and `stockReconciliationItems` (Kiểm kê and
 * Tồn đầu kỳ). Every field the document marks K2 is a column; the ones marked K3 to K7 (sê-ri, lô, mã vạch, kiểm tra chất lượng, yêu cầu
 * vật tư, quy tắc cất hàng) are not. A header has the common columns of a document table (.agents/rules/documents.md, process.md) and the
 * posting path's `postingStatus`; both header tables have the unique `(number)` of the numbering and an index on every filterable column.
 *
 * New columns of `stockSettings`: `validateMaterialTransferWarehouses` (k-thiet-lap.md: the source warehouse of a transfer may not be the
 * target), `stockCountShortageAccount` and `stockCountSurplusAccount` (the two accounts a count writes its difference to; decision of
 * the coordinator 2026-12-15: 1381 and 3381, TT99 TK152 3.13 b, changed on the voucher).
 *
 * Data: the standard types of entry (Nhập kho, Xuất kho, Chuyển kho, Chuyển kho qua kho đang đi đường; no default account: the account is
 * the one of a chart, so `ensureStockEntryTypeDefaults` fills them when the chart is loaded) and the numbering patterns by purpose
 * (PNK, PXK, PCK; the counts use the default pattern KK of their own type).
 *
 * No foreign keys (a ledger row outlives the voucher). Self-contained: every column and number is written out here.
 */

const MONEY = { precision: 21, scale: 9 } as const;
const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, MONEY).nullable();
};

const commonColumns = (c: CollectionDefinitionBuilder): void => {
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
};

const commonIndexes = (c: CollectionDefinitionBuilder, table: string): void => {
  c.primary('id', { name: `pk_${table}` });
  c.index(['createdAt', 'id'], { name: `ix_${table}_created` });
  c.index(['status'], { name: `ix_${table}_status` });
  c.index(['number'], { name: `ix_${table}_number` });
  c.index(['ownerId'], { name: `ix_${table}_owner` });
  c.index(['unitId'], { name: `ix_${table}_unit` });
  c.index(['postingStatus'], { name: `ix_${table}_posting_status` });
};

const lineBase = (c: CollectionDefinitionBuilder, table: string): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('documentId', { length: 64 }).notNull();
  c.integer('sort').nullable();
  c.primary('id', { name: `pk_${table}` });
  c.index(['documentId'], { name: `ix_${table}_document` });
};

const SERIES = [
  ['materialReceipt', 'PNK-{YYYY}-{#####}', 10],
  ['materialIssue', 'PXK-{YYYY}-{#####}', 20],
  ['materialTransfer', 'PCK-{YYYY}-{#####}', 30],
] as const;

const STANDARD_TYPES = [
  ['stock-entry-type-receipt', 'Nhập kho', 'materialReceipt', false],
  ['stock-entry-type-issue', 'Xuất kho', 'materialIssue', false],
  ['stock-entry-type-transfer', 'Chuyển kho', 'materialTransfer', false],
  ['stock-entry-type-transit', 'Chuyển kho qua kho đang đi đường', 'materialTransfer', true],
] as const;

const normal = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[|\s]+/gu, ' ')
    .trim();

const migration: MigrationDefinition = defineMigration({
  name: '202612161400_stock_vouchers',
  async up({ builder, connection, query }) {

    // ------------------------------------------------------------------------------------------------- stockEntryTypes
    await builder.createCollection('stockEntryTypes', (c) => {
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
      c.string('purpose', { length: 32 }).notNull().defaultTo('materialIssue');
      c.boolean('addToTransit').notNull().defaultTo(false);
      c.boolean('isStandard').notNull().defaultTo(false);
      // The account that faces the stock account on the lines of an entry of this type (the "Difference Account" default).
      c.string('expenseAccount', { length: 64 }).nullable();
      c.belongsTo('expenseAccountRecord', 'accounts', {
        foreignKey: 'expenseAccount',
        targetKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_stock_entry_types' });
      c.index(['createdAt', 'id'], { name: 'ix_stock_entry_types_created' });
      c.unique(['code'], { name: 'uq_stock_entry_types_code' });
      c.unique(['name'], { name: 'uq_stock_entry_types_name' });
      c.index(['active'], { name: 'ix_stock_entry_types_active' });
      c.index(['ownerId'], { name: 'ix_stock_entry_types_owner' });
      c.index(['name'], { name: 'ix_stock_entry_types_name' });
      c.index(['purpose'], { name: 'ix_stock_entry_types_purpose' });
      c.index(['addToTransit'], { name: 'ix_stock_entry_types_add_to_transit' });
      c.index(['isStandard'], { name: 'ix_stock_entry_types_is_standard' });
      c.index(['expenseAccount'], { name: 'ix_stock_entry_types_expense_account' });
    });

    // ------------------------------------------------------------------------------------------------- stockEntries
    await builder.createCollection('stockEntryItems', (c) => {
      lineBase(c, 'stock_entry_items');
      c.string('sWarehouse', { length: 64 }).nullable();
      c.string('tWarehouse', { length: 64 }).nullable();
      c.string('itemCode', { length: 64 }).nullable();
      c.string('itemName', { length: 255 }).nullable();
      c.text('description').nullable();
      money(c, 'qty');
      money(c, 'basicRate');
      money(c, 'basicAmount');
      money(c, 'additionalCost');
      money(c, 'amount');
      money(c, 'valuationRate');
      c.string('uom', { length: 64 }).nullable();
      money(c, 'conversionFactor');
      c.string('stockUom', { length: 64 }).nullable();
      money(c, 'transferQty');
      c.string('expenseAccount', { length: 64 }).nullable();
      c.string('costCenter', { length: 64 }).nullable();
      c.boolean('allowZeroValuationRate').notNull().defaultTo(false);
      money(c, 'actualQty');
      c.string('againstStockEntry', { length: 64 }).nullable();
      c.string('steDetail', { length: 64 }).nullable();
      money(c, 'transferredQty');
      c.string('itemGroup', { length: 255 }).nullable();
      c.string('project', { length: 64 }).nullable();
      c.index(['itemCode', 'documentId'], { name: 'ix_stock_entry_items_item' });
      c.index(['sWarehouse', 'documentId'], { name: 'ix_stock_entry_items_s_warehouse' });
      c.index(['tWarehouse', 'documentId'], { name: 'ix_stock_entry_items_t_warehouse' });
      c.index(['uom', 'documentId'], { name: 'ix_stock_entry_items_uom' });
      c.index(['stockUom', 'documentId'], { name: 'ix_stock_entry_items_stock_uom' });
      c.index(['expenseAccount', 'documentId'], { name: 'ix_stock_entry_items_expense_account' });
      c.index(['costCenter', 'documentId'], { name: 'ix_stock_entry_items_cost_center' });
      c.index(['project', 'documentId'], { name: 'ix_stock_entry_items_project' });
      // "Which receipts take this line of the issue" (the progress of a transfer is a read of it).
      c.index(['againstStockEntry', 'steDetail'], { name: 'ix_stock_entry_items_against' });
    });
    await builder.createCollection('stockEntryAdditionalCosts', (c) => {
      lineBase(c, 'stock_entry_additional_costs');
      c.text('description').nullable();
      money(c, 'amount');
      c.string('expenseAccount', { length: 64 }).nullable();
      money(c, 'baseAmount');
      c.string('costCenter', { length: 64 }).nullable();
      c.string('project', { length: 64 }).nullable();
      c.index(['expenseAccount', 'documentId'], {
        name: 'ix_stock_entry_additional_costs_expense_account',
      });
      c.index(['costCenter', 'documentId'], {
        name: 'ix_stock_entry_additional_costs_cost_center',
      });
      c.index(['project', 'documentId'], { name: 'ix_stock_entry_additional_costs_project' });
    });
    await builder.createCollection('stockEntries', (c) => {
      commonColumns(c);
      c.string('stockEntryType', { length: 64 }).nullable();
      c.string('purpose', { length: 32 }).notNull().defaultTo('materialIssue');
      c.string('outgoingStockEntry', { length: 64 }).nullable();
      c.date('postingDate').nullable();
      c.string('postingTime', { length: 8 }).nullable();
      c.boolean('setPostingTime').notNull().defaultTo(false);
      c.string('fromWarehouse', { length: 64 }).nullable();
      c.string('toWarehouse', { length: 64 }).nullable();
      money(c, 'totalIncomingValue');
      money(c, 'totalOutgoingValue');
      money(c, 'valueDifference');
      money(c, 'totalAdditionalCosts');
      c.boolean('isOpening').notNull().defaultTo(false);
      c.string('project', { length: 64 }).nullable();
      c.text('remarks').nullable();
      c.decimal('perTransferred', { precision: 7, scale: 2 }).nullable();
      // `Đang đi đường`, `Nhận một phần`, `Đã nhận đủ` of a transfer through the transit warehouse; empty for the other entries.
      c.string('transitStatus', { length: 16 }).nullable();
      money(c, 'totalAmount');
      c.boolean('addToTransit').notNull().defaultTo(false);
      c.string('costCenter', { length: 64 }).nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.belongsTo('stockEntryTypeRecord', 'stockEntryTypes', {
        foreignKey: 'stockEntryType',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('fromWarehouseRecord', 'warehouses', {
        foreignKey: 'fromWarehouse',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('toWarehouseRecord', 'warehouses', {
        foreignKey: 'toWarehouse',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('projectRecord', 'projects', {
        foreignKey: 'project',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('costCenterRecord', 'costCenters', {
        foreignKey: 'costCenter',
        targetKey: 'id',
        constraints: false,
      });
      c.hasMany('items', 'stockEntryItems', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.hasMany('additionalCosts', 'stockEntryAdditionalCosts', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      commonIndexes(c, 'stock_entries');
      c.index(['purpose'], { name: 'ix_stock_entries_purpose' });
      c.index(['stockEntryType'], { name: 'ix_stock_entries_stock_entry_type' });
      c.index(['outgoingStockEntry'], { name: 'ix_stock_entries_outgoing' });
      c.index(['postingDate'], { name: 'ix_stock_entries_posting_date' });
      c.index(['fromWarehouse'], { name: 'ix_stock_entries_from_warehouse' });
      c.index(['toWarehouse'], { name: 'ix_stock_entries_to_warehouse' });
      c.index(['isOpening'], { name: 'ix_stock_entries_is_opening' });
      c.index(['project'], { name: 'ix_stock_entries_project' });
      c.index(['costCenter'], { name: 'ix_stock_entries_cost_center' });
      c.index(['transitStatus'], { name: 'ix_stock_entries_transit_status' });
    });

    // ------------------------------------------------------------------------------------------------- stockReconciliations
    await builder.createCollection('stockReconciliationItems', (c) => {
      lineBase(c, 'stock_reconciliation_items');
      c.string('itemCode', { length: 64 }).nullable();
      c.string('itemName', { length: 255 }).nullable();
      c.string('warehouse', { length: 64 }).nullable();
      // Empty means "keep the book figure" (stock_reconciliation.py 1052), never zero.
      money(c, 'qty');
      c.string('stockUom', { length: 64 }).nullable();
      money(c, 'valuationRate');
      money(c, 'amount');
      money(c, 'currentQty');
      money(c, 'currentValuationRate');
      money(c, 'currentAmount');
      money(c, 'amountDifference');
      c.boolean('allowZeroValuationRate').notNull().defaultTo(false);
      c.string('itemGroup', { length: 255 }).nullable();
      c.index(['itemCode', 'documentId'], { name: 'ix_stock_reconciliation_items_item' });
      c.index(['warehouse', 'documentId'], { name: 'ix_stock_reconciliation_items_warehouse' });
      c.index(['stockUom', 'documentId'], { name: 'ix_stock_reconciliation_items_stock_uom' });
    });
    await builder.createCollection('stockReconciliations', (c) => {
      commonColumns(c);
      c.string('purpose', { length: 32 }).notNull().defaultTo('stockReconciliation');
      c.date('postingDate').nullable();
      c.string('postingTime', { length: 8 }).nullable();
      c.boolean('setPostingTime').notNull().defaultTo(false);
      c.string('setWarehouse', { length: 64 }).nullable();
      c.string('expenseAccount', { length: 64 }).nullable();
      c.string('shortageAccount', { length: 64 }).nullable();
      c.string('surplusAccount', { length: 64 }).nullable();
      c.string('costCenter', { length: 64 }).nullable();
      money(c, 'differenceAmount');
      c.text('remarks').nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.belongsTo('setWarehouseRecord', 'warehouses', {
        foreignKey: 'setWarehouse',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('expenseAccountRecord', 'accounts', {
        foreignKey: 'expenseAccount',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('shortageAccountRecord', 'accounts', {
        foreignKey: 'shortageAccount',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('surplusAccountRecord', 'accounts', {
        foreignKey: 'surplusAccount',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('costCenterRecord', 'costCenters', {
        foreignKey: 'costCenter',
        targetKey: 'id',
        constraints: false,
      });
      c.hasMany('items', 'stockReconciliationItems', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      commonIndexes(c, 'stock_reconciliations');
      c.index(['purpose'], { name: 'ix_stock_reconciliations_purpose' });
      c.index(['postingDate'], { name: 'ix_stock_reconciliations_posting_date' });
      c.index(['setWarehouse'], { name: 'ix_stock_reconciliations_set_warehouse' });
      c.index(['expenseAccount'], { name: 'ix_stock_reconciliations_expense_account' });
      c.index(['shortageAccount'], { name: 'ix_stock_reconciliations_shortage_account' });
      c.index(['surplusAccount'], { name: 'ix_stock_reconciliations_surplus_account' });
      c.index(['costCenter'], { name: 'ix_stock_reconciliations_cost_center' });
    });

    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      const found = await knex.raw<{ rows: { schema: string }[] }>(
        "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
      );
      const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
      for (const table of ['stock_entries', 'stock_reconciliations'])
        for (const column of [
          'scope_users',
          'scope_units',
          'viewer_users',
          'approver_users',
          'work_units',
          'search_text',
        ])
          await knex.raw(
            `CREATE INDEX IF NOT EXISTS ix_${table}_${column} ON ?? USING gin (?? ${ops})`,
            [table, column],
          );
    }

    // ------------------------------------------------------------------------------------------------- settings
    await builder.alterCollection('stockSettings', (c) => {
      c.boolean('validateMaterialTransferWarehouses').notNull().defaultTo(true);
      c.string('stockCountShortageAccount', { length: 64 }).nullable();
      c.string('stockCountSurplusAccount', { length: 64 }).nullable();
    });

    // ------------------------------------------------------------------------------------------------- data
    const now = new Date();
    for (const [id, name, purpose, addToTransit] of STANDARD_TYPES)
      await query
        .insertInto('stockEntryTypes')
        .values({
          id,
          code: name,
          active: true,
          name,
          purpose,
          addToTransit,
          isStandard: true,
          searchText: `|${normal(name)}|${normal(name)}|`,
          createdAt: now,
          updatedAt: now,
        })
        .execute();
    for (const [purpose, pattern, sortOrder] of SERIES)
      await query
        .insertInto('numberingSeries')
        .values({
          id: `stock-entry-series-${purpose}`,
          type: 'stockEntry',
          pattern,
          conditions: JSON.stringify([{ field: 'purpose', op: 'eq', value: purpose }]),
          sortOrder,
          reset: 'year',
          active: true,
          isDefault: false,
          used: false,
          createdAt: now,
          updatedAt: now,
        })
        .execute();
  },
  async down({ builder, query }) {
    await query
      .deleteFrom('numberingSeries')
      .where('id', 'like', 'stock-entry-series-%')
      .execute();
    await builder.alterCollection('stockSettings', (c) => {
      c.dropFields(
        'validateMaterialTransferWarehouses',
        'stockCountShortageAccount',
        'stockCountSurplusAccount',
      );
    });
    // The indexes go with the tables.
    await builder.dropCollection('stockReconciliations');
    await builder.dropCollection('stockReconciliationItems');
    await builder.dropCollection('stockEntries');
    await builder.dropCollection('stockEntryAdditionalCosts');
    await builder.dropCollection('stockEntryItems');
    await builder.dropCollection('stockEntryTypes');
  },
});
export default migration;
