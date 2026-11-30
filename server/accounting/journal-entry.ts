import {
  databaseManagerToken,
  type DatabaseConnection,
  type DatabaseManager,
} from '@nocobase/db';

import type {
  DocumentFieldDefinition,
  DocumentType,
  DocumentTypeDefinition,
} from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import type { ProcessRule } from '../process/declaration.js';
import { depreciationAfterStep } from './asset-depreciation.js';
import { AFTER_APPROVAL, afterApprovalOf } from './after-approval.js';
import { dimensionFields } from './dimension-types.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';
import { buildJournalLines, journalEntryRules } from './journal-build.js';
import type { JournalReferences } from './journal-references.js';
import {
  JOURNAL_ADVANCE,
  JOURNAL_COLLECTION,
  JOURNAL_INLINE_LINE_LIMIT,
  JOURNAL_LINES,
  JOURNAL_LINES_COLLECTION,
  JOURNAL_PARTY_TYPES,
  JOURNAL_REFERENCE_TYPES,
  JOURNAL_TYPE,
  JOURNAL_VOUCHER_TYPES,
  JOURNAL_WRITE_OFF_BASES,
} from './journal-types.js';
import { forgetAdvanceRows } from './payments.js';
import { postingServiceToken } from './posting.js';
import { assertNoteWithinOutstanding } from './reconciliation-note.js';
import { creditCrossing, creditLimitError } from './credit-limit.js';
import { readCompany } from './company.js';
import { numberOf, precisionOf } from './posting-math.js';
import { flag, text } from './records.js';

/**
 * The journal entry (Phiếu kế toán): `journal_entry.json` and `journal_entry_account.json`, every stage-1 field of
 * docs/design/accounting-fields/so-va-thanh-toan.md 4.1 and 4.2. Its tables are
 * `database/main/migrations/202611281100_accounting_journal_entry.ts`; a change to a field here needs a new migration. The
 * checks and derived fields are `journal-rules.ts`, the entries it posts are `journal-build.ts`.
 *
 * Fields the person does not enter but the server derives (and replaces whatever is sent): `title`, `totalDebit`, `totalCredit`,
 * `difference`, `totalAmountCurrency`, `totalAmount`, `totalAmountInWords`, `remark` (unless `customRemark`), `isSystemGenerated`,
 * `reversalOf` (made only by the reversal), and on a line `accountType`, `accountCurrency`, `exchangeRate`, `debit`, `credit`,
 * `againstAccount`, `advanceVoucherType`, `advanceVoucherNo`. `company` is no column: erp2 has one company.
 */

const T = 'accounting.journalEntry';
const titled = (name: string) => `${T}.fields.${name}`;

const field = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({ ...definition, title: titled(name) });

const choiceOf = (
  name: string,
  values: readonly string[],
  options: { readonly default?: string; readonly required?: boolean } = {},
): DocumentFieldDefinition =>
  field(name, {
    type: 'choice',
    options: values.map((value) => ({
      value,
      title: `${T}.options.${name}.${value}`,
    })),
    filterable: true,
    ...options,
  });

/** A field naming a record of a catalog (registered before this type). */
const link = (
  name: string,
  catalog: string,
  options: { readonly required?: boolean } = {},
): DocumentFieldDefinition =>
  field(name, { type: 'catalog', catalog, filterable: true, ...options });

const money = (name: string): DocumentFieldDefinition =>
  field(name, { type: 'decimal', digits: [21, 9] });

/** "Before submit" of the entry, from the stored totals (journal_entry.py:236, :548): the reason shows on the disabled button. */
const submitRule: ProcessRule = ({ record }) => {
  const type = text(record.voucherType);
  const exempt =
    type === 'exchangeGainOrLoss' && flag(record.multiCurrency);
  if (!exempt && numberOf(record.difference) !== 0)
    return {
      code: 'ACCOUNTING_JE_UNBALANCED',
      field: 'difference',
      message: `Total Debit must be equal to Total Credit. The difference is ${numberOf(record.difference)}.`,
    };
  if (type === 'bankEntry' && (!text(record.chequeNo) || !record.chequeDate))
    return {
      code: 'ACCOUNTING_JE_CHEQUE_REQUIRED',
      field: text(record.chequeNo) ? 'chequeDate' : 'chequeNo',
      message:
        'The number and date of the bank document are required for a bank entry.',
    };
  return true;
};

/**
 * The type. A factory because its checks read the references B6 registers (`JournalReferences`), which live in the container.
 * Register it after every catalog it names (`ACCOUNTING_TYPES`, and the modes of payment and bank accounts).
 */
export function createJournalEntryType(
  references: () => JournalReferences,
): DocumentType {
  const definition: DocumentTypeDefinition = {
    key: JOURNAL_TYPE,
    collection: JOURNAL_COLLECTION,
    kind: 'document',
    title: `${T}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    // PKT-2026-00001, counted again each year, dated by the posting date as ERPNext's `ACC-JV-.YYYY.-` is by the creation.
    numbering: {
      pattern: 'PKT-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'postingDate',
    },
    fields: {
      title: field('title', { type: 'string', maxLength: 255 }),
      voucherType: choiceOf('voucherType', JOURNAL_VOUCHER_TYPES, {
        default: 'journalEntry',
        required: true,
      }),
      postingDate: field('postingDate', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      chequeNo: field('chequeNo', {
        type: 'string',
        maxLength: 140,
        searchable: true,
      }),
      chequeDate: field('chequeDate', { type: 'date' }),
      userRemark: field('userRemark', { type: 'text' }),
      totalDebit: money('totalDebit'),
      totalCredit: money('totalCredit'),
      difference: money('difference'),
      financeBook: link('financeBook', 'financeBook'),
      multiCurrency: field('multiCurrency', {
        type: 'boolean',
        default: false,
      }),
      totalAmountCurrency: field('totalAmountCurrency', {
        type: 'string',
        maxLength: 8,
      }),
      totalAmount: money('totalAmount'),
      totalAmountInWords: field('totalAmountInWords', {
        type: 'string',
        maxLength: 500,
      }),
      remark: field('remark', { type: 'text' }),
      customRemark: field('customRemark', { type: 'boolean', default: false }),
      billNo: field('billNo', {
        type: 'string',
        maxLength: 140,
        searchable: true,
      }),
      billDate: field('billDate', { type: 'date' }),
      dueDate: field('dueDate', { type: 'date', filterable: true }),
      writeOffBasedOn: choiceOf('writeOffBasedOn', JOURNAL_WRITE_OFF_BASES, {
        default: 'receivable',
        required: false,
      }),
      writeOffAmount: money('writeOffAmount'),
      payToRecdFrom: field('payToRecdFrom', {
        type: 'string',
        maxLength: 255,
        searchable: true,
      }),
      modeOfPayment: link('modeOfPayment', 'modeOfPayment'),
      isOpening: field('isOpening', {
        type: 'boolean',
        default: false,
        filterable: true,
      }),
      reversalOf: field('reversalOf', { type: 'string', maxLength: 64 }),
      isSystemGenerated: field('isSystemGenerated', {
        type: 'boolean',
        default: false,
      }),
      // B14: the template the rows were filled from (`from_template`), and the auto repeat that made the entry (`auto_repeat`).
      fromTemplate: link('fromTemplate', 'journalEntryTemplate'),
      autoRepeat: field('autoRepeat', { type: 'string', maxLength: 64 }),
      // B19: the run of deferred accounting that made this entry (`process_deferred_accounting`); a link to a document that is
      // created by it, so the client never writes it (create sets it, update drops it, as for `reversalOf`).
      processDeferredAccounting: field('processDeferredAccounting', {
        type: 'string',
        maxLength: 64,
        filterable: true,
      }),
    },
    lines: [
      {
        key: JOURNAL_LINES,
        collection: JOURNAL_LINES_COLLECTION,
        title: `${T}.lines.accounts`,
        fields: {
          account: link('account', 'account', { required: true }),
          accountType: field('accountType', { type: 'string', maxLength: 64 }),
          costCenter: link('costCenter', 'costCenter'),
          ...dimensionFields(),
          partyType: choiceOf('partyType', JOURNAL_PARTY_TYPES, {
            required: false,
          }),
          party: field('party', {
            type: 'string',
            maxLength: 64,
            dynamicLink: {
              typeField: 'partyType',
              targets: JOURNAL_PARTY_TYPES,
            },
          }),
          accountCurrency: field('accountCurrency', {
            type: 'string',
            maxLength: 8,
          }),
          exchangeRate: money('exchangeRate'),
          debitInAccountCurrency: money('debitInAccountCurrency'),
          debit: money('debit'),
          creditInAccountCurrency: money('creditInAccountCurrency'),
          credit: money('credit'),
          referenceType: choiceOf('referenceType', JOURNAL_REFERENCE_TYPES, {
            required: false,
          }),
          referenceName: field('referenceName', {
            type: 'string',
            maxLength: 64,
          }),
          referenceDueDate: field('referenceDueDate', { type: 'date' }),
          isAdvance: choiceOf('isAdvance', JOURNAL_ADVANCE, {
            default: 'no',
            required: false,
          }),
          userRemark: field('userRemark', { type: 'text' }),
          againstAccount: field('againstAccount', { type: 'text' }),
          bankAccount: link('bankAccount', 'bankAccount'),
          referenceDetailNo: field('referenceDetailNo', {
            type: 'string',
            maxLength: 64,
          }),
          advanceVoucherType: field('advanceVoucherType', {
            type: 'string',
            maxLength: 64,
          }),
          advanceVoucherNo: field('advanceVoucherNo', {
            type: 'string',
            maxLength: 64,
          }),
        },
      },
    ],
    process: {
      rules: { submit: submitRule },
      // The entry of more than 100 lines waits at "pending" and is posted by this follow-up: after the step has committed, in the
      // background, as one transaction of its own (accounting.md 3.4). `postPending` posts it once, however often this runs.
      followUps: [
        {
          name: 'postPending',
          on: 'approved',
          title: `${T}.followUps.postPending`,
          retry: { attempts: 5, backoffMs: 5_000, factor: 2 },
          timeoutMs: 120_000,
          run: async (context) => {
            const database = context.resolve(databaseManagerToken);
            const posting = context.resolve(postingServiceToken);
            await database.connection().transaction((tx: DatabaseConnection) =>
              posting.postPending(tx, {
                type: JOURNAL_TYPE,
                id: String(context.record.id),
                actorId: null,
              }),
            );
          },
        },
      ],
    },
    afterApproval: afterApprovalOf(JOURNAL_TYPE, AFTER_APPROVAL.journalEntry),
    accounting: {
      postingDate: 'postingDate',
      subtype: 'voucherType',
      dueDate: 'dueDate',
      isOpening: 'isOpening',
      // Journal entries merge lines of the same account when Accounts Settings say so (journal_entry.py:899).
      mergeWhenEnabled: true,
      balanceAllowance: 'fiveUnits',
      skipBalanceCheck: (record) =>
        text(record.voucherType) === 'exchangeGainOrLoss' &&
        flag(record.multiCurrency),
      deferred: (_record, counts) =>
        (counts[JOURNAL_LINES] ?? 0) > JOURNAL_INLINE_LINE_LIMIT,
      build: (context) => buildJournalLines(context, references()),
      // The invoices that took one of its lines as an advance forget it when it is cancelled; a credit or debit note the
      // reconciliation tool made may not pay an invoice more than it owed (two reconciliations of one invoice at once).
      afterStep: async (tx, step) => {
        if (step.cancelling) await forgetAdvanceRows(tx, {
          referenceType: JOURNAL_TYPE,
          referenceName: step.id,
        });
        else {
          await assertNoteWithinOutstanding(tx, step.id);
          await checkJournalCreditLimit(tx, step.id, step.plan?.bypassCredit === true);
        }
        // B20-2: a Depreciation Entry links its schedule row and takes the value off the card (and gives both back when cancelled).
        await depreciationAfterStep(tx, step);
      },
    },
  };
  return defineDocumentType(definition);
}

/** The rules of the type, for the provider to register with `DocumentService.useRules`. */
export function createJournalEntryRules(deps: {
  readonly database: DatabaseManager;
  readonly references: () => JournalReferences;
}): DocumentRules {
  return journalEntryRules(deps);
}

/**
 * `JournalEntry.check_credit_limit` (journal_entry.py:530), run on approval after the entries are written (`on_submit`, :248): every
 * customer with a Nợ line is held to the credit limit, the person who holds Accounts Settings `credit_controller` excepted
 * (`check_credit_limit` of customer.py:624). The customer's balance already holds this entry, so nothing is added to it.
 */
async function checkJournalCreditLimit(
  tx: DatabaseConnection,
  id: string,
  bypass: boolean,
): Promise<void> {
  if (bypass) return;
  const rows = await tx.query
    .selectFrom(JOURNAL_LINES_COLLECTION)
    .select(['party', 'debit'])
    .where('documentId', '=', id)
    .where('partyType', '=', 'customer')
    .orderBy('sort')
    .execute<Record<string, unknown>>();
  const customers = [
    ...new Set(
      rows
        .filter((row) => text(row.party) && numberOf(row.debit) > 0)
        .map((row) => String(row.party)),
    ),
  ];
  if (!customers.length) return;
  const precision = precisionOf((await readCompany(tx)).defaultCurrency);
  for (const customer of customers) {
    const crossing = await creditCrossing(tx, customer, precision);
    if (!crossing) continue;
    const named = await tx.query
      .selectFrom('customers')
      .select(['name'])
      .where('id', '=', customer)
      .executeTakeFirst<Record<string, unknown>>();
    throw creditLimitError(text(named?.name) ?? customer, crossing);
  }
}
