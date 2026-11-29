import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Step B13 of the accounting completion plan, dunning part (docs/design/accounting-completion-plan.md; docs/design/accounting-fields/
 * gd2-nhac-no-lap-lai-bao-cao.md, sections 1.1 to 1.4 and 8.1): the dunning type (a catalog) with its letter texts, the dunning (a
 * document that is approved and cancelled) with its overdue payments, and the `dunning` cell of a payment entry deduction.
 *
 * - `dunningTypes` (`name` is ERPNext's `dunning_type`) and `dunningLetterTexts` (`dunning_letter_text`). `company` is not a column
 *   (one company); the record's name is the type's name, not "<type> - <company abbreviation>".
 * - `dunnings` and `overduePayments`. ERPNext's `status` is `dunningStatus` here because a document's own `status` column is its
 *   lifecycle (draft, approved, cancelled). `naming_series` is the numbering (`DUNN-.MM.-.YY.-` becomes `NN-{MM}-{YY}-{####}` in the
 *   type), `amended_from` and `spacer` are Frappe's own and are not made, `company` is the one company.
 * - `paymentEntryDeductions.dunning`: the dunning a deduction collects the interest and fee of (`payment_entry_deduction.dunning`).
 *
 * Nothing has a foreign key (the framework's convention); every column a list or the status work filters on is indexed.
 * Self-contained: every field is written out, never imported from the declarations. `down` drops what `up` made.
 */

const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, { precision: 21, scale: 9 }).nullable();
};

/** The columns every document table has (the framework's), as the repost migration writes them. */
const documentColumns = (c: CollectionDefinitionBuilder): void => {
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
  c.string('ownerId', { length: 64 }).nullable();
  c.string('createdById', { length: 64 }).nullable();
  c.string('updatedById', { length: 64 }).nullable();
  c.text('searchText').nullable();
  c.datetime('createdAt').notNull();
  c.datetime('updatedAt').notNull();
};

const documentIndexes = (c: CollectionDefinitionBuilder, base: string): void => {
  c.index(['createdAt', 'id'], { name: `ix_${base}_created` });
  c.index(['status'], { name: `ix_${base}_status` });
  c.index(['number'], { name: `ix_${base}_number` });
  c.index(['ownerId'], { name: `ix_${base}_owner` });
  c.index(['unitId'], { name: `ix_${base}_unit` });
};

/** The columns every catalog table has (the framework's), as the dimensions migration writes them. */
const catalogColumns = (c: CollectionDefinitionBuilder): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('code', { length: 100 }).nullable();
  c.boolean('active').notNull().defaultTo(true);
  c.string('ownerId', { length: 64 }).nullable();
  c.string('createdById', { length: 64 }).nullable();
  c.string('updatedById', { length: 64 }).nullable();
  c.text('searchText').nullable();
  c.datetime('createdAt').notNull();
  c.datetime('updatedAt').notNull();
  c.string('name', { length: 255 }).notNull();
};

const migration: MigrationDefinition = defineMigration({
  name: '202611291600_accounting_dunning',
  async up({ builder }) {
    await builder.createCollection('dunningLetterTexts', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('language', { length: 16 }).nullable();
      c.boolean('isDefaultLanguage').notNull().defaultTo(false);
      c.text('bodyText').nullable();
      c.text('closingText').nullable();
      c.primary('id', { name: 'pk_dunning_letter_texts' });
      c.index(['documentId'], { name: 'ix_dunning_letter_texts_document' });
    });
    await builder.createCollection('dunningTypes', (c) => {
      catalogColumns(c);
      money(c, 'dunningFee');
      money(c, 'rateOfInterest');
      c.boolean('isDefault').notNull().defaultTo(false);
      c.string('incomeAccount', { length: 64 }).nullable();
      c.string('costCenter', { length: 64 }).nullable();
      c.hasMany('dunningLetterText', 'dunningLetterTexts', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_dunning_types' });
      c.index(['createdAt', 'id'], { name: 'ix_dunning_types_created' });
      c.unique(['code'], { name: 'uq_dunning_types_code' });
      c.index(['isDefault'], { name: 'ix_dunning_types_default' });
    });
    await builder.createCollection('overduePayments', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('paymentTerm', { length: 64 }).nullable();
      c.text('description').nullable();
      c.date('dueDate').nullable();
      c.string('modeOfPayment', { length: 64 }).nullable();
      money(c, 'invoicePortion');
      money(c, 'paymentAmount');
      money(c, 'outstanding');
      money(c, 'paidAmount');
      c.decimal('discountedAmount', { precision: 21, scale: 9 })
        .notNull()
        .defaultTo(0);
      c.string('salesInvoice', { length: 64 }).notNull();
      c.string('paymentSchedule', { length: 64 }).nullable();
      c.integer('overdueDays').nullable();
      c.integer('dunningLevel').notNull().defaultTo(1);
      money(c, 'interest');
      c.primary('id', { name: 'pk_overdue_payments' });
      c.index(['documentId'], { name: 'ix_overdue_payments_document' });
      c.index(['salesInvoice'], { name: 'ix_overdue_payments_invoice' });
      c.index(['paymentSchedule'], { name: 'ix_overdue_payments_schedule' });
    });
    await builder.createCollection('dunnings', (c) => {
      documentColumns(c);
      c.string('customerName', { length: 255 }).nullable();
      c.date('postingDate').nullable();
      c.string('dunningType', { length: 64 }).nullable();
      money(c, 'dunningFee');
      c.string('language', { length: 16 }).nullable();
      c.string('letterHead', { length: 140 }).nullable();
      c.text('bodyText').nullable();
      c.text('closingText').nullable();
      c.string('postingTime', { length: 16 }).nullable();
      c.decimal('rateOfInterest', { precision: 21, scale: 9 })
        .notNull()
        .defaultTo(0);
      c.text('addressDisplay').nullable();
      c.text('contactDisplay').nullable();
      c.string('contactMobile', { length: 140 }).nullable();
      c.text('companyAddressDisplay').nullable();
      c.string('contactEmail', { length: 255 }).nullable();
      c.string('customer', { length: 64 }).nullable();
      c.decimal('grandTotal', { precision: 21, scale: 9 })
        .notNull()
        .defaultTo(0);
      // `status` of ERPNext: draft, unresolved, resolved, cancelled.
      c.string('dunningStatus', { length: 16 }).notNull().defaultTo('draft');
      c.string('supersededBy', { length: 64 }).nullable();
      c.string('incomeAccount', { length: 64 }).nullable();
      c.decimal('totalInterest', { precision: 21, scale: 9 })
        .notNull()
        .defaultTo(0);
      money(c, 'totalOutstanding');
      c.string('customerAddress', { length: 140 }).nullable();
      c.string('contactPerson', { length: 140 }).nullable();
      c.decimal('dunningAmount', { precision: 21, scale: 9 })
        .notNull()
        .defaultTo(0);
      c.string('costCenter', { length: 64 }).nullable();
      c.string('companyAddress', { length: 140 }).nullable();
      c.string('currency', { length: 8 }).nullable();
      money(c, 'conversionRate');
      c.decimal('baseDunningAmount', { precision: 21, scale: 9 })
        .notNull()
        .defaultTo(0);
      c.hasMany('overduePayments', 'overduePayments', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_dunnings' });
      documentIndexes(c, 'dunnings');
      c.index(['customer'], { name: 'ix_dunnings_customer' });
      c.index(['dunningStatus'], { name: 'ix_dunnings_dunning_status' });
      c.index(['postingDate'], { name: 'ix_dunnings_posting_date' });
    });
    await builder.alterCollection('paymentEntryDeductions', (c) => {
      c.string('dunning', { length: 64 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('paymentEntryDeductions', (c) => {
      c.dropFields('dunning');
    });
    await builder.dropCollection('dunnings');
    await builder.dropCollection('overduePayments');
    await builder.dropCollection('dunningTypes');
    await builder.dropCollection('dunningLetterTexts');
  },
});

export default migration;
