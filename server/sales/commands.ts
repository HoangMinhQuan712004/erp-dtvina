import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { diffFields, type AuditService } from '../audit/service.js';
import { docKey, type DocumentRegistry } from '../documents/registry.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import type { ProcessEngine } from '../process/engine.js';
import { lockEntries } from '../process/progress.js';
import {
  buildSalesDocument,
  storedLines,
  withoutKeys,
  type SalesRights,
} from './build.js';
import { QUOTATION, SALES_ORDER } from './documents.js';
import { quotationsOfOrder, writeOrdered } from './ordered.js';
import { documentsBelow } from './rules.js';
import {
  lineField,
  refuse,
  today,
  type Row,
  type SalesDeps,
  refuseSuperseded,
} from './shared.js';
import { assertStillPriced } from '../documents/source-reach.js';

/** "Sửa đơn" of an approved order and "Đánh dấu mất" of a quotation (docs/design/ban-hang-fields/dot-1-bao-gia-va-don.md, mục 2.4 và 1.3). */

export interface CommandDeps {
  readonly sales: SalesDeps;
  readonly registry: DocumentRegistry;
  readonly documents: () => DocumentService;
  readonly engine: () => ProcessEngine;
  readonly audit: () => AuditService | undefined;
}

export interface OrderLineInput {
  readonly id?: string;
  readonly [field: string]: unknown;
}

/** The reasons a quotation is lost for, as the screen offers them (the mock of the lost-quotation box). */
export const LOST_REASONS = [
  'priceHigher',
  'slowDelivery',
  'noStock',
  'projectStopped',
  'other',
] as const;

const PRICE_INPUT = [
  'priceListRate',
  'discountPercentage',
  'discountAmount',
  'rate',
] as const;
const EDITABLE = [
  'itemCode',
  'description',
  'qty',
  'uom',
  'deliveryDate',
  'warehouse',
  'itemTaxTemplate',
  ...PRICE_INPUT,
] as const;

const EPSILON = 1e-9;

/** The states an order is corrected in: approved and not finished with (a held order too). */
const EDIT_STATES = ['approved', 'active', 'paused', 'completed'];

const forbidden = (): DocumentError =>
  new DocumentError('ACTION_DENIED', 'You may not do this.');

async function readDocument(
  tx: DatabaseConnection,
  table: string,
  id: string,
): Promise<Row> {
  const record = await tx.query
    .selectFrom(table)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!record)
    throw new DocumentError('DOC_NOT_FOUND', 'The document does not exist.');
  return record;
}

/** The person must see the record and hold its approving right. */
export async function assertMayCorrect(
  deps: CommandDeps,
  caller: DocumentCaller,
  typeKey: string,
  id: string,
): Promise<void> {
  const type = deps.registry.get(typeKey);
  if (!type) throw new DocumentError('DOC_NOT_FOUND', 'Unknown type.');
  const documents = deps.documents();
  if (!(await documents.canView(caller, typeKey, id))) throw forbidden();
  if (!(await documents.canAct(caller, type, id, 'submit'))) throw forbidden();
}

/**
 * Corrects the lines of an approved order (accounts_controller.py `update_child_qty_rate`:4668). `lines` is the whole new list: a
 * line with its id is kept, one left out is removed, one without an id is added. The item and the unit of a kept line never change;
 * the quantity does not go below what was delivered or invoiced; a line that was delivered or invoiced is not removed (:4471-4505).
 */
export async function updateOrderItems(
  tx: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  id: string,
  input: readonly OrderLineInput[],
  rights: SalesRights,
): Promise<void> {
  await lockEntries(tx, [docKey(SALES_ORDER, id)]);
  const record = await readDocument(tx, 'salesOrders', id);
  const status = String(record.status);
  const number = text(record.number) ?? '';
  if (status === 'closed')
    refuse('SALES_ORDER_CLOSED', 'The order is closed.', undefined, { number });
  if (!EDIT_STATES.includes(status))
    refuse(
      'SALES_ORDER_NOT_APPROVED',
      'The order is not approved.',
      undefined,
      { number },
    );
  const stored = await storedLines(tx, 'order', id);
  const byId = new Map(stored.items.map((row) => [String(row.id), row]));
  const access = await deps.documents().fieldAccess(caller, SALES_ORDER);
  const mayPrice = (access.levels.get('price') ?? 'edit') === 'edit';

  const items: Row[] = input.map((line, index) => {
    const kept = line.id ? byId.get(line.id) : undefined;
    if (line.id && !kept)
      throw new DocumentError(
        'INVALID_VALUE',
        `Row ${index + 1}: not a line of this order.`,
        lineField(index, 'id'),
      );
    const row: Row = kept ? withoutKeys(kept) : {};
    const priced =
      mayPrice && PRICE_INPUT.some((name) => line[name] !== undefined);
    // A new price replaces the old one and whatever it was worked out from.
    if (kept && priced) for (const name of PRICE_INPUT) row[name] = null;
    for (const name of EDITABLE) {
      if (line[name] === undefined) continue;
      if (!mayPrice && (PRICE_INPUT as readonly string[]).includes(name))
        continue;
      row[name] = line[name];
    }
    if (kept && priced && line.priceListRate === undefined)
      row.priceListRate =
        line.rate === undefined ? kept.priceListRate : line.rate;
    if (kept) {
      const item = text(kept.itemName) ?? '';
      if (
        String(row.itemCode) !== String(kept.itemCode) ||
        String(row.uom) !== String(kept.uom)
      )
        refuse(
          'SALES_LINE_CHANGED',
          `${item}: the item and the unit cannot change.`,
          lineField(index, 'itemCode'),
          { item },
        );
      if (numberOf(row.qty) < numberOf(kept.deliveredQty) - EPSILON)
        refuse(
          'SALES_QTY_BELOW_DELIVERED',
          `${item}: less than what was delivered.`,
          lineField(index, 'qty'),
          { item, delivered: numberOf(kept.deliveredQty) },
        );
      if (numberOf(row.qty) < numberOf(kept.invoicedQty) - EPSILON)
        refuse(
          'SALES_QTY_BELOW_INVOICED',
          `${item}: less than what was invoiced.`,
          lineField(index, 'qty'),
          { item, invoiced: numberOf(kept.invoicedQty) },
        );
    }
    return row;
  });

  const keptIds = new Set(input.flatMap((line) => line.id ?? []));
  for (const [lineId, row] of byId) {
    if (keptIds.has(lineId)) continue;
    const item = text(row.itemName) ?? '';
    if (numberOf(row.deliveredQty) > 0 || numberOf(row.invoicedQty) > 0)
      refuse(
        'SALES_LINE_IN_USE',
        `${item}: documents were made from this line.`,
        'lines',
        { item },
      );
  }

  const built = await buildSalesDocument(
    tx,
    deps.sales,
    'order',
    { ...record },
    items,
    stored.taxes.map(withoutKeys),
    rights,
  );
  assertStillPriced(
    // A typed 0 is judged as typed: the build would quietly put the list price in its place (#287).
    built.items.map((row, index) => {
      const line = input[index];
      return line?.rate !== undefined && !numberOf(line.rate)
        ? { itemName: row.itemName, isFreeItem: row.isFreeItem, rate: 0 }
        : row;
    }),
    (index) => {
      const line = input[index];
      return line?.id ? byId.get(line.id) : undefined;
    },
    (access.levels.get('price') ?? 'edit') !== 'hidden',
  );
  input.forEach((line, index) => {
    const kept = line.id ? byId.get(line.id) : undefined;
    if (
      kept &&
      numberOf(kept.invoicedQty) > 0 &&
      Math.abs(numberOf(built.items[index].rate) - numberOf(kept.rate)) >
        EPSILON
    )
      refuse(
        'SALES_PRICE_INVOICED',
        `${String(kept.itemName)}: invoiced, the price cannot change.`,
        lineField(index, 'rate'),
        { item: String(kept.itemName) },
      );
  });

  const write = async (
    table: string,
    rows: readonly Row[],
    ids: readonly (string | undefined)[],
  ) => {
    const old = await tx.query
      .selectFrom(table)
      .select(['id'])
      .where('documentId', '=', id)
      .execute<Row>();
    const stay = new Set(ids.flatMap((value) => value ?? []));
    for (const row of old)
      if (!stay.has(String(row.id)))
        await tx.query
          .deleteFrom(table)
          .where('id', '=', String(row.id))
          .execute();
    for (const [sort, row] of rows.entries()) {
      const existing = ids[sort];
      if (existing)
        await tx.query
          .updateTable(table)
          .set({ ...row, sort })
          .where('id', '=', existing)
          .execute();
      else
        await tx.query
          .insertInto(table)
          .values({ ...row, id: randomUUID(), documentId: id, sort })
          .execute();
    }
  };
  await write(
    'salesOrderItems',
    built.items.map(withoutKeys),
    input.map((line) => line.id),
  );
  await write('salesOrderTaxes', built.taxes.map(withoutKeys), []);
  await write(
    'salesOrderPaymentSchedules',
    built.paymentSchedule.map(withoutKeys),
    [],
  );
  await write(
    'salesOrderItemTaxDetails',
    built.itemWiseTaxDetails.map(withoutKeys),
    [],
  );
  await tx.query
    .updateTable('salesOrders')
    .set({ ...built.header, updatedById: caller.userId, updatedAt: new Date() })
    .where('id', '=', id)
    .execute();

  const summary = (rows: readonly Row[]) =>
    rows
      .map(
        (row) =>
          `${String(row.itemName)}: ${numberOf(row.qty)} x ${roundTo(numberOf(row.rate), 9)}`,
      )
      .join('; ');
  await deps.audit()?.record(tx, {
    category: 'data',
    action: 'record.update',
    objectType: SALES_ORDER,
    objectId: id,
    objectLabel: text(record.number) ?? undefined,
    changes: {
      fields: diffFields(
        {
          items: summary(stored.items),
          grandTotal: numberOf(record.grandTotal),
        },
        {
          items: summary(built.items),
          grandTotal: numberOf(built.header.grandTotal),
        },
        ['items', 'grandTotal'],
      ),
    },
  });
  await deps.engine().settle(tx, [docKey(SALES_ORDER, id)], {
    type: SALES_ORDER,
    id,
    number: text(record.number),
  });
  // The quotations of the old lines and of the new ones are read again.
  await writeOrdered(tx, deps.engine(), [
    ...stored.items.map((row) => text(row.quotation)),
    ...(await quotationsOfOrder(tx, id)),
  ]);
}

export interface LostInput {
  readonly reasons: readonly string[];
  readonly note?: string | null;
}

/**
 * "Đánh dấu mất" (quotation.py `declare_enquiry_lost`:284): only an approved quotation that no order was made from, with at least one
 * reason. Nothing moves below it; the quotation stays Đã duyệt and the flag says what the screen shows.
 */
export async function markLost(
  tx: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  id: string,
  input: LostInput,
): Promise<void> {
  await lockEntries(tx, [docKey(QUOTATION, id)]);
  const record = await readDocument(tx, 'quotations', id);
  const number = text(record.number) ?? '';
  const status = String(record.status);
  if (flag(record.isSuperseded)) refuseSuperseded(record);
  if (!['approved', 'active'].includes(status) || flag(record.isLost))
    refuse(
      'SALES_QUOTATION_NOT_OPEN',
      'Only an open quotation can be marked lost.',
      undefined,
      { number },
    );
  const reasons = [
    ...new Set(input.reasons.map((reason) => reason.trim())),
  ].filter(Boolean);
  if (!reasons.length)
    refuse(
      'SALES_QUOTATION_LOST_NEEDS_REASON',
      'Choose at least one reason.',
      'reasons',
      { number },
    );
  const below = await documentsBelow(tx, QUOTATION, id);
  const lines = await tx.query
    .selectFrom('quotationItems')
    .select(['orderedQty'])
    .where('documentId', '=', id)
    .execute<Row>();
  if (below.length || lines.some((line) => numberOf(line.orderedQty) > 0))
    refuse(
      'SALES_QUOTATION_HAS_ORDER',
      'An order was made from this quotation.',
      undefined,
      { number, list: below.join(', ') },
    );
  await tx.query
    .deleteFrom('quotationLostReasons')
    .where('documentId', '=', id)
    .execute();
  for (const [sort, lostReason] of reasons.entries())
    await tx.query
      .insertInto('quotationLostReasons')
      .values({ id: randomUUID(), documentId: id, sort, lostReason })
      .execute();
  const note = text(input.note);
  await tx.query
    .updateTable('quotations')
    .set({
      isLost: true,
      lostAt: new Date(),
      lostNote: note,
      updatedById: caller.userId,
      updatedAt: new Date(),
    })
    .where('id', '=', id)
    .execute();
  await deps.audit()?.record(tx, {
    category: 'data',
    action: 'record.update',
    objectType: QUOTATION,
    objectId: id,
    objectLabel: number || undefined,
    changes: {
      fields: diffFields(
        { isLost: false, reasons: '' },
        { isLost: true, reasons: reasons.join(', ') },
        ['isLost', 'reasons'],
      ),
    },
  });
}

/**
 * quotation.py `set_expired_status` (:539), once a day: an approved quotation past its last day that no order was made from is marked
 * expired. One that is lost, or has an order, is left as it is. A second run, or a second process, finds nothing more to mark.
 */
export async function expireQuotations(
  connection: DatabaseConnection,
  day: string = today(),
): Promise<number> {
  const due = await connection.query
    .selectFrom('quotations')
    .select(['id'])
    .where('status', '=', 'approved')
    .where('isExpired', '=', false)
    .where('isLost', '=', false)
    .where('isSuperseded', '=', false)
    .where('validTill', '<', day)
    .execute<Row>();
  let marked = 0;
  for (const row of due) {
    const lines = await connection.query
      .selectFrom('quotationItems')
      .select(['orderedQty'])
      .where('documentId', '=', String(row.id))
      .execute<Row>();
    if (lines.some((line) => numberOf(line.orderedQty) > 0)) continue;
    await connection.query
      .updateTable('quotations')
      .set({ isExpired: true })
      .where('id', '=', String(row.id))
      .where('isExpired', '=', false)
      .execute();
    marked += 1;
  }
  // And the other way: a day moved on by an earlier release left the mark behind (a day from today on is not expired).
  await connection.query
    .updateTable('quotations')
    .set({ isExpired: false })
    .where('isExpired', '=', true)
    .where('validTill', '>=', day)
    .execute();
  return marked;
}

export { dateText };
