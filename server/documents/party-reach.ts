import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentCaller, DocumentService } from './service.js';

/**
 * Whose debts a person reads (owner, 2026-12-23): a customer is theirs when they own its record or hold a document of it
 * within their view scope; a supplier likewise. Of such a party they read the whole debt, and of its documents only those
 * their scope reaches; of any other party, nothing. Without the money of that side there is no debt to read at all:
 * the selling price for customers, the buying price for suppliers.
 */

export type PartySide = 'customer' | 'supplier';

const SIDES = {
  customer: {
    money: 'price',
    catalog: 'customer',
    types: ['salesOrder', 'deliveryNote', 'salesInvoice'],
    /** What a line of a debt report can name. */
    vouchers: ['salesInvoice', 'paymentEntry', 'journalEntry'],
  },
  supplier: {
    money: 'cost',
    catalog: 'supplier',
    types: ['purchaseOrder', 'purchaseReceipt', 'purchaseInvoice'],
    vouchers: ['purchaseInvoice', 'paymentEntry', 'journalEntry'],
  },
} as const;

const CHUNK = 500;

export interface PartyReach {
  /** Every party, or these. */
  readonly parties: true | ReadonlySet<string>;
  /** Every voucher of those parties, or these (ids of invoices, payments and journals within the view scope). */
  readonly vouchers: true | ReadonlySet<string>;
}

const NOTHING: PartyReach = { parties: new Set(), vouchers: new Set() };

async function idsOfType(
  documents: DocumentService,
  caller: DocumentCaller,
  key: string,
): Promise<string[]> {
  const found = await documents.list(caller, key, {}, { idsOnly: true });
  return found.items.map((item) => String(item.id));
}

async function column(
  connection: DatabaseConnection,
  collection: string,
  field: string,
  ids: readonly string[],
): Promise<string[]> {
  const out: string[] = [];
  for (let at = 0; at < ids.length; at += CHUNK) {
    const rows = await connection.query
      .selectFrom(collection)
      .select([field])
      .where('id', 'in', ids.slice(at, at + CHUNK))
      .execute<Record<string, unknown>>();
    for (const row of rows)
      if (typeof row[field] === 'string') out.push(row[field]);
  }
  return out;
}

export async function partyReach(
  connection: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  side: PartySide,
): Promise<PartyReach> {
  const { money, catalog, types, vouchers } = SIDES[side];
  if (!(await documents.seesMoney(caller, money))) return NOTHING;

  const visible = new Set<string>();
  let everyVoucher = true;
  for (const key of vouchers) {
    // A kind that is switched off (journal entries without Kế toán) is nobody's, so it narrows nobody.
    if (!(await documents.isOn(key))) continue;
    const scope = await documents.viewScope(caller, documents.type(key));
    if (scope === true) continue;
    // A report of one side names only that side's payments: all of them are read by whoever holds the side.
    if (
      key === 'paymentEntry' &&
      (await documents.seesEveryPaymentOf(
        caller,
        side === 'customer' ? 'collect' : 'pay',
      ))
    )
      continue;
    everyVoucher = false;
    if (scope !== false)
      for (const id of await idsOfType(documents, caller, key)) visible.add(id);
  }

  const parties = new Set<string>();
  let everyParty = false;
  for (const key of types) {
    const type = documents.type(key);
    const scope = await documents.viewScope(caller, type);
    if (scope === false) continue;
    if (scope === true) {
      everyParty = true;
      break;
    }
    const ids = await idsOfType(documents, caller, key);
    for (const party of await column(connection, type.collection, catalog, ids))
      parties.add(party);
  }
  if (!everyParty) {
    const owned = await connection.query
      .selectFrom(documents.type(catalog).collection)
      .select(['id'])
      .where('ownerId', '=', caller.userId)
      .execute<{ id: string }>();
    for (const row of owned) parties.add(String(row.id));
  }
  return {
    parties: everyParty ? true : parties,
    vouchers: everyVoucher ? true : visible,
  };
}

/** Whether one party is within reach. */
export const reachesParty = (reach: PartyReach, party: string): boolean =>
  reach.parties === true || reach.parties.has(party);

/** A party no record has: a report asked for it answers nothing, where an empty list would mean "every party". */
const NO_PARTY = '-';

/** The parties a report is run for: those asked for that are within reach; `undefined` for every party. */
export function reportParties(
  reach: PartyReach,
  asked: readonly string[] | undefined,
): readonly string[] | undefined {
  if (reach.parties === true) return asked;
  const allowed = asked?.length
    ? asked.filter((party) => reach.parties !== true && reach.parties.has(party))
    : [...reach.parties];
  return allowed.length ? allowed : [NO_PARTY];
}

interface VoucherRow {
  readonly voucherType?: unknown;
  readonly voucherNo?: unknown;
}

/**
 * A debt report with only the lines of documents within reach. The figures of each party stay as they are: they are
 * the whole debt, which the person may read.
 */
export function reachedLines<T>(reach: PartyReach, report: T): T {
  if (reach.vouchers === true) return report;
  const visible = reach.vouchers;
  const rows = (report as { readonly rows?: readonly VoucherRow[] }).rows;
  if (!Array.isArray(rows)) return report;
  return {
    ...report,
    rows: (rows as readonly VoucherRow[]).filter(
      (row) =>
        typeof row.voucherNo !== 'string' || visible.has(row.voucherNo),
    ),
  };
}
