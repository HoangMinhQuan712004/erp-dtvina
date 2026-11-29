import { catalog, field as catalogField } from '../catalogs/types.js';
import type {
  DocumentFieldDefinition,
  DocumentType,
} from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import {
  BANK_ACCOUNT_BALANCE,
  BANK_TRANSACTION_RULE,
  RULE_BANK_ENTRY_TYPES,
  RULE_CHECKS,
  RULE_CLASSIFICATIONS,
  RULE_TRANSACTION_TYPES,
} from './bank-types.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';

/**
 * The catalogs of the bank part that are not in `types.ts` (the bank account type and subtype are, because the bank account names
 * them): the closing balance of a statement (bank_account_balance.json) and the bank transaction rule with its two tables
 * (bank_transaction_rule.json, bank_transaction_rule_accounts.json, bank_transaction_rule_description_conditions.json). Tables are
 * `database/main/migrations/202611291900_accounting_bank.ts`; a change here needs a new migration. `company` is no column (one company).
 */
const R = 'accounting.bankTransactionRule';
const B = 'accounting.bankAccountBalance';

const make = (
  prefix: string,
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({ ...definition, title: `${prefix}.fields.${name}` });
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
  make(prefix, name, { type: 'catalog', catalog: target, filterable: true, ...extra });

export const RULE_PARTY_TYPES = ['customer', 'supplier'] as const;

/**
 * bank_account_balance.json: the closing balance a statement states, one for each bank account and day. The record's `name` is
 * `<bank account id>|<date>`, which the unique name makes the unique `(bank_account, date)` of `on_doctype_update`; the rule
 * writes it (`bank-balance.ts`). `company` is not a column.
 */
const bankAccountBalance = catalog(
  BANK_ACCOUNT_BALANCE,
  'bankAccountBalances',
  ACCOUNTING_SUBSYSTEM,
  'SDNH',
  {
    // The name is made by the rule from the two fields below, so a client need not send it.
    name: catalogField('name', {
      type: 'string',
      required: false,
      searchable: true,
      filterable: true,
    }),
    bankAccount: link(B, 'bankAccount', 'bankAccount', {
      required: true,
      pickWhere: { isCompanyAccount: true },
    }),
    date: make(B, 'date', { type: 'date', required: true, filterable: true }),
    balance: make(B, 'balance', { type: 'decimal', digits: [21, 9], required: true }),
  },
);
/**
 * bank_transaction_rule.json: `name` is `rule_name`. The two tables are the description conditions (any one true is a match) and the
 * accounts of a multiple account bank entry.
 */
const bankTransactionRule = catalog(
  BANK_TRANSACTION_RULE,
  'bankTransactionRules',
  ACCOUNTING_SUBSYSTEM,
  'LKG',
  {
    transactionType: choice(R, 'transactionType', RULE_TRANSACTION_TYPES, {
      default: 'any',
      required: true,
    }),
    minAmount: make(R, 'minAmount', { type: 'decimal', digits: [21, 9] }),
    maxAmount: make(R, 'maxAmount', { type: 'decimal', digits: [21, 9] }),
    ruleDescription: make(R, 'ruleDescription', { type: 'text' }),
    classifyAs: choice(R, 'classifyAs', RULE_CLASSIFICATIONS, { required: true }),
    account: link(R, 'account', 'account', { pickWhere: { isGroup: false } }),
    partyType: choice(R, 'partyType', RULE_PARTY_TYPES),
    party: make(R, 'party', {
      type: 'string',
      maxLength: 64,
      filterable: true,
      dynamicLink: { typeField: 'partyType', targets: RULE_PARTY_TYPES },
    }),
    priority: make(R, 'priority', { type: 'integer', min: 1, filterable: true }),
    bankEntryType: choice(R, 'bankEntryType', RULE_BANK_ENTRY_TYPES),
  },
  [
    {
      key: 'descriptionRules',
      collection: 'bankTransactionRuleConditions',
      title: `${R}.lines.descriptionRules`,
      fields: {
        check: choice(R, 'check', RULE_CHECKS, { required: true }),
        value: make(R, 'value', { type: 'text', required: true }),
      },
    },
    {
      key: 'accounts',
      collection: 'bankTransactionRuleAccounts',
      title: `${R}.lines.accounts`,
      fields: {
        account: link(R, 'account', 'account', { required: true, pickWhere: { isGroup: false } }),
        partyType: choice(R, 'partyType', RULE_PARTY_TYPES),
        party: make(R, 'party', {
          type: 'string',
          maxLength: 64,
          dynamicLink: { typeField: 'partyType', targets: RULE_PARTY_TYPES },
        }),
        debit: make(R, 'debit', { type: 'string', maxLength: 140 }),
        credit: make(R, 'credit', { type: 'string', maxLength: 140 }),
        userRemark: make(R, 'userRemark', { type: 'text' }),
      },
    },
  ],
);

export const BANK_CATALOGS: readonly DocumentType[] = [
  bankAccountBalance,
  bankTransactionRule,
].map(defineDocumentType);
