import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Step B5 of the accounting plan (docs/design/accounting-plan.md; docs/design/accounting-fields/so-va-thanh-toan.md, 4.1 and 4.2):
 * the journal entry (Phiếu kế toán), the first real document type.
 *
 * - `journalEntries` (`journal_entry`): the common columns of a document table (`.agents/rules/documents.md`, `process.md`), the
 *   posting path's `postingStatus`, and every stage-1 field of 4.1. Not here: `company` (erp2 has one company), `naming_series`
 *   (the numbering patterns), `clearance_date`, `letter_head`, `select_print_heading`, `payment_order`, `auto_repeat`,
 *   `from_template` (stage 2), `finance_book`, `process_deferred_accounting` (stage 3), the stock and periodic-accounting fields
 *   (Kho), `amended_from` and the Indian tax-withholding fields (not made). `multiCurrency` is stored from stage 1 (a column the
 *   table calls "3, lưu từ GĐ1").
 * - `journalEntryAccounts` (`journal_entry_account`): the lines, every stage-1 field of 4.2 and the stored `accountCurrency` and
 *   `exchangeRate`. Not here: `project` (stage 2), `is_tax_withholding_account` (not made).
 *
 * Indexes: the newest-first list order, every filterable column, every column naming a catalog record, `reversalOf` (one reversal
 * for each entry is a read of it), and on the lines `(referenceType, referenceName)` (what pays an entry is a read of it). On
 * PostgreSQL the trigram GIN indexes of the five scope lists and of the search text. A ledger line outlives the entry's lines, so
 * no table here has a foreign key.
 *
 * Self-contained: every column is written out here, never imported from the type declaration.
 */

const HEADER = 'journalEntries';
const LINES = 'journalEntryAccounts';
const HEADER_TABLE = 'journal_entries';
const LINES_TABLE = 'journal_entry_accounts';

const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, { precision: 21, scale: 9 }).nullable();
};

const migration: MigrationDefinition = defineMigration({
  name: '202611281100_accounting_journal_entry',
  async up({ builder, connection }) {
    await builder.createCollection(LINES, (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('account', { length: 64 }).nullable();
      c.string('accountType', { length: 64 }).nullable();
      c.string('costCenter', { length: 64 }).nullable();
      c.string('partyType', { length: 32 }).nullable();
      c.string('party', { length: 64 }).nullable();
      c.string('accountCurrency', { length: 8 }).nullable();
      c.decimal('exchangeRate', { precision: 21, scale: 9 }).nullable();
      money(c, 'debitInAccountCurrency');
      money(c, 'debit');
      money(c, 'creditInAccountCurrency');
      money(c, 'credit');
      c.string('referenceType', { length: 32 }).nullable();
      c.string('referenceName', { length: 64 }).nullable();
      c.date('referenceDueDate').nullable();
      c.string('isAdvance', { length: 8 }).nullable();
      c.text('userRemark').nullable();
      c.text('againstAccount').nullable();
      c.string('bankAccount', { length: 64 }).nullable();
      c.string('referenceDetailNo', { length: 64 }).nullable();
      c.string('advanceVoucherType', { length: 64 }).nullable();
      c.string('advanceVoucherNo', { length: 64 }).nullable();
      c.primary('id', { name: `pk_${LINES_TABLE}` });
      c.index(['documentId'], { name: `ix_${LINES_TABLE}_document` });
      // Each column that names a catalog record or is filterable, led by itself, the foreign key second.
      c.index(['account', 'documentId'], { name: `ix_${LINES_TABLE}_account` });
      c.index(['costCenter', 'documentId'], {
        name: `ix_${LINES_TABLE}_cost_center`,
      });
      c.index(['bankAccount', 'documentId'], {
        name: `ix_${LINES_TABLE}_bank_account`,
      });
      c.index(['partyType', 'documentId'], {
        name: `ix_${LINES_TABLE}_party_type`,
      });
      c.index(['referenceType', 'documentId'], {
        name: `ix_${LINES_TABLE}_reference_type`,
      });
      c.index(['isAdvance', 'documentId'], {
        name: `ix_${LINES_TABLE}_is_advance`,
      });
      // "Which entries name this voucher" (the reference checks, the reversal and the payments that pay an entry).
      c.index(['referenceType', 'referenceName'], {
        name: `ix_${LINES_TABLE}_reference`,
      });
    });
    await builder.createCollection(HEADER, (c) => {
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
      // The posting path's own column (accounting.md 3.4): pending, posted, reversed. Not a field.
      c.string('postingStatus', { length: 16 }).nullable();
      c.string('ownerId', { length: 64 }).nullable();
      c.string('createdById', { length: 64 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.text('searchText').nullable();
      c.string('title', { length: 255 }).nullable();
      c.string('voucherType', { length: 32 }).notNull().defaultTo('journalEntry');
      c.date('postingDate').nullable();
      c.string('chequeNo', { length: 140 }).nullable();
      c.date('chequeDate').nullable();
      c.text('userRemark').nullable();
      money(c, 'totalDebit');
      money(c, 'totalCredit');
      money(c, 'difference');
      c.boolean('multiCurrency').notNull().defaultTo(false);
      c.string('totalAmountCurrency', { length: 8 }).nullable();
      money(c, 'totalAmount');
      c.string('totalAmountInWords', { length: 500 }).nullable();
      c.text('remark').nullable();
      c.boolean('customRemark').notNull().defaultTo(false);
      c.string('billNo', { length: 140 }).nullable();
      c.date('billDate').nullable();
      c.date('dueDate').nullable();
      c.string('writeOffBasedOn', { length: 32 }).nullable();
      money(c, 'writeOffAmount');
      c.string('payToRecdFrom', { length: 255 }).nullable();
      c.string('modeOfPayment', { length: 64 }).nullable();
      c.boolean('isOpening').notNull().defaultTo(false);
      c.string('reversalOf', { length: 64 }).nullable();
      c.boolean('isSystemGenerated').notNull().defaultTo(false);
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.belongsTo('modeOfPaymentRecord', 'modeOfPayments', {
        foreignKey: 'modeOfPayment',
        targetKey: 'id',
        constraints: false,
      });
      c.hasMany('accounts', LINES, {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: `pk_${HEADER_TABLE}` });
      c.index(['createdAt', 'id'], { name: `ix_${HEADER_TABLE}_created` });
      c.index(['voucherType'], { name: `ix_${HEADER_TABLE}_voucher_type` });
      c.index(['postingDate'], { name: `ix_${HEADER_TABLE}_posting_date` });
      c.index(['dueDate'], { name: `ix_${HEADER_TABLE}_due_date` });
      c.index(['isOpening'], { name: `ix_${HEADER_TABLE}_is_opening` });
      c.index(['writeOffBasedOn'], {
        name: `ix_${HEADER_TABLE}_write_off_based_on`,
      });
      c.index(['modeOfPayment'], {
        name: `ix_${HEADER_TABLE}_mode_of_payment`,
      });
      // The reversal of an entry is one read of this column; the posting sweep reads the entries still waiting.
      c.index(['reversalOf'], { name: `ix_${HEADER_TABLE}_reversal_of` });
      c.index(['postingStatus'], { name: `ix_${HEADER_TABLE}_posting_status` });
      c.index(['status'], { name: `ix_${HEADER_TABLE}_status` });
      c.index(['number'], { name: `ix_${HEADER_TABLE}_number` });
      c.index(['ownerId'], { name: `ix_${HEADER_TABLE}_owner` });
      c.index(['unitId'], { name: `ix_${HEADER_TABLE}_unit` });
    });
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      const found = await knex.raw<{ rows: { schema: string }[] }>(
        "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
      );
      const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
      for (const column of [
        'scope_users',
        'scope_units',
        'viewer_users',
        'approver_users',
        'work_units',
        'search_text',
      ])
        await knex.raw(
          `CREATE INDEX IF NOT EXISTS ix_${HEADER_TABLE}_${column} ON ?? USING gin (?? ${ops})`,
          [HEADER_TABLE, column],
        );
    }
  },
  async down({ builder }) {
    // The indexes go with the tables.
    await builder.dropCollection(HEADER);
    await builder.dropCollection(LINES);
  },
});
export default migration;
