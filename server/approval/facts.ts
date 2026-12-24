/**
 * The figures the Inbox puts beside an order waiting for approval (dv-q8, dv-r6). Money is read only when `priced`: a person
 * who does not hold the price group of the document gets no unit price, no price change and no debt, not even a zero.
 */
import type { DatabaseConnection } from '@nocobase/db';

import {
  creditLimitOf,
  customerOutstanding,
} from '../accounting/credit-limit.js';
import { numberOf } from '../accounting/posting-math.js';
import { text } from '../accounting/records.js';
import { readCompany } from '../accounting/company.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { partyReach, reachesParty } from '../documents/party-reach.js';
import { payableEntries } from '../purchasing/payables.js';
import { workOrdersOfRequestLines } from '../purchasing/request-work-orders.js';
import { sellableQuantities } from '../sales/availability.js';
import { receivableEntries } from '../sales/receivables.js';
import { today, type Row } from '../sales/shared.js';

export interface TaskFactLine {
  /** Sales order only, with the price group. */
  readonly rate?: number;
  /** Sales order only: what can still be used, and what has to be made or bought, in stock units. */
  readonly stock?: number;
  readonly short?: number;
}

export interface TaskFacts {
  readonly lines: Readonly<Record<string, TaskFactLine>>;
  /** Purchase order: the largest change against the last buying price; `diff` 0 means nothing changed. */
  readonly price?: { readonly item: string; readonly diff: number };
  readonly boughtFor?: {
    readonly count: number;
    readonly orders: readonly { id: string; number: string; open: boolean }[];
  };
  /** What we owe the supplier, or what the customer owes us, in the company's currency. */
  readonly owed?: number;
  /** Sales order: the customer's limit, and how far over it this order goes. */
  readonly limit?: number;
  readonly over?: number;
}

export async function orderTaskFacts(
  connection: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  type: 'salesOrder' | 'purchaseOrder',
  record: Row,
  may: { readonly priced: boolean },
): Promise<TaskFacts> {
  const items = (
    ((record.lines as Record<string, unknown> | undefined)?.items as
      Row[] | undefined) ?? []
  ).filter((line) => text(line.id));
  const lines: Record<string, TaskFactLine> = {};

  if (type === 'salesOrder') {
    const wanted = [...new Set(items.flatMap((line) => text(line.itemCode) ?? []))];
    const usable = await sellableQuantities(
      connection,
      wanted,
      text(record.setWarehouse) ?? undefined,
      String(record.id),
    );
    const left = new Map(Object.entries(usable));
    for (const line of items) {
      const item = text(line.itemCode) ?? '';
      const stock = left.get(item);
      const need =
        numberOf(line.stockQty) ||
        numberOf(line.qty) * (numberOf(line.conversionFactor) || 1);
      // Two lines of one item share what there is.
      if (stock !== undefined) left.set(item, Math.max(stock - need, 0));
      lines[String(line.id)] = {
        ...(may.priced ? { rate: numberOf(line.rate) } : {}),
        ...(stock === undefined
          ? {}
          : { stock, short: Math.max(need - stock, 0) }),
      };
    }
    const customer = text(record.customer);
    if (!may.priced || !customer) return { lines };
    const reach = await partyReach(connection, documents, caller, 'customer');
    if (!reachesParty(reach, customer)) return { lines };
    const [outstanding, limit] = [
      await customerOutstanding(connection, customer),
      await creditLimitOf(connection, customer),
    ];
    const over = outstanding + numberOf(record.baseGrandTotal) - limit;
    // "Khách đang nợ" is the number of "Công nợ phải thu" and the customer's page; the limit above also counts what is
    // ordered or delivered and not yet invoiced.
    const owed = (
      await receivableEntries(connection, {
        today: today(),
        companyCurrency: (await readCompany(connection)).defaultCurrency,
        customer,
        visible: true,
        reach,
      })
    ).reduce((sum, entry) => sum + entry.outstandingBase, 0);
    return {
      lines,
      owed,
      ...(limit > 0 ? { limit, over: Math.max(over, 0) } : {}),
    };
  }

  const requested = items.flatMap(
    (line) => text(line.materialRequestItem) ?? [],
  );
  const found = await workOrdersOfRequestLines(
    connection,
    documents,
    caller,
    requested,
  );
  const orders = [
    ...new Map(
      found.map((row) => [
        row.workOrder,
        { id: row.workOrder, number: row.number, open: row.open },
      ]),
    ).values(),
  ];
  const boughtFor = orders.length
    ? { boughtFor: { count: orders.length, orders: orders.slice(0, 1) } }
    : {};
  if (!may.priced) return { lines, ...boughtFor };

  let price: TaskFacts['price'];
  let largest = -1;
  for (const line of items) {
    const before = numberOf(line.lastPurchaseRate);
    if (!(before > 0)) continue;
    const diff = numberOf(line.rate) - before;
    const share = Math.abs(diff) / before;
    if (share > largest) {
      largest = share;
      price = { item: text(line.itemName) ?? '', diff };
    }
  }
  let owed: number | undefined;
  const supplier = text(record.supplier);
  const reach = await partyReach(connection, documents, caller, 'supplier');
  if (supplier && reachesParty(reach, supplier)) {
    const entries = await payableEntries(connection, {
      today: today(),
      companyCurrency: (await readCompany(connection)).defaultCurrency,
      supplier,
      visible: {
        purchaseInvoice: true,
        purchaseReceipt: true,
        landedCostVoucher: true,
      },
      reach,
    });
    owed = entries
      .filter((entry) => entry.kind === 'debt')
      .reduce((sum, entry) => sum + entry.base, 0);
  }
  return {
    lines,
    ...(price ? { price } : {}),
    ...boughtFor,
    ...(owed === undefined ? {} : { owed }),
  };
}
