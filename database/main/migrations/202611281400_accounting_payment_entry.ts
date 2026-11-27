import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Step B7a of the accounting plan (docs/design/accounting-plan.md; docs/design/accounting-fields/so-va-thanh-toan.md, 2.3 and 3.1
 * to 3.4): the payment entry (Chứng từ thanh toán) with its three line tables, the advance payment ledger, and the three numbering
 * patterns of its kinds.
 *
 * - `paymentEntries` carries the common columns of a document table (`.agents/rules/documents.md`, `process.md`), the posting path's
 *   `postingStatus`, and every stage-1 field of 3.1 with the "3, lưu từ GĐ1" currency and rate columns. ERPNext's `reference_no` and
 *   `reference_date` are `chequeNo` and `chequeDate` here: `referenceNo` is already the document table's own column. Not here:
 *   `company` (erp2 has one company), `naming_series`, `amended_from`, `status` (the approval step is the document's `status`), the
 *   tax withholding fields and the stage-2 fields (contacts, project, letter head, payment order, auto repeat, clearance date).
 * - The three line tables are the references (3.2), the deductions (3.3) and the taxes (3.4).
 * - `advancePaymentLedgerEntries` is 2.3: one row for each ledger line that names an order (`advance_voucher_*`), kept apart from the
 *   general ledger so an order reads what was paid in advance with one indexed read. It is internal, no document.
 * - Three `numberingSeries` rows: PT for a receipt, PC for a payment, CT for an internal transfer, chosen by `paymentType`
 *   (the conditional patterns of `docs/design/numbering.md`). The type's own default pattern stays for a row of no kind.
 * - Indexes: the newest-first list order, every filterable column, every column naming a catalog record, the party; on a line table
 *   `documentId` and the invoice a reference names (what was paid against an invoice is one read). On PostgreSQL the trigram GIN
 *   indexes of the five scope lists and of the search text. A ledger line outlives the document's lines, so nothing has a foreign key.
 *
 * Self-contained: every column is written out here, never imported from the type declarations. `down` drops the five tables and the
 * series of the type (with their counters and setting).
 */

const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, { precision: 21, scale: 9 }).nullable();
};

const SERIES = [
  { id: 'paymentEntry:receive', value: 'receive', pattern: 'PT-{YYYY}-{#####}', order: 10 },
  { id: 'paymentEntry:pay', value: 'pay', pattern: 'PC-{YYYY}-{#####}', order: 20 },
  {
    id: 'paymentEntry:internalTransfer',
    value: 'internalTransfer',
    pattern: 'CT-{YYYY}-{#####}',
    order: 30,
  },
] as const;

type Builder = Parameters<MigrationDefinition['up']>[0]['builder'];

async function createReferences(builder: Builder): Promise<void> {
  await builder.createCollection('paymentEntryReferences', (c) => {
    c.string('id', { length: 64 }).notNull();
    c.string('documentId', { length: 64 }).notNull();
    c.integer('sort').nullable();
    c.string('referenceDoctype', { length: 32 }).nullable();
    c.string('referenceName', { length: 64 }).nullable();
    c.date('dueDate').nullable();
    c.string('billNo', { length: 140 }).nullable();
    money(c, 'totalAmount');
    money(c, 'outstandingAmount');
    money(c, 'allocatedAmount');
    money(c, 'exchangeRate');
    c.string('paymentTerm', { length: 64 }).nullable();
    money(c, 'exchangeGainLoss');
    c.string('account', { length: 64 }).nullable();
    c.string('accountType', { length: 32 }).nullable();
    c.string('paymentType', { length: 32 }).nullable();
    money(c, 'paymentTermOutstanding');
    c.date('reconcileEffectOn').nullable();
    c.string('advanceVoucherType', { length: 32 }).nullable();
    c.string('advanceVoucherNo', { length: 64 }).nullable();
    money(c, 'paymentTermDiscount');
    c.primary('id', { name: 'pk_payment_entry_references' });
    c.index(['documentId'], { name: 'ix_payment_entry_references_document' });
    c.index(['referenceDoctype', 'referenceName'], { name: 'ix_payment_entry_references_target' });
    c.index(['paymentTerm', 'documentId'], { name: 'ix_payment_entry_references_payment_term' });
    c.index(['account', 'documentId'], { name: 'ix_payment_entry_references_account' });
  });
}

async function createDeductions(builder: Builder): Promise<void> {
  await builder.createCollection('paymentEntryDeductions', (c) => {
    c.string('id', { length: 64 }).notNull();
    c.string('documentId', { length: 64 }).notNull();
    c.integer('sort').nullable();
    c.string('account', { length: 64 }).nullable();
    c.string('costCenter', { length: 64 }).nullable();
    money(c, 'amount');
    c.text('description').nullable();
    c.boolean('isExchangeGainLoss').notNull().defaultTo(false);
    c.primary('id', { name: 'pk_payment_entry_deductions' });
    c.index(['documentId'], { name: 'ix_payment_entry_deductions_document' });
    c.index(['account', 'documentId'], { name: 'ix_payment_entry_deductions_account' });
    c.index(['costCenter', 'documentId'], { name: 'ix_payment_entry_deductions_cost_center' });
  });
}

async function createTaxes(builder: Builder): Promise<void> {
  await builder.createCollection('advanceTaxesAndCharges', (c) => {
    c.string('id', { length: 64 }).notNull();
    c.string('documentId', { length: 64 }).notNull();
    c.integer('sort').nullable();
    c.string('chargeType', { length: 32 }).nullable();
    c.integer('rowId').nullable();
    c.string('accountHead', { length: 64 }).nullable();
    c.text('description').nullable();
    c.string('costCenter', { length: 64 }).nullable();
    money(c, 'rate');
    money(c, 'taxAmount');
    money(c, 'total');
    money(c, 'baseTaxAmount');
    money(c, 'baseTotal');
    c.string('addDeductTax', { length: 16 }).nullable();
    c.boolean('includedInPaidAmount').notNull().defaultTo(false);
    c.string('currency', { length: 8 }).nullable();
    money(c, 'netAmount');
    money(c, 'baseNetAmount');
    c.primary('id', { name: 'pk_advance_taxes_and_charges' });
    c.index(['documentId'], { name: 'ix_advance_taxes_and_charges_document' });
    c.index(['accountHead', 'documentId'], { name: 'ix_advance_taxes_and_charges_account_head' });
    c.index(['costCenter', 'documentId'], { name: 'ix_advance_taxes_and_charges_cost_center' });
  });
}

async function createPaymentEntries(builder: Builder): Promise<void> {
  await builder.createCollection('paymentEntries', (c) => {
    c.string('id', { length: 64 }).notNull();
    c.string('number', { length: 64 }).nullable();
    c.string('numberingSeriesId', { length: 64 }).nullable();
    c.string('referenceNo', { length: 64 }).nullable();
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
    c.string('paymentType', { length: 32 }).nullable();
    c.date('postingDate').nullable();
    c.string('costCenter', { length: 64 }).nullable();
    c.string('modeOfPayment', { length: 64 }).nullable();
    c.string('partyType', { length: 32 }).nullable();
    c.string('party', { length: 64 }).nullable();
    c.text('partyName').nullable();
    c.string('paidFrom', { length: 64 }).nullable();
    c.string('paidFromAccountCurrency', { length: 8 }).nullable();
    c.string('paidFromBankAccount', { length: 64 }).nullable();
    c.string('paidTo', { length: 64 }).nullable();
    c.string('paidToAccountCurrency', { length: 8 }).nullable();
    c.string('paidToBankAccount', { length: 64 }).nullable();
    money(c, 'paidAmount');
    money(c, 'sourceExchangeRate');
    money(c, 'basePaidAmount');
    money(c, 'receivedAmount');
    money(c, 'targetExchangeRate');
    money(c, 'baseReceivedAmount');
    money(c, 'totalAllocatedAmount');
    money(c, 'baseTotalAllocatedAmount');
    money(c, 'unallocatedAmount');
    money(c, 'differenceAmount');
    c.string('chequeNo', { length: 140 }).nullable();
    c.date('chequeDate').nullable();
    c.text('remarks').nullable();
    c.text('bank').nullable();
    c.text('bankAccountNo').nullable();
    c.string('title', { length: 255 }).nullable();
    c.string('bankAccount', { length: 64 }).nullable();
    c.string('partyBankAccount', { length: 64 }).nullable();
    c.boolean('customRemarks').notNull().defaultTo(false);
    c.string('purchaseTaxesAndChargesTemplate', { length: 64 }).nullable();
    c.string('salesTaxesAndChargesTemplate', { length: 64 }).nullable();
    money(c, 'baseTotalTaxesAndCharges');
    money(c, 'totalTaxesAndCharges');
    money(c, 'paidAmountAfterTax');
    money(c, 'basePaidAmountAfterTax');
    money(c, 'receivedAmountAfterTax');
    money(c, 'baseReceivedAmountAfterTax');
    c.string('paidFromAccountType', { length: 32 }).nullable();
    c.string('paidToAccountType', { length: 32 }).nullable();
    c.boolean('bookAdvancePaymentsInSeparatePartyAccount').notNull().defaultTo(false);
    c.text('baseInWords').nullable();
    c.text('inWords').nullable();
    c.boolean('reconcileOnAdvancePaymentDate').notNull().defaultTo(false);
    c.boolean('isOpening').notNull().defaultTo(false);
    c.boolean('paymentTermDiscountsCalculated').notNull().defaultTo(false);
    c.datetime('createdAt').notNull();
    c.datetime('updatedAt').notNull();
    c.belongsTo('costCenterRecord', 'costCenters', { foreignKey: 'costCenter', targetKey: 'id', constraints: false });
    c.belongsTo('modeOfPaymentRecord', 'modeOfPayments', { foreignKey: 'modeOfPayment', targetKey: 'id', constraints: false });
    c.belongsTo('paidFromRecord', 'accounts', { foreignKey: 'paidFrom', targetKey: 'id', constraints: false });
    c.belongsTo('paidToRecord', 'accounts', { foreignKey: 'paidTo', targetKey: 'id', constraints: false });
    c.hasMany('references', 'paymentEntryReferences', { foreignKey: 'documentId', sourceKey: 'id', constraints: false });
    c.hasMany('deductions', 'paymentEntryDeductions', { foreignKey: 'documentId', sourceKey: 'id', constraints: false });
    c.hasMany('taxes', 'advanceTaxesAndCharges', { foreignKey: 'documentId', sourceKey: 'id', constraints: false });
    c.primary('id', { name: 'pk_payment_entries' });
    c.index(['createdAt', 'id'], { name: 'ix_payment_entries_created' });
    c.index(['postingStatus'], { name: 'ix_payment_entries_posting_status' });
    c.index(['status'], { name: 'ix_payment_entries_status' });
    c.index(['number'], { name: 'ix_payment_entries_number' });
    c.index(['ownerId'], { name: 'ix_payment_entries_owner_id' });
    c.index(['unitId'], { name: 'ix_payment_entries_unit_id' });
    c.index(['paymentType', 'postingDate'], { name: 'ix_payment_entries_type_date' });
    c.index(['postingDate'], { name: 'ix_payment_entries_posting_date' });
    c.index(['costCenter'], { name: 'ix_payment_entries_cost_center' });
    c.index(['modeOfPayment'], { name: 'ix_payment_entries_mode_of_payment' });
    c.index(['partyType', 'party'], { name: 'ix_payment_entries_party' });
    c.index(['paidFrom'], { name: 'ix_payment_entries_paid_from' });
    c.index(['paidTo'], { name: 'ix_payment_entries_paid_to' });
    c.index(['chequeNo'], { name: 'ix_payment_entries_cheque_no' });
    c.index(['chequeDate'], { name: 'ix_payment_entries_cheque_date' });
    c.index(['isOpening'], { name: 'ix_payment_entries_is_opening' });
  });
}

async function createAdvanceLedger(builder: Builder): Promise<void> {
  await builder.createCollection('advancePaymentLedgerEntries', (c) => {
    c.string('id', { length: 64 }).notNull();
    c.string('voucherType', { length: 32 }).notNull();
    c.string('voucherNo', { length: 64 }).notNull();
    c.string('againstVoucherType', { length: 32 }).nullable();
    c.string('againstVoucherNo', { length: 64 }).nullable();
    c.decimal('amount', { precision: 21, scale: 9 }).notNull().defaultTo(0);
    c.string('currency', { length: 8 }).nullable();
    c.string('event', { length: 16 }).nullable();
    c.boolean('delinked').notNull().defaultTo(false);
    c.datetime('createdAt').notNull();
    c.primary('id', { name: 'pk_advance_payment_ledger_entries' });
    c.index(['againstVoucherType', 'againstVoucherNo'], { name: 'ix_advance_payment_ledger_against' });
    c.index(['voucherType', 'voucherNo'], { name: 'ix_advance_payment_ledger_voucher' });
  });
}

const TABLES = [
  'paymentEntries',
  'paymentEntryReferences',
  'paymentEntryDeductions',
  'advanceTaxesAndCharges',
  'advancePaymentLedgerEntries',
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202611281400_accounting_payment_entry',
  async up({ builder, connection, query }) {
    await createReferences(builder);
    await createDeductions(builder);
    await createTaxes(builder);
    await createPaymentEntries(builder);
    await createAdvanceLedger(builder);
    const now = new Date();
    await query
      .insertInto('numberingSeries')
      .values(
        SERIES.map((series) => ({
          id: series.id,
          type: 'paymentEntry',
          pattern: series.pattern,
          conditions: JSON.stringify([
            { field: 'paymentType', op: 'eq', value: series.value },
          ]),
          sortOrder: series.order,
          reset: 'year',
          active: true,
          isDefault: false,
          used: false,
          createdAt: now,
          updatedAt: now,
        })),
      )
      .execute();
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
          `CREATE INDEX IF NOT EXISTS ix_payment_entries_${column} ON ?? USING gin (?? ${ops})`,
          ['payment_entries', column],
        );
    }
  },
  async down({ builder, query }) {
    // Every series of the type, the default one made the first time a number was asked for included, with counters and setting.
    await query.deleteFrom('numberingCounters').where('seriesId', 'like', 'paymentEntry:%').execute();
    await query.deleteFrom('numberingSeries').where('type', '=', 'paymentEntry').execute();
    await query.deleteFrom('numberingSettings').where('type', '=', 'paymentEntry').execute();
    // The indexes go with the tables.
    for (const table of TABLES) await builder.dropCollection(table);
  },
});
export default migration;
