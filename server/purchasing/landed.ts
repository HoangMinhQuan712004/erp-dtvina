import type { Knex } from 'knex';
import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import { readCompany } from '../accounting/company.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import type {
  PostingService,
  PostingStepHandler,
} from '../accounting/posting.js';
import type {
  PostingBuildContext,
  PostingLine,
} from '../accounting/posting-types.js';
import { dateText, flag, text } from '../accounting/records.js';
import { docKey } from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import type { DocumentCaller } from '../documents/service.js';
import type { NumberingService } from '../numbering/service.js';
import { lockEntries } from '../process/progress.js';
import type { StockLedgerService } from '../stock/ledger.js';
import { spreadValueChange } from '../stock/spread.js';
import { CASH_LIMIT } from './cash-rule.js';
import { releaseChargePayments } from './charge-release.js';
import {
  cashOverLimit,
  computeLanded,
  type Computed,
  type LandedInput,
  type Problem,
} from './landed-compute.js';
import {
  goodsOf,
  readHead,
  returnLinesOf,
  type Source,
} from './landed-goods.js';
import {
  LANDED_COST,
  type DistributeBy,
  type ReceivingType,
} from './landed-types.js';
import { assignChargeDueDates } from './charge-due.js';
import { assignSlipNumbers, refusePayment } from './payment-slips.js';
import { parseList } from './returns.js';
import { refuse, today, type Row } from './shared.js';

/**
 * The rules, the confirmation and the books of Phân bổ chi phí mua (dot-4 mục 2 and 8). Confirming locks the receipts and
 * the invoices it takes from, then reads: two confirmations of one invoice line follow each other.
 */

const SERVER_FIELDS = [
  'totalCharges',
  'totalToStock',
  'totalToIssued',
  'approvedAt',
  'booking',
  'receiptNumbers',
];

const RECOMPUTE = ['postingDate', 'distributeBy'];

export interface BookingEntry {
  readonly account: string;
  readonly costCenter: string | null;
  readonly amount: number;
  readonly detailNo: string;
}

export async function storedRows(
  tx: DatabaseConnection,
  table: 'landedCostReceipts' | 'landedCostCharges' | 'landedCostItems',
  id: string,
): Promise<Row[]> {
  return tx.query
    .selectFrom(table)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
}

const bare = (row: Row): Row => {
  const out = { ...row };
  delete out.id;
  delete out.documentId;
  delete out.sort;
  return out;
};

export const sourcesOf = (rows: readonly Row[]): Source[] => {
  const seen = new Set<string>();
  return rows.flatMap((row) => {
    const receiptType = text(row.receiptType) as ReceivingType | null;
    const receiptId = text(row.receiptId);
    if (!receiptType || !receiptId || seen.has(receiptId)) return [];
    seen.add(receiptId);
    return [{ receiptType, receiptId }];
  });
};

export const manualOf = (rows: readonly Row[]): Map<string, number> =>
  new Map(
    rows.flatMap((row) =>
      text(row.receiptItemId)
        ? [[String(row.receiptItemId), numberOf(row.manualAmount)] as const]
        : [],
    ),
  );

/** The line rows a computation gives, as they are stored. */
export function computedRows(computed: Computed): {
  readonly receipts: Row[];
  readonly charges: Row[];
  readonly items: Row[];
} {
  return {
    receipts: computed.heads.map((head) => ({
      receiptType: head.receiptType,
      receiptId: head.receiptId,
      receiptNumber: head.number,
      receiptDate: head.date || null,
      supplierName: head.supplierName,
    })),
    charges: computed.charges.map((charge) => ({
      chargeType: text(charge.row.chargeType),
      description: text(charge.row.description),
      sourceKind: charge.row.sourceKind === 'invoice' ? 'invoice' : 'manual',
      purchaseInvoice: charge.invoiceId,
      purchaseInvoiceItem: text(charge.row.purchaseInvoiceItem),
      invoiceNumber: charge.invoiceNumber,
      supplier: charge.supplier,
      payeeName: charge.payeeName,
      paymentSource: charge.paymentSource,
      amount: charge.amount,
      creditAccount: charge.creditAccount,
      costCenter: charge.costCenter,
      paymentNumber: null,
    })),
    items: computed.lines.map((line) => ({
      receiptType: line.head.receiptType,
      receiptId: line.head.receiptId,
      receiptItemId: line.itemId,
      receiptNumber: line.head.number,
      itemCode: line.itemCode,
      itemName: line.itemName,
      warehouse: line.warehouse,
      batchNo: line.batchNo,
      uom: line.uom,
      lineQty: line.lineQty,
      stockUom: line.stockUom,
      receivedQty: line.received,
      amountBefore: roundTo(line.goods, computed.places),
      remainingQty: null,
      manualAmount: line.manual,
      chargeShares: JSON.stringify(line.shares),
      total: line.total,
      toStock: null,
      toIssued: null,
      rateBefore: line.rateBefore,
      rateAfter: line.rateAfter,
    })),
  };
}

/** What a person must hold to record money as paid at once. */
export interface LandedPrepared {
  readonly canPay: boolean;
}

export function landedRules(
  canPay: (caller: DocumentCaller) => Promise<boolean>,
): DocumentRules {
  return {
    prepare: async (caller) => ({ canPay: await canPay(caller) }),
    lines: async (
      { tx, prepared },
      { id, before, values, lines, replaceLines },
    ) => {
      if (before && !lines && !RECOMPUTE.some((name) => name in values)) return;
      const header: Row = { ...before, ...values };
      const stored = async (
        key: 'receipts' | 'charges' | 'items',
        table: 'landedCostReceipts' | 'landedCostCharges' | 'landedCostItems',
      ): Promise<Row[]> =>
        lines?.[key] ?? (id ? await storedRows(tx, table, id) : []);
      const receipts = await stored('receipts', 'landedCostReceipts');
      const charges = await stored('charges', 'landedCostCharges');
      const items = await stored('items', 'landedCostItems');
      if (lines?.charges)
        refusePayment(
          lines.charges,
          (prepared as LandedPrepared).canPay,
          (at) => `lines.charges.${at}.paymentSource`,
        );
      // A charge typed by hand that is still owed needs someone to owe: refused at the save.
      charges.forEach((row, index) => {
        if (
          row.sourceKind !== 'invoice' &&
          !text(row.paymentSource) &&
          !text(row.supplier) &&
          numberOf(row.amount) > 0
        )
          refuse(
            'PURCHASING_LC_PAYEE',
            'Choose the supplier to be paid when the money is still owed.',
            `lines.charges.${index}.supplier`,
          );
      });
      const computed = await computeLanded(tx, {
        id: id ?? null,
        postingDate: dateText(header.postingDate) ?? today(),
        distributeBy: (text(header.distributeBy) ?? 'amount') as DistributeBy,
        sources: sourcesOf(receipts),
        charges,
        manual: manualOf(items),
      });
      const rows = computedRows(computed);
      // A draft keeps what was chosen even when it cannot be read yet.
      const readable = new Set(rows.receipts.map((row) => row.receiptId));
      replaceLines('receipts', [
        ...rows.receipts,
        ...receipts
          .filter((row) => !readable.has(text(row.receiptId)))
          .map(bare),
      ]);
      replaceLines('charges', rows.charges);
      replaceLines('items', rows.items);
      values.totalCharges = computed.totalCharges;
      values.totalToStock = null;
      values.totalToIssued = null;
      values.receiptNumbers =
        rows.receipts
          .map((row) => String(row.receiptNumber))
          .join(', ')
          .slice(0, 500) || null;
    },
    beforeCreate: (_context, values) => {
      values.postingDate ??= today();
      for (const name of SERVER_FIELDS) delete values[name];
      return Promise.resolve();
    },
    beforeUpdate: (_context, { values }) => {
      for (const name of SERVER_FIELDS) delete values[name];
      return Promise.resolve();
    },
  };
}

// ---- the confirmation --------------------------------------------------------------------------------------------------

export interface LandedDeps {
  readonly stock: () => StockLedgerService;
  readonly numbering: () => NumberingService;
}

export const firstRefusal = (problems: readonly Problem[]): void => {
  const [one] = problems;
  if (one) refuse(one.code, one.message, one.field, one.metadata);
};

async function readVoucher(tx: DatabaseConnection, id: string): Promise<Row> {
  const row = await tx.query
    .selectFrom('landedCostVouchers')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!row) throw new Error(`No buying cost voucher ${id}.`);
  return row;
}

async function inputOf(
  tx: DatabaseConnection,
  record: Row,
): Promise<LandedInput> {
  const id = String(record.id);
  return {
    id,
    postingDate: dateText(record.postingDate) ?? today(),
    distributeBy: (text(record.distributeBy) ?? 'amount') as DistributeBy,
    sources: sourcesOf(await storedRows(tx, 'landedCostReceipts', id)),
    charges: await storedRows(tx, 'landedCostCharges', id),
    manual: manualOf(await storedRows(tx, 'landedCostItems', id)),
  };
}

/** The keys of the documents a voucher reads and changes. */
export const lockKeys = (input: LandedInput): string[] => [
  ...input.sources.map((one) => docKey(one.receiptType, one.receiptId)),
  ...input.charges.flatMap((row) =>
    text(row.purchaseInvoice)
      ? [docKey('purchaseInvoice', String(row.purchaseInvoice))]
      : [],
  ),
];

/** What each line's share came to, in one statement for a hundred lines. */
async function writeShares(
  tx: DatabaseConnection,
  lines: Awaited<ReturnType<typeof spreadValueChange>>['lines'],
): Promise<void> {
  const knex = await tx.client<Knex>();
  for (let at = 0; at < lines.length; at += 100) {
    const some = lines.slice(at, at + 100);
    const each = (name: 'remainingQty' | 'toStock' | 'toIssued') =>
      knex.raw(
        `CASE id ${'WHEN ? THEN CAST(? AS DECIMAL(21, 9)) '.repeat(some.length)}END`,
        some.flatMap((line) => [String(line.detailNo), line[name]]),
      );
    await knex('landed_cost_items')
      .whereIn(
        'id',
        some.map((line) => String(line.detailNo)),
      )
      .update({
        remaining_qty: each('remainingQty'),
        to_stock: each('toStock'),
        to_issued: each('toIssued'),
      });
  }
}

/** Shares the charges into the stock and keeps what the entries are built from. */
async function confirm(
  tx: DatabaseConnection,
  deps: LandedDeps,
  id: string,
  actorId: string | null,
): Promise<void> {
  const record = await readVoucher(tx, id);
  await lockEntries(tx, lockKeys(await inputOf(tx, record)));
  const input = await inputOf(tx, record);
  const computed = await computeLanded(tx, input);
  firstRefusal(computed.problems);
  const places = computed.places;
  const over = await cashOverLimit(tx, computed.charges, input.postingDate, id);
  if (over > 0 && !flag(record.cashConfirmed))
    refuse(
      'PURCHASING_PAY_CASH_CONFIRM',
      `Cash of ${CASH_LIMIT} or more in one day to one seller.`,
      'cashConfirmed',
      { lostVat: 0, disallowed: over },
    );

  const rows = computedRows(computed);
  for (const table of ['landedCostCharges', 'landedCostItems'] as const) {
    const stored = await storedRows(tx, table, id);
    const fresh = table === 'landedCostCharges' ? rows.charges : rows.items;
    await tx.query.deleteFrom(table).where('documentId', '=', id).execute();
    const byLine = new Map(
      stored.map((one) => [String(one.receiptItemId), one]),
    );
    const written = fresh.map((row, sort) => {
      const same =
        table === 'landedCostItems'
          ? byLine.get(String(row.receiptItemId))
          : stored[sort];
      return {
        ...row,
        id: same ? String(same.id) : randomUUID(),
        documentId: id,
        sort,
      };
    });
    // One statement for a hundred lines.
    for (let at = 0; at < written.length; at += 100)
      await tx.query
        .insertInto(table)
        .values(written.slice(at, at + 100))
        .execute();
  }

  const items = await storedRows(tx, 'landedCostItems', id);
  const voucher = {
    voucherType: LANDED_COST,
    voucherId: id,
    voucherNumber: text(record.number),
  };
  const spread = await spreadValueChange(tx, deps.stock(), {
    voucher,
    postingDate: input.postingDate,
    ...(text(record.postingTime)
      ? { postingTime: String(record.postingTime) }
      : {}),
    actorId,
    lines: items
      .filter((row) => numberOf(row.total))
      .map((row) => ({
        receipt: {
          voucherType: String(row.receiptType),
          voucherId: String(row.receiptId),
          detailNo: String(row.receiptItemId),
        },
        amount: numberOf(row.total),
        detailNo: String(row.id),
        receivedQty: numberOf(row.receivedQty),
      })),
  });
  const company = await readCompany(tx);
  const booking: BookingEntry[] = [];
  let toStock = 0;
  let toIssued = 0;
  for (const line of spread.lines) {
    const detailNo = String(line.detailNo);
    toStock += line.toStock;
    toIssued += line.toIssued;
    for (const part of line.adjustments)
      booking.push({
        account: part.account,
        costCenter: company.costCenter,
        amount: part.amount,
        detailNo,
      });
    for (const part of line.issued)
      booking.push({
        account: part.account,
        costCenter: part.costCenter ?? company.costCenter,
        amount: part.amount,
        detailNo,
      });
  }
  await writeShares(tx, spread.lines);
  await assignChargeDueDates(
    tx,
    'landedCostCharges',
    await storedRows(tx, 'landedCostCharges', id),
    input.postingDate,
  );
  await assignSlipNumbers(
    tx,
    deps.numbering(),
    'landedCostCharges',
    await storedRows(tx, 'landedCostCharges', id),
    input.postingDate,
    text(record.unitId),
  );
  await tx.query
    .updateTable('landedCostVouchers')
    .set({
      totalCharges: computed.totalCharges,
      totalToStock: roundTo(toStock, places),
      totalToIssued: roundTo(toIssued, places),
      approvedAt: new Date(),
      booking: JSON.stringify(booking),
    })
    .where('id', '=', id)
    .execute();
}

/** A return made after the voucher stands on the cost it added: the return is cancelled first. */
export async function returnsSince(
  tx: DatabaseConnection,
  id: string,
): Promise<string[]> {
  const items = await storedRows(tx, 'landedCostItems', id);
  const numbers = new Set<string>();
  for (const source of sourcesOf(
    await storedRows(tx, 'landedCostReceipts', id),
  )) {
    const head = await readHead(tx, source);
    if (!head) continue;
    for (const line of await goodsOf(tx, head, id)) {
      const mine = items.find((row) => row.receiptItemId === line.itemId);
      if (!mine || line.received >= numberOf(mine.receivedQty) - 1e-6) continue;
      for (const one of await returnLinesOf(tx, source.receiptType, [
        line.itemId,
      ])) {
        const made = await tx.query
          .selectFrom(`${one.type}s`)
          .select(['number'])
          .where('id', '=', String(one.row.documentId))
          .executeTakeFirst<Row>();
        if (text(made?.number)) numbers.add(String(made!.number));
      }
    }
  }
  return [...numbers].sort();
}

/**
 * Takes the confirm and cancel steps of the voucher: the stock first, then the books, in the transaction of the step
 * (`PostingService.useStepHandler`).
 */
export function landedStepHandler(
  posting: PostingService,
  deps: LandedDeps,
): PostingStepHandler {
  return async (tx, step, plan) => {
    const request = {
      type: step.type,
      id: step.id,
      actorId: step.system ? null : step.actorId,
      plan,
    };
    if (
      step.to === 'approved' &&
      (step.transition === 'submit' || step.transition === 'approve')
    ) {
      await confirm(tx, deps, step.id, request.actorId);
      await posting.post(tx, request);
    } else if (step.to === 'cancelled' && step.transition === 'cancel') {
      const record = await readVoucher(tx, step.id);
      await lockEntries(tx, lockKeys(await inputOf(tx, record)));
      const later = await returnsSince(tx, step.id);
      if (later.length) {
        const list = later.join(', ');
        refuse(
          'PURCHASING_LC_HAS_RETURN',
          `The goods were returned after this voucher (${list}).`,
          undefined,
          { list },
        );
      }
      await releaseChargePayments(tx, posting, 'landedCostVoucher', step.id);
      await posting.reverse(tx, request);
      await deps.stock().cancel(tx, {
        voucherType: LANDED_COST,
        voucherId: step.id,
        actorId: request.actorId,
      });
    }
  };
}

// ---- the books ---------------------------------------------------------------------------------------------------------

/** What one charge credits: the debt of who is owed, the cost an invoice had debited, or the cash or bank paid from. */
export function chargeLine(
  charge: Row,
  against: { readonly type: string; readonly id: string },
  costCenter: string | null,
): PostingLine {
  const source = text(charge.paymentSource);
  const supplier = text(charge.supplier);
  const owed = charge.sourceKind !== 'invoice' && !source && supplier;
  return {
    account: String(charge.creditAccount),
    credit: numberOf(charge.amount),
    voucherDetailNo: String(charge.id),
    costCenter: text(charge.costCenter) ?? costCenter,
    remarks: text(charge.description) ?? text(charge.payeeName),
    ...(owed
      ? {
          partyType: 'supplier' as const,
          party: supplier,
          againstVoucherType: against.type,
          againstVoucher: against.id,
          dueDate: dateText(charge.dueDate),
        }
      : {}),
    ...(source && source !== 'cash' ? { bankAccount: source } : {}),
    ...(source ? { voucherNumber: text(charge.paymentNumber) } : {}),
  };
}

/** The `accounting.build` of a voucher: what the confirmation kept, so a rebuild gives the same entries. */
export async function buildLandedLines(
  context: PostingBuildContext,
): Promise<PostingLine[]> {
  const tx = context.connection;
  const id = String(context.record.id);
  const record = await readVoucher(tx, id);
  const places = precisionOf(context.company.defaultCurrency);
  const merged = new Map<string, BookingEntry>();
  for (const entry of parseList<BookingEntry>(record.booking)) {
    const key = `${entry.account}|${entry.costCenter}|${entry.detailNo}`;
    merged.set(key, {
      ...entry,
      amount: roundTo((merged.get(key)?.amount ?? 0) + entry.amount, places),
    });
  }
  const company = await readCompany(tx);
  return [
    ...[...merged.values()]
      .filter((entry) => entry.amount)
      .map((entry) => ({
        account: entry.account,
        debit: entry.amount,
        voucherDetailNo: entry.detailNo,
        costCenter: entry.costCenter,
      })),
    ...(await storedRows(tx, 'landedCostCharges', id)).map((charge) =>
      chargeLine(charge, { type: LANDED_COST, id }, company.costCenter),
    ),
  ];
}
