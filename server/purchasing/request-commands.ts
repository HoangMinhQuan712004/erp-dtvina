import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { flag, text } from '../accounting/records.js';
import { toStock } from '../catalogs/uom.js';
import { docKey } from '../documents/registry.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import { lockEntries } from '../process/progress.js';
import { STOCK_ENTRY } from '../stock/documents.js';
import { PURCHASE_ORDER } from './documents.js';
import {
  counts,
  OPEN_REQUEST_STATES,
  PENDING_STATES,
  takingsOf,
  type Taking,
} from './request-links.js';
import { MATERIAL_REQUEST } from './request-types.js';
import { lineField, refuse, today, type Row } from './shared.js';

/** The documents made from a request (dot-3, mục 1.6), and the supplier chosen on its lines. */

export interface RequestCommandDeps {
  readonly documents: () => DocumentService;
}

const EPSILON = 1e-9;

export interface RequestState {
  readonly header: Row;
  readonly lines: readonly Row[];
  readonly takings: readonly Taking[];
  /** By line: stock units not yet ordered, sent or issued, counting what is written and not confirmed. */
  readonly open: ReadonlyMap<string, number>;
}

/** The request, its lines and what has been taken of each. */
export async function requestState(
  tx: DatabaseConnection,
  id: string,
): Promise<RequestState> {
  const header = await tx.query
    .selectFrom('materialRequests')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!header)
    throw new DocumentError('DOC_NOT_FOUND', 'The document does not exist.');
  const lines = await tx.query
    .selectFrom('materialRequestItems')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  const takings = await takingsOf(tx, [id]);
  const taken = new Map<string, number>();
  for (const taking of takings) {
    if (!counts(taking) && !PENDING_STATES.includes(taking.status)) continue;
    taken.set(
      taking.requestItem,
      (taken.get(taking.requestItem) ?? 0) + taking.qty,
    );
  }
  const open = new Map(
    lines.map((line) => [
      String(line.id),
      Math.max(
        0,
        roundTo(numberOf(line.stockQty) - (taken.get(String(line.id)) ?? 0), 9),
      ),
    ]),
  );
  return { header, lines, takings, open };
}

export function assertOpenRequest(header: Row): void {
  const number = text(header.number) ?? '';
  if (header.status === 'closed')
    refuse(
      'PURCHASING_MR_CLOSED',
      `The request ${number} is closed.`,
      undefined,
      { number },
    );
  if (!OPEN_REQUEST_STATES.includes(String(header.status)))
    refuse(
      'PURCHASING_MR_NOT_APPROVED',
      `The request ${number} is not approved.`,
      undefined,
      { number },
    );
}

/** A quantity of the request line's own unit for `stock` stock units, whole where the unit is counted whole. */
export async function inLineUnit(
  tx: DatabaseConnection,
  line: Row,
  stock: number,
): Promise<number> {
  const factor = numberOf(line.conversionFactor) || 1;
  const qty = roundTo(stock / factor, 9);
  if (Number.isInteger(qty)) return qty;
  const unit = await tx.query
    .selectFrom('uoms')
    .select(['wholeNumber'])
    .where('id', '=', String(line.uom))
    .executeTakeFirst<Row>();
  return flag(unit?.wholeNumber) ? Math.ceil(qty - EPSILON) : qty;
}

const later = (day: unknown, floor: string): string => {
  const value = text(day);
  return value && value.slice(0, 10) > floor ? value.slice(0, 10) : floor;
};

const common = (values: readonly (string | null)[]): string | null =>
  values.length && values.every((value) => value === values[0])
    ? values[0]
    : null;

export interface OrderChoice {
  readonly lineId: string;
  readonly supplier?: string | null;
  readonly qty?: number;
}

export interface MadeDocument {
  readonly id: string;
  readonly number: string | null;
  readonly supplier?: string;
}

/**
 * Draft purchase orders from an approved request to buy, one a supplier. Run inside the caller's transaction, which
 * takes the request's lock first, so two people never order the same quantity into two orders.
 */
export async function createOrders(
  tx: DatabaseConnection,
  deps: RequestCommandDeps,
  caller: DocumentCaller,
  id: string,
  choices: readonly OrderChoice[],
): Promise<MadeDocument[]> {
  await lockEntries(tx, [docKey(MATERIAL_REQUEST, id)]);
  const state = await requestState(tx, id);
  assertOpenRequest(state.header);
  if (state.header.purpose !== 'purchase')
    refuse(
      'PURCHASING_MR_LINK',
      'Only a request to buy makes purchase orders.',
      undefined,
      { number: text(state.header.number) ?? '' },
    );
  const byId = new Map(state.lines.map((line) => [String(line.id), line]));
  const day = today();
  interface Picked {
    readonly line: Row;
    readonly supplier: string;
    readonly qty: number;
  }
  const picked: Picked[] = [];
  for (const [index, choice] of choices.entries()) {
    const line = byId.get(choice.lineId);
    if (!line)
      throw new DocumentError(
        'INVALID_VALUE',
        `Row ${index + 1}: not a line of this request.`,
        lineField(index, 'lineId'),
      );
    const item = text(line.itemName) ?? '';
    const open = state.open.get(choice.lineId) ?? 0;
    if (open <= EPSILON) continue;
    const supplier = text(choice.supplier) ?? text(line.supplier);
    if (!supplier)
      refuse(
        'PURCHASING_MR_NO_SUPPLIER',
        `${item}: choose a supplier.`,
        lineField(index, 'supplier'),
        { item },
      );
    let qty = choice.qty;
    if (qty === undefined) qty = await inLineUnit(tx, line, open);
    else {
      if (!(qty > 0))
        refuse(
          'PURCHASING_MR_QTY',
          `${item}: the quantity must be above zero.`,
          lineField(index, 'qty'),
          { item },
        );
      await toStock(
        tx,
        qty,
        numberOf(line.conversionFactor) || 1,
        { uom: String(line.uom), stockUom: String(line.stockUom) },
        lineField(index, 'qty'),
      );
    }
    if (supplier !== text(line.supplier))
      await tx.query
        .updateTable('materialRequestItems')
        .set({ supplier })
        .where('id', '=', choice.lineId)
        .execute();
    picked.push({ line, supplier, qty });
  }
  if (!picked.length)
    refuse('PURCHASING_MR_NOTHING_LEFT', 'Every line is fully ordered.');

  // One order a supplier; an item twice in a supplier's lines goes to a further order of theirs.
  const orders = new Map<string, Picked[]>();
  const seen = new Map<string, number>();
  for (const one of picked) {
    const pair = `${one.supplier}|${String(one.line.itemCode)}`;
    const at = seen.get(pair) ?? 0;
    seen.set(pair, at + 1);
    const key = `${one.supplier}|${at}`;
    orders.set(key, [...(orders.get(key) ?? []), one]);
  }
  const documents = deps.documents();
  const made: MadeDocument[] = [];
  for (const lines of orders.values()) {
    const supplier = lines[0].supplier;
    const warehouse = common(lines.map((one) => text(one.line.warehouse)));
    const created = await documents.join(tx, () =>
      documents.create(caller, PURCHASE_ORDER, {
        values: {
          supplier,
          transactionDate: day,
          scheduleDate: lines
            .map((one) => later(one.line.scheduleDate, day))
            .sort()[0],
          ...(warehouse ? { setWarehouse: warehouse } : {}),
        },
        lines: {
          items: lines.map(({ line, qty }) => ({
            values: {
              itemCode: String(line.itemCode),
              description: text(line.description),
              qty,
              uom: String(line.uom),
              conversionFactor: numberOf(line.conversionFactor) || 1,
              ...(text(line.warehouse)
                ? { warehouse: text(line.warehouse) }
                : {}),
              scheduleDate: later(line.scheduleDate, day),
              materialRequest: id,
              materialRequestItem: String(line.id),
              ...(text(line.costCenter)
                ? { costCenter: text(line.costCenter) }
                : {}),
              ...(text(line.project) ? { project: text(line.project) } : {}),
            },
          })),
        },
        sources: [{ type: MATERIAL_REQUEST, id }],
      }),
    );
    made.push({
      id: String(created.id),
      number: text(created.number),
      supplier,
    });
  }
  return made;
}

/** The type of entry for a purpose: the standard one, else any in use; in two steps only when no other is. */
async function entryTypeFor(
  tx: DatabaseConnection,
  purpose: 'materialTransfer' | 'materialIssue',
): Promise<string> {
  const types = await tx.query
    .selectFrom('stockEntryTypes')
    .select(['id', 'isStandard', 'addToTransit', 'active'])
    .where('purpose', '=', purpose)
    .execute<Row>();
  const rank = (row: Row) =>
    (flag(row.addToTransit) ? 2 : 0) + (flag(row.isStandard) ? 0 : 1);
  const best = types
    .filter((row) => flag(row.active))
    .sort((a, b) => rank(a) - rank(b))[0];
  if (!best)
    throw new DocumentError(
      'INVALID_VALUE',
      'There is no type of stock entry for this purpose.',
      'stockEntryType',
    );
  return String(best.id);
}

/** A draft transfer or issue of what an approved request still needs. */
export async function createEntry(
  tx: DatabaseConnection,
  deps: RequestCommandDeps,
  caller: DocumentCaller,
  id: string,
): Promise<MadeDocument> {
  await lockEntries(tx, [docKey(MATERIAL_REQUEST, id)]);
  const state = await requestState(tx, id);
  assertOpenRequest(state.header);
  const purpose = String(state.header.purpose);
  if (purpose === 'purchase')
    refuse(
      'PURCHASING_MR_LINK',
      'A request to buy makes purchase orders, not stock entries.',
      undefined,
      { number: text(state.header.number) ?? '' },
    );
  const transfer = purpose === 'transfer';
  const open = state.lines.filter(
    (line) => (state.open.get(String(line.id)) ?? 0) > EPSILON,
  );
  if (!open.length)
    refuse('PURCHASING_MR_NOTHING_LEFT', 'Every line is fully ordered.');
  const lines: { values: Row }[] = [];
  for (const line of open)
    lines.push({
      values: {
        itemCode: String(line.itemCode),
        qty: await inLineUnit(tx, line, state.open.get(String(line.id)) ?? 0),
        uom: String(line.uom),
        conversionFactor: numberOf(line.conversionFactor) || 1,
        sWarehouse: text(transfer ? line.fromWarehouse : line.warehouse),
        ...(transfer ? { tWarehouse: text(line.warehouse) } : {}),
        materialRequest: id,
        materialRequestItem: String(line.id),
      },
    });
  const from = common(
    open.map((line) => text(transfer ? line.fromWarehouse : line.warehouse)),
  );
  const to = transfer ? common(open.map((line) => text(line.warehouse))) : null;
  const stockEntryType = await entryTypeFor(
    tx,
    transfer ? 'materialTransfer' : 'materialIssue',
  );
  const documents = deps.documents();
  const created = await documents.join(tx, () =>
    documents.create(caller, STOCK_ENTRY, {
      values: {
        stockEntryType,
        postingDate: today(),
        ...(from ? { fromWarehouse: from } : {}),
        ...(to ? { toWarehouse: to } : {}),
      },
      lines: { items: lines },
      sources: [{ type: MATERIAL_REQUEST, id }],
    }),
  );
  return { id: String(created.id), number: text(created.number) };
}

/** The supplier a line is to be ordered from; changes after approval too. */
export async function setLineSuppliers(
  tx: DatabaseConnection,
  id: string,
  choices: readonly {
    readonly lineId: string;
    readonly supplier: string | null;
  }[],
): Promise<void> {
  await lockEntries(tx, [docKey(MATERIAL_REQUEST, id)]);
  const header = await tx.query
    .selectFrom('materialRequests')
    .select(['status', 'number', 'purpose'])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!header)
    throw new DocumentError('DOC_NOT_FOUND', 'The document does not exist.');
  if (header.status === 'closed' || header.status === 'cancelled')
    refuse('PURCHASING_MR_CLOSED', 'The request is closed.', undefined, {
      number: text(header.number) ?? '',
    });
  const own = new Set(
    (
      await tx.query
        .selectFrom('materialRequestItems')
        .select(['id'])
        .where('documentId', '=', id)
        .execute<Row>()
    ).map((row) => String(row.id)),
  );
  for (const [index, choice] of choices.entries()) {
    if (!own.has(choice.lineId))
      throw new DocumentError(
        'INVALID_VALUE',
        `Row ${index + 1}: not a line of this request.`,
        lineField(index, 'lineId'),
      );
    if (
      choice.supplier &&
      !(await tx.query
        .selectFrom('suppliers')
        .select(['id'])
        .where('id', '=', choice.supplier)
        .executeTakeFirst())
    )
      throw new DocumentError(
        'INVALID_VALUE',
        `Row ${index + 1}: the supplier does not exist.`,
        lineField(index, 'supplier'),
      );
    await tx.query
      .updateTable('materialRequestItems')
      .set({ supplier: choice.supplier })
      .where('id', '=', choice.lineId)
      .execute();
  }
}
