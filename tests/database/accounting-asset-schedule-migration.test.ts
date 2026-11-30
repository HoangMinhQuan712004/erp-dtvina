import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-asset-schedule-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const TABLES = [
  'depreciationScheduleRows',
  'assetDepreciationSchedules',
  'assetShiftAllocationRows',
  'assetShiftAllocations',
  'depreciationRuns',
];

// B20-2: the schedule, its rows, the shift allocation and the run table of the job are made and dropped as one, with the five dimension
// columns of the card; the card and its books stay.
describeMigration('202611301100_accounting_asset_schedule', {
  sources,
  up: async ({ expectCollection }) => {
    for (const name of TABLES) await expectCollection(name).toExist();
    await expectCollection('depreciationRuns').toHaveIndex(['lockKey']);
    await expectCollection('depreciationScheduleRows').toHaveIndex([
      'journalEntry',
      'scheduleDate',
    ]);
    await expectCollection('assetDepreciationSchedules').toHaveIndex([
      'asset',
      'financeBookId',
      'status',
    ]);
    await expectCollection('assetShiftAllocations').toHaveIndex(['asset']);
  },
  down: async ({ expectCollection }) => {
    for (const name of TABLES) await expectCollection(name).not.toExist();
    await expectCollection('assets').toExist();
    await expectCollection('assetFinanceBooks').toExist();
  },
});

// B20-2: the index of the shift of an allocation row, made after the first migration was applied on the development database.
describeMigration('202611301110_accounting_asset_schedule_indexes', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('assetShiftAllocationRows').toHaveIndex(['shift']);
    for (const field of [
      'dimension1',
      'dimension2',
      'dimension3',
      'dimension4',
      'dimension5',
    ])
      await expectCollection('assets').toHaveField(field);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('assetShiftAllocationRows').not.toHaveIndex(['shift']);
    for (const field of ['dimension1', 'dimension5'])
      await expectCollection('assets').not.toHaveField(field);
    await expectCollection('assetShiftAllocationRows').toExist();
  },
});

// B20-3: the asset columns of the invoice rows, the link of a card to its purchase invoice and the vouchers a schedule row is booked by.
describeMigration('202611301200_accounting_asset_invoices', {
  sources,
  up: async ({ expectCollection }) => {
    for (const field of ['isFixedAsset', 'assetLocation', 'assetCategory'])
      await expectCollection('purchaseInvoiceItems').toHaveField(field);
    for (const field of [
      'isFixedAsset',
      'asset',
      'assetGrossValue',
      'assetValueAfterDepreciation',
    ])
      await expectCollection('salesInvoiceItems').toHaveField(field);
    for (const field of ['purchaseInvoice', 'purchaseInvoiceItem'])
      await expectCollection('assets').toHaveField(field);
    await expectCollection('depreciationScheduleRows').toHaveField('bookedVoucherType');
    await expectCollection('assets').toHaveIndex(['purchaseInvoice']);
    await expectCollection('salesInvoiceItems').toHaveIndex(['asset']);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('purchaseInvoiceItems').not.toHaveField('isFixedAsset');
    await expectCollection('salesInvoiceItems').not.toHaveField('asset');
    await expectCollection('assets').not.toHaveField('purchaseInvoice');
    await expectCollection('depreciationScheduleRows').not.toHaveField('bookedVoucherType');
    await expectCollection('assets').toExist();
  },
});

// B20-3: the column a posting document keeps, for the move of capital work in progress.
describeMigration('202611301210_accounting_asset_posting', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('assets').toHaveField('postingStatus');
    await expectCollection('assets').toHaveIndex(['postingStatus']);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('assets').not.toHaveField('postingStatus');
    await expectCollection('assets').toExist();
  },
});

// B20-R: the partial index of the ledger lines that name a card. It is a raw index (a condition on two columns), so what the test can see
// is that the migration runs both ways and leaves the ledger as it was.
describeMigration('202611302100_accounting_asset_reports_indexes', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('glEntries').toExist();
    await expectCollection('glEntries').toHaveIndex(['againstVoucher']);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('glEntries').toExist();
    await expectCollection('glEntries').toHaveIndex(['againstVoucher']);
  },
});

// P5: the composite card (still a draft) that a purchase row's cost is being gathered for. A plain nullable column: it is added and
// dropped, and the purchase row stays.
describeMigration('202611302200_accounting_purchase_wip_composite_asset', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('purchaseInvoiceItems').toHaveField('wipCompositeAsset');
  },
  down: async ({ expectCollection }) => {
    await expectCollection('purchaseInvoiceItems').not.toHaveField('wipCompositeAsset');
    await expectCollection('purchaseInvoiceItems').toExist();
    await expectCollection('purchaseInvoiceItems').toHaveField('isFixedAsset');
  },
});
