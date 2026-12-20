import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { flag, text } from '../accounting/records.js';
import type {
  BeforeApprovalHook,
  DocumentService,
} from '../documents/service.js';
import type { DocumentRegistry } from '../documents/registry.js';
import { APPROVED } from './capture.js';
import type { Row } from './shared.js';

/**
 * A receipt made straight from the order, for goods an approved invoice already waits for.
 *
 * The invoice billed them before they came, so the month end may have entered them on 151 (Nợ 151 / Có 331). When they
 * arrive, the receipt must take them out of 151 (Nợ 156 / Có 151) at the invoice's own price, and must not credit the
 * payable or `Stock Received But Not Billed` a second time. A receipt made from the invoice's row already does that
 * (`arrival.ts`); a row of the order alone does not name the invoice. ERPNext's receipt of an order keeps its own
 * `received_qty` and bills the receipt afterwards (`update_billed_amount_based_on_po`, first receipt first); here the
 * invoice is the older document, so the receipt is joined to it when saved: each row of the order alone is split, oldest
 * invoice first, into rows that name the invoice row for exactly the quantity it still waits for, and what is left stays a
 * row of the order. Quantities are taken from the rows, never shared by proportion. Saving again changes nothing: a row
 * that names an invoice row is left as it is. Answers whether the rows changed (the caller then writes them back).
 */
export async function spreadOverInvoiceWaits(
  tx: DatabaseConnection,
  header: Row,
  rows: Row[],
): Promise<boolean> {
  if (flag(header.isReturn)) return false;
  const eligible = (row: Row): boolean =>
    Boolean(text(row.purchaseOrderItem)) &&
    !text(row.purchaseInvoiceItem) &&
    numberOf(row.qty) > 0 &&
    !(numberOf(row.rejectedQty) > 0) &&
    !(numberOf(row.surplusQty) > 0);
  const candidates = rows.filter(eligible);
  if (!candidates.length) return false;
  const waits = (
    await tx.query
      .selectFrom('purchaseInvoiceItems')
      .innerJoin(
        'purchaseInvoices',
        'purchaseInvoices.id',
        'purchaseInvoiceItems.documentId',
      )
      .select([
        'purchaseInvoiceItems.id as id',
        'purchaseInvoiceItems.purchaseOrderItem as orderLine',
        'purchaseInvoiceItems.itemCode as itemCode',
        'purchaseInvoiceItems.awaitingQty as awaiting',
        'purchaseInvoiceItems.conversionFactor as factor',
        'purchaseInvoices.supplier as supplier',
        'purchaseInvoices.currency as currency',
        'purchaseInvoices.conversionRate as rate',
        'purchaseInvoices.isReturn as isReturn',
      ])
      .where('purchaseInvoiceItems.purchaseOrderItem', 'in', [
        ...new Set(candidates.map((row) => String(row.purchaseOrderItem))),
      ])
      .where('purchaseInvoiceItems.awaitingQty', '>', 0)
      .where('purchaseInvoices.status', 'in', APPROVED)
      .orderBy('purchaseInvoices.postingDate', 'asc')
      .orderBy('purchaseInvoices.createdAt', 'asc')
      .orderBy('purchaseInvoiceItems.sort', 'asc')
      .execute<Row>()
  ).filter((wait) => !flag(wait.isReturn));
  if (!waits.length) return false;
  // What rows of this draft already take of each invoice row, in the invoice row's unit.
  const used = new Map<string, number>();
  const take = (id: string, qty: number) =>
    used.set(id, roundTo((used.get(id) ?? 0) + qty, 9));
  const factorOf = (row: Row) => numberOf(row.conversionFactor) || 1;
  for (const row of rows) {
    const id = text(row.purchaseInvoiceItem);
    const wait = id && waits.find((one) => String(one.id) === id);
    if (wait)
      take(
        id,
        (numberOf(row.qty) * factorOf(row)) / (numberOf(wait.factor) || 1),
      );
  }
  // One receipt has one currency and one rate: the first invoice joined sets them.
  let money: { currency: string; rate: number } | null = null;
  const out: Row[] = [];
  let changed = false;
  for (const row of rows) {
    if (!eligible(row)) {
      out.push(row);
      continue;
    }
    const line = String(row.purchaseOrderItem);
    let left = numberOf(row.qty);
    const pieces: Row[] = [];
    for (const wait of waits) {
      if (left <= 1e-9) break;
      if (String(wait.orderLine) !== line) continue;
      if (String(wait.itemCode) !== String(row.itemCode)) continue;
      if (
        text(header.supplier) &&
        text(header.supplier) !== String(wait.supplier)
      )
        continue;
      if (
        text(header.currency) &&
        !money &&
        text(header.currency) !== String(wait.currency)
      )
        continue;
      const rate = numberOf(wait.rate) || 1;
      if (
        money &&
        (money.currency !== String(wait.currency) ||
          Math.abs(money.rate - rate) > 1e-9)
      )
        continue;
      const waitFactor = numberOf(wait.factor) || 1;
      const free = numberOf(wait.awaiting) - (used.get(String(wait.id)) ?? 0);
      if (free <= 1e-9) continue;
      const qty = Math.min(
        left,
        roundTo((free * waitFactor) / factorOf(row), 9),
      );
      if (qty <= 1e-9) continue;
      take(String(wait.id), (qty * factorOf(row)) / waitFactor);
      left = roundTo(left - qty, 9);
      money ??= { currency: String(wait.currency), rate };
      pieces.push({
        ...row,
        id: pieces.length ? undefined : row.id,
        qty,
        documentQty: qty,
        purchaseInvoiceItem: String(wait.id),
      });
    }
    if (!pieces.length) {
      out.push(row);
      continue;
    }
    changed = true;
    out.push(...pieces);
    if (left > 1e-9)
      out.push({ ...row, id: undefined, qty: left, documentQty: left });
  }
  if (!changed) return false;
  rows.splice(0, rows.length, ...out);
  return true;
}

interface Deps {
  readonly database: () => DatabaseConnection;
  readonly documents: () => DocumentService;
  readonly registry: () => DocumentRegistry;
}

/**
 * Before a receipt is approved: an invoice approved after the draft was saved may wait for its goods now, so the draft is
 * saved again and its rows are joined to the invoice (same rules as when it is saved). A flow-approved receipt waits for
 * approval (`review`), which cannot be edited: it is opened as a returned one for the re-save, in the same transaction.
 */
function joinWaits(
  deps: Deps,
  statuses: readonly string[],
): BeforeApprovalHook {
  return async (caller, step) => {
    const db = deps.database();
    const row = await db.query
      .selectFrom('purchaseReceipts')
      .select(['status', 'isReturn', 'chargeDistributeBy'])
      .where('id', '=', step.id)
      .executeTakeFirst<Row>();
    if (!row || !statuses.includes(String(row.status)) || flag(row.isReturn))
      return;
    const stored = await db.query
      .selectFrom('purchaseReceiptItems')
      .selectAll()
      .where('documentId', '=', step.id)
      .execute<Row>();
    const probe = stored.map((one) => ({ ...one }));
    await spreadOverInvoiceWaits(db, { isReturn: false }, probe);
    const joined =
      probe.length !== stored.length ||
      probe.some(
        (one, at) =>
          text(one.purchaseInvoiceItem) !==
          text(stored[at]?.purchaseInvoiceItem),
      );
    if (!joined) return;
    const type = deps.registry().get('purchaseReceipt');
    const documents = deps.documents();
    if (!type || (await documents.roleScope(caller, type, 'update')) === false)
      return;
    const reopen = String(row.status) === 'review';
    if (reopen)
      await db.query
        .updateTable('purchaseReceipts')
        .set({ status: 'returned' })
        .where('id', '=', step.id)
        .execute();
    try {
      await documents.update(caller, 'purchaseReceipt', step.id, {
        chargeDistributeBy: text(row.chargeDistributeBy) ?? 'amount',
      });
    } finally {
      if (reopen)
        await db.query
          .updateTable('purchaseReceipts')
          .set({ status: 'review' })
          .where('id', '=', step.id)
          .execute();
    }
  };
}

export const joinWaitsBeforeApproval = (deps: Deps): BeforeApprovalHook =>
  joinWaits(deps, ['draft', 'returned']);

export const joinWaitsBeforeFlowApproval = (deps: Deps): BeforeApprovalHook =>
  joinWaits(deps, ['review']);
