import { randomUUID } from 'node:crypto';

import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Step B20-1 of the accounting completion plan (docs/design/accounting-fields/gd3-tai-san.md, sections 1, 2, 3.1, 5 and 12): the fixed
 * assets, without the schedule.
 *
 * - Catalogs: `locations` (location.json, a tree with one root "Tất cả vị trí"), `assetShiftFactors` (asset_shift_factor.json; ERPNext's
 *   `default` is `isDefault` here, `default` being a word of SQL), `assetCategories` (asset_category.json) with `assetCategoryFinanceBooks`
 *   and `assetCategoryAccounts`, its two tables.
 * - Documents: `assets` (asset.json, the card) with `assetFinanceBooks` (asset_finance_book.json, the books of depreciation), and
 *   `assetMovements` (asset_movement.json) with `assetMovementItems`. `company`, `amended_from` and `naming_series` are not made (one
 *   company, a wrong document is cancelled and made again, the numbering patterns); ERPNext's `status` is `assetStatus` (a document's
 *   own `status` is its lifecycle). The people are users of the application (decision 9).
 * - Columns of other tables (section 12): the item (`isFixedAsset`, `assetCategory`, `assetNamingSeries`, `autoCreateAssets`,
 *   `isGroupedAsset`), the company (the accounts of the fixed assets, the two disposal accounts of TT99, the depreciation cost centre,
 *   the series) and the accounts settings (the three of depreciation).
 * - Indexes: every filterable and every catalog column of the tables above, and on PostgreSQL a trigram index for the columns a list
 *   searches "contains" (`tests/server/documents-indexes.test.ts`).
 *
 * Nothing has a foreign key (the framework's convention). Self-contained: every column is written out, never imported from the
 * declarations. `down` drops what `up` made and nothing else (the root location and the rows go with their tables).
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
};

const documentIndexes = (c: CollectionDefinitionBuilder, base: string): void => {
  c.index(['createdAt', 'id'], { name: `ix_${base}_created` });
  c.index(['status'], { name: `ix_${base}_status` });
  c.index(['number'], { name: `ix_${base}_number` });
  c.index(['ownerId'], { name: `ix_${base}_owner` });
  c.index(['unitId'], { name: `ix_${base}_unit` });
};

function catalogColumns(c: CollectionDefinitionBuilder): void {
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
}

function catalogIndexes(c: CollectionDefinitionBuilder, table: string): void {
  c.primary('id', { name: `pk_${table}` });
  c.index(['createdAt', 'id'], { name: `ix_${table}_created` });
  c.unique(['code'], { name: `uq_${table}_code` });
  c.index(['active'], { name: `ix_${table}_active` });
  c.index(['ownerId'], { name: `ix_${table}_owner` });
  c.index(['name'], { name: `ix_${table}_name` });
  c.unique(['name'], { name: `uq_${table}_name` });
}

function lineBase(c: CollectionDefinitionBuilder, table: string): void {
  c.string('id', { length: 64 }).notNull();
  c.string('documentId', { length: 64 }).notNull();
  c.integer('sort').nullable();
  c.primary('id', { name: `pk_${table}` });
  c.index(['documentId'], { name: `ix_${table}_document` });
}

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

/** The fifteen columns of asset_finance_book.json: the rows of a card and the rows of a category are the same table shape. */
function financeBookColumns(c: CollectionDefinitionBuilder, table: string): void {
  lineBase(c, table);
  c.string('financeBook', { length: 64 }).nullable();
  c.string('depreciationMethod', { length: 32 }).notNull().defaultTo('straightLine');
  c.integer('totalNumberOfDepreciations').nullable();
  c.integer('frequencyOfDepreciation').nullable();
  c.date('depreciationStartDate').nullable();
  money(c, 'expectedValueAfterUsefulLife');
  money(c, 'valueAfterDepreciation');
  money(c, 'valueAdjustmentAmount');
  c.decimal('rateOfDepreciation', { precision: 21, scale: 9 }).nullable();
  c.boolean('isRateOfDepreciationEntered').notNull().defaultTo(false);
  c.decimal('salvageValuePercentage', { precision: 21, scale: 9 }).nullable();
  c.boolean('dailyProrataBased').notNull().defaultTo(false);
  c.boolean('shiftBased').notNull().defaultTo(false);
  c.integer('totalNumberOfBookedDepreciations').nullable();
  c.integer('increaseInAssetLife').nullable();
  belongs(c, 'financeBook', 'financeBooks');
  c.index(['financeBook'], { name: `ix_${table}_finance_book` });
}

const COMPANY_COLUMNS = [
  'accumulatedDepreciationAccount',
  'depreciationExpenseAccount',
  'capitalWorkInProgressAccount',
  'assetReceivedButNotBilled',
  'disposalGainAccount',
  'disposalLossAccount',
  'depreciationCostCenter',
  'seriesForDepreciationEntry',
] as const;

const ITEM_COLUMNS = [
  'assetCategoryRecord',
  'isFixedAsset',
  'assetCategory',
  'assetNamingSeries',
  'autoCreateAssets',
  'isGroupedAsset',
] as const;

/** `[table, column]` of the text columns a list searches "contains" (PostgreSQL), and `search_text` of each document and catalog. */
const TRIGRAM: readonly (readonly [table: string, column: string])[] = [
  ['locations', 'name'],
  ['locations', 'search_text'],
  ['asset_shift_factors', 'name'],
  ['asset_shift_factors', 'search_text'],
  ['asset_categories', 'name'],
  ['asset_categories', 'search_text'],
  ['assets', 'asset_name'],
  ['assets', 'search_text'],
  ['asset_movements', 'search_text'],
  ['asset_movement_items', 'asset'],
];
const trigramName = (table: string, column: string): string =>
  `ix_${table}_${column}_trgm`;

const migration: MigrationDefinition = defineMigration({
  name: '202611301000_accounting_assets',
  async up({ builder, connection, query }) {
    // ------------------------------------------------------------------------------------------------ catalogs
    await builder.createCollection('locations', (c) => {
      catalogColumns(c);
      c.boolean('isGroup').notNull().defaultTo(false);
      c.string('parentLocation', { length: 64 }).nullable();
      c.integer('lft').notNull().defaultTo(0);
      c.integer('rgt').notNull().defaultTo(0);
      c.string('oldParent', { length: 64 }).nullable();
      belongs(c, 'parentLocation', 'locations');
      catalogIndexes(c, 'locations');
      c.index(['parentLocation'], { name: 'ix_locations_parent' });
      c.index(['isGroup'], { name: 'ix_locations_is_group' });
      c.index(['lft', 'rgt'], { name: 'ix_locations_lft_rgt' });
    });
    await builder.createCollection('assetShiftFactors', (c) => {
      catalogColumns(c);
      c.decimal('shiftFactor', { precision: 21, scale: 9 }).notNull().defaultTo(0);
      c.boolean('isDefault').notNull().defaultTo(false);
      catalogIndexes(c, 'asset_shift_factors');
      c.index(['isDefault'], { name: 'ix_asset_shift_factors_is_default' });
    });
    await builder.createCollection('assetCategoryFinanceBooks', (c) => {
      financeBookColumns(c, 'asset_category_finance_books');
    });
    await builder.createCollection('assetCategoryAccounts', (c) => {
      lineBase(c, 'asset_category_accounts');
      for (const name of [
        'fixedAssetAccount',
        'accumulatedDepreciationAccount',
        'depreciationExpenseAccount',
        'capitalWorkInProgressAccount',
      ]) {
        c.string(name, { length: 64 }).nullable();
        belongs(c, name, 'accounts');
        c.index([name], {
          name: `ix_asset_category_accounts_${name.replace(/[A-Z]/gu, (l) => `_${l.toLowerCase()}`)}`,
        });
      }
    });
    await builder.createCollection('assetCategories', (c) => {
      catalogColumns(c);
      c.boolean('enableCwipAccounting').notNull().defaultTo(false);
      c.boolean('nonDepreciableCategory').notNull().defaultTo(false);
      c.hasMany('financeBooks', 'assetCategoryFinanceBooks', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.hasMany('accounts', 'assetCategoryAccounts', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      catalogIndexes(c, 'asset_categories');
      c.index(['enableCwipAccounting'], { name: 'ix_asset_categories_enable_cwip' });
      c.index(['nonDepreciableCategory'], {
        name: 'ix_asset_categories_non_depreciable',
      });
    });

    // ------------------------------------------------------------------------------------------------ the card
    await builder.createCollection('assetFinanceBooks', (c) => {
      financeBookColumns(c, 'asset_finance_books');
    });
    await builder.createCollection('assets', (c) => {
      documentColumns(c);
      c.string('assetName', { length: 255 }).notNull();
      c.string('itemCode', { length: 64 }).notNull();
      c.string('itemName', { length: 255 }).nullable();
      c.string('assetCategory', { length: 64 }).nullable();
      c.string('assetType', { length: 32 }).nullable();
      c.string('location', { length: 64 }).notNull();
      c.string('custodian', { length: 64 }).nullable();
      c.string('costCenter', { length: 64 }).nullable();
      c.string('department', { length: 64 }).nullable();
      c.date('purchaseDate').notNull();
      c.date('availableForUseDate').nullable();
      c.date('disposalDate').nullable();
      c.string('journalEntryForScrap', { length: 64 }).nullable();
      c.boolean('calculateDepreciation').notNull().defaultTo(false);
      c.boolean('isFullyDepreciated').notNull().defaultTo(false);
      for (const name of [
        'netPurchaseAmount',
        'purchaseAmount',
        'additionalAssetCost',
        'totalAssetCost',
        'valueAdjustmentAmount',
        'valueAfterDepreciation',
        'openingAccumulatedDepreciation',
      ])
        money(c, name);
      c.integer('openingNumberOfBookedDepreciations').nullable();
      c.string('depreciationMethod', { length: 32 }).nullable();
      c.integer('totalNumberOfDepreciations').nullable();
      c.integer('frequencyOfDepreciation').nullable();
      c.date('nextDepreciationDate').nullable();
      c.string('defaultFinanceBook', { length: 64 }).nullable();
      c.string('deprEntryPostingStatus', { length: 32 }).nullable();
      c.string('assetStatus', { length: 32 }).notNull().defaultTo('draft');
      c.boolean('bookedFixedAsset').notNull().defaultTo(false);
      c.string('splitFrom', { length: 64 }).nullable();
      c.integer('assetQuantity').nullable();
      c.string('policyNumber', { length: 140 }).nullable();
      c.string('insurer', { length: 140 }).nullable();
      c.string('insuredValue', { length: 140 }).nullable();
      c.date('insuranceStartDate').nullable();
      c.date('insuranceEndDate').nullable();
      c.string('comprehensiveInsurance', { length: 140 }).nullable();
      c.hasMany('financeBooks', 'assetFinanceBooks', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      for (const [field, target] of [
        ['itemCode', 'items'],
        ['assetCategory', 'assetCategories'],
        ['location', 'locations'],
        ['costCenter', 'costCenters'],
        ['defaultFinanceBook', 'financeBooks'],
      ] as const)
        belongs(c, field, target);
      c.primary('id', { name: 'pk_assets' });
      documentIndexes(c, 'assets');
      for (const [name, column] of [
        ['assetName', 'asset_name'],
        ['itemCode', 'item_code'],
        ['assetCategory', 'asset_category'],
        ['assetType', 'asset_type'],
        ['location', 'location'],
        ['custodian', 'custodian'],
        ['costCenter', 'cost_center'],
        ['department', 'department'],
        ['purchaseDate', 'purchase_date'],
        ['availableForUseDate', 'available_for_use_date'],
        ['disposalDate', 'disposal_date'],
        ['calculateDepreciation', 'calculate_depreciation'],
        ['netPurchaseAmount', 'net_purchase_amount'],
        ['totalAssetCost', 'total_asset_cost'],
        ['valueAfterDepreciation', 'value_after_depreciation'],
        ['defaultFinanceBook', 'default_finance_book'],
        ['assetStatus', 'asset_status'],
      ] as const)
        c.index([name], { name: `ix_assets_${column}` });
      // The rules of a category: the approved cards of it that are being depreciated, or still active.
      c.index(['assetCategory', 'status', 'assetStatus'], { name: 'ix_assets_category_status' });
    });

    // ------------------------------------------------------------------------------------------------ the movement
    await builder.createCollection('assetMovementItems', (c) => {
      lineBase(c, 'asset_movement_items');
      c.string('asset', { length: 64 }).notNull();
      c.string('assetName', { length: 255 }).nullable();
      c.string('sourceLocation', { length: 64 }).nullable();
      c.string('targetLocation', { length: 64 }).nullable();
      c.string('fromEmployee', { length: 64 }).nullable();
      c.string('toEmployee', { length: 64 }).nullable();
      belongs(c, 'sourceLocation', 'locations');
      belongs(c, 'targetLocation', 'locations');
      c.index(['asset'], { name: 'ix_asset_movement_items_asset' });
      c.index(['sourceLocation'], { name: 'ix_asset_movement_items_source_location' });
      c.index(['targetLocation'], { name: 'ix_asset_movement_items_target_location' });
      c.index(['fromEmployee'], { name: 'ix_asset_movement_items_from_employee' });
      c.index(['toEmployee'], { name: 'ix_asset_movement_items_to_employee' });
    });
    await builder.createCollection('assetMovements', (c) => {
      documentColumns(c);
      c.string('purpose', { length: 32 }).notNull();
      c.datetime('transactionDate').notNull();
      c.string('referenceDoctype', { length: 64 }).nullable();
      c.string('referenceName', { length: 140 }).nullable();
      c.hasMany('assets', 'assetMovementItems', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_asset_movements' });
      documentIndexes(c, 'asset_movements');
      c.index(['purpose'], { name: 'ix_asset_movements_purpose' });
      c.index(['transactionDate'], { name: 'ix_asset_movements_transaction_date' });
      // The latest approved movement of a card is found by the date.
      c.index(['status', 'transactionDate'], { name: 'ix_asset_movements_latest' });
    });

    // ------------------------------------------------------------------------------------------------ other tables
    await builder.alterCollection('items', (c) => {
      c.boolean('isFixedAsset').notNull().defaultTo(false);
      c.string('assetCategory', { length: 64 }).nullable();
      c.string('assetNamingSeries', { length: 64 }).nullable();
      c.boolean('autoCreateAssets').notNull().defaultTo(false);
      c.boolean('isGroupedAsset').notNull().defaultTo(false);
      belongs(c, 'assetCategory', 'assetCategories');
      c.index(['isFixedAsset'], { name: 'ix_items_is_fixed_asset' });
      c.index(['assetCategory'], { name: 'ix_items_asset_category' });
    });
    await builder.alterCollection('companies', (c) => {
      for (const name of COMPANY_COLUMNS) c.string(name, { length: 64 }).nullable();
    });
    await builder.alterCollection('accountSettings', (c) => {
      c.boolean('bookAssetDepreciationEntryAutomatically').notNull().defaultTo(true);
      c.boolean('calculateDeprUsingTotalDays').notNull().defaultTo(false);
      c.string('roleToNotifyOnDepreciationFailure', { length: 64 }).nullable();
    });

    // The one root of the tree of locations (`validate_one_root`): a group; the cards name its leaves.
    const now = new Date();
    await query
      .insertInto('locations')
      .values({
        id: randomUUID(),
        code: null,
        active: true,
        ownerId: null,
        createdById: null,
        updatedById: null,
        searchText: '||tat ca vi tri|',
        createdAt: now,
        updatedAt: now,
        name: 'Tất cả vị trí',
        isGroup: true,
        parentLocation: null,
        lft: 1,
        rgt: 2,
        oldParent: null,
      })
      .execute();

    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const [table, column] of TRIGRAM) {
      // `search_text` is searched as it is; every other text column is compared as `lower(column)`.
      const expression = column === 'search_text' ? '??' : 'lower(??)';
      await knex.raw(`CREATE INDEX ?? ON ?? USING gin (${expression} ${ops})`, [
        trigramName(table, column),
        table,
        column,
      ]);
    }
  },
  async down({ builder, connection }) {
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      for (const [table, column] of [...TRIGRAM].reverse())
        await knex.raw('DROP INDEX IF EXISTS ??', [trigramName(table, column)]);
    }
    await builder.alterCollection('accountSettings', (c) => {
      c.dropFields(
        'bookAssetDepreciationEntryAutomatically',
        'calculateDeprUsingTotalDays',
        'roleToNotifyOnDepreciationFailure',
      );
    });
    await builder.alterCollection('companies', (c) => {
      c.dropFields(...COMPANY_COLUMNS);
    });
    await builder.alterCollection('items', (c) => {
      c.dropFields(...ITEM_COLUMNS);
    });
    for (const table of [
      'assetMovements',
      'assetMovementItems',
      'assets',
      'assetFinanceBooks',
      'assetCategories',
      'assetCategoryAccounts',
      'assetCategoryFinanceBooks',
      'assetShiftFactors',
      'locations',
    ])
      await builder.dropCollection(table);
  },
});

export default migration;
