import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Step B4 of the accounting plan (docs/design/accounting-plan.md; docs/design/accounting-fields/so-va-thanh-toan.md, 2.1 and 2.2):
 * the two ledgers every posting writes.
 *
 * - `glEntries` (`gl_entry`): one row for each debit or credit line of a posted voucher. Every stage-1 column of the field table
 *   is here, except `company` (erp2 has one company, as no other table here has it), `to_rename` (ERPNext's hash-then-rename of
 *   the name, which a UUID id makes needless) and `finance_book`'s link (a plain text until finance books are built). Added to
 *   the field table: `voucherNumber` (the number the voucher showed when it posted, so a ledger line reads without a join),
 *   `sort` (the order the lines were written in) and `createdAt`. The five `dimension1` to `dimension5` columns carry the
 *   accounting dimensions of phase 2 (accounting.md 2.4); the reporting-currency columns are kept empty until phase 2.
 * - `paymentLedgerEntries` (`payment_ledger_entry`): one signed row for each line on a receivable or payable account, the
 *   source of every outstanding amount. Same changes: no `company`, `dimension1` to `dimension5`, `createdAt`.
 * - `accountSettings.enableImmutableLedger` (`accounts_settings.json`: `enable_immutable_ledger`), default off.
 *
 * Not here (later steps): the advance payment ledger (2.3, B7) and the closing balance (2.4, B8).
 *
 * Indexes: the single-column ones of the two files, the compound ones of `gl_entry.py:472` and `payment_ledger_entry.py:181`, and
 * on PostgreSQL the two partial ones over the live (not cancelled) lines the balance reads use. A ledger table has no foreign
 * keys: a posted line must outlive the catalog record it names being turned off, and the posting path checks every reference.
 *
 * Self-contained: every column is written out here, never imported.
 */

const GL = 'glEntries';
const PLE = 'paymentLedgerEntries';

function amounts(c: CollectionDefinitionBuilder, name: string): void {
  c.decimal(name, { precision: 21, scale: 9 }).notNull().defaultTo(0);
}

function dimensions(c: CollectionDefinitionBuilder): void {
  for (const index of [1, 2, 3, 4, 5])
    c.string(`dimension${index}`, { length: 140 }).nullable();
}

const migration: MigrationDefinition = defineMigration({
  name: '202611281000_accounting_ledger',
  async up({ builder, connection }) {
    await builder.createCollection(GL, (c) => {
      c.string('id', { length: 64 }).notNull();
      c.date('postingDate').notNull();
      c.date('transactionDate').nullable();
      c.string('account', { length: 64 }).notNull();
      c.string('partyType', { length: 32 }).nullable();
      c.string('party', { length: 64 }).nullable();
      c.string('costCenter', { length: 64 }).nullable();
      amounts(c, 'debit');
      amounts(c, 'credit');
      c.string('accountCurrency', { length: 8 }).nullable();
      amounts(c, 'debitInAccountCurrency');
      amounts(c, 'creditInAccountCurrency');
      c.text('against').nullable();
      c.string('againstVoucherType', { length: 64 }).nullable();
      c.string('againstVoucher', { length: 64 }).nullable();
      c.string('voucherType', { length: 64 }).notNull();
      c.string('voucherNo', { length: 64 }).notNull();
      c.string('voucherNumber', { length: 140 }).nullable();
      c.string('voucherDetailNo', { length: 64 }).nullable();
      c.string('project', { length: 64 }).nullable();
      c.text('remarks').nullable();
      c.boolean('isOpening').notNull().defaultTo(false);
      c.boolean('isAdvance').notNull().defaultTo(false);
      c.string('fiscalYear', { length: 64 }).nullable();
      c.string('financeBook', { length: 64 }).nullable();
      c.date('dueDate').nullable();
      c.boolean('isCancelled').notNull().defaultTo(false);
      c.string('transactionCurrency', { length: 8 }).nullable();
      c.decimal('transactionExchangeRate', { precision: 21, scale: 9 })
        .notNull()
        .defaultTo(1);
      amounts(c, 'debitInTransactionCurrency');
      amounts(c, 'creditInTransactionCurrency');
      c.string('voucherSubtype', { length: 140 }).nullable();
      c.decimal('debitInReportingCurrency', { precision: 21, scale: 9 }).nullable();
      c.decimal('creditInReportingCurrency', { precision: 21, scale: 9 }).nullable();
      c.decimal('reportingCurrencyExchangeRate', { precision: 21, scale: 9 }).nullable();
      dimensions(c);
      c.integer('sort').notNull().defaultTo(0);
      c.datetime('createdAt').notNull();
      c.primary('id', { name: 'pk_gl_entries' });
      c.index(['postingDate'], { name: 'ix_gl_entries_posting_date' });
      c.index(['account'], { name: 'ix_gl_entries_account' });
      c.index(['partyType', 'party'], { name: 'ix_gl_entries_party' });
      c.index(['party'], { name: 'ix_gl_entries_party_only' });
      c.index(['costCenter'], { name: 'ix_gl_entries_cost_center' });
      c.index(['againstVoucher'], { name: 'ix_gl_entries_against_voucher' });
      c.index(['voucherType', 'voucherNo'], { name: 'ix_gl_entries_voucher' });
      c.index(['voucherNo'], { name: 'ix_gl_entries_voucher_no' });
      c.index(['voucherDetailNo'], { name: 'ix_gl_entries_voucher_detail' });
      // The reads over the live lines: a balance of an account by date, and the same by cost centre.
      c.index(['account', 'isCancelled', 'postingDate'], {
        name: 'ix_gl_entries_account_live',
      });
      c.index(['costCenter', 'isCancelled', 'postingDate'], {
        name: 'ix_gl_entries_cost_center_live',
      });
    });
    await builder.createCollection(PLE, (c) => {
      c.string('id', { length: 64 }).notNull();
      c.date('postingDate').notNull();
      c.string('accountType', { length: 16 }).nullable();
      c.string('account', { length: 64 }).notNull();
      c.string('partyType', { length: 32 }).nullable();
      c.string('party', { length: 64 }).nullable();
      c.string('voucherType', { length: 64 }).notNull();
      c.string('voucherNo', { length: 64 }).notNull();
      c.string('againstVoucherType', { length: 64 }).notNull();
      c.string('againstVoucherNo', { length: 64 }).notNull();
      amounts(c, 'amount');
      c.string('accountCurrency', { length: 8 }).nullable();
      amounts(c, 'amountInAccountCurrency');
      c.boolean('delinked').notNull().defaultTo(false);
      c.string('costCenter', { length: 64 }).nullable();
      c.string('project', { length: 64 }).nullable();
      c.date('dueDate').nullable();
      c.string('financeBook', { length: 64 }).nullable();
      c.text('remarks').nullable();
      c.string('voucherDetailNo', { length: 64 }).nullable();
      dimensions(c);
      c.datetime('createdAt').notNull();
      c.primary('id', { name: 'pk_payment_ledger_entries' });
      c.index(['postingDate'], { name: 'ix_payment_ledger_posting_date' });
      c.index(['account'], { name: 'ix_payment_ledger_account' });
      c.index(['partyType', 'party'], { name: 'ix_payment_ledger_party' });
      c.index(['party'], { name: 'ix_payment_ledger_party_only' });
      c.index(['voucherType', 'voucherNo'], { name: 'ix_payment_ledger_voucher' });
      c.index(['againstVoucherNo', 'againstVoucherType'], {
        name: 'ix_payment_ledger_against',
      });
      c.index(['voucherDetailNo'], { name: 'ix_payment_ledger_detail' });
    });
    await builder.alterCollection('accountSettings', (c) => {
      c.boolean('enableImmutableLedger').notNull().defaultTo(false);
    });
    if (connection.dialect === 'postgres') {
      // `gle_active_detail` and `gle_active_cover` of gl_entry.py:472, over the live lines only.
      const knex = await connection.client<Knex>();
      await knex.raw(
        'CREATE INDEX IF NOT EXISTS gle_active_detail ON gl_entries (account, posting_date) WHERE is_cancelled = false',
      );
      await knex.raw(
        'CREATE INDEX IF NOT EXISTS gle_active_cover ON gl_entries (account, posting_date) INCLUDE (debit, credit) WHERE is_cancelled = false',
      );
    }
  },
  async down({ builder, connection }) {
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw('DROP INDEX IF EXISTS gle_active_cover');
      await knex.raw('DROP INDEX IF EXISTS gle_active_detail');
    }
    await builder.alterCollection('accountSettings', (c) => {
      c.dropFields('enableImmutableLedger');
    });
    await builder.dropCollection(PLE);
    await builder.dropCollection(GL);
  },
});
export default migration;
