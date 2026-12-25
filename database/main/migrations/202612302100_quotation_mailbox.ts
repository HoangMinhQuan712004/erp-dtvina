import { defineMigration } from '@nocobase/db';

/**
 * Where the reading of the company mailbox stands (server/sales/mail-inbox.ts): the last message read, the lease of the
 * process reading now, and when to try again after a failure. One row.
 */
export default defineMigration({
  name: '202612302100_quotation_mailbox',
  async up({ builder }) {
    await builder.createCollection('quotationMailbox', (c) => {
      c.string('id', { length: 16 }).notNull();
      c.primary('id', { name: 'pk_quotation_mailbox' });
      c.string('uidValidity', { length: 32 }).nullable();
      c.integer('lastUid').notNull().defaultTo(0);
      c.integer('failures').notNull().defaultTo(0);
      c.datetimeTz('nextAt').nullable();
      c.datetimeTz('leaseUntil').nullable();
      c.string('error', { length: 24 }).nullable();
      c.datetimeTz('lastRunAt').nullable();
    });
  },
  async down({ builder }) {
    await builder.dropCollection('quotationMailbox');
  },
});
