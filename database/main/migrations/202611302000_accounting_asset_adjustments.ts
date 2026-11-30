import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * B20-4 (docs/design/accounting-fields/gd3-tai-san.md 6, 7, 8): the value adjustment of a card, the repair of a card with its purchase
 * invoices, and the capitalisation of services and cards into a composite card, each a document with its own ledger voucher.
 *
 * - `assetValueAdjustments` (asset_value_adjustment.json): `journal_entry` is not made (the entry is the voucher of the adjustment itself,
 *   accounting.md B20-4); `amended_from` is not made (a wrong document is cancelled and made again); `company` is not made (one company).
 * - `assetRepairs` (asset_repair.json) with `assetRepairInvoices` (asset_repair_purchase_invoice.json). The stock items and
 *   `consumed_items_cost` are the Kho phase's. `downtime` is a number of hours (spec 15, item 8).
 * - `assetCapitalizations` (asset_capitalization.json) with `assetCapitalizationAssetItems` and `assetCapitalizationServiceItems`. The
 *   stock items, `stock_items_total` and the serial and batch columns are the Kho phase's. `assetGrossValue` of a consumed card is not an
 *   ERPNext column: it keeps the cost the entry credited, so reposting the voucher never reads the card again (spec 14.2).
 * - The columns of `assets` for composite assets: none; `asset_type`, `total_asset_cost` and the purchase amounts are already there.
 *
 * Indexes on every column a list filters by (`tests/server/documents-indexes.test.ts`), trigram on PostgreSQL for the text ones.
 * Nothing has a foreign key (the framework's convention). Self-contained: every column is written out, never imported from the
 * declarations. `down` drops what `up` made and nothing else.
 */

const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, { precision: 21, scale: 9 }).nullable();
};

const documentColumns = (c: CollectionDefinitionBuilder): void => {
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
  // The column every posting document keeps.
  c.string('postingStatus', { length: 16 }).nullable();
};

const documentIndexes = (c: CollectionDefinitionBuilder, base: string): void => {
  c.index(['createdAt', 'id'], { name: `ix_${base}_created` });
  c.index(['status'], { name: `ix_${base}_status` });
  c.index(['number'], { name: `ix_${base}_number` });
  c.index(['ownerId'], { name: `ix_${base}_owner` });
  c.index(['unitId'], { name: `ix_${base}_unit` });
  c.index(['postingStatus'], { name: `ix_${base}_posting_status` });
};

const belongs = (
  c: CollectionDefinitionBuilder,
  field: string,
  target: string,
): void => {
  c.belongsTo(`${field}Record`, target, {
    foreignKey: field,
    targetKey: 'id',
    constraints: false,
  });
};

/** A child table's own columns: its key, its document, its order. */
const lineColumns = (c: CollectionDefinitionBuilder, table: string): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('documentId', { length: 64 }).notNull();
  c.integer('sort').nullable();
  c.primary('id', { name: `pk_${table}` });
  c.index(['documentId'], { name: `ix_${table}_document` });
};

const index = (
  c: CollectionDefinitionBuilder,
  table: string,
  field: string,
  column: string,
): void => {
  c.index([field], { name: `ix_${table}_${column}` });
};

/** The text columns a list searches by on PostgreSQL (`tests/server/documents-indexes.test.ts`). */
const TRIGRAM: readonly (readonly [table: string, column: string])[] = [
  ['asset_value_adjustments', 'search_text'],
  ['asset_value_adjustments', 'asset'],
  ['asset_repairs', 'search_text'],
  ['asset_repairs', 'asset'],
  ['asset_capitalizations', 'search_text'],
  ['asset_capitalizations', 'target_asset'],
  ['asset_repair_invoices', 'purchase_invoice'],
  ['asset_capitalization_asset_items', 'asset'],
];
const trigramName = (table: string, column: string): string =>
  `ix_${table}_${column}_trgm`;

const COLLECTIONS = [
  'assetCapitalizationServiceItems',
  'assetCapitalizationAssetItems',
  'assetCapitalizations',
  'assetRepairInvoices',
  'assetRepairs',
  'assetValueAdjustments',
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202611302000_accounting_asset_adjustments',
  async up({ builder, connection }) {
    await builder.createCollection('assetValueAdjustments', (c) => {
      const t = 'asset_value_adjustments';
      documentColumns(c);
      c.string('asset', { length: 64 }).notNull();
      c.string('assetCategory', { length: 64 }).nullable();
      c.string('financeBook', { length: 64 }).nullable();
      c.date('date').notNull();
      money(c, 'currentAssetValue');
      money(c, 'newAssetValue');
      money(c, 'differenceAmount');
      c.string('costCenter', { length: 64 }).nullable();
      c.string('differenceAccount', { length: 64 }).notNull();
      belongs(c, 'assetCategory', 'assetCategories');
      belongs(c, 'financeBook', 'financeBooks');
      belongs(c, 'costCenter', 'costCenters');
      belongs(c, 'differenceAccount', 'accounts');
      c.primary('id', { name: `pk_${t}` });
      documentIndexes(c, t);
      index(c, t, 'asset', 'asset');
      index(c, t, 'assetCategory', 'asset_category');
      index(c, t, 'financeBook', 'finance_book');
      index(c, t, 'date', 'date');
      index(c, t, 'costCenter', 'cost_center');
      index(c, t, 'differenceAccount', 'difference_account');
    });

    await builder.createCollection('assetRepairInvoices', (c) => {
      const t = 'asset_repair_invoices';
      lineColumns(c, t);
      c.string('purchaseInvoice', { length: 64 }).notNull();
      c.string('expenseAccount', { length: 64 }).notNull();
      money(c, 'repairCost');
      belongs(c, 'expenseAccount', 'accounts');
      index(c, t, 'purchaseInvoice', 'purchase_invoice');
      index(c, t, 'expenseAccount', 'expense_account');
    });
    await builder.createCollection('assetRepairs', (c) => {
      const t = 'asset_repairs';
      documentColumns(c);
      c.datetimeTz('failureDate').notNull();
      c.datetimeTz('completionDate').nullable();
      c.date('postingDate').nullable();
      c.string('repairStatus', { length: 16 }).notNull().defaultTo('pending');
      c.text('description').nullable();
      c.text('actionsPerformed').nullable();
      c.decimal('downtime', { precision: 21, scale: 9 }).nullable();
      money(c, 'repairCost');
      c.string('asset', { length: 64 }).notNull();
      c.string('assetName', { length: 255 }).nullable();
      c.boolean('capitalizeRepairCost').notNull().defaultTo(false);
      c.string('costCenter', { length: 64 }).nullable();
      c.string('project', { length: 64 }).nullable();
      money(c, 'totalRepairCost');
      c.integer('increaseInAssetLife').nullable();
      c.boolean('assetValueUpdated').notNull().defaultTo(false);
      c.hasMany('invoices', 'assetRepairInvoices', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      belongs(c, 'costCenter', 'costCenters');
      belongs(c, 'project', 'projects');
      c.primary('id', { name: `pk_${t}` });
      documentIndexes(c, t);
      index(c, t, 'asset', 'asset');
      index(c, t, 'repairStatus', 'repair_status');
      index(c, t, 'failureDate', 'failure_date');
      index(c, t, 'completionDate', 'completion_date');
      index(c, t, 'postingDate', 'posting_date');
      index(c, t, 'costCenter', 'cost_center');
      index(c, t, 'project', 'project');
    });

    await builder.createCollection('assetCapitalizationServiceItems', (c) => {
      const t = 'asset_capitalization_service_items';
      lineColumns(c, t);
      c.string('itemCode', { length: 64 }).notNull();
      c.string('itemName', { length: 255 }).nullable();
      c.string('expenseAccount', { length: 64 }).notNull();
      c.decimal('qty', { precision: 21, scale: 9 }).nullable();
      c.string('uom', { length: 64 }).nullable();
      money(c, 'rate');
      money(c, 'amount');
      c.string('costCenter', { length: 64 }).nullable();
      belongs(c, 'itemCode', 'items');
      belongs(c, 'expenseAccount', 'accounts');
      belongs(c, 'uom', 'uoms');
      belongs(c, 'costCenter', 'costCenters');
      index(c, t, 'itemCode', 'item_code');
      index(c, t, 'expenseAccount', 'expense_account');
      index(c, t, 'uom', 'uom');
      index(c, t, 'costCenter', 'cost_center');
    });
    await builder.createCollection('assetCapitalizationAssetItems', (c) => {
      const t = 'asset_capitalization_asset_items';
      lineColumns(c, t);
      c.string('asset', { length: 64 }).notNull();
      c.string('assetName', { length: 255 }).nullable();
      c.string('itemCode', { length: 64 }).nullable();
      c.string('itemName', { length: 255 }).nullable();
      money(c, 'assetValue');
      money(c, 'assetGrossValue');
      c.string('fixedAssetAccount', { length: 64 }).nullable();
      c.string('costCenter', { length: 64 }).nullable();
      c.string('project', { length: 64 }).nullable();
      c.string('financeBook', { length: 64 }).nullable();
      money(c, 'currentAssetValue');
      belongs(c, 'itemCode', 'items');
      belongs(c, 'fixedAssetAccount', 'accounts');
      belongs(c, 'costCenter', 'costCenters');
      belongs(c, 'project', 'projects');
      belongs(c, 'financeBook', 'financeBooks');
      index(c, t, 'asset', 'asset');
      index(c, t, 'itemCode', 'item_code');
      index(c, t, 'fixedAssetAccount', 'fixed_asset_account');
      index(c, t, 'costCenter', 'cost_center');
      index(c, t, 'project', 'project');
      index(c, t, 'financeBook', 'finance_book');
    });
    await builder.createCollection('assetCapitalizations', (c) => {
      const t = 'asset_capitalizations';
      documentColumns(c);
      c.string('title', { length: 255 }).nullable();
      c.string('targetItemCode', { length: 64 }).nullable();
      c.string('targetAsset', { length: 64 }).notNull();
      c.string('targetAssetName', { length: 255 }).nullable();
      c.date('postingDate').notNull();
      c.string('postingTime', { length: 16 }).nullable();
      c.boolean('setPostingTime').notNull().defaultTo(false);
      money(c, 'assetItemsTotal');
      c.string('financeBook', { length: 64 }).nullable();
      money(c, 'serviceItemsTotal');
      money(c, 'totalValue');
      money(c, 'targetIncomingRate');
      c.string('costCenter', { length: 64 }).nullable();
      c.string('project', { length: 64 }).nullable();
      c.string('targetFixedAssetAccount', { length: 64 }).nullable();
      c.hasMany('assetItems', 'assetCapitalizationAssetItems', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.hasMany('serviceItems', 'assetCapitalizationServiceItems', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      belongs(c, 'targetItemCode', 'items');
      belongs(c, 'financeBook', 'financeBooks');
      belongs(c, 'costCenter', 'costCenters');
      belongs(c, 'project', 'projects');
      belongs(c, 'targetFixedAssetAccount', 'accounts');
      c.primary('id', { name: `pk_${t}` });
      documentIndexes(c, t);
      index(c, t, 'targetAsset', 'target_asset');
      index(c, t, 'targetItemCode', 'target_item_code');
      index(c, t, 'postingDate', 'posting_date');
      index(c, t, 'financeBook', 'finance_book');
      index(c, t, 'costCenter', 'cost_center');
      index(c, t, 'project', 'project');
      index(c, t, 'targetFixedAssetAccount', 'target_fixed_asset_account');
    });

    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const [table, column] of TRIGRAM) {
      const expression = column === 'search_text' ? '??' : 'lower(??)';
      await knex.raw(`CREATE INDEX ?? ON ?? USING gin (${expression} ${ops})`, [
        trigramName(table, column),
        table,
        column,
      ]);
    }
  },
  async down({ builder, connection }) {
    const knex = await connection.client<Knex>();
    if (connection.dialect === 'postgres')
      for (const [table, column] of [...TRIGRAM].reverse())
        await knex.raw('DROP INDEX IF EXISTS ??', [trigramName(table, column)]);
    for (const name of COLLECTIONS) await builder.dropCollection(name);
  },
});

export default migration;
