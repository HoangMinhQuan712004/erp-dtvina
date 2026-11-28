import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Step B8 of the accounting plan (docs/design/accounting-plan.md; docs/design/accounting-fields/so-va-thanh-toan.md, 7): the
 * opening invoice tool keeps no record of its own in ERPNext (a Single doctype), so the tool has no table for what it makes. This
 * table holds only a long run: from 50 invoices on ERPNext enqueues the work, and erp2 queues it on the jobs service, so the
 * person who started it has somewhere to read the progress and the row-by-row result from (`GET .../openingInvoices/runs/:id`).
 * A run of fewer invoices is answered in the request and writes no row here.
 *
 * - `ownerId` is the person who started the run and the only one who reads it; `identity` is who they were (the principal and
 *   subjects the job acts as), so the work in the job is allowed and audited as theirs.
 * - `input` is the rows as sent (JSON text), `results` the outcome of each row done so far (JSON text), written every few rows, so
 *   a job that is run again after a crash carries on from there instead of starting over.
 * - `attempts` counts the times a job started on the run; above one, a row that has no result yet may already have made its
 *   invoice, which is looked for by the marker in its remarks before one is made again.
 * - Nothing has a foreign key; the list order is the newest first.
 *
 * Self-contained; `down` drops the table.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611281600_accounting_opening_invoice_runs',
  async up({ builder }) {
    await builder.createCollection('openingInvoiceRuns', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('ownerId', { length: 64 }).notNull();
      c.string('invoiceType', { length: 16 }).notNull();
      c.string('status', { length: 16 }).notNull().defaultTo('queued');
      c.integer('total').notNull().defaultTo(0);
      c.integer('done').notNull().defaultTo(0);
      c.integer('failed').notNull().defaultTo(0);
      c.integer('attempts').notNull().defaultTo(0);
      c.text('identity').nullable();
      c.text('input').nullable();
      c.text('results').nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_opening_invoice_runs' });
      c.index(['ownerId', 'createdAt'], {
        name: 'ix_opening_invoice_runs_owner_created',
      });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('openingInvoiceRuns');
  },
});
export default migration;
