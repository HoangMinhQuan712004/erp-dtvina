import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Step B13 of the accounting completion plan, payment request part (docs/design/accounting-completion-plan.md; docs/design/
 * accounting-fields/gd2-nhac-no-lap-lai-bao-cao.md, sections 2.1, 2.2 and 8.1): the payment request (a document that is approved
 * and cancelled) with its payment references, the two cells of a payment entry reference that tie it to a request, and the setting
 * `fetchPaymentScheduleInPaymentRequest`.
 *
 * - `paymentRequests`: ERPNext's `status` is `paymentRequestStatus` here because a document's own `status` column is its lifecycle
 *   (draft, approved, cancelled). Not made: `payment_gateway_account`, `payment_url`, `payment_gateway`, `payment_account`,
 *   `payment_channel`, `make_sales_invoice` (no payment gateway, no Sales Order), `amended_from` (Frappe's own), `company` (one
 *   company), `naming_series` (the numbering), `subscription_plans` (its table, `subscription_plan_detail`, is B14's; `isSubscription`
 *   is here). `paymentOrder` is a column without a target (Payment Order is not made, docs `gd2-nhac-no-lap-lai-bao-cao.md` 9.8).
 * - `paymentReferences` (`payment_reference`): one row for each payment schedule row the request asks for.
 * - `paymentEntryReferences.paymentRequest` and `paymentRequestOutstanding` (payment_entry_reference.json): the request a reference
 *   pays and what was still to pay of it when the payment was drawn up.
 * - `accountSettings.fetchPaymentScheduleInPaymentRequest` (default true, as accounts_settings.json): whether the invoice's screen
 *   offers its payment schedule when a request is made; the server takes `schedules` whatever the setting says, as ERPNext does.
 *
 * Nothing has a foreign key (the framework's convention). Self-contained: every field is written out, never imported from the
 * declarations. `down` drops what `up` made.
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

const migration: MigrationDefinition = defineMigration({
  name: '202611291700_accounting_payment_request',
  async up({ builder }) {
    await builder.createCollection('paymentReferences', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('paymentTerm', { length: 64 }).nullable();
      c.text('description').nullable();
      c.date('dueDate').nullable();
      money(c, 'amount');
      c.string('currency', { length: 8 }).nullable();
      c.string('paymentSchedule', { length: 64 }).nullable();
      c.primary('id', { name: 'pk_payment_references' });
      c.index(['documentId'], { name: 'ix_payment_references_document' });
      c.index(['paymentSchedule'], { name: 'ix_payment_references_schedule' });
    });
    await builder.createCollection('paymentRequests', (c) => {
      documentColumns(c);
      c.string('paymentRequestType', { length: 16 }).notNull().defaultTo('inward');
      c.date('transactionDate').nullable();
      c.string('modeOfPayment', { length: 64 }).nullable();
      c.string('partyType', { length: 16 }).nullable();
      c.string('party', { length: 64 }).nullable();
      c.string('referenceDoctype', { length: 32 }).nullable();
      c.string('referenceName', { length: 64 }).nullable();
      c.decimal('grandTotal', { precision: 21, scale: 9 }).notNull().defaultTo(0);
      c.boolean('isSubscription').notNull().defaultTo(false);
      c.string('currency', { length: 8 }).nullable();
      c.string('bankAccount', { length: 64 }).nullable();
      c.string('bank', { length: 64 }).nullable();
      c.string('bankAccountNo', { length: 64 }).nullable();
      c.string('account', { length: 64 }).nullable();
      c.string('iban', { length: 64 }).nullable();
      c.string('branchCode', { length: 64 }).nullable();
      c.string('swiftNumber', { length: 64 }).nullable();
      c.string('costCenter', { length: 64 }).nullable();
      c.string('project', { length: 64 }).nullable();
      c.string('printFormat', { length: 140 }).nullable();
      c.string('emailTo', { length: 255 }).nullable();
      c.string('subject', { length: 255 }).nullable();
      // `status` of ERPNext: draft, requested, initiated, partially paid, payment ordered, paid, failed, cancelled.
      c.string('paymentRequestStatus', { length: 24 }).notNull().defaultTo('draft');
      c.text('message').nullable();
      c.boolean('muteEmail').notNull().defaultTo(false);
      c.string('paymentOrder', { length: 64 }).nullable();
      c.string('failedReason', { length: 255 }).nullable();
      money(c, 'outstandingAmount');
      c.string('partyAccountCurrency', { length: 8 }).nullable();
      c.string('partyName', { length: 255 }).nullable();
      c.string('phoneNumber', { length: 64 }).nullable();
      c.hasMany('paymentReference', 'paymentReferences', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_payment_requests' });
      documentIndexes(c, 'payment_requests');
      c.index(['referenceDoctype', 'referenceName'], {
        name: 'ix_payment_requests_reference',
      });
      c.index(['paymentRequestStatus'], {
        name: 'ix_payment_requests_payment_request_status',
      });
      c.index(['party'], { name: 'ix_payment_requests_party' });
    });
    await builder.alterCollection('paymentEntryReferences', (c) => {
      c.string('paymentRequest', { length: 64 }).nullable();
      c.decimal('paymentRequestOutstanding', { precision: 21, scale: 9 }).nullable();
    });
    await builder.alterCollection('accountSettings', (c) => {
      c.boolean('fetchPaymentScheduleInPaymentRequest').notNull().defaultTo(true);
    });
  },
  async down({ builder }) {
    await builder.alterCollection('accountSettings', (c) => {
      c.dropFields('fetchPaymentScheduleInPaymentRequest');
    });
    await builder.alterCollection('paymentEntryReferences', (c) => {
      c.dropFields('paymentRequest', 'paymentRequestOutstanding');
    });
    await builder.dropCollection('paymentRequests');
    await builder.dropCollection('paymentReferences');
  },
});

export default migration;
