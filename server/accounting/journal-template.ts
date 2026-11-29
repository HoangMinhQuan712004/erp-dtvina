import type { DatabaseConnection } from '@nocobase/db';

import { catalog, choice, field, link } from '../catalogs/types.js';
import type { DocumentType } from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import { readCompany } from './company.js';
import { dimensionFields } from './dimension-types.js';
import { AccountingError } from './errors.js';
import { JOURNAL_PARTY_TYPES } from './journal-types.js';
import { readAccount, text } from './records.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';

/**
 * The journal entry template (docs/design/accounting-fields/gd2-nhac-no-lap-lai-bao-cao.md 3; ERPNext
 * `accounts/doctype/journal_entry_template` and the "From Template" of `journal_entry.js`; tables in
 * `database/main/migrations/202611291900_accounting_journal_template.ts`).
 *
 * - The template is a catalog: a title (`name`, ERPNext `template_title`), the entry type, `isOpening`, `multiCurrency` and account
 *   rows (account, party type and party, cost centre, project). It carries no amount and posts nothing.
 * - `validate` (journal_entry_template.py:46): `validate_party` — a party type only on a receivable or payable account, a party only
 *   with a party type. `validate_account_company` is not made: one company.
 * - "From Template" (journal_entry.js:109) is {@link fillFromTemplate}: the entry's header cells and the account rows, the old rows
 *   replaced. It makes values; the entry is saved through `POST /api/documents/journalEntry` as any entry, so every rule of an entry
 *   (the opening entry's `isOpening`, the balance, the periods) applies to what comes out of a template, not to the template.
 * - The 13 entry types are the list of `journal_entry_template.json`; the party types are the two an erp2 entry has (customer,
 *   supplier), where ERPNext's field is any DocType.
 */

export const JOURNAL_TEMPLATE_TYPE = 'journalEntryTemplate';
export const JOURNAL_TEMPLATE_COLLECTION = 'journalEntryTemplates';
export const JOURNAL_TEMPLATE_LINES = 'accounts';

/** `voucher_type` options of journal_entry_template.json, in its order. */
export const TEMPLATE_VOUCHER_TYPES = [
  'journalEntry',
  'interCompanyJournalEntry',
  'bankEntry',
  'cashEntry',
  'creditCardEntry',
  'debitNote',
  'creditNote',
  'contraEntry',
  'exciseEntry',
  'writeOffEntry',
  'openingEntry',
  'depreciationEntry',
  'exchangeRateRevaluation',
] as const;

const T = 'accounting.journalEntryTemplate';
const own = (
  name: string,
  definition: Parameters<typeof field>[1],
): ReturnType<typeof field> => ({ ...definition, title: `${T}.fields.${name}` });

const templateDeclared = catalog(
  JOURNAL_TEMPLATE_TYPE,
  JOURNAL_TEMPLATE_COLLECTION,
  ACCOUNTING_SUBSYSTEM,
  'MPK',
  {
    voucherType: {
      ...choice('voucherType', TEMPLATE_VOUCHER_TYPES, {
        default: 'journalEntry',
      }),
      title: `${T}.fields.voucherType`,
      options: TEMPLATE_VOUCHER_TYPES.map((value) => ({
        value,
        title: `${T}.options.voucherType.${value}`,
      })),
    },
    isOpening: own('isOpening', {
      type: 'boolean',
      default: false,
      filterable: true,
    }),
    multiCurrency: own('multiCurrency', { type: 'boolean', default: false }),
  },
  [
    {
      key: JOURNAL_TEMPLATE_LINES,
      collection: 'journalEntryTemplateAccounts',
      title: `${T}.lines.accounts`,
      fields: {
        account: {
          ...link('account', {
            key: 'account',
            required: true,
            pickWhere: { isGroup: false },
          }),
          title: `${T}.fields.account`,
        },
        partyType: {
          ...choice('partyType', JOURNAL_PARTY_TYPES, { required: false }),
          title: `${T}.fields.partyType`,
          required: false,
          options: JOURNAL_PARTY_TYPES.map((value) => ({
            value,
            title: `${T}.options.partyType.${value}`,
          })),
        },
        party: own('party', {
          type: 'string',
          maxLength: 64,
          dynamicLink: { typeField: 'partyType', targets: JOURNAL_PARTY_TYPES },
        }),
        costCenter: {
          ...link('costCenter', {
            key: 'costCenter',
            pickWhere: { isGroup: false },
          }),
          title: `${T}.fields.costCenter`,
        },
        project: dimensionFields().project,
      },
    },
  ],
);

export const JOURNAL_TEMPLATE_DECLARED: DocumentType =
  defineDocumentType(templateDeclared);

type Row = Record<string, unknown>;

/** `validate_party` (journal_entry_template.py:63): a party type only for a receivable or payable account; a party needs its type. */
export function journalTemplateRules(): DocumentRules {
  return {
    lines: async (context, change) => {
      const rows = change.lines?.[JOURNAL_TEMPLATE_LINES];
      if (!rows) return;
      for (const [index, row] of rows.entries()) {
        const path = `lines.${JOURNAL_TEMPLATE_LINES}.${index}`;
        const partyType = text(row.partyType);
        if (partyType) {
          const account = await readAccount(context.tx, String(row.account));
          if (
            !account ||
            (account.accountType !== 'receivable' &&
              account.accountType !== 'payable')
          )
            throw new AccountingError(
              'ACCOUNTING_JET_PARTY_TYPE',
              `Row ${index + 1}: Party Type and Party can only be set for Receivable / Payable account.`,
              `${path}.partyType`,
              { line: index + 1 },
            );
        }
        if (text(row.party) && !partyType)
          throw new AccountingError(
            'ACCOUNTING_JET_PARTY',
            `Row ${index + 1}: Please select the Party Type before the Party.`,
            `${path}.partyType`,
            { line: index + 1 },
          );
      }
    },
  };
}

/**
 * "From Template" of the journal entry (journal_entry.js:109): `voucher_type`, `is_opening` and `multi_currency` of the template, and
 * its rows as the entry's rows. An opening entry is always opening (journal_entry.py:142, the same rule the entry applies on save).
 * The caller saves the answer through `POST /api/documents/journalEntry`.
 */
export async function fillFromTemplate(
  tx: DatabaseConnection,
  id: string,
): Promise<{ values: Row; lines: { accounts: Row[] } } | null> {
  const template = await tx.query
    .selectFrom(JOURNAL_TEMPLATE_COLLECTION)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!template) return null;
  const rows = await tx.query
    .selectFrom('journalEntryTemplateAccounts')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  const voucherType = String(template.voucherType);
  return {
    values: {
      voucherType,
      isOpening: voucherType === 'openingEntry' ? true : Boolean(template.isOpening),
      multiCurrency: Boolean(template.multiCurrency),
      fromTemplate: id,
    },
    lines: {
      accounts: rows.map((row) => ({
        account: row.account,
        ...(text(row.partyType) ? { partyType: row.partyType } : {}),
        ...(text(row.party) ? { party: row.party } : {}),
        ...(text(row.costCenter) ? { costCenter: row.costCenter } : {}),
        ...(text(row.project) ? { project: row.project } : {}),
      })),
    },
  };
}

/**
 * `get_default_bank_cash_account` (journal_entry.py): the company's default bank or cash account, else the only account of that
 * type (a ledger account, not disabled). The template's screen adds this row when the entry type is a bank or cash entry
 * (journal_entry_template.js). Null when there is none, or more than one and no default.
 */
export async function defaultBankCashAccount(
  tx: DatabaseConnection,
  accountType: 'bank' | 'cash',
): Promise<string | null> {
  const company = await readCompany(tx);
  const chosen =
    accountType === 'bank'
      ? company.defaultBankAccount
      : company.defaultCashAccount;
  if (chosen) return chosen;
  const found = await tx.query
    .selectFrom('accounts')
    .select(['id'])
    .where('accountType', '=', accountType)
    .where('isGroup', '=', false)
    .where('active', '=', true)
    .limit(2)
    .execute<{ id: string }>();
  return found.length === 1 ? found[0].id : null;
}
