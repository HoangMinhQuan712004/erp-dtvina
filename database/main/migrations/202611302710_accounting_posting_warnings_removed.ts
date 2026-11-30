import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * A budget set to `Warn` is told to the person who submits and is not kept (ERPNext `execute_action`, budget_controller.py:299,377:
 * `frappe.msgprint`, no record; a budget set to `Stop` is a `frappe.throw`). The table `postingWarnings`, which kept what a posting
 * let through so a strip on the voucher could show it afterwards, goes with its endpoint and its strips (the owner's order of
 * 2026-11-30, "cứ xoá đi, data test không ấy mà").
 *
 * Self-contained: the table is written out. `down` makes the table again, empty (the rows were test data).
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611302710_accounting_posting_warnings_removed',
  async up({ builder }) {
    await builder.dropCollection('postingWarnings');
  },
  async down({ builder }) {
    await builder.createCollection('postingWarnings', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('voucherType', { length: 64 }).notNull();
      c.string('voucherId', { length: 64 }).notNull();
      c.string('kind', { length: 32 }).notNull();
      c.text('message').notNull();
      c.text('data').nullable();
      c.datetime('createdAt').notNull();
      c.primary('id', { name: 'pk_posting_warnings' });
      c.index(['voucherType', 'voucherId'], {
        name: 'ix_posting_warnings_voucher',
      });
    });
  },
});

export default migration;
