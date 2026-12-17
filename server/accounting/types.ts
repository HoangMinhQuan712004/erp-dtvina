import { catalog, choice, field, link, treeOf } from '../catalogs/types.js';
import { STATEMENT_BASES } from './framework.js';
import {
  bankAccountNaming,
  namedByNumberAndName,
} from '../documents/naming.js';
import type { DocumentType } from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import type { DocumentTone } from '../documents/tone.js';
import {
  ACCOUNT_TYPES,
  BALANCE_NAMES,
  camelKey,
  FREEZE_NAMES,
  REPORT_TYPES,
  ROOT_TYPES,
} from './constants.js';

/**
 * The catalogs of the Kế toán module (docs/design/accounting.md 2.1, 2.3, 2.4; docs/design/accounting-fields/khai-bao.md:
 * Account, Cost Center, Fiscal Year). Their tables are `database/main/migrations/202611271000_accounting_setup.ts`; a
 * change to a field here needs a new migration. The rules each type adds to the framework's are `rules.ts`.
 *
 * Each name below is the camelCase of ERPNext's fieldname, except the three the catalog framework fixes: `name` is the
 * record's `account_name` / `cost_center_name` / `year`, and `active` is ERPNext's `disabled` the other way round
 * ("Ngừng dùng" is `PUT .../active`). `company` is not a column: erp2 has one company, a fixed value.
 */
export const ACCOUNTING_SUBSYSTEM = 'accounting';
export const ACCOUNTING_TONE: DocumentTone = 'green';

const optionalChoice = (key: string, values: readonly string[]) =>
  choice(key, values, { required: false });

/**
 * account.json. The chart is a tree with a root per root type (`multiRoot`), made by the chart loader or by hand: an account with no
 * parent is a root and brings its own root and report type (`ACCOUNTING_ACCOUNT_ROOT_*`).
 */
const account = catalog(
  'account',
  'accounts',
  ACCOUNTING_SUBSYSTEM,
  null,
  {
    accountNumber: field('accountNumber', {
      type: 'string',
      maxLength: 140,
      searchable: true,
      filterable: true,
    }),
    // `root_type` and `report_type` follow the parent (account.py 169 to 200), so a value sent is replaced by the rule; only an
    // account with no parent (a root) keeps the ones it was given.
    rootType: optionalChoice('rootType', ROOT_TYPES),
    reportType: optionalChoice('reportType', REPORT_TYPES),
    // Not filterable: ERPNext's account list has no currency filter, and a filterable string needs a trigram index on
    // PostgreSQL that an 8-character code never repays (the B2 migration indexes the column for sorting only).
    accountCurrency: field('accountCurrency', {
      type: 'string',
      maxLength: 8,
    }),
    accountType: optionalChoice('accountType', ACCOUNT_TYPES),
    taxRate: field('taxRate', { type: 'decimal', digits: [9, 4] }),
    freezeAccount: choice('freezeAccount', FREEZE_NAMES.map(camelKey), {
      default: 'no',
      required: false,
    }),
    balanceMustBe: optionalChoice('balanceMustBe', BALANCE_NAMES.map(camelKey)),
    // The name of the report category (gd2-bao-cao.md 6.6); a ledger account without one inherits its parent's when a report reads it.
    // account.json `include_in_gross`: a profit and loss ledger account (not a group) that the gross profit report counts.
    includeInGross: field('includeInGross', {
      type: 'boolean',
      default: false,
    }),
    accountCategory: field('accountCategory', {
      type: 'string',
      maxLength: 255,
    }),
    // Dữ liệu kỳ hạn và cờ phân loại của báo cáo tài chính (docs/design/accounting-fields/cach-lay-so.md mục 5): nhập trên tài khoản chi tiết công ty tự mở.
    originalTermMonths: field('originalTermMonths', {
      type: 'integer',
      min: 0,
      max: 1200,
    }),
    restrictedUse: field('restrictedUse', { type: 'boolean', default: false }),
    liabilityClass: field('liabilityClass', {
      type: 'boolean',
      default: false,
    }),
    // Số hiệu tài khoản tài sản mà khoản dự phòng này lập cho (ví dụ 131, 1281): dự phòng kế thừa kỳ hạn của tài sản đó.
    provisionFor: field('provisionFor', { type: 'string', maxLength: 32 }),
    cashFlowRole: optionalChoice('cashFlowRole', [
      'interest',
      'investing',
      'financing',
    ]),
  },
  [
    {
      key: 'termSchedule',
      collection: 'accountTermSchedules',
      title: 'catalogs.lines.termSchedule',
      fields: {
        dueDate: field('dueDate', { type: 'date', required: true }),
        amount: field('amount', {
          type: 'decimal',
          digits: [21, 9],
          min: 0,
          required: true,
        }),
      },
    },
  ],
  treeOf('account', {
    multiRoot: true,
    numberField: 'accountNumber',
    listFields: ['accountType', 'freezeAccount', 'taxRate', 'rootType'],
  }),
  // account.py `autoname`: `account_number - account_name`, the name alone when there is no number.
  namedByNumberAndName('accountNumber'),
);

/** cost_center.json. */
const costCenter = catalog(
  'costCenter',
  'costCenters',
  ACCOUNTING_SUBSYSTEM,
  null,
  {
    costCenterNumber: field('costCenterNumber', {
      type: 'string',
      maxLength: 140,
      searchable: true,
      filterable: true,
    }),
  },
  undefined,
  treeOf('costCenter', {
    multiRoot: true,
    numberField: 'costCenterNumber',
  }),
  namedByNumberAndName('costCenterNumber'),
);

/**
 * fiscal_year.json: `year` is the record's `name`, the dates and the short-year flag are set once (the rules),
 * `autoCreated` is set by the schedule only.
 */
const fiscalYear = catalog(
  'fiscalYear',
  'fiscalYears',
  ACCOUNTING_SUBSYSTEM,
  null,
  {
    yearStartDate: field('yearStartDate', {
      type: 'date',
      required: true,
      filterable: true,
    }),
    yearEndDate: field('yearEndDate', {
      type: 'date',
      required: true,
      filterable: true,
    }),
    isShortYear: field('isShortYear', {
      type: 'boolean',
      default: false,
      filterable: true,
    }),
    autoCreated: field('autoCreated', {
      type: 'boolean',
      default: false,
      filterable: true,
    }),
    // The set of statements the year is reported in (docs/design/accounting-fields/bctc-bo-sung.md 1): going concern (default), not
    // going concern, or micro enterprise (Circular 133 only; the rule refuses it under Circular 99).
    statementBasis: choice('statementBasis', STATEMENT_BASES, {
      default: 'goingConcern',
      required: true,
    }),
    // Earnings per share (TT99 B02-DN codes 70, 71; docs/design/accounting-fields/cach-lay-so.md): figures the ledger does not hold, entered per year.
    weightedOrdinaryShares: field('weightedOrdinaryShares', {
      type: 'decimal',
      digits: [21, 2],
      min: 0,
    }),
    potentialOrdinaryShares: field('potentialOrdinaryShares', {
      type: 'decimal',
      digits: [21, 2],
      min: 0,
    }),
    welfareFundProvision: field('welfareFundProvision', {
      type: 'decimal',
      digits: [21, 2],
      min: 0,
    }),
    profitAdjustment: field('profitAdjustment', {
      type: 'decimal',
      digits: [21, 2],
    }),
    dilutiveAdjustment: field('dilutiveAdjustment', {
      type: 'decimal',
      digits: [21, 2],
    }),
  },
);

/**
 * accounting_period.json and closed_document.json (docs/design/accounting-fields/gd2-so-ky-chieu.md 1.1, 1.2): `name` is
 * `period_name`, `active` is `disabled` the other way round, the two dates and the exempted role are the fields, and the child table
 * lists the document types the period closes. The rules (dates, overlap, the default list) are `period.ts`.
 */
const accountingPeriod = catalog(
  'accountingPeriod',
  'accountingPeriods',
  ACCOUNTING_SUBSYSTEM,
  null,
  {
    startDate: field('startDate', {
      type: 'date',
      required: true,
      filterable: true,
    }),
    endDate: field('endDate', {
      type: 'date',
      required: true,
      filterable: true,
    }),
    // `exempted_role`: a role key of the permission system; the one role that still posts in a closed period.
    exemptedRole: field('exemptedRole', { type: 'string', maxLength: 64 }),
  },
  [
    {
      key: 'closedDocuments',
      collection: 'accountingPeriodClosedDocuments',
      title: 'catalogs.lines.closedDocuments',
      fields: {
        documentType: field('documentType', {
          type: 'string',
          maxLength: 64,
          required: true,
        }),
        closed: field('closed', { type: 'boolean', default: false }),
      },
    },
  ],
);

/** The three ways a term sets a date (payment_term.json `due_date_based_on` and `discount_validity_based_on`). */
export const DUE_DATE_BASES = [
  'daysAfterInvoiceDate',
  'daysAfterEndOfInvoiceMonth',
  'monthsAfterEndOfInvoiceMonth',
] as const;
export const DISCOUNT_TYPES = ['percentage', 'amount'] as const;

/**
 * The fields a payment term and a row of a template share (payment_term.json and payment_terms_template_detail.json: the row
 * copies them from its term). `invoicePortion` is a percentage of the invoice; a row's own is required.
 */
const termFields = (row: boolean) => ({
  invoicePortion: field('invoicePortion', {
    type: 'decimal',
    digits: [9, 4],
    min: 0,
    max: 100,
    ...(row ? { required: true } : {}),
  }),
  // payment_term.json `mode_of_payment`: a link to the Mode of Payment catalog (the column held its name until B3b).
  modeOfPayment: link('modeOfPayment'),
  dueDateBasedOn: choice('dueDateBasedOn', DUE_DATE_BASES.map(String), {
    required: row,
  }),
  // A row's credit days and months start at 0 (the rules write it: a number field has no declared default).
  creditDays: field('creditDays', { type: 'integer', min: 0 }),
  creditMonths: field('creditMonths', { type: 'integer', min: 0 }),
  description: field('description', { type: 'text', maxLength: 1000 }),
  discountType: choice('discountType', DISCOUNT_TYPES, {
    default: 'percentage',
    required: false,
  }),
  discount: field('discount', {
    type: 'decimal',
    digits: [18, 4],
    min: 0,
  }),
  discountValidityBasedOn: choice(
    'discountValidityBasedOn',
    DUE_DATE_BASES.map(String),
    { default: 'daysAfterInvoiceDate', required: false },
  ),
  discountValidity: field('discountValidity', { type: 'integer', min: 0 }),
});

/** payment_term.json: the name is `payment_term_name` (unique, autoname `field:payment_term_name`). */
const paymentTerm = catalog(
  'paymentTerm',
  'paymentTerms',
  ACCOUNTING_SUBSYSTEM,
  null,
  termFields(false),
);

/**
 * payment_terms_template.json and its row (payment_terms_template_detail.json): the name is `template_name`; the table is
 * required and its portions add to 100 (`validate_invoice_portion`, payment_terms_template.py 33 to 39).
 */
const paymentTermsTemplate = catalog(
  'paymentTermsTemplate',
  'paymentTermsTemplates',
  ACCOUNTING_SUBSYSTEM,
  null,
  {
    allocatePaymentBasedOnPaymentTerms: field(
      'allocatePaymentBasedOnPaymentTerms',
      { type: 'boolean', default: false },
    ),
  },
  [
    {
      key: 'terms',
      collection: 'paymentTermsTemplateDetails',
      title: 'catalogs.lines.terms',
      fields: { paymentTerm: link('paymentTerm'), ...termFields(true) },
    },
  ],
);

/** The `account_type` values the pickers below narrow the chart to, as ERPNext's `.js` files do (stored in camelCase). */
const types = (...names: string[]) => names.map(camelKey);
const BANK_MODE_ACCOUNT_TYPES = types('Bank', 'Cash', 'Receivable');
/** accounts.js 24 to 30: the account heads of a sales template, and of a purchase template. */
const SALES_TAX_ACCOUNT_TYPES = types('Tax', 'Chargeable', 'Expense Account');
const PURCHASE_TAX_ACCOUNT_TYPES = types(
  'Tax',
  'Chargeable',
  'Income Account',
  'Expenses Included In Valuation',
);
/** item_tax_template.js 6 to 21. */
export const ITEM_TAX_ACCOUNT_TYPES = types(
  'Tax',
  'Chargeable',
  'Income Account',
  'Expense Account',
  'Expenses Included In Valuation',
);

/** bank.json: the name is `bank_name` (autoname `field:bank_name`, unique). */
/**
 * bank.json and bank_transaction_mapping.json (B15, gd2-ngan-hang.md section 1): the table maps a column of a statement file
 * (`fileField`, the text of its heading) to a field of the bank transaction (`bankTransactionField`); the statement import reads it
 * and writes back the mapping the person last used (`update_mapping_db`). Plaid is not made.
 */
export const BANK_TRANSACTION_FIELDS = [
  'date',
  'description',
  'referenceNumber',
  'transactionId',
  'transactionType',
  'deposit',
  'withdrawal',
  'bankPartyName',
  'bankPartyIban',
  'bankPartyAccountNumber',
  'includedFee',
  'excludedFee',
] as const;
const bank = catalog(
  'bank',
  'banks',
  ACCOUNTING_SUBSYSTEM,
  null,
  {
    swiftNumber: field('swiftNumber', { type: 'string', maxLength: 64 }),
    website: field('website', { type: 'string', maxLength: 255 }),
  },
  [
    {
      key: 'bankTransactionMapping',
      collection: 'bankTransactionMappings',
      title: 'catalogs.lines.bankTransactionMapping',
      fields: {
        bankTransactionField: choice(
          'bankTransactionField',
          BANK_TRANSACTION_FIELDS,
        ),
        fileField: field('fileField', {
          type: 'string',
          maxLength: 255,
          required: true,
        }),
      },
    },
  ],
);

/** bank_account_type.json and bank_account_subtype.json: two catalogs of one name each, named by the bank account. */
const bankAccountType = catalog(
  'bankAccountType',
  'bankAccountTypes',
  ACCOUNTING_SUBSYSTEM,
  null,
);
const bankAccountSubtype = catalog(
  'bankAccountSubtype',
  'bankAccountSubtypes',
  ACCOUNTING_SUBSYSTEM,
  null,
);

export const MODE_OF_PAYMENT_TYPES = ['cash', 'bank', 'general'] as const;

/**
 * mode_of_payment.json and its row (mode_of_payment_account.json). `enabled` is the record's `active`; `type` is `modeType` (a
 * property named `type` would be read as the record's own). The value "Phone" is the payment gateway's and is not made. The
 * account of the one company is a row of one (`company` is a fixed value): `validate_repeating_companies`.
 */
const modeOfPayment = catalog(
  'modeOfPayment',
  'modeOfPayments',
  ACCOUNTING_SUBSYSTEM,
  null,
  {
    modeType: choice('modeType', MODE_OF_PAYMENT_TYPES, {
      required: false,
    }),
  },
  [
    {
      key: 'accounts',
      collection: 'modeOfPaymentAccounts',
      title: 'catalogs.lines.modeAccounts',
      fields: {
        // mode_of_payment.js 5 to 15: a ledger account of type Bank, Cash or Receivable that is in use.
        defaultAccount: link('account', {
          key: 'defaultAccount',
          pickWhere: { accountType: BANK_MODE_ACCOUNT_TYPES },
        }),
      },
    },
  ],
);

export const BANK_ACCOUNT_PARTY_TYPES = ['customer', 'supplier'] as const;

/**
 * bank_account.json. `account_name` is the record's name, `disabled` its `active` the other way round, and `company` is a fixed
 * value. `account` is `companyAccount` (its label would clash with the party rows' `account`); the picker narrows to ledger
 * accounts of type Bank (bank_account.js 6 to 13). `party` holds the id of a customer or a supplier by `partyType` (a dynamic
 * link: the rules check it, not the framework). `account_type` and `account_subtype` (B15) name the two catalogs
 * above. Not made: the Plaid fields.
 */
const bankAccount = catalog(
  'bankAccount',
  'bankAccounts',
  ACCOUNTING_SUBSYSTEM,
  // Named `account_name - bank` (bank_account.py:53), so the series issues nothing.
  null,
  {
    bank: link('bank', { required: true }),
    companyAccount: link('account', {
      key: 'companyAccount',
      pickWhere: { accountType: camelKey('Bank') },
    }),
    // The currency of the deposit (docs/design/ngoai-te.md, decision 5); empty is the company's or the ledger account's.
    currency: field('currency', { type: 'string', maxLength: 8 }),
    isDefaultAccount: field('isDefaultAccount', {
      type: 'boolean',
      default: false,
      filterable: true,
    }),
    isCompanyAccount: field('isCompanyAccount', {
      type: 'boolean',
      default: false,
      filterable: true,
    }),
    partyType: choice('partyType', BANK_ACCOUNT_PARTY_TYPES, {
      required: false,
    }),
    party: field('party', {
      type: 'string',
      maxLength: 64,
      filterable: true,
      dynamicLink: {
        typeField: 'partyType',
        targets: BANK_ACCOUNT_PARTY_TYPES,
      },
    }),
    iban: field('iban', { type: 'string', maxLength: 64, searchable: true }),
    bankAccountNo: field('bankAccountNo', {
      type: 'string',
      maxLength: 64,
      searchable: true,
    }),
    branchCode: field('branchCode', { type: 'string', maxLength: 64 }),
    isCreditCard: field('isCreditCard', {
      type: 'boolean',
      default: false,
      filterable: true,
    }),
    // B15 (gd2-ngan-hang.md section 1): the two catalogs above, and the password of a statement file (the PDF path is not made, the
    // column is the table's).
    accountType: link('bankAccountType', { key: 'accountType' }),
    accountSubtype: link('bankAccountSubtype', { key: 'accountSubtype' }),
    statementPassword: field('statementPassword', {
      type: 'string',
      maxLength: 140,
    }),
  },
  undefined,
  undefined,
  bankAccountNaming,
);

export const CHARGE_TYPES = [
  'actual',
  'onNetTotal',
  'onPreviousRowAmount',
  'onPreviousRowTotal',
  'onItemQuantity',
] as const;
export const TAX_CATEGORIES = [
  'valuationAndTotal',
  'valuation',
  'total',
] as const;
export const ADD_DEDUCT = ['add', 'deduct'] as const;

const money = (name: string) =>
  field(name, { type: 'decimal', digits: [18, 2] });

/**
 * The row of a sales or purchase template (sales_taxes_and_charges.json, purchase_taxes_and_charges.json). A template holds the
 * whole row; the invoice's own taxes (and the columns the sum fills: `total`, `netAmount` and the like) are B6. `row_id` is the
 * number of the row it refers to (an integer here; ERPNext keeps it as text). `cost_center` starts as the company's.
 */
const taxLineFields = (purchase: boolean, accountTypes: readonly string[]) => ({
  ...(purchase
    ? {
        category: choice('chargeCategory', TAX_CATEGORIES, {
          default: 'total',
        }),
        addDeductTax: choice('addDeductTax', ADD_DEDUCT, { default: 'add' }),
      }
    : {}),
  chargeType: choice(
    'chargeType',
    CHARGE_TYPES,
    purchase ? { default: 'onNetTotal' } : {},
  ),
  rowId: field('rowId', { type: 'integer', min: 1 }),
  accountHead: link('account', {
    key: 'accountHead',
    required: true,
    pickWhere: { accountType: accountTypes },
  }),
  costCenter: link('costCenter'),
  // sales_taxes_and_charges.json `project`: copied to the invoice's tax row with the rest of the row (the entry of a tax takes the
  // invoice's own project, not this one: `get_gl_dict` reads `doc.project`).
  project: link('project', { late: true }),
  description: field('chargeDescription', {
    type: 'text',
    maxLength: 1000,
    required: true,
  }),
  includedInPrintRate: field('includedInPrintRate', {
    type: 'boolean',
    default: false,
  }),
  rate: field('rate', { type: 'decimal', digits: [9, 4] }),
  taxAmount: money('taxAmount'),
  taxAmountAfterDiscountAmount: money('taxAmountAfterDiscountAmount'),
  total: money('total'),
  includedInPaidAmount: field('includedInPaidAmount', {
    type: 'boolean',
    default: false,
  }),
  netAmount: money('netAmount'),
  setByItemTaxTemplate: field('setByItemTaxTemplate', {
    type: 'boolean',
    default: false,
  }),
  dontRecomputeTax: field('dontRecomputeTax', {
    type: 'boolean',
    default: false,
  }),
  // B16 part 2 ([25] of the 01/GTGT): a purchase tax row that may be deducted; false for a tax that goes to the cost.
  ...(purchase
    ? {
        vatDeductible: field('vatDeductible', {
          type: 'boolean',
          default: true,
        }),
      }
    : {}),
});

/**
 * sales_taxes_and_charges_template.json: `title` is the name (unique: the record's name is `title - company abbreviation`, and
 * there is one company), `disabled` is `active` the other way round, `company` is fixed. `tax_category` is B12 (`late`: the tax category registers after the templates).
 */
const salesTaxesTemplate = catalog(
  'salesTaxesAndChargesTemplate',
  'salesTaxesAndChargesTemplates',
  ACCOUNTING_SUBSYSTEM,
  null,
  {
    isDefault: field('isDefault', {
      type: 'boolean',
      default: false,
      filterable: true,
    }),
    // B12: one template of each tax category (the tax category is registered after the templates).
    taxCategory: link('taxCategory', { late: true }),
  },
  [
    {
      key: 'taxes',
      collection: 'salesTaxesAndCharges',
      title: 'catalogs.lines.taxes',
      fields: taxLineFields(false, SALES_TAX_ACCOUNT_TYPES),
    },
  ],
);

const purchaseTaxesTemplate = catalog(
  'purchaseTaxesAndChargesTemplate',
  'purchaseTaxesAndChargesTemplates',
  ACCOUNTING_SUBSYSTEM,
  null,
  {
    isDefault: field('isDefault', {
      type: 'boolean',
      default: false,
      filterable: true,
    }),
    // B12: one template of each tax category (the tax category is registered after the templates).
    taxCategory: link('taxCategory', { late: true }),
  },
  [
    {
      key: 'taxes',
      collection: 'purchaseTaxesAndCharges',
      title: 'catalogs.lines.taxes',
      fields: taxLineFields(true, PURCHASE_TAX_ACCOUNT_TYPES),
    },
  ],
);

/**
 * How the VAT of an item shows on the sales and purchase lists (accounting.md 12): by rate, exempt, not declared, or (B16 part 2,
 * [34a] of the 01/GTGT) out of the scope of the VAT law.
 */
export const VAT_KINDS = [
  'byRate',
  'exempt',
  'notDeclared',
  'outOfScope',
] as const;

/**
 * item_tax_template.json and its row (item_tax_template_detail.json), with one field ERPNext has not: `vatKind` ("Loại thuế
 * GTGT", accounting.md 12), which keeps "không chịu thuế" and "không kê khai, tính nộp" apart from a rate of 0 %.
 */
const itemTaxTemplate = catalog(
  'itemTaxTemplate',
  'itemTaxTemplates',
  ACCOUNTING_SUBSYSTEM,
  null,
  { vatKind: choice('vatKind', VAT_KINDS, { default: 'byRate' }) },
  [
    {
      key: 'taxes',
      collection: 'itemTaxTemplateDetails',
      title: 'catalogs.lines.itemTaxRates',
      fields: {
        taxType: link('account', {
          key: 'taxType',
          required: true,
          pickWhere: { accountType: ITEM_TAX_ACCOUNT_TYPES },
        }),
        taxRate: field('taxRate', { type: 'decimal', digits: [9, 4] }),
        notApplicable: field('notApplicable', {
          type: 'boolean',
          default: false,
        }),
      },
    },
  ],
);

/**
 * In dependency order: the cost centres, the accounts and the banks name no other catalog, a mode of payment names accounts, a
 * payment term a mode of payment, a template its terms, and no field names the fiscal year.
 */
export const ACCOUNTING_TYPES: readonly DocumentType[] = [
  account,
  costCenter,
  fiscalYear,
  bank,
  bankAccountType,
  bankAccountSubtype,
  modeOfPayment,
  bankAccount,
  paymentTerm,
  paymentTermsTemplate,
  salesTaxesTemplate,
  purchaseTaxesTemplate,
  itemTaxTemplate,
  accountingPeriod,
].map(defineDocumentType);
