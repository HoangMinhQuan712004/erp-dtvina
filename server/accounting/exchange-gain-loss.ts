import type { DatabaseConnection } from '@nocobase/db';
import { createServiceToken, type ServiceToken } from '@nocobase/service-provider';

import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { AccountingError } from './errors.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { readCompany } from './company.js';
import { referenceDocumentName } from './payment-rules.js';
import { dateText, flag, text } from './records.js';
import { JOURNAL_COLLECTION, JOURNAL_LINES_COLLECTION, JOURNAL_TYPE } from './journal-types.js';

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
  async bookForPayment(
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
    const referenceNumber = async (type: string, id: string): Promise<string> => {
      const query = connection.query;
      const found =
        type === 'salesInvoice'
          ? await query.selectFrom('salesInvoices').select('number').where('id', '=', id).executeTakeFirst<Row>()
          : type === 'purchaseInvoice'
            ? await query.selectFrom('purchaseInvoices').select('number').where('id', '=', id).executeTakeFirst<Row>()
            : type === 'journalEntry'
              ? await query.selectFrom('journalEntries').select('number').where('id', '=', id).executeTakeFirst<Row>()
              : undefined;
      return text(found?.number) ?? id;
    };
    for (const row of pending) {
      const rowId = String(row.id);
      if (booked.has(rowId)) continue;
      const gainLoss = roundTo(numberOf(row.exchangeGainLoss), precision);
      if (!gainLoss) continue;
      const receive = text(payment.paymentType) === 'receive';
      const partyAccount = flag(payment.bookAdvancePaymentsInSeparatePartyAccount)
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
      const reverseDebit = !debit;
      // `get_exchange_gain_loss_account`: the credit side of the pair is the gain, the debit side the loss.
      const account = reverseDebit
        ? (company.exchangeLossAccount ?? company.exchangeGainLossAccount)
        : (company.exchangeGainAccount ?? company.exchangeGainLossAccount);
      if (!account)
        throw new AccountingError(
          'ACCOUNTING_FX_GAIN_LOSS_ACCOUNT',
          'Set the exchange gain and loss accounts in the company.',
        );
      const amount = Math.abs(gainLoss);
      const party = { partyType: text(payment.partyType), party: text(payment.party) };
      const centre = text(payment.costCenter) ?? company.costCenter;
      const documents = this.deps.documents();
      const created = await documents.create(caller, JOURNAL_TYPE, {
        values: {
          voucherType: 'exchangeGainOrLoss',
          postingDate: this.postingDate(payment, row),
          multiCurrency: true,
          customRemark: true,
          remark: `${exchangeRemarkPrefix(typeof payment.number === 'string' ? payment.number : paymentId)} theo ${referenceDocumentName(referenceType)} ${await referenceNumber(referenceType, String(row.referenceName))}`,
        },
        lines: {
          accounts: [
            {
              values: {
                account: partyAccount,
                ...party,
                accountCurrency: text(accountRow?.accountCurrency) ?? company.defaultCurrency,
                exchangeRate: 0,
                costCenter: centre,
                project: text(payment.project),
                referenceType,
                referenceName: String(row.referenceName),
                referenceDetailNo: rowId,
                [debit ? 'debit' : 'credit']: amount,
                [debit ? 'debitInAccountCurrency' : 'creditInAccountCurrency']: 0,
              },
            },
            {
              values: {
                account,
                accountCurrency: company.defaultCurrency,
                exchangeRate: 1,
                costCenter: centre,
                project: text(payment.project),
                referenceType: 'paymentEntry',
                referenceName: paymentId,
                referenceDetailNo: rowId,
                [reverseDebit ? 'debit' : 'credit']: amount,
                [reverseDebit ? 'debitInAccountCurrency' : 'creditInAccountCurrency']: 0,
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
      made.push({ id, reference: `${referenceType}:${String(row.referenceName)}`, amount: gainLoss });
    }
    return made;
  }

  /**
   * `cancel_exchange_gain_loss_journal`: cancels the approved exchange gain or loss journals that name the voucher; with `only`, those
   * made for that one pair (exactly two references: the voucher and `only`).
   */
  async cancelFor(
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
        const names = refs.map((ref) => `${String(ref.referenceType)}:${String(ref.referenceName)}`);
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
  createServiceToken<ExchangeGainLossService>('erp2.accounting.exchangeGainLoss');
