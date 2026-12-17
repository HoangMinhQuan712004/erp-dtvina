import { catalog, field as catalogField } from '../catalogs/types.js';
import type {
  DocumentFieldDefinition,
  DocumentType,
  DocumentTypeDefinition,
} from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';

/**
 * The foreign currency part of the accounting module (B17, docs/design/accounting-fields/gd3-ngoai-te.md; ERPNext
 * accounts/doctype/currency_exchange, exchange_rate_revaluation, finance_book, bank_guarantee, and `Currency` of Frappe). Names and
 * declarations only: the rules are in `fx-rules.ts`, `revaluation.ts` and `bank-guarantee.ts`. Tables are
 * `database/main/migrations/202611300010_accounting_foreign_currency.ts`; a change here needs a new migration. `company` is no column
 * (one company); `amended_from` is not made (a wrong voucher is cancelled and made again); `naming_series` is the numbering pattern.
 */

export const CURRENCY = 'currency';
export const CURRENCY_EXCHANGE = 'currencyExchange';
export const FINANCE_BOOK = 'financeBook';
export const EXCHANGE_RATE_REVALUATION = 'exchangeRateRevaluation';
export const BANK_GUARANTEE = 'bankGuarantee';

export const REVALUATION_COLLECTION = 'exchangeRateRevaluations';
export const REVALUATION_ACCOUNTS = 'accounts';
export const REVALUATION_ACCOUNTS_COLLECTION =
  'exchangeRateRevaluationAccounts';

/** `auto_err_frequency` of the company: how often the revaluation makes itself. */
export const REVALUATION_FREQUENCIES = ['daily', 'weekly', 'monthly'] as const;
export type RevaluationFrequency = (typeof REVALUATION_FREQUENCIES)[number];

export const BG_TYPES = ['receiving', 'providing'] as const;

const MONEY: readonly [number, number] = [21, 9];

/**
 * currency.json `number_format` options, in order (the first, blank, is "not set": the system default). The value is a name; the
 * title of each is the format of Frappe it stands for (`#,###.##`), the same text in every language.
 */
export const NUMBER_FORMATS = [
  'commaDot2',
  'dotComma2',
  'spaceDot2',
  'spaceComma2',
  'apostropheDot2',
  'commaSpaceDot2',
  'indian',
  'commaDot3',
  'dot0',
  'comma0',
] as const;

const make = (
  prefix: string,
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({
  ...definition,
  title: `${prefix}.fields.${name}`,
});
const money = (
  prefix: string,
  name: string,
  extra: Partial<DocumentFieldDefinition> = {},
): DocumentFieldDefinition =>
  make(prefix, name, { type: 'decimal', digits: MONEY, ...extra });
const choice = (
  prefix: string,
  name: string,
  values: readonly string[],
  extra: Partial<DocumentFieldDefinition> = {},
): DocumentFieldDefinition =>
  make(prefix, name, {
    type: 'choice',
    options: values.map((value) => ({
      value,
      title: `${prefix}.options.${name}.${value}`,
    })),
    filterable: true,
    ...extra,
  });
const link = (
  prefix: string,
  name: string,
  target: string,
  extra: Partial<DocumentFieldDefinition> = {},
): DocumentFieldDefinition =>
  make(prefix, name, {
    type: 'catalog',
    catalog: target,
    filterable: true,
    ...extra,
  });

const C = 'accounting.currency';
const X = 'accounting.currencyExchange';
const F = 'accounting.financeBook';
const R = 'accounting.exchangeRateRevaluation';
const G = 'accounting.bankGuarantee';

/**
 * The Currency of Frappe (the ERPNext folder does not hold it): the record's `name` is the ISO 4217 code, `active` is `enabled`.
 * The digits of an amount in the currency come from its `numberFormat` (`get_precision_from_currency_format`), which `precisionOf` reads;
 * the VND row carries `#.###`, which is none.
 */
const currency = catalog(CURRENCY, 'currencies', ACCOUNTING_SUBSYSTEM, null, {
  // The name is the ISO code, so the screens call it "Mã tiền tệ" (U-B17); the rule checks it is three capital letters.
  name: make(C, 'name', {
    type: 'string',
    required: true,
    searchable: true,
    filterable: true,
  }),
  currencyName: make(C, 'currencyName', {
    type: 'string',
    maxLength: 140,
    searchable: true,
  }),
  symbol: make(C, 'symbol', { type: 'string', maxLength: 16 }),
  symbolOnRight: make(C, 'symbolOnRight', { type: 'boolean', default: false }),
  // currency.json `number_format`: the ten formats of Frappe (the option's title is the format itself).
  numberFormat: make(C, 'numberFormat', {
    type: 'choice',
    options: NUMBER_FORMATS.map((value) => ({
      value,
      title: `${C}.options.numberFormat.${value}`,
    })),
  }),
  fraction: make(C, 'fraction', { type: 'string', maxLength: 32 }),
  fractionUnits: make(C, 'fractionUnits', { type: 'integer', min: 1 }),
  smallestFractionValue: money(C, 'smallestFractionValue', {
    filterable: false,
  }),
});

/**
 * currency_exchange.json. `name` is `<date>-<from>-<to>[-<purpose>]` (`autoname`, currency_exchange.py:26), which the unique name makes
 * the unique key of the record; the rule writes it. The three keys are set once.
 */
const currencyExchange = catalog(
  CURRENCY_EXCHANGE,
  'currencyExchanges',
  ACCOUNTING_SUBSYSTEM,
  'TG',
  {
    // The name is made by the rule from the three fields below, so a client need not send it.
    name: catalogField('name', {
      type: 'string',
      required: false,
      searchable: true,
      filterable: true,
    }),
    date: make(X, 'date', { type: 'date', filterable: true }),
    fromCurrency: make(X, 'fromCurrency', {
      type: 'string',
      maxLength: 8,
      required: true,
      filterable: true,
    }),
    toCurrency: make(X, 'toCurrency', {
      type: 'string',
      maxLength: 8,
      required: true,
      filterable: true,
    }),
    exchangeRate: money(X, 'exchangeRate', {
      required: true,
      filterable: true,
    }),
    forBuying: make(X, 'forBuying', {
      type: 'boolean',
      default: true,
      filterable: true,
    }),
    forSelling: make(X, 'forSelling', {
      type: 'boolean',
      default: true,
      filterable: true,
    }),
  },
);

/** finance_book.json: one field, the name (`finance_book_name`). */
const financeBook = catalog(
  FINANCE_BOOK,
  'financeBooks',
  ACCOUNTING_SUBSYSTEM,
  null,
  {},
);

export const FX_CATALOGS: readonly DocumentType[] = [
  currency,
  currencyExchange,
  financeBook,
].map((definition) => defineDocumentType(definition));

const lineDecimal = (
  name: string,
  extra: Partial<DocumentFieldDefinition> = {},
) => money(R, name, extra);

/** exchange_rate_revaluation.json and exchange_rate_revaluation_account.json: the document that is approved and cancelled. */
export function createExchangeRateRevaluationType(
  onStep?: NonNullable<DocumentTypeDefinition['onStep']>,
): DocumentType {
  return defineDocumentType({
    key: EXCHANGE_RATE_REVALUATION,
    collection: REVALUATION_COLLECTION,
    kind: 'document',
    title: `${R}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    // ACC-ERR-.YYYY.-.#####
    numbering: {
      pattern: 'DGL-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'postingDate',
    },
    fields: {
      postingDate: make(R, 'postingDate', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      gainLossUnbooked: money(R, 'gainLossUnbooked'),
      gainLossBooked: money(R, 'gainLossBooked'),
      totalGainLoss: money(R, 'totalGainLoss', { filterable: true }),
      roundingLossAllowance: money(R, 'roundingLossAllowance'),
    },
    lines: [
      {
        key: REVALUATION_ACCOUNTS,
        collection: REVALUATION_ACCOUNTS_COLLECTION,
        title: `${R}.lines.accounts`,
        fields: {
          account: link(R, 'account', 'account', {
            required: true,
            pickWhere: { isGroup: false },
          }),
          partyType: choice(R, 'partyType', ['customer', 'supplier']),
          party: make(R, 'party', {
            type: 'string',
            maxLength: 64,
            dynamicLink: {
              typeField: 'partyType',
              targets: ['customer', 'supplier'],
            },
          }),
          accountCurrency: make(R, 'accountCurrency', {
            type: 'string',
            maxLength: 8,
          }),
          balanceInAccountCurrency: lineDecimal('balanceInAccountCurrency'),
          currentExchangeRate: lineDecimal('currentExchangeRate'),
          balanceInBaseCurrency: lineDecimal('balanceInBaseCurrency'),
          newExchangeRate: lineDecimal('newExchangeRate', { required: true }),
          newBalanceInBaseCurrency: lineDecimal('newBalanceInBaseCurrency'),
          gainLoss: lineDecimal('gainLoss'),
          zeroBalance: make(R, 'zeroBalance', {
            type: 'boolean',
            default: false,
          }),
          newBalanceInAccountCurrency: lineDecimal(
            'newBalanceInAccountCurrency',
          ),
          // The deposit of a row (TT99 1.5.1: by the bank that holds it), the mark of prepaid money (not a monetary item
          // unless it will surely come back) and the part of a receivable already provided for, in its currency (not revalued).
          bankAccount: link(R, 'bankAccount', 'bankAccount'),
          isAdvance: make(R, 'isAdvance', { type: 'boolean', default: false }),
          provisionedAmount: lineDecimal('provisionedAmount'),
        },
      },
    ],
    ...(onStep ? { onStep } : {}),
  });
}

/**
 * bank_guarantee.json: a book of the letters of guarantee, which posts nothing. The reference to a sales or purchase order
 * (`reference_doctype`, `reference_docname`) is not made: ERPNext allows only the orders, erp2 has none yet, and the coordinator's
 * decision 7 forbids standing the invoices in for them. `end_date` is made by the server (`start_date + validity - 1`).
 */
export function createBankGuaranteeType(
  onStep?: NonNullable<DocumentTypeDefinition['onStep']>,
): DocumentType {
  return defineDocumentType({
    key: BANK_GUARANTEE,
    collection: 'bankGuarantees',
    kind: 'document',
    title: `${G}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    // ACC-BG-.YYYY.-.#####
    numbering: {
      pattern: 'BL-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'startDate',
    },
    fields: {
      bgType: choice(G, 'bgType', BG_TYPES, { required: true }),
      customer: link(G, 'customer', 'customer'),
      supplier: link(G, 'supplier', 'supplier'),
      project: link(G, 'project', 'project'),
      amount: money(G, 'amount', { required: true, filterable: true }),
      startDate: make(G, 'startDate', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      validity: make(G, 'validity', { type: 'integer', min: 0 }),
      endDate: make(G, 'endDate', { type: 'date', filterable: true }),
      bank: link(G, 'bank', 'bank'),
      bankAccount: link(G, 'bankAccount', 'bankAccount'),
      account: link(G, 'account', 'account'),
      bankAccountNo: make(G, 'bankAccountNo', {
        type: 'string',
        maxLength: 64,
      }),
      iban: make(G, 'iban', { type: 'string', maxLength: 64 }),
      branchCode: make(G, 'branchCode', { type: 'string', maxLength: 64 }),
      swiftNumber: make(G, 'swiftNumber', { type: 'string', maxLength: 64 }),
      moreInformation: make(G, 'moreInformation', { type: 'text' }),
      bankGuaranteeNumber: make(G, 'bankGuaranteeNumber', {
        type: 'string',
        maxLength: 140,
        searchable: true,
        filterable: true,
      }),
      nameOfBeneficiary: make(G, 'nameOfBeneficiary', {
        type: 'string',
        maxLength: 140,
        searchable: true,
      }),
      marginMoney: money(G, 'marginMoney'),
      charges: money(G, 'charges'),
      fixedDepositNumber: make(G, 'fixedDepositNumber', {
        type: 'string',
        maxLength: 140,
      }),
    },
    ...(onStep ? { onStep } : {}),
  });
}

export const FINANCE_BOOK_TITLE = F;
