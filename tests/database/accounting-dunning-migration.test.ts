import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-dunning-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const TABLES = [
  'dunningLetterTexts',
  'dunningTypes',
  'overduePayments',
  'dunnings',
] as const;

// B13 dunning: the type with its letter texts, the dunning with its overdue payments, and the deduction's `dunning` cell.
describeMigration('202611291600_accounting_dunning', {
  sources,
  up: async ({ expectCollection }) => {
    for (const table of TABLES) await expectCollection(table).toExist();
    for (const field of [
      'dunningFee',
      'rateOfInterest',
      'isDefault',
      'incomeAccount',
      'costCenter',
    ])
      await expectCollection('dunningTypes').toHaveField(field);
    for (const field of ['language', 'isDefaultLanguage', 'bodyText', 'closingText'])
      await expectCollection('dunningLetterTexts').toHaveField(field);
    for (const field of [
      'salesInvoice',
      'paymentSchedule',
      'overdueDays',
      'dunningLevel',
      'interest',
      'outstanding',
    ])
      await expectCollection('overduePayments').toHaveField(field);
    for (const field of [
      'customer',
      'postingDate',
      'dunningType',
      'dunningStatus',
      'supersededBy',
      'totalInterest',
      'totalOutstanding',
      'dunningAmount',
      'grandTotal',
      'incomeAccount',
    ])
      await expectCollection('dunnings').toHaveField(field);
    await expectCollection('paymentEntryDeductions').toHaveField('dunning');
  },
  down: async ({ expectCollection }) => {
    for (const table of TABLES) await expectCollection(table).not.toExist();
    await expectCollection('paymentEntryDeductions').toExist();
    await expectCollection('paymentEntryDeductions').not.toHaveField('dunning');
  },
});

// B13 payment request: the request with its payment references, the two cells of a payment entry reference, the setting.
describeMigration('202611291700_accounting_payment_request', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('paymentRequests').toExist();
    await expectCollection('paymentReferences').toExist();
    for (const field of [
      'paymentRequestType',
      'transactionDate',
      'referenceDoctype',
      'referenceName',
      'grandTotal',
      'paymentRequestStatus',
      'outstandingAmount',
      'party',
      'bankAccount',
      'emailTo',
      'costCenter',
      'project',
    ])
      await expectCollection('paymentRequests').toHaveField(field);
    for (const field of ['paymentTerm', 'dueDate', 'amount', 'paymentSchedule'])
      await expectCollection('paymentReferences').toHaveField(field);
    for (const field of ['paymentRequest', 'paymentRequestOutstanding'])
      await expectCollection('paymentEntryReferences').toHaveField(field);
    await expectCollection('accountSettings').toHaveField(
      'fetchPaymentScheduleInPaymentRequest',
    );
  },
  down: async ({ expectCollection }) => {
    await expectCollection('paymentRequests').not.toExist();
    await expectCollection('paymentReferences').not.toExist();
    await expectCollection('paymentEntryReferences').toExist();
    await expectCollection('paymentEntryReferences').not.toHaveField('paymentRequest');
    await expectCollection('accountSettings').not.toHaveField(
      'fetchPaymentScheduleInPaymentRequest',
    );
  },
});

// B13 automatic reconciliation: the process document, its log and the log's allocations, and the three settings.
describeMigration('202611291800_accounting_auto_reconciliation', {
  sources,
  up: async ({ expectCollection }) => {
    for (const table of [
      'processPaymentReconciliations',
      'processPaymentReconciliationLogs',
      'processPaymentReconciliationLogAllocations',
    ])
      await expectCollection(table).toExist();
    for (const field of [
      'partyType',
      'party',
      'receivablePayableAccount',
      'fromInvoiceDate',
      'toInvoiceDate',
      'fromPaymentDate',
      'toPaymentDate',
      'costCenter',
      'bankCashAccount',
      'errorLog',
      'defaultAdvanceAccount',
      'reconciliationStatus',
      'runToken',
      'runClaimedAt',
    ])
      await expectCollection('processPaymentReconciliations').toHaveField(field);
    for (const field of ['processPr', 'status', 'allocated', 'totalAllocations', 'reconciledEntries', 'errorLog'])
      await expectCollection('processPaymentReconciliationLogs').toHaveField(field);
    for (const field of ['referenceType', 'referenceName', 'invoiceType', 'invoiceNumber', 'allocatedAmount', 'reconciled', 'attempts', 'lastError', 'costCenter'])
      await expectCollection('processPaymentReconciliationLogAllocations').toHaveField(field);
    for (const field of [
      'autoReconcilePayments',
      'autoReconciliationJobTrigger',
      'reconciliationQueueSize',
    ])
      await expectCollection('accountSettings').toHaveField(field);
  },
  down: async ({ expectCollection }) => {
    for (const table of [
      'processPaymentReconciliations',
      'processPaymentReconciliationLogs',
      'processPaymentReconciliationLogAllocations',
    ])
      await expectCollection(table).not.toExist();
    await expectCollection('accountSettings').toExist();
    await expectCollection('accountSettings').not.toHaveField('autoReconcilePayments');
  },
});
