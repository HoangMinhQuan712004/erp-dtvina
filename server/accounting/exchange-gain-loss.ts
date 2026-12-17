import type { DatabaseConnection } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { asSystemWrite } from '../documents/system-write.js';
import { AccountingError } from './errors.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { readCompany } from './company.js';
import { referenceDocumentName } from './payment-rules.js';
import { dateText, flag, text } from './records.js';
import {
  JOURNAL_COLLECTION,
  JOURNAL_LINES_COLLECTION,
  JOURNAL_TYPE,
} from './journal-types.js';

type Row = Record<string, unknown>;

/**
 * The exchange gain or loss journal (B17, gd3-ngoai-te.md 3; ERPNext `accounts/services/exchange_gain_loss.py` and `create_gain_loss_journal`
 * of `accounts/utils.py`). When a payment settles an invoice in a foreign currency at another rate than the invoice was booked at, the
 * payment's reference row carries the difference in the company's currency (`exchangeGainLoss`); this service books it as one journal
 * entry of type `exchangeGainOrLoss` per reference row, each with two lines:
 *
 * - the party's line against the invoice (in the party account, `account_currency` of that account, rate 0, nothing in the account's
 *   currency), debit when the payment paid more than the invoice was worth and the party is a customer, flipped for a payable;
 * - the gain account (credit) or the loss account (debit): `exchangeGainAccount` / `exchangeLossAccount` of the company, else the one
 *   `exchangeGainLossAccount` (company.json). The coordinator's decision 1 splits them (515 gain, 635 loss) where ERPNext has one.
 *
 * It is made in the payment's own transaction (`make_gl_entries` calls `make_exchange_gain_loss_journal`; `reconcile_against_document`
 * and the unreconcile do the same), joined to it through `DocumentService.join`: a journal that cannot be made fails the approval and
 * nothing stays. The booking skips a reference row that already has its journal (`booked`), as ERPNext does.
 *
 * The journal is the machine's: it is made and cancelled as a system write, so it asks neither for the approver's right to
 * journal entries nor for accounting to be switched on (docs/design/ngoai-te.md, decision 7).
 */

export interface GainLossDeps {
  readonly database: () => DatabaseConnection;
  readonly documents: () => DocumentService;
  readonly callerFor: (userId: string) => DocumentCaller | undefined;
  readonly logger?: { warn(bindings: object, message: string): void };
}

export interface BookedJournal {
  readonly id: string;
  readonly reference: string;
  readonly amount: number;
}

/** A part of a journal entry advance given to an invoice, and what it leaves over. */
export interface AdvanceGainLoss {
  readonly entryId: string;
  readonly lineId: string;
  readonly referenceType: string;
  readonly referenceName: string;
  readonly partyType: 'customer' | 'supplier';
  readonly party: string;
  readonly partyAccount: string;
  readonly difference: number;
  readonly currency: string;
  readonly costCenter: string | null;
  readonly project: string | null;
  readonly actorId?: string | null | undefined;
}

/** The revalued value of a part of an advance, on its way to the invoice the part pays. */
export interface RevaluationMove {
  readonly sourceType: 'paymentEntry' | 'journalEntry';
  readonly sourceName: string;
  readonly referenceType: string;
  readonly referenceName: string;
  readonly partyType: 'customer' | 'supplier';
  readonly party: string;
  readonly partyAccount: string;
  readonly amount: number;
  readonly currency: string;
  readonly costCenter: string | null;
  readonly project: string | null;
  readonly actorId?: string | null | undefined;
}

interface GainLossJournal {
  readonly postingDate: string | null;
  readonly remark: string;
  readonly partyAccount: string;
  readonly party: { partyType: string | null; party: string | null };
  readonly currency: string;
  readonly companyCurrency: string;
  readonly costCenter: string | null;
  readonly project: string | null;
  readonly referenceType: string;
  readonly referenceName: string;
  readonly sourceType: string;
  readonly sourceName: string;
  readonly detail: string | null;
  readonly debit: boolean;
  readonly amount: number;
  /** The result account; null for a second line on the party's account, naming the source. */
  readonly account: string | null;
}

const PAYABLE = 'payable';

/** `is_payable_account`: a purchase invoice, or an entry or payment on a payable account. */
/**
 * The start of the remark of an exchange gain or loss journal, in the application's language (a remark is stored text a person
 * reads later). The payment screen finds its journals by this prefix (`gain-loss-block.tsx`): change both together.
 */
export function exchangeRemarkPrefix(paymentNumber: string): string {
  return `Chênh lệch tỷ giá của ${paymentNumber}`;
}

function payable(referenceType: string, accountType: string | null): boolean {
  return (
    referenceType === 'purchaseInvoice' ||
    ((referenceType === 'journalEntry' || referenceType === 'paymentEntry') &&
      accountType === PAYABLE)
  );
}

export class ExchangeGainLossService {
  constructor(private readonly deps: GainLossDeps) {}

  /**
   * Books every reference row of an approved payment that has a gain or loss and no journal yet. `actorId` is the person the journals
   * are made for (the payment's approver, else its owner).
   */
  bookForPayment(
    paymentId: string,
    actorId?: string | null,
  ): Promise<BookedJournal[]> {
    return asSystemWrite([JOURNAL_TYPE], () => this.book(paymentId, actorId));
  }

  private async book(
    paymentId: string,
    actorId?: string | null,
  ): Promise<BookedJournal[]> {
    const connection = this.deps.database();
    const payment = await connection.query
      .selectFrom('paymentEntries')
      .selectAll()
      .where('id', '=', paymentId)
      .executeTakeFirst<Row>();
    if (!payment || text(payment.status) !== 'approved') return [];
    const rows = await connection.query
      .selectFrom('paymentEntryReferences')
      .selectAll()
      .where('documentId', '=', paymentId)
      .orderBy('sort')
      .execute<Row>();
    const pending = rows.filter((row) => numberOf(row.exchangeGainLoss) !== 0);
    if (!pending.length) return [];
    const userId = actorId ?? text(payment.ownerId);
    const caller = userId ? this.deps.callerFor(userId) : undefined;
    if (!caller)
      throw new AccountingError(
        'ACCOUNTING_FX_GAIN_LOSS_CALLER',
        'No person to book the exchange gain or loss for.',
      );
    const company = await readCompany(connection);
    const booked = await this.bookedRows(connection, paymentId);
    const made: BookedJournal[] = [];
    const precision = precisionOf(company.defaultCurrency);
    // The remark names the voucher by its number (a person reads it on the journal), never by its id.
    const referenceNumber = async (
      type: string,
      id: string,
    ): Promise<string> => {
      const query = connection.query;
      const found =
        type === 'salesInvoice'
          ? await query
              .selectFrom('salesInvoices')
              .select('number')
              .where('id', '=', id)
              .executeTakeFirst<Row>()
          : type === 'purchaseInvoice'
            ? await query
                .selectFrom('purchaseInvoices')
                .select('number')
                .where('id', '=', id)
                .executeTakeFirst<Row>()
            : type === 'journalEntry'
              ? await query
                  .selectFrom('journalEntries')
                  .select('number')
                  .where('id', '=', id)
                  .executeTakeFirst<Row>()
              : undefined;
      return text(found?.number) ?? id;
    };
    for (const row of pending) {
      const rowId = String(row.id);
      if (booked.has(rowId)) continue;
      const gainLoss = roundTo(numberOf(row.exchangeGainLoss), precision);
      if (!gainLoss) continue;
      const receive = text(payment.paymentType) === 'receive';
      const partyAccount = flag(
        payment.bookAdvancePaymentsInSeparatePartyAccount,
      )
        ? (text(row.account) ?? '')
        : (text(receive ? payment.paidFrom : payment.paidTo) ?? '');
      const accountRow = await connection.query
        .selectFrom('accounts')
        .select(['accountCurrency', 'accountType'])
        .where('id', '=', partyAccount)
        .executeTakeFirst<Row>();
      const referenceType = String(row.referenceDoctype);
      let debit = gainLoss > 0;
      if (payable(referenceType, text(accountRow?.accountType))) debit = !debit;
      // `get_exchange_gain_loss_account`: the credit side of the pair is the gain, the debit side the loss.
      const account = !debit
        ? (company.exchangeLossAccount ?? company.exchangeGainLossAccount)
        : (company.exchangeGainAccount ?? company.exchangeGainLossAccount);
      if (!account)
        throw new AccountingError(
          'ACCOUNTING_FX_GAIN_LOSS_ACCOUNT',
          'Set the exchange gain and loss accounts in the company.',
        );
      const amount = Math.abs(gainLoss);
      const party = {
        partyType: text(payment.partyType),
        party: text(payment.party),
      };
      const centre = text(payment.costCenter) ?? company.costCenter;
      const id = await this.journal(caller, {
        postingDate: this.postingDate(payment, row),
        remark: `${exchangeRemarkPrefix(typeof payment.number === 'string' ? payment.number : paymentId)} theo ${referenceDocumentName(referenceType)} ${await referenceNumber(referenceType, String(row.referenceName))}`,
        partyAccount,
        party,
        // The line is in the currency of the debt, which the account kept in dong does not name (decision 1).
        currency:
          text(
            receive
              ? payment.paidFromAccountCurrency
              : payment.paidToAccountCurrency,
          ) ?? company.defaultCurrency,
        companyCurrency: company.defaultCurrency,
        costCenter: centre,
        project: text(payment.project),
        referenceType,
        referenceName: String(row.referenceName),
        sourceType: 'paymentEntry',
        sourceName: paymentId,
        detail: rowId,
        debit,
        amount,
        account,
      });
      made.push({
        id,
        reference: `${referenceType}:${String(row.referenceName)}`,
        amount: gainLoss,
      });
    }
    return made;
  }

  /**
   * The gain or loss of a part of a journal entry advance given to an invoice (ERPNext `update_reference_in_journal_entry`,
   * then `make_exchange_gain_loss_journal`): the same journal as a payment's, its result line naming the advance entry.
   */
  bookForAdvance(input: AdvanceGainLoss): Promise<string | null> {
    return asSystemWrite([JOURNAL_TYPE], () => this.advance(input));
  }

  /**
   * The value revaluations gave an advance goes with it to the invoice: two lines on the party's account, one naming the
   * invoice and one the advance, no profit or loss (it was booked when revalued).
   */
  moveRevaluation(input: RevaluationMove): Promise<string | null> {
    return asSystemWrite([JOURNAL_TYPE], () => this.move(input));
  }

  private async move(input: RevaluationMove): Promise<string | null> {
    if (!input.amount) return null;
    const connection = this.deps.database();
    const source = await connection.query
      .selectFrom(
        input.sourceType === 'paymentEntry'
          ? 'paymentEntries'
          : JOURNAL_COLLECTION,
      )
      .select(['number', 'postingDate', 'ownerId'])
      .where('id', '=', input.sourceName)
      .executeTakeFirst<Row>();
    const userId = input.actorId ?? text(source?.ownerId);
    const caller = userId ? this.deps.callerFor(userId) : undefined;
    if (!source || !caller)
      throw new AccountingError(
        'ACCOUNTING_FX_GAIN_LOSS_CALLER',
        'No person to book the exchange gain or loss for.',
      );
    const company = await readCompany(connection);
    const invoice = await connection.query
      .selectFrom(
        input.referenceType === 'salesInvoice'
          ? 'salesInvoices'
          : 'purchaseInvoices',
      )
      .select(['number', 'postingDate'])
      .where('id', '=', input.referenceName)
      .executeTakeFirst<Row>();
    const paid = dateText(source.postingDate);
    const billed = dateText(invoice?.postingDate);
    // The invoice's line takes the side that settles it for a value above what was paid, the advance's the other one.
    const settling = input.partyType === 'supplier';
    return this.journal(caller, {
      postingDate: paid && billed && billed > paid ? billed : paid,
      remark: `${exchangeRemarkPrefix(text(source.number) ?? input.sourceName)} theo ${referenceDocumentName(input.referenceType)} ${text(invoice?.number) ?? input.referenceName}`,
      partyAccount: input.partyAccount,
      party: { partyType: input.partyType, party: input.party },
      currency: input.currency,
      companyCurrency: company.defaultCurrency,
      costCenter: input.costCenter ?? company.costCenter,
      project: input.project,
      referenceType: input.referenceType,
      referenceName: input.referenceName,
      sourceType: input.sourceType,
      sourceName: input.sourceName,
      detail: null,
      debit: input.amount > 0 ? settling : !settling,
      amount: Math.abs(input.amount),
      account: null,
    });
  }

  private async advance(input: AdvanceGainLoss): Promise<string | null> {
    if (!input.difference) return null;
    const connection = this.deps.database();
    const entry = await connection.query
      .selectFrom(JOURNAL_COLLECTION)
      .select(['number', 'postingDate', 'ownerId'])
      .where('id', '=', input.entryId)
      .executeTakeFirst<Row>();
    const userId = input.actorId ?? text(entry?.ownerId);
    const caller = userId ? this.deps.callerFor(userId) : undefined;
    if (!entry || !caller)
      throw new AccountingError(
        'ACCOUNTING_FX_GAIN_LOSS_CALLER',
        'No person to book the exchange gain or loss for.',
      );
    const company = await readCompany(connection);
    const invoice = await connection.query
      .selectFrom(
        input.referenceType === 'salesInvoice'
          ? 'salesInvoices'
          : 'purchaseInvoices',
      )
      .select(['number', 'postingDate'])
      .where('id', '=', input.referenceName)
      .executeTakeFirst<Row>();
    // The party line settles the debt (debit a payable, credit a receivable) by what the advance is short of its value.
    const settling = input.partyType === 'supplier';
    const debit = input.difference > 0 ? settling : !settling;
    const account = debit
      ? (company.exchangeGainAccount ?? company.exchangeGainLossAccount)
      : (company.exchangeLossAccount ?? company.exchangeGainLossAccount);
    if (!account)
      throw new AccountingError(
        'ACCOUNTING_FX_GAIN_LOSS_ACCOUNT',
        'Set the exchange gain and loss accounts in the company.',
      );
    const paid = dateText(entry.postingDate);
    const billed = dateText(invoice?.postingDate);
    return this.journal(caller, {
      // The later of the two days: before it there is nothing to differ.
      postingDate: paid && billed && billed > paid ? billed : paid,
      remark: `${exchangeRemarkPrefix(text(entry.number) ?? input.entryId)} theo ${referenceDocumentName(input.referenceType)} ${text(invoice?.number) ?? input.referenceName}`,
      partyAccount: input.partyAccount,
      party: { partyType: input.partyType, party: input.party },
      currency: input.currency,
      companyCurrency: company.defaultCurrency,
      costCenter: input.costCenter ?? company.costCenter,
      project: input.project,
      referenceType: input.referenceType,
      referenceName: input.referenceName,
      sourceType: JOURNAL_TYPE,
      sourceName: input.entryId,
      detail: input.lineId,
      debit,
      amount: Math.abs(input.difference),
      account,
    });
  }

  /** The two lines of an exchange gain or loss journal, made and approved. */
  private async journal(
    caller: DocumentCaller,
    input: GainLossJournal,
  ): Promise<string> {
    const connection = this.deps.database();
    const documents = this.deps.documents();
    const reverseDebit = !input.debit;
    const created = await documents.create(caller, JOURNAL_TYPE, {
      values: {
        voucherType: 'exchangeGainOrLoss',
        postingDate: input.postingDate,
        multiCurrency: true,
        customRemark: true,
        remark: input.remark,
      },
      lines: {
        accounts: [
          {
            values: {
              account: input.partyAccount,
              ...input.party,
              accountCurrency: input.currency,
              exchangeRate: 0,
              costCenter: input.costCenter,
              project: input.project,
              referenceType: input.referenceType,
              referenceName: input.referenceName,
              referenceDetailNo: input.detail,
              [input.debit ? 'debit' : 'credit']: input.amount,
              [input.debit
                ? 'debitInAccountCurrency'
                : 'creditInAccountCurrency']: 0,
            },
          },
          {
            values: {
              ...(input.account
                ? {
                    account: input.account,
                    accountCurrency: input.companyCurrency,
                    exchangeRate: 1,
                  }
                : {
                    account: input.partyAccount,
                    ...input.party,
                    accountCurrency: input.currency,
                    exchangeRate: 0,
                  }),
              costCenter: input.costCenter,
              project: input.project,
              referenceType: input.sourceType,
              referenceName: input.sourceName,
              referenceDetailNo: input.detail,
              [reverseDebit ? 'debit' : 'credit']: input.amount,
              [reverseDebit
                ? 'debitInAccountCurrency'
                : 'creditInAccountCurrency']: 0,
            },
          },
        ],
      },
    });
    const id = String(created.id);
    // `is_system_generated`: the document service never takes it from a client, so it is set here, before the approval.
    await connection.query
      .updateTable(JOURNAL_COLLECTION)
      .set({ isSystemGenerated: true })
      .where('id', '=', id)
      .execute();
    try {
      await documents.transition(caller, JOURNAL_TYPE, id, 'submit');
    } catch (error) {
      await documents.remove(caller, JOURNAL_TYPE, id).catch(() => undefined);
      throw error;
    }
    return id;
  }

  /**
   * `cancel_exchange_gain_loss_journal`: cancels the approved exchange gain or loss journals that name the voucher; with `only`, those
   * made for that one pair (exactly two references: the voucher and `only`).
   */
  cancelFor(
    parent: { readonly type: string; readonly id: string },
    userId: string,
    only?: { readonly type: string; readonly id: string },
  ): Promise<string[]> {
    return asSystemWrite([JOURNAL_TYPE], () =>
      this.cancel(parent, userId, only),
    );
  }

  private async cancel(
    parent: { readonly type: string; readonly id: string },
    userId: string,
    only?: { readonly type: string; readonly id: string },
  ): Promise<string[]> {
    const connection = this.deps.database();
    const caller = this.deps.callerFor(userId);
    if (!caller) return [];
    const lines = await connection.query
      .selectFrom(JOURNAL_LINES_COLLECTION)
      .select(['documentId'])
      .where('referenceType', '=', parent.type)
      .where('referenceName', '=', parent.id)
      .execute<Row>();
    const ids = [...new Set(lines.map((line) => String(line.documentId)))];
    const cancelled: string[] = [];
    for (const id of ids) {
      const entry = await connection.query
        .selectFrom(JOURNAL_COLLECTION)
        .select(['status', 'voucherType'])
        .where('id', '=', id)
        .executeTakeFirst<Row>();
      if (
        !entry ||
        text(entry.status) !== 'approved' ||
        text(entry.voucherType) !== 'exchangeGainOrLoss'
      )
        continue;
      if (only) {
        const refs = await connection.query
          .selectFrom(JOURNAL_LINES_COLLECTION)
          .select(['referenceType', 'referenceName'])
          .where('documentId', '=', id)
          .execute<Row>();
        const names = refs.map(
          (ref) => `${String(ref.referenceType)}:${String(ref.referenceName)}`,
        );
        if (
          names.length !== 2 ||
          !names.includes(`${parent.type}:${parent.id}`) ||
          !names.includes(`${only.type}:${only.id}`)
        )
          continue;
      }
      await this.deps
        .documents()
        .transition(caller, JOURNAL_TYPE, id, 'cancel', {
          reason: 'Chứng từ gốc của chênh lệch tỷ giá đã huỷ',
        });
      cancelled.push(id);
    }
    return cancelled;
  }

  /** The reference rows of the payment that already have an approved exchange gain or loss journal (`booked` of the ERPNext function). */
  private async bookedRows(
    connection: DatabaseConnection,
    paymentId: string,
  ): Promise<Set<string>> {
    const lines = await connection.query
      .selectFrom(JOURNAL_LINES_COLLECTION)
      .select(['documentId', 'referenceDetailNo'])
      .where('referenceType', '=', 'paymentEntry')
      .where('referenceName', '=', paymentId)
      .execute<Row>();
    const booked = new Set<string>();
    for (const line of lines) {
      const entry = await connection.query
        .selectFrom(JOURNAL_COLLECTION)
        .select(['status', 'voucherType'])
        .where('id', '=', String(line.documentId))
        .executeTakeFirst<Row>();
      if (
        entry &&
        text(entry.status) === 'approved' &&
        text(entry.voucherType) === 'exchangeGainOrLoss'
      )
        booked.add(String(line.referenceDetailNo));
    }
    return booked;
  }

  /** `exchange_gain_loss_posting_date` of Accounts Settings is read by the caller; the default is the payment's own day. */
  private postingDate(payment: Row, row: Row): string | null {
    return dateText(row.reconcileEffectOn) ?? dateText(payment.postingDate);
  }
}

export const exchangeGainLossServiceToken: ServiceToken<ExchangeGainLossService> =
  createServiceToken<ExchangeGainLossService>(
    'erp2.accounting.exchangeGainLoss',
  );
