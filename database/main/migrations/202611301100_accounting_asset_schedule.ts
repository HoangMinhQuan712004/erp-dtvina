import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Step B20-2 of the accounting completion plan (docs/design/accounting-fields/gd3-tai-san.md, sections 3.2, 3.3, 4.3 and 12): the
 * depreciation schedule, the shift allocation and the job that books depreciation.
 *
 * - `assetDepreciationSchedules` (asset_depreciation_schedule.json) with `depreciationScheduleRows` (depreciation_schedule.json): one live
 *   schedule for each card and book, `draft` while the card is being made, `active` once it is approved, `cancelled` when it is replaced.
 *   Not a document (a person never makes one), so no number and no process; `naming_series` is `name` here and `amended_from` is not
 *   made (a schedule is replaced, not amended). `company` is not made (one company). The unique index on (asset, book) over the schedules
 *   that are not cancelled is `validate_another_asset_depr_schedule_does_not_exist`.
 * - `assetShiftAllocations` (asset_shift_allocation.json), a document, with `assetShiftAllocationRows`, the same eight columns as a row of
 *   a schedule (ERPNext uses the one child doctype for both).
 * - `depreciationRuns` (the job of 4.3): one row for each schedule row the job has to book, unique on `lockKey` (`<row id>`), claimed by an
 *   atomic update with a time limit; `journalEntry` is the entry it made.
 * - The dimension columns of `assets` are made by `202611301110_accounting_asset_schedule_indexes` (they were added after this one ran
 *   on the development database).
 * - Indexes: the rows still to book by date (the filter of `get_depreciable_assets_data`), the entry of a row.
 *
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
};

const documentIndexes = (c: CollectionDefinitionBuilder, base: string): void => {
  c.index(['createdAt', 'id'], { name: `ix_${base}_created` });
  c.index(['status'], { name: `ix_${base}_status` });
  c.index(['number'], { name: `ix_${base}_number` });
  c.index(['ownerId'], { name: `ix_${base}_owner` });
  c.index(['unitId'], { name: `ix_${base}_unit` });
};

/** The five columns of depreciation_schedule.json, under the keys every line table of the framework has. */
function scheduleRowColumns(c: CollectionDefinitionBuilder, table: string): void {
  c.string('id', { length: 64 }).notNull();
  c.string('documentId', { length: 64 }).notNull();
  c.integer('sort').nullable();
  c.date('scheduleDate').notNull();
  money(c, 'depreciationAmount');
  money(c, 'accumulatedDepreciationAmount');
  c.string('journalEntry', { length: 64 }).nullable();
  c.string('shift', { length: 64 }).nullable();
  c.primary('id', { name: `pk_${table}` });
  c.index(['documentId'], { name: `ix_${table}_document` });
  c.index(['journalEntry'], { name: `ix_${table}_journal_entry` });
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

const TRIGRAM: readonly (readonly [table: string, column: string])[] = [
  ['asset_shift_allocations', 'search_text'],
  ['asset_shift_allocations', 'asset'],
];
const trigramName = (table: string, column: string): string =>
  `ix_${table}_${column}_trgm`;

const migration: MigrationDefinition = defineMigration({
  name: '202611301100_accounting_asset_schedule',
  async up({ builder, connection }) {
    await builder.createCollection('depreciationScheduleRows', (c) => {
      scheduleRowColumns(c, 'depreciation_schedule_rows');
      // The rows still to book (`ds.journal_entry IS NULL AND ds.schedule_date <= date`), found by date.
      c.index(['journalEntry', 'scheduleDate'], {
        name: 'ix_depreciation_schedule_rows_due',
      });
    });
    await builder.createCollection('assetDepreciationSchedules', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('asset', { length: 64 }).notNull();
      c.string('name', { length: 255 }).nullable();
      c.string('financeBook', { length: 64 }).nullable();
      c.integer('financeBookId').notNull().defaultTo(1);
      c.string('depreciationMethod', { length: 32 }).nullable();
      c.decimal('rateOfDepreciation', { precision: 21, scale: 9 }).nullable();
      c.integer('totalNumberOfDepreciations').nullable();
      c.integer('frequencyOfDepreciation').nullable();
      money(c, 'expectedValueAfterUsefulLife');
      money(c, 'openingAccumulatedDepreciation');
      c.integer('openingNumberOfBookedDepreciations').nullable();
      c.boolean('dailyProrataBased').notNull().defaultTo(false);
      c.boolean('shiftBased').notNull().defaultTo(false);
      money(c, 'valueAfterDepreciation');
      money(c, 'netPurchaseAmount');
      c.text('notes').nullable();
      c.string('status', { length: 16 }).notNull().defaultTo('draft');
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.hasMany('depreciationSchedule', 'depreciationScheduleRows', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      belongs(c, 'financeBook', 'financeBooks');
      c.primary('id', { name: 'pk_asset_depreciation_schedules' });
      c.index(['asset', 'financeBookId', 'status'], {
        name: 'ix_asset_depreciation_schedules_asset',
      });
      c.index(['status'], { name: 'ix_asset_depreciation_schedules_status' });
      c.index(['financeBook'], {
        name: 'ix_asset_depreciation_schedules_finance_book',
      });
    });

    await builder.createCollection('assetShiftAllocationRows', (c) => {
      scheduleRowColumns(c, 'asset_shift_allocation_rows');
    });
    await builder.createCollection('assetShiftAllocations', (c) => {
      documentColumns(c);
      c.string('asset', { length: 64 }).notNull();
      c.string('financeBook', { length: 64 }).nullable();
      c.string('previousDepreciationSchedule', { length: 64 }).nullable();
      c.hasMany('depreciationSchedule', 'assetShiftAllocationRows', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      belongs(c, 'financeBook', 'financeBooks');
      c.primary('id', { name: 'pk_asset_shift_allocations' });
      documentIndexes(c, 'asset_shift_allocations');
      c.index(['asset'], { name: 'ix_asset_shift_allocations_asset' });
      c.index(['financeBook'], { name: 'ix_asset_shift_allocations_finance_book' });
    });

    await builder.createCollection('depreciationRuns', (c) => {
      c.string('id', { length: 64 }).notNull();
      // `<schedule row id>`: one run for each row of each schedule; the row of a schedule that was replaced is another row.
      c.string('lockKey', { length: 100 }).notNull();
      c.string('asset', { length: 64 }).notNull();
      c.string('scheduleId', { length: 64 }).notNull();
      c.string('rowId', { length: 64 }).notNull();
      c.date('scheduleDate').notNull();
      c.string('source', { length: 8 }).notNull();
      c.string('status', { length: 16 }).notNull().defaultTo('pending');
      c.datetimeTz('claimedUntil').nullable();
      c.integer('attempts').notNull().defaultTo(0);
      c.string('journalEntry', { length: 64 }).nullable();
      c.text('error').nullable();
      c.datetime('createdAt').notNull();
      c.datetime('finishedAt').nullable();
      c.primary('id', { name: 'pk_depreciation_runs' });
      c.unique(['lockKey'], { name: 'uq_depreciation_runs_lock' });
      c.index(['asset'], { name: 'ix_depreciation_runs_asset' });
      c.index(['status', 'claimedUntil'], { name: 'ix_depreciation_runs_status' });
      c.index(['scheduleDate'], { name: 'ix_depreciation_runs_date' });
    });

    const knex = await connection.client<Knex>();
    // One live schedule for each card and book (asset_depreciation_schedule.py `validate_another_asset_depr_schedule_does_not_exist`).
    await knex.raw(
      "CREATE UNIQUE INDEX uq_asset_depreciation_schedules_live ON asset_depreciation_schedules (asset, finance_book_id) WHERE status <> 'cancelled'",
    );
    // The lines of a journal entry that name a card (`reference_type = asset`): the entries of a card are found by it.
    await knex.raw(
      'CREATE INDEX IF NOT EXISTS ix_journal_entry_accounts_reference_name ON journal_entry_accounts (reference_name)',
    );
    if (connection.dialect !== 'postgres') return;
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
    await knex.raw('DROP INDEX IF EXISTS ix_journal_entry_accounts_reference_name');
    await knex.raw('DROP INDEX IF EXISTS uq_asset_depreciation_schedules_live');
    for (const table of [
      'depreciationRuns',
      'assetShiftAllocations',
      'assetShiftAllocationRows',
      'assetDepreciationSchedules',
      'depreciationScheduleRows',
    ])
      await builder.dropCollection(table);
  },
});

export default migration;
