import type { DatabaseConnection } from '@nocobase/db';

import { readCompany } from '../../../accounting/company.js';
import {
  readParty,
  readPartyAccount,
  readPartyGroup,
} from '../../../accounting/invoice-store.js';
import { specOfType } from '../../../accounting/invoice-types.js';
import { advancePaidOf } from '../../../accounting/ledger-sql.js';
import {
  advanceEntries,
  allocateToReference,
  type AdvanceEntry,
} from '../../../accounting/payments.js';
import {
  numberOf,
  precisionOf,
  roundTo,
} from '../../../accounting/posting-math.js';
import type { PostingService } from '../../../accounting/posting.js';
import { text } from '../../../accounting/records.js';
import { docKey } from '../../../documents/registry.js';
import { lockEntries } from '../../../process/progress.js';

/**
 * Money paid ahead of the goods, on both sides (docs/superpowers/specs/2026-12-28-dtvina-design.md, 5.1). A slip takes what
 * was paid for its own order first, then what was paid for none; what was paid for another order is never offered.
 */
type Row = Record<string, unknown>;

export interface Paying {
  readonly invoice: 'purchaseInvoice' | 'salesInvoice';
  readonly party: string;
  readonly order: {
    readonly type: 'purchaseOrder' | 'salesOrder';
    readonly id: string;
  } | null;
}

const places = (): number => precisionOf('VND');

/** Whether the entry is money of the order: a row of a payment that names it. A journal line names itself there. */
const ofOrder = (entry: AdvanceEntry): boolean =>
  entry.referenceType === 'paymentEntry' && entry.referenceRow !== null;

async function offered(
  tx: DatabaseConnection,
  paying: Paying,
): Promise<readonly AdvanceEntry[]> {
  const spec = specOfType(paying.invoice)!;
  const company = await readCompany(tx);
  const groupId = (await readParty(tx, spec, paying.party))?.groupId;
  // The account the core puts the invoice on (`checkInvoice`): the party's, its group's, the company's.
  const account =
    (await readPartyAccount(tx, spec, paying.party)) ??
    (groupId ? (await readPartyGroup(tx, spec, groupId))?.account : null) ??
    (spec.kind === 'sales'
      ? company.defaultReceivableAccount
      : company.defaultPayableAccount);
  if (!account) return [];
  return advanceEntries(tx, spec, paying.party, account, {
    currency: company.defaultCurrency,
    orders: paying.order ? [paying.order.id] : [],
  });
}

/**
 * The advance rows of the hidden invoice, which comes to `total`. The core can choose them by itself, but by day alone, so
 * older money of no order would go first and leave the order's own behind on an order that is done.
 */
export async function advanceRows(
  tx: DatabaseConnection,
  paying: Paying,
  total: number,
): Promise<Row[]> {
  const found = await offered(tx, paying);
  if (!found.length) return [];
  // Two slips may want the same payment: the second waits here, and reads what the first left of it.
  await lockEntries(
    tx,
    found.map((entry) => docKey(entry.referenceType, entry.id)),
  );
  const entries = await offered(tx, paying);
  const rows: Row[] = [];
  let left = total;
  for (const entry of [
    ...entries.filter(ofOrder),
    ...entries.filter((one) => !ofOrder(one)),
  ]) {
    if (!(left > 0)) break;
    const allocatedAmount = Math.min(entry.unallocatedAmount, left);
    left = roundTo(left - allocatedAmount, places());
    rows.push({
      referenceType: entry.referenceType,
      referenceName: entry.id,
      ...(entry.referenceRow ? { referenceRow: entry.referenceRow } : {}),
      remarks: entry.remarks,
      advanceAmount: entry.unallocatedAmount,
      allocatedAmount,
    });
  }
  return rows;
}

/** What a hidden invoice took of the money paid ahead for its order: the rows that name a row of the payment. */
export const takenFromOrder = (
  tx: DatabaseConnection,
  invoice: Paying['invoice'],
  hiddenId: string,
): Promise<Row[]> =>
  tx.query
    .selectFrom(specOfType(invoice)!.lineTables.advances)
    .select(['referenceName', 'allocatedAmount'])
    .where('documentId', '=', hiddenId)
    .where('referenceType', '=', 'paymentEntry')
    .where('referenceRow', 'is not', null)
    .where('allocatedAmount', '>', 0)
    .orderBy('referenceName')
    .execute<Row>();

/**
 * Money paid ahead for an order is that order's again once the invoice that took it is cancelled. The core only lets it go,
 * and the next slip of another order of the same party would take it. Two kinds stay free, as the core leaves them: what was
 * collected after the goods had moved, and the money of an order that is closed, which no slip will ever ask for.
 */
export async function giveBack(
  tx: DatabaseConnection,
  posting: PostingService,
  order: {
    readonly type: 'purchaseOrder' | 'salesOrder';
    readonly table: string;
    readonly head: Row;
  },
  invoice: { readonly type: Paying['invoice']; readonly id: string },
  taken: readonly Row[],
): Promise<void> {
  if (['closed', 'cancelled'].includes(String(order.head.status))) return;
  const spec = specOfType(invoice.type)!;
  const id = String(order.head.id);
  const written = await tx.query
    .selectFrom(spec.collection)
    .select([spec.accountField])
    .where('id', '=', invoice.id)
    .executeTakeFirst<Row>();
  for (const row of taken)
    await allocateToReference(tx, posting, {
      paymentEntryId: String(row.referenceName),
      referenceType: order.type,
      referenceName: id,
      amount: numberOf(row.allocatedAmount),
      precision: places(),
      details: {
        totalAmount: numberOf(order.head.grandTotal),
        outstandingAmount: numberOf(order.head.grandTotal),
        dueDate: null,
        billNo: null,
        account: text(written?.[spec.accountField]),
        accountType: spec.accountType,
        postingDate: null,
      },
    });
  await tx.query
    .updateTable(order.table)
    .set({ advancePaid: await advancePaidOf(tx, order.type, id) })
    .where('id', '=', id)
    .execute();
}
