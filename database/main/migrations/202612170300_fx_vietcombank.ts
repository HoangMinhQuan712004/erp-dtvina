import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The Vietcombank source of rates (docs/design/ngoai-te.md, task 2): the job's claim and last result on the settings row, and
 * Vietcombank switched on where the source was never saved (no `updatedById`, still the seeded frankfurter.dev, off). A
 * company that chose a source or saved the page keeps what it has. `down` puts the seeded source back on the rows this
 * turned, as long as nobody has saved them since.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612170300_fx_vietcombank',
  async up({ builder, query }) {
    await builder.alterCollection('currencyExchangeSettings', (c) => {
      c.string('fetchClaimedAt', { length: 32 }).notNull().defaultTo('');
      c.string('lastFetchAt', { length: 32 }).nullable();
      c.string('lastFetchError', { length: 16 }).nullable();
    });
    await query
      .updateTable('currencyExchangeSettings')
      .set({
        serviceProvider: 'Vietcombank',
        apiEndpoint: null,
        disabled: false,
      })
      .where('id', '=', 'main')
      .where('updatedById', 'is', null)
      .where('serviceProvider', '=', 'frankfurter.dev')
      .where('disabled', '=', true)
      .execute();
  },
  async down({ builder, query }) {
    await query
      .updateTable('currencyExchangeSettings')
      .set({
        serviceProvider: 'frankfurter.dev',
        apiEndpoint: 'https://api.frankfurter.dev/v1/{transaction_date}',
        disabled: true,
      })
      .where('id', '=', 'main')
      .where('updatedById', 'is', null)
      .where('serviceProvider', '=', 'Vietcombank')
      .execute();
    await builder.alterCollection('currencyExchangeSettings', (c) => {
      c.dropFields('fetchClaimedAt', 'lastFetchAt', 'lastFetchError');
    });
  },
});

export default migration;
