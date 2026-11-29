import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Step B14 of the accounting completion plan, subscription (docs/design/accounting-fields/gd2-nhac-no-lap-lai-bao-cao.md, section 5;
 * ERPNext `accounts/doctype/subscription*`).
 *
 * - `subscriptionPlans` (`subscription_plan`, 9 of 11 fields; `payment_gateway` and `product_price_id` are not made: no payment
 *   gateway). `name` is `plan_name`.
 * - `subscriptions` (`subscription`, its 27 fields; `company` is not a column, one company) with its `subscriptionPlanDetails` rows
 *   (`subscription_plan_detail`). The status is `subscriptionStatus`. `processToken` and `processClaimedAt` are the lease a process
 *   takes with one atomic update before it works on a subscription, so two processes never bill the same one.
 * - `processSubscriptions` (`process_subscription`, 2 of 3 fields): erp2 keeps it as the log of each run of the daily job or of
 *   "Run now", not as a document to approve.
 * - `paymentRequestSubscriptionPlans`: the `subscription_plans` rows of a payment request (the same `subscription_plan_detail`); the
 *   request is an existing table, so its `hasMany` is not declared (the builder cannot add a relation to a table it did not make).
 * - `salesInvoices` and `purchaseInvoices`: `subscription`, `fromDate` and `toDate`, the cells of an invoice a subscription made
 *   (the guard against a second invoice for the same period is `fromDate`).
 * - `accountSettings`: `subscriptionGracePeriod` (default 1), `subscriptionCancelAfterGrace` (false), `subscriptionProrate` (true),
 *   as `subscription_settings.json`.
 *
 * Nothing has a foreign key. Self-contained. `down` drops what `up` made.
 */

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
  c.string('name', { length: 255 }).nullable();
};

const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, { precision: 21, scale: 9 }).nullable();
};

const planRows = (c: CollectionDefinitionBuilder, base: string): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('documentId', { length: 64 }).notNull();
  c.integer('sort').nullable();
  c.string('plan', { length: 64 }).notNull();
  c.integer('qty').notNull().defaultTo(1);
  c.primary('id', { name: `pk_${base}` });
  c.index(['documentId'], { name: `ix_${base}_document` });
};

const migration: MigrationDefinition = defineMigration({
  name: '202611292100_accounting_subscription',
  async up({ builder }) {
    await builder.createCollection('subscriptionPlans', (c) => {
      catalogColumns(c);
      c.string('currency', { length: 8 }).notNull();
      c.string('item', { length: 64 }).notNull();
      c.string('priceDetermination', { length: 16 }).notNull();
      money(c, 'cost');
      c.string('priceList', { length: 64 }).nullable();
      c.string('billingInterval', { length: 16 }).notNull().defaultTo('month');
      c.integer('billingIntervalCount').notNull().defaultTo(1);
      c.string('costCenter', { length: 64 }).nullable();
      c.primary('id', { name: 'pk_subscription_plans' });
      c.index(['createdAt', 'id'], { name: 'ix_subscription_plans_created' });
      c.unique(['code'], { name: 'uq_subscription_plans_code' });
    });
    await builder.createCollection('subscriptionPlanDetails', (c) =>
      planRows(c, 'subscription_plan_details'),
    );
    await builder.createCollection('subscriptions', (c) => {
      catalogColumns(c);
      // trialing, active, gracePeriod, cancelled, unpaid, completed, refunded.
      c.string('subscriptionStatus', { length: 16 }).notNull().defaultTo('active');
      c.date('cancelationDate').nullable();
      c.date('trialPeriodStart').nullable();
      c.date('trialPeriodEnd').nullable();
      c.date('currentInvoiceStart').nullable();
      c.date('currentInvoiceEnd').nullable();
      c.date('nextBillingPeriodStart').nullable();
      c.date('nextBillingPeriodEnd').nullable();
      c.integer('daysUntilDue').nullable();
      c.boolean('cancelAtPeriodEnd').notNull().defaultTo(false);
      c.string('applyAdditionalDiscount', { length: 16 }).nullable();
      c.decimal('additionalDiscountPercentage', { precision: 21, scale: 9 })
        .notNull()
        .defaultTo(0);
      c.decimal('additionalDiscountAmount', { precision: 21, scale: 9 })
        .notNull()
        .defaultTo(0);
      c.string('partyType', { length: 16 }).notNull();
      c.string('party', { length: 64 }).notNull();
      c.string('salesTaxTemplate', { length: 64 }).nullable();
      c.string('purchaseTaxTemplate', { length: 64 }).nullable();
      c.boolean('followCalendarMonths').notNull().defaultTo(false);
      c.boolean('generateNewInvoicesPastDueDate').notNull().defaultTo(false);
      c.date('endDate').nullable();
      c.date('startDate').notNull();
      c.string('costCenter', { length: 64 }).nullable();
      c.boolean('submitInvoice').notNull().defaultTo(true);
      // endOfPeriod, beginningOfPeriod, daysBefore.
      c.string('generateInvoiceAt', { length: 24 }).notNull().defaultTo('endOfPeriod');
      c.integer('numberOfDays').nullable();
      c.string('processToken', { length: 64 }).nullable();
      c.datetime('processClaimedAt').nullable();
      c.hasMany('plans', 'subscriptionPlanDetails', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_subscriptions' });
      c.index(['createdAt', 'id'], { name: 'ix_subscriptions_created' });
      c.unique(['code'], { name: 'uq_subscriptions_code' });
      c.index(['subscriptionStatus'], { name: 'ix_subscriptions_status' });
      c.index(['partyType', 'party'], { name: 'ix_subscriptions_party' });
    });
    await builder.createCollection('processSubscriptions', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.date('postingDate').notNull();
      c.string('subscription', { length: 64 }).nullable();
      // The people it ran for: one subscription, or every one that is not cancelled.
      c.integer('processed').notNull().defaultTo(0);
      c.integer('invoicesMade').notNull().defaultTo(0);
      c.integer('failed').notNull().defaultTo(0);
      c.text('errorLog').nullable();
      c.string('trigger', { length: 16 }).notNull().defaultTo('daily');
      c.string('createdById', { length: 64 }).nullable();
      c.datetime('startedAt').notNull();
      c.datetime('finishedAt').nullable();
      c.primary('id', { name: 'pk_process_subscriptions' });
      c.index(['startedAt'], { name: 'ix_process_subscriptions_started' });
    });
    await builder.createCollection('paymentRequestSubscriptionPlans', (c) =>
      planRows(c, 'payment_request_subscription_plans'),
    );
    for (const [table, base] of [
      ['salesInvoices', 'sales_invoices'],
      ['purchaseInvoices', 'purchase_invoices'],
    ] as const) {
      await builder.alterCollection(table, (c) => {
        c.string('subscription', { length: 64 }).nullable();
        c.date('fromDate').nullable();
        c.date('toDate').nullable();
        c.index(['subscription'], { name: `ix_${base}_subscription` });
      });
    }
    await builder.alterCollection('accountSettings', (c) => {
      c.integer('subscriptionGracePeriod').notNull().defaultTo(1);
      c.boolean('subscriptionCancelAfterGrace').notNull().defaultTo(false);
      c.boolean('subscriptionProrate').notNull().defaultTo(true);
    });
  },
  async down({ builder }) {
    await builder.alterCollection('accountSettings', (c) => {
      c.dropFields(
        'subscriptionGracePeriod',
        'subscriptionCancelAfterGrace',
        'subscriptionProrate',
      );
    });
    for (const table of ['purchaseInvoices', 'salesInvoices']) {
      await builder.alterCollection(table, (c) => {
        c.dropFields('subscription', 'fromDate', 'toDate');
      });
    }
    await builder.dropCollection('paymentRequestSubscriptionPlans');
    await builder.dropCollection('processSubscriptions');
    await builder.dropCollection('subscriptions');
    await builder.dropCollection('subscriptionPlanDetails');
    await builder.dropCollection('subscriptionPlans');
  },
});

export default migration;
