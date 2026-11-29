import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-b14-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// B14: the journal entry template, the auto repeat and the subscription, each made and dropped as one.
describeMigration('202611291900_accounting_journal_template', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('journalEntryTemplates').toExist();
    await expectCollection('journalEntryTemplateAccounts').toExist();
    await expectCollection('journalEntryTemplates').toHaveIndex(['voucherType']);
    await expectCollection('journalEntryTemplateAccounts').toHaveIndex([
      'documentId',
    ]);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('journalEntryTemplates').not.toExist();
    await expectCollection('journalEntryTemplateAccounts').not.toExist();
    // The entries a template filled stay.
    await expectCollection('journalEntries').toExist();
  },
});

describeMigration('202611292000_accounting_auto_repeat', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('autoRepeats').toExist();
    await expectCollection('autoRepeatDays').toExist();
    await expectCollection('autoRepeatRuns').toExist();
    await expectCollection('autoRepeatRuns').toHaveIndex([
      'autoRepeat',
      'scheduleDate',
    ]);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('autoRepeats').not.toExist();
    await expectCollection('autoRepeatDays').not.toExist();
    await expectCollection('autoRepeatRuns').not.toExist();
    await expectCollection('journalEntries').toExist();
    await expectCollection('paymentEntries').toExist();
  },
});

describeMigration('202611292100_accounting_subscription', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('subscriptionPlans').toExist();
    await expectCollection('subscriptions').toExist();
    await expectCollection('subscriptionPlanDetails').toExist();
    await expectCollection('processSubscriptions').toExist();
    await expectCollection('paymentRequestSubscriptionPlans').toExist();
    await expectCollection('salesInvoices').toHaveIndex(['subscription']);
    await expectCollection('purchaseInvoices').toHaveIndex(['subscription']);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('subscriptions').not.toExist();
    await expectCollection('subscriptionPlans').not.toExist();
    await expectCollection('subscriptionPlanDetails').not.toExist();
    await expectCollection('processSubscriptions').not.toExist();
    await expectCollection('paymentRequestSubscriptionPlans').not.toExist();
    await expectCollection('salesInvoices').toExist();
    await expectCollection('accountSettings').toExist();
  },
});
