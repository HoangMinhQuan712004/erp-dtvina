import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { readCompany } from '../accounting/company.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { DocumentError } from '../documents/values.js';
import type { StockLedgerService } from '../stock/ledger.js';
import { spreadValueChange } from '../stock/spread.js';
import {
  cashOverLimit,
  claimableLines,
  computeLanded,
  type Claimable,
  type Computed,
  type LandedInput,
  type Problem,
} from './landed-compute.js';
import {
  goodsOf,
  readHead,
  type Source,
  type SourceHead,
} from './landed-goods.js';
import { LANDED_COST, type ReceivingType } from './landed-types.js';
import { APPROVED_STATUSES } from './returns.js';
import type { Row } from './shared.js';

/**
 * What the screens of Phân bổ chi phí mua read (dot-4 2): every figure, what to remind of and why a button is locked. The
 * screens work nothing out.
 */

export interface Reminder {
  readonly kind: 'dutyOnInvoice' | 'createImportInvoice' | 'makeBuyingList';
  /** The receipt, or the payee. */
  readonly of: string;
  readonly invoices?: readonly string[];
  readonly amount?: number;
}

/** Import duty is entered on the import invoice (mục 8, 2), and a payee without an invoice needs a buying list (mục 8, 4). */
export async function remindersOf(
  tx: DatabaseConnection,
  heads: readonly SourceHead[],
  charges: readonly {
    readonly sourceKind: unknown;
    readonly supplier: string | null;
    readonly payeeName: string | null;
    readonly amount: number;
  }[],
): Promise<Reminder[]> {
  const company = (await readCompany(tx)).defaultCurrency;
  const knex = await tx.client<Knex>();
  const out: Reminder[] = [];
  for (const head of heads) {
    if (head.isImport) {
      out.push({
        kind: 'dutyOnInvoice',
        of: head.number,
        invoices: [head.number],
      });
      continue;
    }
    if (head.receiptType !== 'purchaseReceipt') continue;
    const invoices: Row[] = await knex('purchase_invoice_items as l')
      .join('purchase_invoices as i', 'i.id', 'l.document_id')
      .where('l.purchase_receipt', head.receiptId)
      .where('i.is_import', true)
      .whereIn('i.status', APPROVED_STATUSES)
      .distinct('i.number as number');
    if (invoices.length)
      out.push({
        kind: 'dutyOnInvoice',
        of: head.number,
        invoices: invoices.flatMap((row) => text(row.number) ?? []),
      });
    else if (head.currency && head.currency !== company)
      out.push({ kind: 'createImportInvoice', of: head.number });
  }
  for (const charge of charges)
    if (
      charge.sourceKind !== 'invoice' &&
      !charge.supplier &&
      charge.amount > 0
    )
      out.push({
        kind: 'makeBuyingList',
        of: charge.payeeName ?? '',
        amount: charge.amount,
      });
  return out;
}

export interface Rights {
  /** Whether the person sees prices. */
  readonly prices: boolean;
  /** Whether Kế toán is on: accounts and entries are shown. */
  readonly books: boolean;
}

export interface JournalLine {
  readonly accountNumber: string;
  readonly accountName: string;
  readonly debit: number;
  readonly credit: number;
}

async function journalOf(
  tx: DatabaseConnection,
  debits: ReadonlyMap<string, number>,
  credits: ReadonlyMap<string, number>,
): Promise<JournalLine[]> {
  const ids = [...new Set([...debits.keys(), ...credits.keys()])];
  if (!ids.length) return [];
  const accounts = new Map(
    (
      await tx.query
        .selectFrom('accounts')
        .select(['id', 'accountNumber', 'name'])
        .where('id', 'in', ids)
        .execute<Row>()
    ).map((row) => [String(row.id), row]),
  );
  const line = (account: string, debit: number, credit: number) => ({
    accountNumber: text(accounts.get(account)?.accountNumber) ?? '',
    accountName: text(accounts.get(account)?.name) ?? '',
    debit,
    credit,
  });
  return [
    ...[...debits].map(([account, amount]) => line(account, amount, 0)),
    ...[...credits].map(([account, amount]) => line(account, 0, amount)),
  ];
}

const add = (map: Map<string, number>, key: string, amount: number): void => {
  map.set(key, (map.get(key) ?? 0) + amount);
};

/**
 * What confirming would do, line by line. It writes the stock rows the confirmation would write, so the caller runs it in
 * a transaction and rolls that back.
 */
export async function previewLanded(
  tx: DatabaseConnection,
  stock: StockLedgerService,
  input: LandedInput,
  rights: Rights,
) {
  const computed: Computed = await computeLanded(tx, input);
  const problems: Problem[] = [...computed.problems];
  const places = computed.places;
  const cashOver = await cashOverLimit(
    tx,
    computed.charges,
    input.postingDate,
    input.id,
  );
  const reminders = await remindersOf(
    tx,
    computed.heads,
    computed.charges.map((one) => ({
      sourceKind: one.row.sourceKind,
      supplier: one.supplier,
      payeeName: one.payeeName,
      amount: one.amount,
    })),
  );
  const shared = computed.lines.filter((line) => line.total);
  let spread: Awaited<ReturnType<typeof spreadValueChange>> | null = null;
  if (!problems.length && shared.length)
    try {
      spread = await spreadValueChange(tx, stock, {
        voucher: {
          voucherType: LANDED_COST,
          voucherId: 'preview',
          voucherNumber: null,
        },
        postingDate: input.postingDate,
        actorId: null,
        lines: shared.map((line) => ({
          receipt: {
            voucherType: line.head.receiptType,
            voucherId: line.head.receiptId,
            detailNo: line.itemId,
          },
          amount: line.total,
          detailNo: line.itemId,
          receivedQty: line.received,
        })),
      });
    } catch (error) {
      // A closed or frozen period: the confirmation would refuse it too.
      if (!(error instanceof DocumentError)) throw error;
      problems.push({
        code: error.reason as Problem['code'],
        message: error.message,
        metadata: error.metadata,
      });
    }
  const results = new Map(
    (spread?.lines ?? []).map((line) => [String(line.detailNo), line]),
  );
  const items = computed.lines.map((line) => {
    const result = results.get(line.itemId);
    return {
      receiptType: line.head.receiptType,
      receiptId: line.head.receiptId,
      receiptNumber: line.head.number,
      receiptItemId: line.itemId,
      itemCode: line.itemCode,
      itemName: line.itemName,
      warehouse: line.warehouse,
      batchNo: line.batchNo,
      uom: line.uom,
      lineQty: line.lineQty,
      stockUom: line.stockUom,
      receivedQty: line.received,
      remainingQty: result?.remainingQty ?? null,
      ...(rights.prices
        ? {
            amountBefore: roundTo(line.goods, places),
            total: line.total,
            toStock: result?.toStock ?? null,
            toIssued: result?.toIssued ?? null,
            rateBefore: line.rateBefore,
            rateAfter: line.rateAfter,
          }
        : {}),
    };
  });
  const sum = (values: readonly number[]): number =>
    roundTo(
      values.reduce((all, one) => all + one, 0),
      places,
    );
  let journal: JournalLine[] | null = null;
  if (rights.books && rights.prices && spread) {
    const debits = new Map<string, number>();
    for (const part of spread.adjustments)
      add(debits, part.account, part.amount);
    for (const part of spread.issued) add(debits, part.account, part.amount);
    const credits = new Map<string, number>();
    for (const charge of computed.charges)
      if (charge.creditAccount)
        add(credits, charge.creditAccount, charge.amount);
    journal = await journalOf(tx, debits, credits);
  }
  const goodsBefore = sum(computed.lines.map((line) => line.goods));
  return {
    totalCharges: computed.totalCharges,
    totals: rights.prices
      ? {
          goodsBefore,
          goodsAfter: roundTo(goodsBefore + computed.totalCharges, places),
          toStock: spread
            ? sum(spread.lines.map((line) => line.toStock))
            : null,
          toIssued: spread
            ? sum(spread.lines.map((line) => line.toIssued))
            : null,
        }
      : null,
    items,
    journal,
    reminders,
    cashOver,
    problems,
    qtyBlocked: computed.qtyBlocked,
    canConfirm: !problems.length,
  };
}

// ---- choosing ----------------------------------------------------------------------------------------------------------

export interface SourceChoice extends Source {
  readonly number: string;
  readonly date: string;
  readonly supplierName: string;
  readonly isImport: boolean;
}

/** The receipts and the stock invoices a voucher may take, newest first, before the caller's scope is applied. */
export async function sourceChoices(
  tx: DatabaseConnection,
  q: string,
  limit: number,
): Promise<SourceChoice[]> {
  const knex = await tx.client<Knex>();
  const out: SourceChoice[] = [];
  for (const [receiptType, table] of [
    ['purchaseReceipt', 'purchase_receipts'],
    ['purchaseInvoice', 'purchase_invoices'],
  ] as const) {
    const query = knex(table)
      .whereIn('status', APPROVED_STATUSES)
      .where((w) => {
        void w.where('is_return', false).orWhereNull('is_return');
      })
      .select('id')
      .orderBy('posting_date', 'desc')
      .orderBy('id', 'desc')
      .limit(limit);
    if (receiptType === 'purchaseInvoice')
      void query.where('update_stock', true);
    if (q) {
      const like = `%${q.toLowerCase()}%`;
      void query.where((w) => {
        void w
          .whereRaw('lower(number) like ?', [like])
          .orWhereRaw('lower(supplier_name) like ?', [like]);
      });
    }
    for (const row of (await query) as Row[]) {
      const head = await readHead(tx, {
        receiptType,
        receiptId: String(row.id),
      });
      if (head?.usable)
        out.push({
          receiptType,
          receiptId: head.receiptId,
          number: head.number,
          date: head.date,
          supplierName: head.supplierName,
          isImport: head.isImport,
        });
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}

/** The invoice cost lines with something left to share. */
export async function invoiceCostChoices(
  tx: DatabaseConnection,
  q: string,
  except: string | null,
): Promise<Claimable[]> {
  const knex = await tx.client<Knex>();
  const query = knex('purchase_invoices')
    .whereIn('status', APPROVED_STATUSES)
    .where((w) => {
      void w.where('is_return', false).orWhereNull('is_return');
    })
    .select('id')
    .orderBy('posting_date', 'desc')
    .orderBy('id', 'desc')
    .limit(100);
  if (q) {
    const like = `%${q.toLowerCase()}%`;
    void query.where((w) => {
      void w
        .whereRaw('lower(number) like ?', [like])
        .orWhereRaw('lower(supplier_name) like ?', [like]);
    });
  }
  const ids = ((await query) as Row[]).map((row) => String(row.id));
  return (await claimableLines(tx, { invoiceIds: ids }, except))
    .filter((line) => line.available > 0)
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** The vouchers, drafts and confirmed, made on one receipt or invoice. */
export async function vouchersOn(
  tx: DatabaseConnection,
  receiptType: ReceivingType,
  receiptId: string,
): Promise<
  { readonly id: string; readonly number: string; readonly status: string }[]
> {
  const knex = await tx.client<Knex>();
  const rows: Row[] = await knex('landed_cost_receipts as r')
    .join('landed_cost_vouchers as v', 'v.id', 'r.document_id')
    .where('r.receipt_id', receiptId)
    .where('r.receipt_type', receiptType)
    .whereNot('v.status', 'cancelled')
    .select('v.id as id', 'v.number as number', 'v.status as status');
  return rows.map((row) => ({
    id: String(row.id),
    number: text(row.number) ?? '',
    status: String(row.status),
  }));
}

/** Whether a receipt or an invoice has goods a cost can be shared into. */
export async function takesCosts(
  tx: DatabaseConnection,
  source: Source,
): Promise<boolean> {
  const head = await readHead(tx, source);
  if (!head?.usable) return false;
  return (await goodsOf(tx, head, null)).some((line) => line.received > 0);
}

// ---- the payment slip --------------------------------------------------------------------------------------------------

/** What the 02 - TT of one charge line paid at once says. */
export async function slipOf(
  tx: DatabaseConnection,
  kind: 'landedCost' | 'purchaseReceipt',
  recordId: string,
  chargeId: string,
  books: boolean,
) {
  const [heads, charges] =
    kind === 'landedCost'
      ? (['landedCostVouchers', 'landedCostCharges'] as const)
      : (['purchaseReceipts', 'purchaseReceiptCharges'] as const);
  const head = await tx.query
    .selectFrom(heads)
    .select(['postingDate', 'status'])
    .where('id', '=', recordId)
    .executeTakeFirst<Row>();
  const charge = await tx.query
    .selectFrom(charges)
    .selectAll()
    .where('id', '=', chargeId)
    .where('documentId', '=', recordId)
    .executeTakeFirst<Row>();
  if (!head || !charge || !text(charge.paymentNumber))
    throw new DocumentError('DOC_NOT_FOUND', 'This line has no payment slip.');
  const supplier = text(charge.supplier)
    ? await tx.query
        .selectFrom('suppliers')
        .select(['name'])
        .where('id', '=', String(charge.supplier))
        .executeTakeFirst<Row>()
    : undefined;
  let debit = '';
  let credit = '';
  if (books) {
    const voucherType = kind === 'landedCost' ? LANDED_COST : 'purchaseReceipt';
    const knex = await tx.client<Knex>();
    const rows: Row[] = await knex('gl_entries as g')
      .join('accounts as a', 'a.id', 'g.account')
      .where('g.voucher_type', voucherType)
      .where('g.voucher_no', recordId)
      .where('g.is_cancelled', false)
      .select(
        'a.account_number as number',
        'g.debit as debit',
        'g.account as account',
      );
    debit = [
      ...new Set(
        rows
          .filter((row) => numberOf(row.debit) > 0)
          .map((row) => text(row.number) ?? ''),
      ),
    ]
      .sort()
      .join(', ');
    credit =
      text(rows.find((row) => row.account === charge.creditAccount)?.number) ??
      '';
  }
  return {
    number: String(charge.paymentNumber),
    postingDate: dateText(head.postingDate) ?? '',
    payee: text(charge.payeeName) ?? text(supplier?.name) ?? '',
    reason: text(charge.description) ?? '',
    chargeType: text(charge.chargeType) ?? 'other',
    amount: numberOf(charge.amount),
    currency: (await readCompany(tx)).defaultCurrency,
    debit,
    credit,
    cancelled: head.status === 'cancelled',
    paidAtOnce: Boolean(text(charge.paymentSource)),
    cash: flag(charge.paymentSource === 'cash'),
  };
}
