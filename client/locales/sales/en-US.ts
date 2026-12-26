import { delivery, deliveryShort } from './delivery-en-US.js';
import { invoice } from './invoice-en-US.js';
import { returns } from './returns-en-US.js';
import { salesCollectErrors } from './collect-en-US.js';
import { selling } from './selling-en-US.js';

/** Bán hàng's own words (server/sales/access.ts). */
export const sales = {
  deliveryShort,
  customerShort: {
    noLimit: 'No limit',
    keep: 'Keeps the type and the customer group',
    changed_one: 'Changed {{count}} box',
    changed_other: 'Changed {{count}} boxes',
  },
  report: {
    customer: 'Customer',
    sliceCountSummary: '{{count}} customers in this range',
    backToSummary: 'Back to the summary of all customers',
    groupByTitle: 'Group by customer',
    groupBy: 'Put the invoices under each customer',
    parties: 'Chosen customers',
    groupParty: 'Group by customer',
    emptyText: 'No customer matches the filters.',
    pageOf: 'Page {{page}} of {{count}}, {{total}} customers',
    hideZeroHint: 'Leave out customers with no balance and no activity.',
  },
  payment: {
    listTitle: 'Receipts',
    newTitle: 'New receipt',
    searchPlaceholder: 'Search number, customer, reference',
    party: 'Customer',
    partyBank: 'Bank account of the customer',
    takeNeedsParty: 'Pick the customer first to get the unpaid invoices.',
    new: 'New receipt',
    emptyTitle: 'No receipts yet',
    emptyText: 'Add a receipt when a customer pays.',
    noCreate: 'You may not add receipts.',
    sourceReceive: 'Received into',
    sourcePay: 'Paid from',
    groupMoney: 'Money',
    cash: 'Cash',
  },
  returns,
  docs: {
    ...selling.docs,
    ...delivery.docs,
    ...invoice.docs,
  },
  errors: {
    ...selling.errors,
    ...invoice.errors,
    ...salesCollectErrors,
    SALES_CREDIT_LIMIT_EXCEEDED_manager:
      'Customer {{customerName}} is over the credit limit ({{outstanding}}/{{limit}}). Someone with the Manage level in Sales has to confirm.',
    SALES_CREDIT_LIMIT_BLOCKED_manager:
      'Customer {{customerName}} is over the credit limit. Someone with the Manage level in Sales has to confirm.',
    SALES_CREDIT_LIMIT_EXCEEDED_approval:
      'The customer will owe {{outstanding}} against a limit of {{limit}}. Who may approve past it: {{names}}.',
    SALES_CREDIT_LIMIT_EXCEEDED:
      'Customer {{customerName}} is over the credit limit ({{outstanding}}/{{limit}}). A credit controller has to confirm.',
    SALES_CREDIT_LIMIT_BLOCKED:
      'Customer {{customerName}} is over the credit limit. A credit controller has to confirm.',
    EINVOICE_NUMBER_TAKEN:
      'This electronic invoice number is already used for the same template and series.',
    SALES_SETUP_INCOMPLETE:
      'Selling is not set up yet. Ask an administrator to check the Company settings.',
  },
  screens: {
    ...selling.screens,
    ...delivery.screens,
    ...invoice.screens,
    delivery: delivery.screens.delivery,
    groups: { ...selling.screens.groups, ...delivery.screens.groups },
  },
  warnings: invoice.warnings,
  home: selling.home,
  permissions: {
    section: 'Selling',
    settings: 'Selling settings',
    reports: 'Selling reports and accounts receivable',
    actions: {
      view: 'View',
      read: 'View',
      update: 'Edit',
    },
  },
};

/** Electronic-invoice columns of the sales invoice (docs/design/ban-hang-fields/dot-0-nen.md 4). */
export const invoiceFields = {
  einvoiceStatus: 'E-invoice status',
  einvoiceKind: 'E-invoice kind',
  einvoiceTemplateCode: 'Template code',
  einvoiceSeries: 'Invoice series',
  einvoiceNumber: 'Invoice number',
  einvoiceTaxCode: 'Tax authority code',
  einvoiceIssuedAt: 'Issued at',
  einvoiceSignedAt: 'Signed at',
  einvoiceProvider: 'E-invoice provider',
  taxMode: 'Way tax is written',
};

export const invoiceOptions = {
  einvoiceStatus: {
    none: 'None',
    draft: 'Draft',
    issued: 'Issued',
    cancelled: 'Cancelled',
    adjusted: 'Adjusted',
    replaced: 'Replaced',
  },
  einvoiceKind: {
    original: 'Original',
    adjustment: 'Adjustment',
    replacement: 'Replacement',
  },
  taxMode: {
    vat: 'VAT shown separately',
    plain: 'No separate tax',
  },
};
