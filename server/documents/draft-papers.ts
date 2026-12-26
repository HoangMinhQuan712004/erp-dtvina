import type { DatabaseConnection } from '@nocobase/db';
// A source line counts as covered when the drafts hold all that is still open on it.

/**
 * The papers still being made that already hold goods of a source paper (#278): "Lập hoá đơn" on a delivery note whose goods are
 * all on a draft invoice must say so, not open an empty one.
 */
interface Path {
  readonly lines: string;
  /** What of a source line is still to be moved, drafts not counted. */
  readonly open: (row: Readonly<Record<string, unknown>>) => number;
  readonly papers: string;
  readonly rows: string;
  readonly link: string;
}

const num = (value: unknown): number => Number(value ?? 0) || 0;
const word = (value: unknown): string =>
  typeof value === 'string' ? value : '';
const less =
  (...taken: readonly string[]) =>
  (row: Readonly<Record<string, unknown>>) =>
    taken.reduce((left, field) => left - num(row[field]), num(row.qty));

const PATHS: Readonly<Record<string, Path>> = {
  'deliveryNote>salesInvoice': {
    lines: 'deliveryNoteItems',
    open: less('returnedQty', 'invoicedQty'),
    papers: 'salesInvoices',
    rows: 'salesInvoiceItems',
    link: 'dnDetail',
  },
  'salesOrder>salesInvoice': {
    lines: 'salesOrderItems',
    open: less('invoicedQty'),
    papers: 'salesInvoices',
    rows: 'salesInvoiceItems',
    link: 'soDetail',
  },
  'salesOrder>deliveryNote': {
    lines: 'salesOrderItems',
    open: less('deliveredQty'),
    papers: 'deliveryNotes',
    rows: 'deliveryNoteItems',
    link: 'soDetail',
  },
  'purchaseReceipt>purchaseInvoice': {
    lines: 'purchaseReceiptItems',
    open: less('returnedQty', 'invoicedQty'),
    papers: 'purchaseInvoices',
    rows: 'purchaseInvoiceItems',
    link: 'purchaseReceiptItem',
  },
  'purchaseOrder>purchaseInvoice': {
    lines: 'purchaseOrderItems',
    open: less('invoicedQty'),
    papers: 'purchaseInvoices',
    rows: 'purchaseInvoiceItems',
    link: 'purchaseOrderItem',
  },
  'purchaseOrder>purchaseReceipt': {
    lines: 'purchaseOrderItems',
    open: less('receivedQty'),
    papers: 'purchaseReceipts',
    rows: 'purchaseReceiptItems',
    link: 'purchaseOrderItem',
  },
};

const WAITING = ['draft', 'review', 'returned'];

export interface DraftPapers {
  /** Nothing of the source is left to put on a new paper. */
  readonly covered: boolean;
  readonly papers: readonly {
    readonly id: string;
    readonly number: string;
    readonly maker: string;
  }[];
}

/**
 * What the drafts already hold of each source line, in the stock unit: a new paper starts with the rest only. Rows of an order
 * that came through another paper (an invoice taken from a receipt names both) are that paper's, `skip` leaves them out.
 */
export async function heldByDrafts(
  tx: DatabaseConnection,
  source: string,
  target: string,
  lineIds: readonly string[],
  skip?: string,
): Promise<Map<string, number>> {
  const held = new Map<string, number>();
  const path = PATHS[`${source}>${target}`];
  if (!path || !lineIds.length) return held;
  type Row = Record<string, unknown>;
  const rows = await tx.query
    .selectFrom(path.rows)
    .selectAll()
    .where(path.link, 'in', [...lineIds])
    .execute<Row>();
  if (!rows.length) return held;
  const heads = await tx.query
    .selectFrom(path.papers)
    .selectAll()
    .where('id', 'in', [...new Set(rows.map((row) => String(row.documentId)))])
    .where('status', 'in', WAITING)
    .execute<Row>();
  const waiting = new Set(
    heads.filter((head) => !head.isReturn).map((head) => String(head.id)),
  );
  for (const row of rows) {
    if (!waiting.has(String(row.documentId)) || (skip && row[skip])) continue;
    const line = String(row[path.link]);
    held.set(
      line,
      (held.get(line) ?? 0) + num(row.qty) * (num(row.conversionFactor) || 1),
    );
  }
  return held;
}

/** `qty` of a source line, counted in a unit of `factor` stock units, less what the drafts hold of it. */
export const lessHeld = (
  qty: number,
  factor: unknown,
  held: number | undefined,
): number =>
  Math.max(Math.round((qty - (held ?? 0) / (num(factor) || 1)) * 1e9) / 1e9, 0);

export async function draftPapers(
  tx: DatabaseConnection,
  source: string,
  id: string,
  target: string,
): Promise<DraftPapers> {
  const path = PATHS[`${source}>${target}`];
  const none = { covered: false, papers: [] };
  if (!path) return none;
  type Row = Record<string, unknown>;
  const lines = await tx.query
    .selectFrom(path.lines)
    .selectAll()
    .where('documentId', '=', id)
    .execute<Row>();
  if (!lines.length) return none;
  const rows = await tx.query
    .selectFrom(path.rows)
    .selectAll()
    .where(
      path.link,
      'in',
      lines.map((line) => String(line.id)),
    )
    .execute<Row>();
  if (!rows.length) return none;
  const heads = await tx.query
    .selectFrom(path.papers)
    .selectAll()
    .where('id', 'in', [...new Set(rows.map((row) => String(row.documentId)))])
    .where('status', 'in', WAITING)
    .execute<Row>();
  const waiting = heads.filter((head) => !head.isReturn);
  if (!waiting.length) return none;
  const ids = new Set(waiting.map((head) => String(head.id)));
  const held = rows.filter((row) => ids.has(String(row.documentId)));
  // Compared in the stock unit: a paper may count in another unit than its source.
  const stock = (row: Row, qty: number) =>
    qty * (num(row.conversionFactor) || 1);
  const covered = lines.every((line) => {
    const left = stock(line, path.open(line));
    const drafted = held
      .filter((row) => String(row[path.link]) === String(line.id))
      .reduce((sum, row) => sum + stock(row, num(row.qty)), 0);
    return left <= drafted + 1e-6;
  });
  const makers = [
    ...new Set(waiting.map((head) => word(head.createdById))),
  ].filter(Boolean);
  const people = makers.length
    ? await tx.query
        .selectFrom('user')
        .select(['id', 'name'])
        .where('id', 'in', makers)
        .execute<Row>()
    : [];
  return {
    covered,
    papers: waiting.map((head) => ({
      id: String(head.id),
      number: word(head.number),
      maker: word(people.find((one) => one.id === head.createdById)?.name),
    })),
  };
}

/**
 * What confirmed returns took off an invoice's debt (#263): no longer owed and nobody paid it. Read from the debt ledger,
 * where every reduction names the invoice it lowers; the box on the return does not say how much it took.
 */
export async function returnedOff(
  tx: DatabaseConnection,
  type: string,
  id: string,
): Promise<number> {
  if (type !== 'purchaseInvoice' && type !== 'salesInvoice') return 0;
  const rows = await tx.query
    .selectFrom('paymentLedgerEntries')
    .selectAll()
    .where('againstVoucherType', '=', type)
    .where('againstVoucherNo', '=', id)
    .where('voucherType', '=', type)
    .where('voucherNo', '<>', id)
    .where('delinked', '=', false)
    .execute<Record<string, unknown>>();
  const taken = -rows.reduce(
    (sum, row) => sum + num(row.amountInAccountCurrency),
    0,
  );
  return Math.max(Math.round(taken * 100) / 100, 0);
}
