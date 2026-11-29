import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import { createHash } from 'node:crypto';

/**
 * Indexes and catalog relations that the accounting types of B10 to B15 declared but their migrations did not make
 * (`tests/server/documents-indexes.test.ts` was red from B12 on). The registry expects, for every filterable column and every
 * catalog column of a type or of one of its line tables, an index that begins with that column (a list filters by it; deleting a
 * catalog record looks up every column naming it) and, for a catalog column, the `belongsTo` relation `<column>Record` that a list
 * sorts through. The earlier migrations are applied and stay as they are; this one adds what they left out.
 *
 * Self-contained: the collections, the columns and the targets are written out below, the names of the indexes are made by the
 * function here. No foreign key (the framework's convention). `down` drops what `up` made. PostgreSQL's trigram indexes on the
 * text columns of these tables are not made here (they are not checked on SQLite and need a PostgreSQL run of the test).
 */
interface Entry {
  readonly collection: string;
  readonly indexes: readonly string[];
  readonly relations: readonly (readonly [string, string])[];
}

const ENTRIES: readonly Entry[] = [
  {
    collection: 'paymentRequestSubscriptionPlans',
    indexes: ['plan'],
    relations: [],
  },
  {
    collection: 'accountingDimensionDefaults',
    indexes: ['offsettingAccount'],
    relations: [],
  },
  {
    collection: 'accountingDimensionFilters',
    indexes: ['allowOrRestrict'],
    relations: [],
  },
  {
    collection: 'accountingPeriods',
    indexes: ['endDate'],
    relations: [],
  },
  {
    collection: 'advanceTaxesAndCharges',
    indexes: ['chargeType', 'addDeductTax', 'project'],
    relations: [],
  },
  {
    collection: 'autoRepeatDays',
    indexes: ['day'],
    relations: [],
  },
  {
    collection: 'autoRepeats',
    indexes: ['active', 'ownerId', 'name', 'referenceDocument', 'startDate', 'endDate', 'disabled', 'frequency', 'nextScheduleDate'],
    relations: [],
  },
  {
    collection: 'bankAccountBalances',
    indexes: [],
    relations: [['bankAccount', 'bankAccounts']],
  },
  {
    collection: 'bankTransactionRules',
    indexes: ['party'],
    relations: [['account', 'accounts']],
  },
  {
    collection: 'bankTransactions',
    indexes: [],
    relations: [['bankAccount', 'bankAccounts'], ['matchedTransactionRule', 'bankTransactionRules']],
  },
  {
    collection: 'costCenterAllocations',
    indexes: ['validFrom'],
    relations: [['mainCostCenter', 'costCenters']],
  },
  {
    collection: 'dunningTypes',
    indexes: ['active', 'ownerId', 'name', 'incomeAccount', 'costCenter'],
    relations: [['incomeAccount', 'accounts'], ['costCenter', 'costCenters']],
  },
  {
    collection: 'dunnings',
    indexes: ['dunningType', 'incomeAccount', 'costCenter'],
    relations: [['dunningType', 'dunningTypes'], ['customer', 'customers'], ['incomeAccount', 'accounts'], ['costCenter', 'costCenters']],
  },
  {
    collection: 'journalEntries',
    indexes: ['fromTemplate'],
    relations: [['fromTemplate', 'journalEntryTemplates']],
  },
  {
    collection: 'journalEntryAccounts',
    indexes: ['project'],
    relations: [],
  },
  {
    collection: 'journalEntryTemplateAccounts',
    indexes: ['account', 'partyType', 'costCenter', 'project'],
    relations: [],
  },
  {
    collection: 'journalEntryTemplates',
    indexes: ['active', 'ownerId', 'name', 'isOpening'],
    relations: [],
  },
  {
    collection: 'ledgerMerges',
    indexes: [],
    relations: [['account', 'accounts']],
  },
  {
    collection: 'overduePayments',
    indexes: ['paymentTerm', 'modeOfPayment'],
    relations: [],
  },
  {
    collection: 'paymentEntries',
    indexes: ['party', 'paidFromBankAccount', 'paidToBankAccount', 'totalAllocatedAmount', 'unallocatedAmount', 'bankAccount', 'partyBankAccount', 'purchaseTaxesAndChargesTemplate', 'salesTaxesAndChargesTemplate', 'project'],
    relations: [['paidFromBankAccount', 'bankAccounts'], ['paidToBankAccount', 'bankAccounts'], ['bankAccount', 'bankAccounts'], ['partyBankAccount', 'bankAccounts'], ['purchaseTaxesAndChargesTemplate', 'purchaseTaxesAndChargesTemplates'], ['salesTaxesAndChargesTemplate', 'salesTaxesAndChargesTemplates'], ['project', 'projects']],
  },
  {
    collection: 'paymentEntryDeductions',
    indexes: ['project'],
    relations: [],
  },
  {
    collection: 'paymentReferences',
    indexes: ['paymentTerm'],
    relations: [],
  },
  {
    collection: 'paymentRequests',
    indexes: ['paymentRequestType', 'transactionDate', 'modeOfPayment', 'partyType', 'referenceName', 'bankAccount', 'costCenter', 'project'],
    relations: [['modeOfPayment', 'modeOfPayments'], ['bankAccount', 'bankAccounts'], ['costCenter', 'costCenters'], ['project', 'projects']],
  },
  {
    collection: 'periodClosingVouchers',
    indexes: [],
    relations: [['fiscalYear', 'fiscalYears'], ['closingAccountHead', 'accounts']],
  },
  {
    collection: 'processPaymentReconciliations',
    indexes: ['party', 'receivablePayableAccount', 'costCenter', 'bankCashAccount', 'defaultAdvanceAccount'],
    relations: [['receivablePayableAccount', 'accounts'], ['costCenter', 'costCenters'], ['bankCashAccount', 'accounts'], ['defaultAdvanceAccount', 'accounts']],
  },
  {
    collection: 'projects',
    indexes: ['expectedStartDate', 'expectedEndDate'],
    relations: [['customer', 'customers'], ['costCenter', 'costCenters']],
  },
  {
    collection: 'purchaseInvoiceItems',
    indexes: ['project'],
    relations: [],
  },
  {
    collection: 'purchaseInvoiceTaxes',
    indexes: ['project'],
    relations: [],
  },
  {
    collection: 'purchaseInvoices',
    indexes: ['project'],
    relations: [['project', 'projects']],
  },
  {
    collection: 'repostAccountingLedgerItems',
    indexes: ['voucherNo'],
    relations: [],
  },
  {
    collection: 'repostPaymentLedgerItems',
    indexes: ['voucherNo'],
    relations: [],
  },
  {
    collection: 'repostPaymentLedgers',
    indexes: ['postingDate', 'voucherType'],
    relations: [],
  },
  {
    collection: 'salesInvoiceItems',
    indexes: ['project'],
    relations: [],
  },
  {
    collection: 'salesInvoiceTaxes',
    indexes: ['project'],
    relations: [],
  },
  {
    collection: 'salesInvoices',
    indexes: ['project'],
    relations: [['project', 'projects']],
  },
  {
    collection: 'subscriptionPlanDetails',
    indexes: ['plan'],
    relations: [],
  },
  {
    collection: 'subscriptionPlans',
    indexes: ['active', 'ownerId', 'name', 'currency', 'item', 'priceDetermination', 'priceList', 'billingInterval', 'costCenter'],
    relations: [['item', 'items'], ['priceList', 'priceLists'], ['costCenter', 'costCenters']],
  },
  {
    collection: 'subscriptions',
    indexes: ['active', 'ownerId', 'name', 'party', 'startDate', 'endDate', 'nextBillingPeriodStart', 'generateInvoiceAt', 'costCenter', 'salesTaxTemplate', 'purchaseTaxTemplate', 'applyAdditionalDiscount'],
    relations: [['costCenter', 'costCenters'], ['salesTaxTemplate', 'salesTaxesAndChargesTemplates'], ['purchaseTaxTemplate', 'purchaseTaxesAndChargesTemplates']],
  },
  {
    collection: 'taxRules',
    indexes: ['name', 'salesTaxTemplate', 'purchaseTaxTemplate', 'item', 'customerGroup', 'supplierGroup', 'itemGroup', 'fromDate', 'toDate', 'priority'],
    relations: [['salesTaxTemplate', 'salesTaxesAndChargesTemplates'], ['purchaseTaxTemplate', 'purchaseTaxesAndChargesTemplates'], ['customer', 'customers'], ['supplier', 'suppliers'], ['item', 'items'], ['taxCategory', 'taxCategories'], ['customerGroup', 'customerGroups'], ['supplierGroup', 'supplierGroups'], ['itemGroup', 'itemGroups']],
  },
  {
    collection: 'unreconcilePayments',
    indexes: ['voucherNo'],
    relations: [],
  },
];

const snake = (name: string): string =>
  name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);
/** At most 60 characters, so that PostgreSQL does not cut the name (the hash keeps long ones apart). */
const indexName = (collection: string, column: string): string => {
  const name = `ixm_${snake(collection)}_${snake(column)}`;
  return name.length <= 60
    ? name
    : `${name.slice(0, 50)}_${createHash('md5').update(name).digest('hex').slice(0, 8)}`;
};

const migration: MigrationDefinition = defineMigration({
  name: '202611292320_accounting_missing_indexes',
  async up({ builder }) {
    for (const entry of ENTRIES)
      await builder.alterCollection(entry.collection, (c) => {
        for (const column of entry.indexes)
          if (!entry.relations.some(([name]) => name === column))
            c.index([column], { name: indexName(entry.collection, column) });
        for (const [column, target] of entry.relations)
          c.belongsTo(`${column}Record`, target, {
            foreignKey: column,
            targetKey: 'id',
            constraints: false,
          });
      });
    // B14 made the plans of a payment request in their own table and left the relation the registry looks for undeclared on a
    // database built from its migrations. A database that already has it (it was added there by hand, so the builder refuses
    // the name a second time) is left alone.
    try {
      await builder.alterCollection('paymentRequests', (c) => {
        c.hasMany('subscriptionPlans', 'paymentRequestSubscriptionPlans', {
          foreignKey: 'documentId',
          sourceKey: 'id',
          constraints: false,
        });
      });
    } catch (error) {
      if (
        (error as { code?: string }).code !==
        'COLLECTION_METADATA_EXTRACTION_FAILED'
      )
        throw error;
    }
  },
  async down({ builder }) {
    // The `subscriptionPlans` relation of `paymentRequests` stays: it may have been there before this migration.
    for (const entry of [...ENTRIES].reverse())
      await builder.alterCollection(entry.collection, (c) => {
        for (const column of entry.indexes)
          if (!entry.relations.some(([name]) => name === column))
            c.dropIndex(indexName(entry.collection, column));
        if (entry.relations.length > 0)
          c.dropFields(...entry.relations.map(([column]) => `${column}Record`));
      });
  },
});

export default migration;
