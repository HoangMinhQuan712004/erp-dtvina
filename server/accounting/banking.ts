import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRules } from '../documents/rules.js';
import type { BooksSwitch } from '../features/books.js';
import { readCompany } from './company.js';
import { camelKey } from './constants.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import {
  flag,
  merged,
  otherRowHas,
  readAccount,
  rowOf,
  text,
} from './records.js';

/**
 * The rules of the banks, the bank accounts and the modes of payment (docs/design/accounting-fields/khai-bao.md: Bank, Bank
 * Account, Mode of Payment and its account row), ported from ERPNext's own doctype classes; each comment names the file and
 * lines it follows. erp2 has one company, so `company` is no column and a mode of payment holds at most one account row.
 * Not made: deleting a bank or bank account's contacts and addresses (bank.py 36 to 37, bank_account.py 56 to 60: erp2 keeps no
 * address or contact apart from its parties), the POS profile check (mode_of_payment.py 71 to 83: no POS).
 */

async function assertNameFree(
  tx: DatabaseConnection,
  table: string,
  name: string | null,
  exceptId: string | undefined,
  reason: AccountingErrorReason,
): Promise<void> {
  if (!name) return;
  if (await otherRowHas(tx, table, { name }, exceptId))
    throw new AccountingError(
      reason,
      `The name ${name} is already used.`,
      'name',
    );
}

/** bank.json: autoname `field:bank_name`, so a bank's name is its key. */
export function bankRules(): DocumentRules {
  return {
    beforeCreate: async ({ tx }, values) => {
      await assertNameFree(
        tx,
        'banks',
        text(values.name),
        undefined,
        'ACCOUNTING_BANK_NAME_TAKEN',
      );
    },
    beforeUpdate: async ({ tx }, { id, values }) => {
      if ('name' in values)
        await assertNameFree(
          tx,
          'banks',
          text(values.name),
          id,
          'ACCOUNTING_BANK_NAME_TAKEN',
        );
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------- modes of payment

/** mode_of_payment.js 5 to 15: the account types a mode of payment may name. */
const MODE_ACCOUNT_TYPES = ['Bank', 'Cash', 'Receivable'].map(camelKey);

/**
 * mode_of_payment.py 29 to 69: one account row per company (`validate_repeating_companies`, 34 to 41) and each account a ledger
 * account of type Bank, Cash or Receivable that is not disabled (`validate_accounts`, 43 to 69). `company` matching the account's
 * is vacuous with one company. The name is the key (autoname `field:mode_of_payment`).
 */
export function modeOfPaymentRules(): DocumentRules {
  return {
    beforeCreate: async ({ tx }, values) => {
      await assertNameFree(
        tx,
        'modeOfPayments',
        text(values.name),
        undefined,
        'ACCOUNTING_MODE_NAME_TAKEN',
      );
    },
    beforeUpdate: async ({ tx }, { id, values }) => {
      if ('name' in values)
        await assertNameFree(
          tx,
          'modeOfPayments',
          text(values.name),
          id,
          'ACCOUNTING_MODE_NAME_TAKEN',
        );
    },
    lines: async ({ tx }, { lines }) => {
      const rows = lines?.accounts;
      if (!rows) return;
      if (rows.length > 1)
        throw new AccountingError(
          'ACCOUNTING_MODE_ACCOUNT_DUPLICATE',
          'Same Company is entered more than once.',
          'lines.accounts.1',
        );
      for (const [index, row] of rows.entries()) {
        const path = `lines.accounts.${index}.defaultAccount`;
        const id = text(row.defaultAccount);
        const account = id ? await readAccount(tx, id) : undefined;
        // A missing account is the framework's REF_NOT_FOUND, raised after the rules.
        if (!account) continue;
        if (
          account.isGroup ||
          !MODE_ACCOUNT_TYPES.includes(account.accountType ?? '')
        )
          throw new AccountingError(
            'ACCOUNTING_MODE_ACCOUNT_INVALID',
            `Row ${index + 1}: Account ${account.name} must be a ledger account of type Bank, Cash or Receivable.`,
            path,
          );
        if (!account.active)
          throw new AccountingError(
            'ACCOUNTING_MODE_ACCOUNT_INVALID',
            `Row ${index + 1}: Account ${account.name} is disabled.`,
            path,
          );
      }
    },
  };
}

/**
 * mode_of_payment.py 86 to 88, `validate_enabled_mode_of_payment`: a disabled mode of payment cannot be used in a document.
 * The payment documents (B7) call it; a link field already refuses a disabled record (`REF_INACTIVE`), this is for a value
 * that arrives by another way.
 */
export async function assertModeOfPaymentEnabled(
  tx: DatabaseConnection,
  id: string | null | undefined,
): Promise<void> {
  if (!id) return;
  const row = await rowOf(tx, 'modeOfPayments', id, ['name', 'active']);
  if (row && !flag(row.active))
    throw new AccountingError(
      'ACCOUNTING_MODE_DISABLED',
      `Mode of Payment ${String(row.name)} is disabled.`,
      'modeOfPayment',
    );
}

// ---------------------------------------------------------------------------------------------------------------- bank accounts

/**
 * The IBAN check frappe's `validate_iban` makes on a Data field of options IBAN: spaces dropped, upper case, two letters, two
 * digits and 11 to 30 letters or digits (the standard's range), and the ISO 13616 checksum (the number with the first four
 * characters moved to the end, letters as 10 to 35, leaves 1 modulo 97). The length each country fixes is not checked.
 */
export function isValidIban(value: string): boolean {
  const iban = value.replace(/\s+/gu, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/u.test(iban)) return false;
  const digits = [...`${iban.slice(4)}${iban.slice(0, 4)}`]
    .map((char) => (/\d/u.test(char) ? char : String(char.charCodeAt(0) - 55)))
    .join('');
  let remainder = 0;
  for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  return remainder === 1;
}

const PARTY_TABLES: Readonly<Record<string, string>> = {
  customer: 'customers',
  supplier: 'suppliers',
};

/**
 * Clears the default flag of the bank accounts of the same side (bank_account.py 95 to 111, `update_default_bank_account`): the
 * same party type, party and company-account flag, apart from this one. A missing party type or party matches a missing one.
 */
async function clearOtherDefaults(
  tx: DatabaseConnection,
  exceptId: string | undefined,
  all: Record<string, unknown>,
): Promise<void> {
  let query = tx.query
    .updateTable('bankAccounts')
    .set({ isDefaultAccount: false })
    .where('isDefaultAccount', '=', true)
    .where('isCompanyAccount', '=', flag(all.isCompanyAccount));
  const partyType = text(all.partyType);
  const party = text(all.party);
  query = partyType
    ? query.where('partyType', '=', partyType)
    : query.where('partyType', 'is', null);
  query = party
    ? query.where('party', '=', party)
    : query.where('party', 'is', null);
  if (exceptId) query = query.where('id', '!=', exceptId);
  await query.execute();
}

async function checkBankAccount(
  tx: DatabaseConnection,
  id: string | undefined,
  before: Record<string, unknown> | undefined,
  values: Record<string, unknown>,
  booksOff = false,
): Promise<void> {
  const all = merged(before, values);
  // bank_account.py 42 `autoname`: the record is "<account name> - <bank>", so the pair is its key.
  const name = text(all.name);
  const bank = text(all.bank);
  if (
    name &&
    bank &&
    (await otherRowHas(tx, 'bankAccounts', { name, bank }, id))
  )
    throw new AccountingError(
      'ACCOUNTING_BANK_ACCOUNT_NAME_TAKEN',
      `A bank account named ${name} already exists at this bank.`,
      'name',
    );
  const iban = text(all.iban);
  if (iban && !isValidIban(iban))
    throw new AccountingError(
      'ACCOUNTING_BANK_ACCOUNT_IBAN',
      `${iban} is not a valid IBAN.`,
      'iban',
    );
  // The party is a dynamic link (`party` names a record of `party_type`): a party needs its type and must exist.
  const partyType = text(all.partyType);
  const party = text(all.party);
  if (party && !partyType)
    throw new AccountingError(
      'ACCOUNTING_BANK_ACCOUNT_PARTY',
      'Choose the party type.',
      'partyType',
    );
  if (partyType && party) {
    const found = await rowOf(tx, PARTY_TABLES[partyType], party, ['id']);
    if (!found)
      throw new AccountingError(
        'ACCOUNTING_BANK_ACCOUNT_PARTY',
        `The ${partyType} ${party} does not exist.`,
        'party',
      );
  }
  // bank_account.py 66 to 93, `validate_is_company_account` and `validate_account`.
  // With Kế toán off no ledger account is asked for: the bank account stays without one.
  const unlinked = booksOff && !text(all.companyAccount);
  if (flag(all.isCompanyAccount) && !unlinked) {
    const ledger = text(all.companyAccount);
    if (!ledger)
      throw new AccountingError(
        'ACCOUNTING_BANK_ACCOUNT_LEDGER_REQUIRED',
        'Company Account is mandatory.',
        'companyAccount',
      );
    const account = await readAccount(tx, ledger);
    if (account) {
      if (account.isGroup || account.accountType !== camelKey('Bank'))
        throw new AccountingError(
          'ACCOUNTING_BANK_ACCOUNT_LEDGER_INVALID',
          `Account ${account.name} must be a non-group account of type Bank.`,
          'companyAccount',
        );
      if (await ledgerTaken(tx, ledger, account, text(all.currency), id))
        throw new AccountingError(
          'ACCOUNTING_BANK_ACCOUNT_LEDGER_USED',
          `The account ${account.name} is already used by another bank account.`,
          'companyAccount',
        );
    }
  }
  const currency = text(all.currency);
  if (currency) await checkOwnCurrency(tx, currency, text(all.companyAccount));
  if (flag(all.isDefaultAccount)) await clearOtherDefaults(tx, id, all);
}

/** The currency is one that is in use; a ledger account kept in another currency takes that currency only. */
async function checkOwnCurrency(
  tx: DatabaseConnection,
  currency: string,
  ledger: string | null,
): Promise<void> {
  const found = await tx.query
    .selectFrom('currencies')
    .select(['id'])
    .where('code', '=', currency)
    .where('active', '=', true)
    .executeTakeFirst();
  const company = (await readCompany(tx)).defaultCurrency;
  const declared = ledger
    ? (await readAccount(tx, ledger))?.accountCurrency
    : null;
  if (
    (currency !== company && !found) ||
    (declared && declared !== company && declared !== currency)
  )
    throw new AccountingError(
      'ACCOUNTING_BANK_ACCOUNT_CURRENCY',
      `The bank account cannot be in ${currency}.`,
      'currency',
    );
}

/**
 * One ledger account takes one bank account of each currency: a dollar account stands on 112 beside the dong one, without a
 * sub-account.
 */
async function ledgerTaken(
  tx: DatabaseConnection,
  ledger: string,
  account: { readonly accountCurrency?: string | null },
  chosen: string | null,
  self: string | undefined,
): Promise<boolean> {
  const rows = await tx.query
    .selectFrom('bankAccounts')
    .select(['id', 'currency'])
    .where('companyAccount', '=', ledger)
    .execute<{ id: unknown; currency: unknown }>();
  const fallback =
    account.accountCurrency || (await readCompany(tx)).defaultCurrency;
  const own = chosen ?? fallback;
  return rows.some(
    (row) =>
      String(row.id) !== self && (text(row.currency) ?? fallback) === own,
  );
}

/**
 * bank_account.py: the company account needs its ledger account, which is a ledger account of type Bank used by no other bank
 * account (66 to 93); a default account is the only default of its party and side (95 to 111); disabling one takes its default
 * flag away (96 to 97).
 */
export function bankAccountRules(books?: BooksSwitch): DocumentRules {
  return {
    beforeCreate: async ({ tx }, values) => {
      await checkBankAccount(
        tx,
        undefined,
        undefined,
        values,
        await books?.booksOff(tx),
      );
    },
    beforeUpdate: async ({ tx }, { id, before, values }) => {
      await checkBankAccount(tx, id, before, values, await books?.booksOff(tx));
    },
    beforeActive: async ({ tx }, { id, active }) => {
      if (!active)
        await tx.query
          .updateTable('bankAccounts')
          .set({ isDefaultAccount: false })
          .where('id', '=', id)
          .execute();
    },
  };
}

/**
 * A customer or a supplier that a bank account names cannot be deleted: the bank account's `party` is a dynamic link, which
 * Frappe's delete check follows (`check_if_doc_is_dynamically_linked`).
 */
export async function assertNoBankAccountOf(
  tx: DatabaseConnection,
  partyType: 'customer' | 'supplier',
  id: string,
): Promise<void> {
  if (
    await otherRowHas(tx, 'bankAccounts', { partyType, party: id }, undefined)
  )
    throw new AccountingError(
      'ACCOUNTING_PARTY_HAS_BANK_ACCOUNT',
      'A bank account names this party.',
    );
}
