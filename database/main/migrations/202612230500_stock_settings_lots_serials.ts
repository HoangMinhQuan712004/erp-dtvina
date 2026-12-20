import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * K57b, Thiết lập kho (docs/design/mockups/kho/cong-tac.html, `thiet-lap`): the four boxes of lots and serial numbers kept with the stock
 * settings. A receipt that names no batch gets one made when `autoCreateBatch` is on (ERPNext `Item.create_new_batch`); the lot to offer
 * first on an issue (`pickBatchBy`: expiry or first in, as `pick_serial_and_batch_based_on`); the days of warning the expiry report opens
 * with; and the serials an issue takes when it names none (`pickSerialBy`: first in, or none offered). The numbers of lots and serials come
 * from the document numbering page (types `batch` and `serialNo`), never from a series kept here. Self-contained; `down` drops them.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612230500_stock_settings_lots_serials',

  async up({ builder }) {
    await builder.alterCollection('stockSettings', (c) => {
      c.boolean('autoCreateBatch').notNull().defaultTo(true);
      c.string('pickBatchBy', { length: 16 }).notNull().defaultTo('expiry');
      c.integer('batchExpiryAlertDays').notNull().defaultTo(30);
      c.string('pickSerialBy', { length: 16 }).notNull().defaultTo('fifo');
    });
  },

  async down({ builder }) {
    await builder.alterCollection('stockSettings', (c) => {
      c.dropFields('pickSerialBy', 'batchExpiryAlertDays', 'pickBatchBy', 'autoCreateBatch');
    });
  },
});

export default migration;
