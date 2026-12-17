import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type { AuditService } from '../audit/service.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import {
  claimReceipt,
  finishReceipt,
  releaseReceipt,
  transactionUnder,
  type ReceiptCall,
} from '../shared/operation-receipt.js';
import { knexOf } from './bank-allocation.js';
import { text } from './records.js';
import {
  type ClearanceChange,
  type ClearanceDone,
  type ClearanceQuery,
  setVoucherClearance,
  updateClearanceDates,
} from './bank-clearance.js';
import {
  linkedPayments,
  listTransactions,
  outcomeOf,
  reconcileVouchers,
  removeAllRows,
  removeOneRow,
  transferCandidate,
  updateTransaction,
  type ReconcileOutcome,
  type Suggestion,
  type VoucherInput,
} from './bank-reconcile.js';
import { setClosingBalance } from './bank-balance.js';
import {
  bulkEntry,
  bulkPayment,
  journalFromEntries,
  journalFromTransaction,
  paymentFromTransaction,
  readFacts,
  referenceOf,
  transferFromTransaction,
  type DocumentSpec,
  type EntryRow,
} from './bank-vouchers.js';
import {
  buildEntriesFromRule,
  readRules,
  runRuleEvaluation,
} from './bank-rules.js';
import { BANK_TRANSACTION } from './bank-types.js';
import { AccountingError } from './errors.js';
import { numberOf } from './posting-math.js';
import { readSettings } from './settings.js';

/**
 * The bank reconciliation service: the writes of the reconciliation and clearance tools, each in a transaction of its own under
 * the caller's `Idempotency-Key`. A voucher the tool makes goes through the document service with the caller's own rights (create
 * and approve), so it is not part of the transaction of the match: the key is claimed before the work (`claimReceipt`), and a
 * match that fails after the voucher was made cancels the voucher, so no approved voucher is left that nobody asked for.
 */

export const bankServiceToken: ServiceToken<BankService> =
  createServiceToken<BankService>('erp2.accounting.bank');

export interface BankDeps {
  readonly database: () => DatabaseConnection;
  readonly documents: () => DocumentService;
  readonly audit: () => AuditService | undefined;
}

export interface VoucherResult {
  readonly transaction: ReconcileOutcome;
  readonly voucher: { readonly type: string; readonly id: string };
}

export interface DraftResult {
  /** `allow_edit`: the document is not saved; the values and rows for the person to finish. */
  readonly draft: DocumentSpec;
}

type Row = Record<string, unknown>;

/** What the cancel of a voucher the tool made says (ERPNext cancels without asking; the app's cancel wants a reason). */
const CANCEL_REASON = 'Cancelled by the bank reconciliation tool';

export class BankService {
  constructor(private readonly deps: BankDeps) {}

  private get connection(): DatabaseConnection {
    return this.deps.database();
  }

  /** The transaction's read functions run on the root connection. */
  read<T>(work: (tx: DatabaseConnection) => Promise<T>): Promise<T> {
    return work(this.connection);
  }

  private async claimed<T>(
    call: ReceiptCall | undefined,
    run: () => Promise<T>,
  ): Promise<T> {
    if (!call) return run();
    const claim = await claimReceipt<T>(this.connection, call);
    if (!claim.owned) return claim.value;
    try {
      return await finishReceipt(this.connection, call, await run());
    } catch (error) {
      await releaseReceipt(this.connection, call);
      throw error;
    }
  }

  private async audited(
    tx: DatabaseConnection,
    action: string,
    id: string,
    details: Record<string, unknown>,
    links: readonly { type: string; id: string }[] = [],
  ): Promise<void> {
    const knex = await knexOf(tx);
    const row = (await knex('bank_transactions')
      .select('number')
      .where('id', id)
      .first()) as Row | undefined;
    await this.deps.audit()?.record(tx, {
      category: 'data',
      action,
      objectType: BANK_TRANSACTION,
      objectId: id,
      ...(row?.number ? { objectLabel: text(row.number) ?? '' } : {}),
      changes: { details },
      links: links.map((item) => ({ type: item.type, id: item.id })),
    });
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Reads

  list(query: Parameters<typeof listTransactions>[1]) {
    return listTransactions(this.connection, query);
  }

  suggestions(
    id: string,
    options: Parameters<typeof linkedPayments>[2],
  ): Promise<Suggestion[]> {
    return linkedPayments(this.connection, id, options);
  }

  async transferCandidate(id: string): Promise<Row | null> {
    const days = (await readSettings(this.connection)).transferMatchDays;
    return transferCandidate(this.connection, id, days);
  }

  // -------------------------------------------------------------------------------------------------------------------
  // reconcile_vouchers, unreconcile

  reconcile(
    id: string,
    vouchers: readonly VoucherInput[],
    isNewVoucher: boolean,
    call?: ReceiptCall,
  ): Promise<ReconcileOutcome> {
    return transactionUnder(this.connection, call, async (tx) => {
      const outcome = await reconcileVouchers(tx, id, vouchers, isNewVoucher);
      await this.audited(
        tx,
        'accounting.bankReconcile',
        id,
        {
          vouchers: vouchers.map(
            (item) => `${item.paymentDocument}:${item.paymentName}`,
          ),
        },
        vouchers.map((item) => ({
          type: item.paymentDocument,
          id: item.paymentName,
        })),
      );
      return outcome;
    });
  }

  /** `unreconcile_transaction`: the match is taken away, then the vouchers the tool made are cancelled. */
  async unreconcile(
    caller: DocumentCaller,
    id: string,
    call?: ReceiptCall,
  ): Promise<ReconcileOutcome> {
    return this.claimed(call, async () => {
      const done = await this.connection.transaction(async (tx) => {
        const removed = await removeAllRows(tx, id);
        await this.audited(
          tx,
          'accounting.bankUnreconcile',
          id,
          { made: removed.made.map((item) => `${item.type}:${item.id}`) },
          removed.made,
        );
        return removed;
      });
      for (const voucher of done.made)
        await this.deps
          .documents()
          .transition(caller, voucher.type, voucher.id, 'cancel', {
            reason: CANCEL_REASON,
          });
      return done.outcome;
    });
  }

  /** `unreconcile_transaction_entry`: one voucher; the tool's own voucher is cancelled, a matched one is only let go. */
  async unreconcileEntry(
    caller: DocumentCaller,
    id: string,
    type: string,
    voucherId: string,
    call?: ReceiptCall,
  ): Promise<ReconcileOutcome> {
    return this.claimed(call, async () => {
      const result = await this.connection.transaction(async (tx) => {
        const removed = await removeOneRow(tx, id, type, voucherId);
        if (!removed.cancel)
          await this.audited(
            tx,
            'accounting.bankUnreconcile',
            id,
            { voucher: `${type}:${voucherId}` },
            [{ type, id: voucherId }],
          );
        return removed;
      });
      if (!result.cancel) return result.outcome;
      await this.deps
        .documents()
        .transition(caller, type, voucherId, 'cancel', {
          reason: CANCEL_REASON,
        });
      return this.read((tx) => outcomeOf(tx, id));
    });
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Vouchers made from a transaction

  private async makeApproved(
    caller: DocumentCaller,
    spec: DocumentSpec,
  ): Promise<string> {
    const documents = this.deps.documents();
    const made = await documents.create(caller, spec.type, {
      values: spec.values,
      lines: Object.fromEntries(
        Object.entries(spec.lines).map(([key, rows]) => [
          key,
          rows.map((values) => ({ values })),
        ]),
      ),
    });
    const id = String(made.id);
    try {
      await documents.transition(caller, spec.type, id, 'submit');
    } catch (error) {
      // A voucher that was not approved is a draft nobody asked for.
      await documents.remove(caller, spec.type, id).catch(() => undefined);
      throw error;
    }
    return id;
  }

  /** Makes the voucher, approves it and matches it (`Voucher Created`); a match that fails cancels the voucher. */
  private async viaVoucher(
    caller: DocumentCaller,
    id: string,
    spec: DocumentSpec,
    mirror?: string | null,
  ): Promise<VoucherResult> {
    const voucherId = await this.makeApproved(caller, spec);
    try {
      const transaction = await this.reconcile(
        id,
        [{ paymentDocument: spec.type, paymentName: voucherId }],
        true,
      );
      if (mirror)
        await this.reconcile(
          mirror,
          [{ paymentDocument: spec.type, paymentName: voucherId }],
          false,
        );
      return { transaction, voucher: { type: spec.type, id: voucherId } };
    } catch (error) {
      await this.deps
        .documents()
        .transition(caller, spec.type, voucherId, 'cancel', {
          reason: CANCEL_REASON,
        })
        .catch(() => undefined);
      throw error;
    }
  }

  private async make(
    caller: DocumentCaller,
    id: string,
    build: (
      tx: DatabaseConnection,
      facts: Awaited<ReturnType<typeof readFacts>>,
    ) => Promise<DocumentSpec> | DocumentSpec,
    allowEdit: boolean | undefined,
    call: ReceiptCall | undefined,
    mirror?: string | null,
  ): Promise<VoucherResult | DraftResult> {
    return this.claimed(call, async () => {
      const facts = await readFacts(this.connection, id);
      const spec = await build(this.connection, facts);
      if (allowEdit) return { draft: spec };
      return this.viaVoucher(caller, id, spec, mirror);
    });
  }

  createJournal(
    caller: DocumentCaller,
    id: string,
    input: Parameters<typeof journalFromTransaction>[2] & {
      readonly allowEdit?: boolean | undefined;
    },
    call?: ReceiptCall,
  ) {
    return this.make(
      caller,
      id,
      (tx, facts) => journalFromTransaction(tx, facts, input),
      input.allowEdit,
      call,
    );
  }

  createPayment(
    caller: DocumentCaller,
    id: string,
    input: Parameters<typeof paymentFromTransaction>[2] & {
      readonly allowEdit?: boolean | undefined;
    },
    call?: ReceiptCall,
  ) {
    return this.make(
      caller,
      id,
      (tx, facts) => paymentFromTransaction(tx, facts, input),
      input.allowEdit,
      call,
    );
  }

  /** `create_bank_entry_and_reconcile`. */
  createBankEntry(
    caller: DocumentCaller,
    id: string,
    input: {
      readonly chequeDate: string;
      readonly postingDate: string;
      readonly chequeNo: string;
      readonly entries: readonly EntryRow[];
      readonly userRemark?: string | null | undefined;
      readonly voucherType?: string | undefined;
      readonly dimensions?: Row | undefined;
    },
    call?: ReceiptCall,
  ) {
    return this.make(
      caller,
      id,
      (tx, facts) => journalFromEntries(tx, input, facts),
      false,
      call,
    );
  }

  /** `create_payment_entry_and_reconcile`: a payment entry built by the screen, saved, approved and matched. */
  createPaymentEntry(
    caller: DocumentCaller,
    id: string,
    input: {
      readonly values: Row;
      readonly references?: readonly Row[] | undefined;
    },
    call?: ReceiptCall,
  ) {
    return this.make(
      caller,
      id,
      () => ({
        type: 'paymentEntry',
        values: input.values,
        lines: { references: [...(input.references ?? [])] },
      }),
      false,
      call,
    );
  }

  /** `create_internal_transfer`, with the mirror transaction matched to the same voucher. */
  createTransfer(
    caller: DocumentCaller,
    id: string,
    input: {
      readonly postingDate: string;
      readonly referenceDate: string;
      readonly referenceNo: string;
      readonly paidFrom?: string | null | undefined;
      readonly paidTo?: string | null | undefined;
      readonly remarks?: string | null | undefined;
      readonly mirrorTransactionId?: string | null | undefined;
      readonly dimensions?: Row | undefined;
    },
    call?: ReceiptCall,
  ) {
    return this.make(
      caller,
      id,
      (tx, facts) => {
        const counterpart =
          facts.withdrawal > 0 ? input.paidTo : input.paidFrom;
        if (!counterpart)
          throw new AccountingError(
            'ACCOUNTING_BANK_TRANSFER_ACCOUNT',
            'Choose the account on the other side of the transfer.',
            facts.withdrawal > 0 ? 'paidTo' : 'paidFrom',
          );
        return transferFromTransaction(tx, facts, {
          mirrorTransactionId: input.mirrorTransactionId,
          postingDate: input.postingDate,
          referenceDate: input.referenceDate,
          referenceNo: input.referenceNo,
          counterpartAccount: counterpart,
          remarks: input.remarks,
          dimensions: input.dimensions,
        });
      },
      false,
      call,
      input.mirrorTransactionId,
    );
  }

  /** The "make by rule" button: the rule's document for the transaction (`buildEntriesFromRule`), saved, approved and matched. */
  createFromRule(
    caller: DocumentCaller,
    id: string,
    ruleId: string | null,
    input: {
      readonly counterpartAccount?: string | null | undefined;
      readonly allowEdit?: boolean | undefined;
    },
    call?: ReceiptCall,
  ) {
    return this.make(
      caller,
      id,
      async (tx, facts) => {
        const wanted =
          ruleId ??
          text(
            (
              (await (
                await knexOf(tx)
              )('bank_transactions')
                .select('matched_transaction_rule')
                .where('id', id)
                .first()) as Row | undefined
            )?.matched_transaction_rule,
          );
        const rule = (await readRules(tx)).find((item) => item.id === wanted);
        if (!rule)
          throw new AccountingError(
            'ACCOUNTING_BANK_RULE_ACCOUNT',
            'The rule does not exist.',
            'ruleId',
          );
        return (await buildEntriesFromRule(tx, rule, facts, input)).spec;
      },
      input.allowEdit,
      call,
    );
  }

  /**
   * `run_rule_evaluation`: marks the approved, unreconciled transactions with the first rule that matches (the ones no rule has
   * seen unless `force`), a batch at a time, each batch in a transaction of its own. Idempotent.
   */
  async runRules(
    force: boolean,
    batch = 500,
  ): Promise<{ evaluated: number; matched: number }> {
    let after: string | null = null;
    let evaluated = 0;
    let matched = 0;
    for (;;) {
      const step: Awaited<ReturnType<typeof runRuleEvaluation>> =
        await this.connection.transaction((tx) =>
          runRuleEvaluation(tx, { force, limit: batch, after }),
        );
      evaluated += step.evaluated;
      matched += step.matched;
      if (!step.hasMore || !step.last) break;
      after = step.last;
    }
    return { evaluated, matched };
  }

  /** One voucher for each transaction, each in its own transaction; the ones done stay if a later one fails. */
  private async each<T>(
    ids: readonly string[],
    work: (id: string) => Promise<T>,
  ): Promise<T[]> {
    const done: T[] = [];
    for (const [index, id] of ids.entries()) {
      try {
        done.push(await work(id));
      } catch (error) {
        if (error instanceof AccountingError && (done.length || index))
          throw new AccountingError(
            error.reason as ConstructorParameters<typeof AccountingError>[0],
            error.message,
            error.field,
            {
              ...error.metadata,
              processed: done.length,
              failedTransaction: id,
            },
          );
        throw error;
      }
    }
    return done;
  }

  bulkBankEntry(
    caller: DocumentCaller,
    ids: readonly string[],
    account: string,
    call?: ReceiptCall,
  ): Promise<VoucherResult[]> {
    return this.claimed(call, () =>
      this.each(ids, async (id) => {
        const facts = await readFacts(this.connection, id);
        const spec = await bulkEntry(this.connection, facts, account);
        return this.viaVoucher(caller, id, spec);
      }),
    );
  }

  bulkPayment(
    caller: DocumentCaller,
    ids: readonly string[],
    input: Parameters<typeof bulkPayment>[1],
    call?: ReceiptCall,
  ): Promise<VoucherResult[]> {
    return this.claimed(call, () =>
      this.each(ids, async (id) => {
        const facts = await readFacts(this.connection, id);
        return this.viaVoucher(caller, id, bulkPayment(facts, input));
      }),
    );
  }

  /** `create_bulk_internal_transfer`: the transactions of one account, each with its own transfer to the account given. */
  bulkTransfer(
    caller: DocumentCaller,
    ids: readonly string[],
    counterpartAccount: string,
    call?: ReceiptCall,
  ): Promise<VoucherResult[]> {
    return this.claimed(call, () =>
      this.each(ids, async (id) => {
        const facts = await readFacts(this.connection, id);
        const spec = await transferFromTransaction(this.connection, facts, {
          postingDate: facts.date ?? '',
          referenceDate: facts.date ?? '',
          referenceNo: referenceOf(facts),
          counterpartAccount,
        });
        return this.viaVoucher(caller, id, spec);
      }),
    );
  }

  // -------------------------------------------------------------------------------------------------------------------
  // auto_reconcile_vouchers

  /**
   * `auto_reconcile_vouchers` and `start_auto_reconcile`: each approved transaction of the account that has something unallocated
   * takes the vouchers whose reference is the same as its own (`frappe.flags.auto_reconcile_vouchers`). The vouchers the caller may
   * not write are left out (`mayWrite`). At most `limit` transactions a call.
   */
  async autoReconcile(
    bankAccount: string,
    input: Omit<
      Parameters<typeof linkedPayments>[2],
      'documentTypes' | 'autoReconcile'
    > & {
      readonly limit: number;
      readonly mayWrite: (type: string) => Promise<boolean>;
    },
    call?: ReceiptCall,
  ): Promise<{
    reconciled: string[];
    partiallyReconciled: string[];
    processed: number;
    hasMore: boolean;
  }> {
    return this.claimed(call, async () => {
      const page = await this.list({
        bankAccount,
        limit: input.limit,
        offset: 0,
      });
      const reconciled: string[] = [];
      const partial: string[] = [];
      for (const transaction of page.rows) {
        const id = String(transaction.id);
        const found = await linkedPayments(this.connection, id, {
          ...input,
          documentTypes: ['paymentEntry', 'journalEntry'],
          autoReconcile: true,
        });
        const allowed: VoucherInput[] = [];
        for (const item of found)
          if (await input.mayWrite(item.paymentDocument))
            allowed.push({
              paymentDocument: item.paymentDocument,
              paymentName: item.id,
            });
        if (!allowed.length) continue;
        const outcome = await this.reconcile(id, allowed, false);
        if (outcome.status === 'reconciled') reconciled.push(id);
        else if (
          numberOf(transaction.unallocatedAmount) !== outcome.unallocatedAmount
        )
          partial.push(id);
      }
      return {
        reconciled,
        partiallyReconciled: partial,
        processed: page.rows.length,
        hasMore: page.hasMore,
      };
    });
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Clearance date, closing balance

  async updateClearance(
    query: Omit<ClearanceQuery, 'only'>,
    rows: readonly ClearanceChange[],
    call?: ReceiptCall,
  ): Promise<ClearanceDone[]> {
    return transactionUnder(this.connection, call, async (tx) => {
      const done = await updateClearanceDates(tx, query, rows);
      for (const item of done) await this.auditClearance(tx, item);
      return done;
    });
  }

  async setClearance(
    type: string,
    id: string,
    clearanceDate: string | null,
    call?: ReceiptCall,
  ): Promise<ClearanceDone | null> {
    return transactionUnder(this.connection, call, async (tx) => {
      const done = await setVoucherClearance(tx, type, id, clearanceDate);
      if (done) await this.auditClearance(tx, done);
      return done;
    });
  }

  private async auditClearance(
    tx: DatabaseConnection,
    item: ClearanceDone,
  ): Promise<void> {
    await this.deps.audit()?.record(tx, {
      category: 'data',
      action: 'accounting.bankClearance',
      objectType: item.type,
      objectId: item.id,
      ...(item.number ? { objectLabel: item.number } : {}),
      changes: {
        details: { clearanceDateFrom: item.from, clearanceDateTo: item.to },
      },
    });
  }

  updateTransaction(
    id: string,
    input: Parameters<typeof updateTransaction>[2],
    call?: ReceiptCall,
  ) {
    return transactionUnder(this.connection, call, (tx) =>
      updateTransaction(tx, id, input),
    );
  }

  setClosingBalance(
    bankAccount: string,
    date: string,
    balance: number,
    actorId: string,
    call?: ReceiptCall,
  ) {
    return transactionUnder(this.connection, call, (tx) =>
      setClosingBalance(tx, bankAccount, date, balance, actorId),
    );
  }
}

export const newKey = (): string => randomUUID();
