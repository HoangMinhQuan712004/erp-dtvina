import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { AuditService } from '../audit/service.js';
import type {
  DocumentFieldDefinition,
  DocumentType,
  DocumentTypeDefinition,
} from '../documents/registry.js';
import { defineDocumentType, docKey } from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import { lockEntries } from '../process/progress.js';
import { CHARGE_DEBT_VOUCHERS, debtKey } from './charge-debts.js';
import { readCompany } from './company.js';
import { AccountingError } from './errors.js';
import { releaseJournalReference } from './journal-advances.js';
import { clearAgainst } from './ledger-sql.js';
import {
  forgetAdvanceRows,
  noticeAllocations,
  releaseReference,
} from './payments.js';
import { isChargeDebtType, PAYMENT_TYPE } from './payment-types.js';
import { numberOf, precisionOf } from './posting-math.js';
import type { PostingService } from './posting.js';
import type { ReconciliationReason } from './reconciliation-errors.js';
import { dateText, text } from './records.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';

/**
 * Unreconcile Payment (Gỡ đối trừ; docs/design/accounting-fields/so-va-thanh-toan.md 6.1 and 6.2, `.agents/rules/accounting.md`
 * B7b). Like ERPNext's it is a document: a payment entry or a journal entry and the invoices it stops paying, approved once
 * (`on_submit`); it can be cancelled (no `on_cancel`: cancelling links nothing again; to pay again, reconcile again).
 *
 * Approving it, for each row, in the transaction of the step: the payment's reference to the invoice goes (or the journal entry
 * line stops naming it), what it had paid is unallocated again, the payment ledger rows of the voucher are made again so the
 * invoice owes it back, the general ledger lines that named the invoice name nothing (`update_accounting_ledgers_after_reference_removal`),
 * the advance rows the invoice took from the voucher are deleted, and the row is marked `unlinked`. The invoice's outstanding amount,
 * status and payment schedule are read again by the payment ledger path.
 */

const T = 'accounting.unreconcilePayment';
const titled = (name: string) => `${T}.fields.${name}`;

export const UNRECONCILE_TYPE = 'unreconcilePayment';
export const UNRECONCILE_COLLECTION = 'unreconcilePayments';
export const UNRECONCILE_LINES = 'allocations';
export const UNRECONCILE_LINES_COLLECTION = 'unreconcilePaymentEntries';
/** The vouchers that can be unreconciled (`UNRECONCILABLE_DOCTYPES`). */
export const UNRECONCILE_VOUCHER_TYPES = [
  'paymentEntry',
  'journalEntry',
] as const;
export type UnreconcileVoucherType = (typeof UNRECONCILE_VOUCHER_TYPES)[number];
/** What a voucher may have paid. */
export const UNRECONCILE_REFERENCE_TYPES = [
  'salesInvoice',
  'purchaseInvoice',
  'journalEntry',
  'buyingCharge',
  'landedCostVoucher',
] as const;

/** The settings item of the roles' page that gates both tools (reconcile, unreconcile). */
export const RECONCILIATION_ACCESS = {
  id: 'accounting.reconciliation',
  actions: ['reconcile', 'unreconcile'],
} as const;

type Row = Record<string, unknown>;

const TABLE_OF: Readonly<Record<string, string>> = {
  paymentEntry: 'payment_entries',
  journalEntry: 'journal_entries',
  salesInvoice: 'sales_invoices',
  purchaseInvoice: 'purchase_invoices',
  buyingCharge: 'purchase_receipts',
  landedCostVoucher: 'landed_cost_vouchers',
};

const field = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({ ...definition, title: titled(name) });

const choiceOf = (
  name: string,
  values: readonly string[],
  options: { readonly required?: boolean } = {},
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

const refuse = (
  reason: ReconciliationReason,
  message: string,
  fieldName?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never => {
  throw new AccountingError(reason, message, fieldName, metadata);
};

/** One voucher a payment or entry has paid, from the payment ledger (`get_linked_payments_for_doc`, unreconcile_payment.py:255). */
export interface LinkedVoucher {
  readonly referenceDoctype: string;
  readonly referenceName: string;
  readonly referenceNumber: string | null;
  readonly allocatedAmount: number;
  readonly account: string | null;
  readonly partyType: string | null;
  readonly party: string | null;
  readonly accountCurrency: string | null;
}

/**
 * The vouchers that the payment ledger rows of a payment or journal entry, not delinked, point at (`delinked = 0`, `voucher_no`
 * the voucher, `against_voucher_no` another), the amounts summed as `abs(Σ amount_in_account_currency)`.
 */
export async function linkedVouchers(
  tx: DatabaseConnection,
  voucherType: string,
  voucherId: string,
): Promise<LinkedVoucher[]> {
  const knex = await tx.client<Knex>();
  const rows = (await knex('payment_ledger_entries')
    .select(
      'against_voucher_type',
      'against_voucher_no',
      'account',
      'party_type',
      'party',
      'account_currency',
    )
    .sum({ amount: 'amount_in_account_currency' })
    .where('voucher_type', voucherType)
    .where('voucher_no', voucherId)
    .where('delinked', false)
    .whereNot('against_voucher_no', voucherId)
    .groupBy(
      'against_voucher_type',
      'against_voucher_no',
      'account',
      'party_type',
      'party',
      'account_currency',
    )
    .orderBy('against_voucher_type')
    .orderBy('against_voucher_no')) as Row[];
  const out: LinkedVoucher[] = [];
  const numbers = new Map<string, string | null>();
  for (const type of new Set(
    rows.map((row) => String(row.against_voucher_type)),
  )) {
    const table = TABLE_OF[type];
    if (!table) continue;
    const ids = rows
      .filter((row) => row.against_voucher_type === type)
      .map((row) => String(row.against_voucher_no));
    for (const found of (await knex(table)
      .select('id', 'number')
      .whereIn('id', ids)) as Row[])
      numbers.set(`${type}:${String(found.id)}`, text(found.number));
  }
  for (const row of rows) {
    const amount = Math.abs(numberOf(row.amount));
    if (!amount) continue;
    const type = String(row.against_voucher_type);
    const name = String(row.against_voucher_no);
    out.push({
      referenceDoctype: type,
      referenceName: name,
      referenceNumber: numbers.get(`${type}:${name}`) ?? null,
      allocatedAmount: amount,
      account: text(row.account),
      partyType: text(row.party_type),
      party: text(row.party),
      accountCurrency: text(row.account_currency),
    });
  }
  return out;
}

/** The voucher as stored, or a refusal naming the cell. */
async function readVoucher(
  tx: DatabaseConnection,
  type: string,
  id: string,
): Promise<Row> {
  if (!(UNRECONCILE_VOUCHER_TYPES as readonly string[]).includes(type))
    refuse(
      'ACCOUNTING_RECON_UNRECONCILE_VOUCHER_TYPE',
      'Only a payment entry or a journal entry can be unreconciled.',
      'voucherType',
    );
  const knex = await tx.client<Knex>();
  const row = (await knex(TABLE_OF[type])
    .select('id', 'number', 'status', 'posting_status', 'posting_date')
    .where('id', id)
    .first()) as Row | undefined;
  if (!row)
    return refuse(
      'ACCOUNTING_RECON_UNRECONCILE_VOUCHER_NOT_FOUND',
      `The ${type} ${id} does not exist.`,
      'voucherNo',
    );
  if (row.status !== 'approved' || row.posting_status !== 'posted')
    return refuse(
      'ACCOUNTING_RECON_UNRECONCILE_NOT_APPROVED',
      `The ${type} ${text(row.number) ?? id} is not approved and posted.`,
      'voucherNo',
    );
  return row;
}

/**
 * The rules of the document: who may make one, and that its rows are what the payment ledger says the voucher has paid. A row is
 * given by the invoice it names; the amount and the account are the ledger's, whatever was sent (`add_references`).
 */
export function unreconcileRules(deps: {
  readonly mayUnreconcile: (
    caller: Parameters<NonNullable<DocumentRules['beforeCreate']>>[0]['caller'],
  ) => Promise<boolean>;
  /**
   * Whether the person may write on or before the company's frozen date (holds the role allowed for frozen entries): read before
   * the transaction, because it needs the roles of the organisation. Left out, nobody may.
   */
  readonly frozenBypass?: (userId: string) => Promise<boolean>;
}): DocumentRules {
  return {
    prepare: async (caller) => ({
      bypassFrozen: (await deps.frozenBypass?.(caller.userId)) ?? false,
    }),
    beforeCreate: async (context) => {
      if (!(await deps.mayUnreconcile(context.caller)))
        refuse(
          'ACCOUNTING_RECON_UNRECONCILE_FORBIDDEN',
          `Needs ${RECONCILIATION_ACCESS.id} unreconcile.`,
        );
    },
    lines: async (context, change) => {
      const rows = change.lines?.[UNRECONCILE_LINES];
      if (!rows) return;
      const header = { ...(change.before ?? {}), ...change.values };
      const type =
        typeof header.voucherType === 'string' ? header.voucherType : '';
      const id = typeof header.voucherNo === 'string' ? header.voucherNo : '';
      const voucher = await readVoucher(context.tx, type, id);
      // The ledgers of the voucher are written again, so it is held to the frozen date as a posting is (B8; ERPNext checks nothing
      // here, but a payment of a frozen period must not change what it pays).
      const frozenTill = (await readCompany(context.tx)).accountsFrozenTillDate;
      const date = dateText(voucher.posting_date);
      const prepared = context.prepared as
        { bypassFrozen?: boolean } | undefined;
      if (frozenTill && date && date <= frozenTill && !prepared?.bypassFrozen)
        throw new AccountingError(
          'ACCOUNTING_FROZEN_UNRECONCILE',
          `You are not authorized to change entries dated on or before ${frozenTill}; the voucher is dated ${date}.`,
          'voucherNo',
          { frozenTillDate: frozenTill, postingDate: date },
        );
      const linked = await linkedVouchers(context.tx, type, id);
      const made: Record<string, unknown>[] = [];
      for (const [index, row] of rows.entries()) {
        const found = linked.find(
          (item) =>
            item.referenceDoctype === row.referenceDoctype &&
            item.referenceName === row.referenceName,
        );
        if (!found)
          refuse(
            'ACCOUNTING_RECON_UNRECONCILE_NOT_LINKED',
            'The voucher does not pay this invoice any more.',
            `lines.${UNRECONCILE_LINES}.${index}.referenceName`,
          );
        made.push({
          referenceDoctype: found!.referenceDoctype,
          referenceName: found!.referenceName,
          allocatedAmount: found!.allocatedAmount,
          unlinked: false,
          account: found!.account,
          partyType: found!.partyType,
          party: found!.party,
          accountCurrency: found!.accountCurrency,
        });
      }
      change.replaceLines(UNRECONCILE_LINES, made);
    },
  };
}

/**
 * `on_submit` (unreconcile_payment.py): lets go of every row, in the transaction of the approval. The voucher and the invoices it
 * names are locked in key order first; a row the voucher no longer pays is refused (`ACCOUNTING_RECON_UNRECONCILE_NOT_LINKED`).
 * B17: the exchange gain or loss journal of each pair let go is cancelled in the same transaction (`cancel_exchange_gain_loss_journal`,
 * unreconcile_payment.py `on_submit`).
 */
export async function unreconcileApproved(
  tx: DatabaseConnection,
  deps: {
    readonly posting: PostingService;
    readonly audit: AuditService | undefined;
    readonly cancelGainLoss?: (
      tx: DatabaseConnection,
      parent: { readonly type: string; readonly id: string },
      only: { readonly type: string; readonly id: string },
      actorId: string,
    ) => Promise<void>;
    readonly actorId?: string;
  },
  documentId: string,
): Promise<number> {
  const knex = await tx.client<Knex>();
  const record = (await knex('unreconcile_payments')
    .select('*')
    .where('id', documentId)
    .first()) as Row | undefined;
  if (!record) return 0;
  const voucherType = String(record.voucher_type);
  const voucherId = String(record.voucher_no);
  const rows = (await knex('unreconcile_payment_entries')
    .select('*')
    .where('document_id', documentId)
    .orderBy('sort')
    .orderBy('id')) as Row[];
  if (!rows.length)
    return refuse(
      'ACCOUNTING_RECON_UNRECONCILE_NO_ALLOCATIONS',
      'There is nothing to unreconcile: add the invoices the voucher paid.',
      `lines.${UNRECONCILE_LINES}`,
    );
  await lockEntries(tx, [
    docKey(voucherType, voucherId),
    ...rows.map((row) =>
      debtKey(String(row.reference_doctype), String(row.reference_name)),
    ),
  ]);
  const voucher = await readVoucher(tx, voucherType, voucherId);
  const company = await readCompany(tx);
  const precision = precisionOf(company.defaultCurrency);
  const linked = await linkedVouchers(tx, voucherType, voucherId);
  let done = 0;
  for (const [index, row] of rows.entries()) {
    if (row.unlinked === true || row.unlinked === 1) continue;
    const type = String(row.reference_doctype);
    const name = String(row.reference_name);
    if (
      !linked.some(
        (item) => item.referenceDoctype === type && item.referenceName === name,
      )
    )
      refuse(
        'ACCOUNTING_RECON_UNRECONCILE_NOT_LINKED',
        'The voucher does not pay this invoice any more.',
        `lines.${UNRECONCILE_LINES}.${index}.referenceName`,
      );
    if (voucherType === PAYMENT_TYPE)
      await releaseReference(tx, deps.posting, {
        referenceType: type,
        referenceName: name,
        precision,
        paymentId: voucherId,
      });
    else
      await releaseJournalReference(tx, deps.posting, {
        entryId: voucherId,
        referenceType: type,
        referenceName: name,
      });
    // `update_accounting_ledgers_after_reference_removal`: the lines of the voucher that named the invoice name nothing.
    await clearAgainst(tx, voucherId, type, name);
    // `remove_ref_from_advance_section`: the invoice no longer holds this voucher among its advances.
    await forgetAdvanceRows(tx, {
      referenceType: voucherType,
      referenceName: voucherId,
      invoiceType: type,
      invoiceId: name,
    });
    await knex('unreconcile_payment_entries')
      .where('id', String(row.id))
      .update({ unlinked: true });
    done += 1;
    const cancelGainLoss = deps.cancelGainLoss;
    // `cancel_exchange_gain_loss_journal` (unreconcile_payment.py `on_submit`): in the approval's own transaction.
    if (cancelGainLoss && deps.actorId)
      await cancelGainLoss(
        tx,
        { type: voucherType, id: voucherId },
        { type, id: name },
        deps.actorId,
      );
    const label = text(voucher.number);
    for (const side of [
      {
        type: voucherType,
        id: voucherId,
        number: label,
        other: { type, id: name },
      },
      {
        // A charge debt is logged on the voucher it stands on.
        type: isChargeDebtType(type)
          ? CHARGE_DEBT_VOUCHERS[type].lockType
          : type,
        id: name,
        number: null,
        other: { type: voucherType, id: voucherId },
      },
    ])
      await deps.audit?.record(tx, {
        category: 'data',
        action: 'accounting.unreconcile',
        objectType: side.type,
        objectId: side.id,
        ...(side.number ? { objectLabel: side.number } : {}),
        changes: {
          details: {
            unreconciledFrom: side.other,
            amount: numberOf(row.allocated_amount),
            document: { type: UNRECONCILE_TYPE, id: documentId },
          },
        },
        links: [side.other, { type: UNRECONCILE_TYPE, id: documentId }],
      });
  }
  if (voucherType === PAYMENT_TYPE && done)
    await noticeAllocations(tx, [voucherId]);
  return done;
}

/** The type of Unreconcile Payment. */
export function createUnreconcilePaymentType(
  onApproved: (
    tx: DatabaseConnection,
    step: { readonly id: string; readonly actorId: string },
  ) => Promise<void>,
): DocumentType {
  const definition: DocumentTypeDefinition = {
    key: UNRECONCILE_TYPE,
    collection: UNRECONCILE_COLLECTION,
    kind: 'document',
    title: `${T}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    numbering: { pattern: 'GDT-{YYYY}-{#####}', reset: 'year' },
    fields: {
      voucherType: choiceOf('voucherType', UNRECONCILE_VOUCHER_TYPES, {
        required: true,
      }),
      voucherNo: field('voucherNo', {
        type: 'string',
        maxLength: 64,
        required: true,
        filterable: true,
      }),
    },
    lines: [
      {
        key: UNRECONCILE_LINES,
        collection: UNRECONCILE_LINES_COLLECTION,
        title: `${T}.lines.allocations`,
        fields: {
          referenceDoctype: choiceOf(
            'referenceDoctype',
            UNRECONCILE_REFERENCE_TYPES,
            { required: true },
          ),
          referenceName: field('referenceName', {
            type: 'string',
            maxLength: 64,
            required: true,
          }),
          allocatedAmount: field('allocatedAmount', {
            type: 'decimal',
            digits: [21, 9],
          }),
          unlinked: field('unlinked', { type: 'boolean', default: false }),
          account: field('account', { type: 'string', maxLength: 64 }),
          partyType: field('partyType', { type: 'string', maxLength: 32 }),
          party: field('party', { type: 'string', maxLength: 64 }),
          accountCurrency: field('accountCurrency', {
            type: 'string',
            maxLength: 8,
          }),
        },
      },
    ],
    onStep: async (tx, step) => {
      // As ERPNext (`unreconcile_payment.json` `is_submittable`, no `on_cancel`): the document can be cancelled and cancelling does
      // nothing else; once let go, a voucher is paid again only by reconciling it again.
      if (
        step.to === 'approved' &&
        (step.transition === 'submit' || step.transition === 'approve')
      )
        await onApproved(tx, { id: step.id, actorId: step.actorId });
    },
  };
  return defineDocumentType(definition);
}
