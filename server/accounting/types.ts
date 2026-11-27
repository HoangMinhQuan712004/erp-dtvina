import { catalog, choice, field, link, treeOf } from '../catalogs/types.js';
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
 * account.json. The chart is a tree with a root per root type (`multiRoot`), made by the chart loader only: a person adds
 * accounts below a group (`ACCOUNTING_ACCOUNT_PARENT_REQUIRED`).
 */
const account = catalog(
  'account',
  'accounts',
  ACCOUNTING_SUBSYSTEM,
  'TK',
  {
    accountNumber: field('accountNumber', {
      type: 'string',
      maxLength: 140,
      searchable: true,
      filterable: true,
    }),
    // `root_type` and `report_type` are read-only on ERPNext's form: they follow the parent (account.py 169 to 200), so a
    // value sent is replaced by the rule, and only the loader sets a root's.
    rootType: optionalChoice('rootType', ROOT_TYPES),
    reportType: optionalChoice('reportType', REPORT_TYPES),
    accountCurrency: field('accountCurrency', {
      type: 'string',
      maxLength: 8,
      filterable: true,
    }),
    accountType: optionalChoice('accountType', ACCOUNT_TYPES),
    taxRate: field('taxRate', { type: 'decimal', digits: [9, 4] }),
    freezeAccount: choice('freezeAccount', FREEZE_NAMES.map(camelKey), {
      default: 'no',
      required: false,
    }),
    balanceMustBe: optionalChoice('balanceMustBe', BALANCE_NAMES.map(camelKey)),
  },
  undefined,
  treeOf('account', { multiRoot: true }),
);

/** cost_center.json. */
const costCenter = catalog(
  'costCenter',
  'costCenters',
  ACCOUNTING_SUBSYSTEM,
  'BP',
  {
    costCenterNumber: field('costCenterNumber', {
      type: 'string',
      maxLength: 140,
      searchable: true,
      filterable: true,
    }),
  },
  undefined,
  treeOf('costCenter', { multiRoot: true }),
);

/**
 * fiscal_year.json: `year` is the record's `name`, the dates and the short-year flag are set once (the rules),
 * `autoCreated` is set by the schedule only.
 */
const fiscalYear = catalog(
  'fiscalYear',
  'fiscalYears',
  ACCOUNTING_SUBSYSTEM,
  'NTC',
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
  },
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
  // TODO(B3b): becomes `link('modeOfPayment')` when the Mode of Payment catalog exists; the column is the same.
  modeOfPayment: field('modeOfPayment', { type: 'string', maxLength: 64 }),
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
  'DK',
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
  'MDK',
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

/**
 * In dependency order: the cost centres, the accounts and the payment terms name no other catalog, the template names the
 * terms, and no field names the fiscal year.
 */
export const ACCOUNTING_TYPES: readonly DocumentType[] = [
  account,
  costCenter,
  fiscalYear,
  paymentTerm,
  paymentTermsTemplate,
].map(defineDocumentType);
