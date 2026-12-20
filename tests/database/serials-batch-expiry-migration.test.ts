import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'serials-batch-expiry-test',
    directory: path.resolve(import.meta.dirname, '../../database/main/migrations'),
  },
];

const SERIAL_LINES = ['stockEntryItems', 'stockReconciliationItems', 'purchaseReceiptItems', 'purchaseInvoiceItems'] as const;
const DATED_LINES = ['stockEntryItems', 'purchaseReceiptItems', 'purchaseInvoiceItems'] as const;

// K57b: the serial numbers and their moves, the flags of an item, the dates of a batch, the serial text and the dates of the lines, and
// the flag of an entry type that throws goods away are made and dropped as one.
describeMigration('202612230100_serials_batch_expiry', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('serialNos').toExist();
    await expectCollection('serialNos').toHaveIndex(['itemCode', 'nameLower'], { unique: true });
    await expectCollection('serialNoMoves').toExist();
    await expectCollection('serialNoMoves').toHaveIndex(['voucherType', 'voucherId']);
    for (const field of ['hasSerialNo', 'warrantyPeriod', 'createNewBatch', 'hasExpiryDate', 'shelfLifeInDays'])
      await expectCollection('items').toHaveField(field);
    for (const field of ['manufacturingDate', 'expiryDate', 'supplier']) await expectCollection('batches').toHaveField(field);
    for (const table of SERIAL_LINES) await expectCollection(table).toHaveField('serialNo');
    for (const table of DATED_LINES) {
      await expectCollection(table).toHaveField('manufacturingDate');
      await expectCollection(table).toHaveField('expiryDate');
    }
    await expectCollection('stockEntryTypes').toHaveField('isDisposal');
  },
  down: async ({ expectCollection }) => {
    await expectCollection('serialNos').not.toExist();
    await expectCollection('serialNoMoves').not.toExist();
    await expectCollection('items').not.toHaveField('hasSerialNo');
    await expectCollection('items').not.toHaveField('shelfLifeInDays');
    await expectCollection('batches').not.toHaveField('expiryDate');
    for (const table of SERIAL_LINES) await expectCollection(table).not.toHaveField('serialNo');
    for (const table of DATED_LINES) await expectCollection(table).not.toHaveField('expiryDate');
    await expectCollection('stockEntryTypes').not.toHaveField('isDisposal');
  },
});
