import { randomUUID } from 'node:crypto';

import { bankCurrency } from './debt-currency.js';
import type { DatabaseConnection } from '@nocobase/db';

import type {
  DocumentFieldDefinition,
  DocumentType,
  DocumentTypeDefinition,
} from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import {
  allocateRows,
  BT,
  BTP,
  delinkRow,
  knexOf,
  bankPrecision,
  refreshAmounts,
} from './bank-allocation.js';
import { matchParty } from './bank-party-match.js';
import {
  BANK_PAYMENT_COLLECTION,
  BANK_PAYMENT_LINES,
  BANK_ROW_DOCUMENTS,
  BANK_TRANSACTION,
  BANK_TRANSACTION_COLLECTION,
  BANK_TRANSACTION_STATUSES,
  RECONCILIATION_TYPES,
} from './bank-types.js';
import { readCompany } from './company.js';
import { AccountingError } from './errors.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { flag, readCompanyRow, text } from './records.js';
import { readSettings } from './settings.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';

/**
 * The bank transaction (docs/design/accounting-fields/gd2-ngan-hang.md 2; ERPNext accounts/doctype/bank_transaction and
 * bank_transaction_payments; tables in `database/main/migrations/202611291900_accounting_bank.ts`).
 *
 * - One line of a bank statement. It posts nothing: it is matched with vouchers that already did (`bank-reconcile.ts`).
 * - `docstatus` 0, 1, 2 of ERPNext is the lifecycle `draft`, `approved`, `cancelled` here. ERPNext's `status` is
 *   `bankTransactionStatus` (Pending, Settled, Unreconciled, Reconciled, Cancelled): the server alone sets it, as `set_status` does.
 *   `Settled` is in the list and nothing sets it, as in ERPNext.
 * - `company` is no column (one company); `naming_series` is the numbering pattern; `amended_from` is Frappe's own.
 * - The amounts (`allocatedAmount`, `unallocatedAmount`) and the rule marks (`isRuleEvaluated`, `matchedTransactionRule`) are
 *   read-only: the server computes them. Matched rows of an approved transaction are changed by the reconciliation tools only.
 */

const P = 'accounting.bankTransaction';
const field = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({ ...definition, title: `${P}.fields.${name}` });
const money = (name: string, extra: Partial<DocumentFieldDefinition> = {}) =>
  field(name, { type: 'decimal', digits: [21, 9], ...extra });
const choice = (
  name: string,
  values: readonly string[],
  extra: Partial<DocumentFieldDefinition> = {},
) =>
  field(name, {
    type: 'choice',
    options: values.map((value) => ({
      value,
      title: `${P}.options.${name}.${value}`,
    })),
    filterable: true,
    ...extra,
  });

export const BANK_PARTY_TYPES = ['customer', 'supplier'] as const;

/** bank_transaction.json and bank_transaction_payments.json. */
export function createBankTransactionType(
  onStep: NonNullable<DocumentTypeDefinition['onStep']>,
): DocumentType {
  return defineDocumentType({
    key: BANK_TRANSACTION,
    collection: BANK_TRANSACTION_COLLECTION,
    kind: 'document',
    title: `${P}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    // ACC-BTN-.YYYY.-
    numbering: {
      pattern: 'GDNH-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'date',
    },
    fields: {
      date: field('date', { type: 'date', filterable: true }),
      bankTransactionStatus: choice(
        'bankTransactionStatus',
        BANK_TRANSACTION_STATUSES,
        {
          default: 'pending',
        },
      ),
      bankAccount: field('bankAccount', {
        type: 'catalog',
        catalog: 'bankAccount',
        filterable: true,
        // bank_transaction.js: the box offers the company's own bank accounts only (`is_company_account = 1`).
        pickWhere: { isCompanyAccount: true },
      }),
      currency: field('currency', { type: 'string', maxLength: 8 }),
      description: field('description', { type: 'text', searchable: true }),
      referenceNumber: field('referenceNumber', {
        type: 'text',
        searchable: true,
      }),
      transactionId: field('transactionId', {
        type: 'string',
        maxLength: 140,
        filterable: true,
      }),
      allocatedAmount: money('allocatedAmount', { filterable: true }),
      unallocatedAmount: money('unallocatedAmount', { filterable: true }),
      partyType: choice('partyType', BANK_PARTY_TYPES),
      party: field('party', {
        type: 'string',
        maxLength: 64,
        filterable: true,
        dynamicLink: { typeField: 'partyType', targets: BANK_PARTY_TYPES },
      }),
      deposit: money('deposit', { filterable: true }),
      withdrawal: money('withdrawal', { filterable: true }),
      transactionType: field('transactionType', {
        type: 'string',
        maxLength: 140,
      }),
      bankPartyName: field('bankPartyName', { type: 'string', maxLength: 255 }),
      bankPartyIban: field('bankPartyIban', { type: 'string', maxLength: 64 }),
      bankPartyAccountNumber: field('bankPartyAccountNumber', {
        type: 'string',
        maxLength: 64,
      }),
      includedFee: money('includedFee'),
      excludedFee: money('excludedFee'),
      isRuleEvaluated: field('isRuleEvaluated', {
        type: 'boolean',
        default: false,
        filterable: true,
      }),
      matchedTransactionRule: field('matchedTransactionRule', {
        type: 'catalog',
        catalog: 'bankTransactionRule',
        filterable: true,
      }),
    },
    lines: [
      {
        key: BANK_PAYMENT_LINES,
        collection: BANK_PAYMENT_COLLECTION,
        title: `${P}.lines.paymentEntries`,
        fields: {
          paymentDocument: choice('paymentDocument', BANK_ROW_DOCUMENTS),
          paymentEntry: field('paymentEntry', {
            type: 'string',
            maxLength: 64,
          }),
          allocatedAmount: money('allocatedAmount'),
          clearanceDate: field('clearanceDate', { type: 'date' }),
          reconciliationType: choice(
            'reconciliationType',
            RECONCILIATION_TYPES,
            {
              default: 'matched',
            },
          ),
        },
      },
    ],
    onStep,
  });
}

type Row = Record<string, unknown>;

const refuse = (
  reason: ConstructorParameters<typeof AccountingError>[0],
  message: string,
  fieldName?: string,
): never => {
  throw new AccountingError(reason, message, fieldName);
};

/**
 * `handle_excluded_fee` (before_validate): the excluded fee is added to the withdrawal, or taken off the deposit, and becomes an
 * included fee. Returns the values it changed.
 */
export function handleExcludedFee(header: Row): Row {
  const out: Row = {};
  const excluded = numberOf(header.excludedFee);
  if (excluded <= 0) return out;
  const deposit = numberOf(header.deposit);
  const withdrawal = numberOf(header.withdrawal);
  if (deposit > 0 && deposit - excluded < 0)
    refuse(
      'ACCOUNTING_BANK_EXCLUDED_FEE_DEPOSIT',
      'The Excluded Fee is bigger than the Deposit it is deducted from.',
      'excludedFee',
    );
  if (deposit > 0 && withdrawal > 0)
    refuse(
      'ACCOUNTING_BANK_EXCLUDED_FEE_BOTH',
      'Only one of Deposit or Withdrawal should be non-zero when applying an Excluded Fee.',
      'excludedFee',
    );
  if (deposit > 0) out.deposit = deposit - excluded;
  else if (withdrawal >= 0) out.withdrawal = withdrawal + excluded;
  out.includedFee = numberOf(header.includedFee) + excluded;
  out.excludedFee = 0;
  return out;
}

/** `validate_included_fee`: a withdrawal's included fee cannot be more than the withdrawal. */
export function checkIncludedFee(header: Row): void {
  const fee = numberOf(header.includedFee);
  const withdrawal = numberOf(header.withdrawal);
  if (fee && withdrawal && fee > withdrawal)
    refuse(
      'ACCOUNTING_BANK_FEE_BIGGER',
      'Included fee is bigger than the withdrawal itself.',
      'includedFee',
    );
}

/** `validate_duplicate_references`: a voucher is allocated once in a transaction. */
export function checkDuplicateRows(rows: readonly Row[]): void {
  const seen = new Set<string>();
  for (const row of rows) {
    const key = `${String(row.paymentDocument)}|${String(row.paymentEntry)}`;
    if (seen.has(key))
      refuse(
        'ACCOUNTING_BANK_DUPLICATE_VOUCHER',
        `${String(row.paymentDocument)} ${String(row.paymentEntry)} is allocated twice in this Bank Transaction`,
        BANK_PAYMENT_LINES,
      );
    seen.add(key);
  }
}

/** `validate_currency`: the currency of the transaction is the currency of the bank account. */
async function checkCurrency(
  tx: DatabaseConnection,
  header: Row,
): Promise<void> {
  const currency = text(header.currency);
  const bankAccount = text(header.bankAccount);
  if (!currency || !bankAccount) return;
  const company = text((await readCompanyRow(tx)).defaultCurrency) ?? 'VND';
  // The bank account's own currency, else its ledger account's, else the company's.
  const accountCurrency =
    (await bankCurrency(tx, bankAccount, company))?.currency ?? company;
  if (accountCurrency !== currency)
    refuse(
      'ACCOUNTING_BANK_CURRENCY',
      `Transaction currency: ${currency} cannot be different from Bank Account(${bankAccount}) currency: ${accountCurrency}`,
      'currency',
    );
}

const SERVER_FIELDS = [
  'bankTransactionStatus',
  'allocatedAmount',
  'unallocatedAmount',
  'isRuleEvaluated',
  'matchedTransactionRule',
] as const;

/**
 * `before_validate` and `validate` of bank_transaction.py for a draft: the fees, the amounts, the duplicates and the currency; the
 * status is Pending. The server's own fields are never taken from the client.
 */
export function bankTransactionRules(): DocumentRules {
  const strip = (values: Row): void => {
    for (const name of SERVER_FIELDS) delete values[name];
  };
  return {
    beforeCreate: (_context, values) => {
      strip(values);
      return Promise.resolve();
    },
    beforeUpdate: (_context, { values }) => {
      strip(values);
      return Promise.resolve();
    },
    lines: async (context, change) => {
      const header: Row = { ...(change.before ?? {}), ...change.values };
      const sent = change.lines?.[BANK_PAYMENT_LINES];
      let rows: Row[];
      if (sent) rows = sent;
      else if (change.id) {
        const knex = await knexOf(context.tx);
        rows = ((await knex(BTP).where('document_id', change.id)) as Row[]).map(
          (row) => ({
            paymentDocument: row.payment_document,
            paymentEntry: row.payment_entry,
            allocatedAmount: row.allocated_amount,
          }),
        );
      } else rows = [];
      Object.assign(change.values, handleExcludedFee(header));
      const merged: Row = { ...header, ...change.values };
      checkIncludedFee(merged);
      checkDuplicateRows(rows);
      await checkCurrency(context.tx, merged);
      const company = await readCompany(context.tx);
      const precision = await bankPrecision(
        await knexOf(context.tx),
        text(merged.bankAccount),
        precisionOf(company.defaultCurrency),
      );
      const allocated = rows.reduce(
        (sum, row) => sum + numberOf(row.allocatedAmount),
        0,
      );
      change.values.allocatedAmount = roundTo(allocated, precision);
      change.values.unallocatedAmount = roundTo(
        Math.abs(numberOf(merged.withdrawal) - numberOf(merged.deposit)) -
          allocated,
        precision,
      );
      change.values.bankTransactionStatus = 'pending';
    },
  };
}

/**
 * `before_submit` and `on_cancel`: approving gives the rows their allocation and clearance, sets the status and, when party matching
 * is on, guesses the party; cancelling lets every voucher go (their clearance date is cleared) and sets Cancelled. The rows stay.
 */
export async function bankTransactionOnStep(
  tx: DatabaseConnection,
  step: {
    readonly id: string;
    readonly transition: string;
    readonly to: string;
  },
): Promise<void> {
  const knex = await knexOf(tx);
  const company = await readCompany(tx);
  const precision = precisionOf(company.defaultCurrency);
  if (step.to === 'approved') {
    await allocateRows(tx, step.id, precision, randomUUID);
    const settings = await readSettings(tx);
    if (flag(settings.enablePartyMatching)) {
      const row = (await knex(BT).where('id', step.id).first()) as
        Row | undefined;
      if (row && !(text(row.party_type) && text(row.party))) {
        const found = await matchParty(
          knex,
          {
            bankPartyAccountNumber: text(row.bank_party_account_number),
            bankPartyIban: text(row.bank_party_iban),
            bankPartyName: text(row.bank_party_name),
            description: text(row.description),
            deposit: numberOf(row.deposit),
          },
          flag(settings.enableFuzzyMatching),
        ).catch(() => null);
        if (found)
          await knex(BT)
            .where('id', step.id)
            .update({ party_type: found.partyType, party: found.party });
      }
    }
    await refreshAmounts(knex, step.id, precision);
    return;
  }
  if (step.to === 'cancelled') {
    const rows = (await knex(BTP).where('document_id', step.id)) as Row[];
    for (const row of rows)
      await delinkRow(knex, step.id, row, precision, randomUUID);
    await refreshAmounts(knex, step.id, precision);
  }
}

export { BANK_PAYMENT_COLLECTION };
