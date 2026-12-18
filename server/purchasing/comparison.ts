import type { DatabaseConnection } from '@nocobase/db';

import { readCompany } from '../accounting/company.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { docKey } from '../documents/registry.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import { lockEntries } from '../process/progress.js';
import { PURCHASE_ORDER } from './documents.js';
import { quotedTakings } from './quote-links.js';
import { rfqLines } from './quote-rules.js';
import { REQUEST_FOR_QUOTATION, SUPPLIER_QUOTATION } from './quote-types.js';
import { OPEN_REQUEST_STATES } from './request-links.js';
import { MATERIAL_REQUEST } from './request-types.js';
import { readItems, refuse, today, type Row } from './shared.js';

/**
 * "So sánh báo giá" (dot-3, mục 5) and the orders made from it. A price is the net amount of the quoted line in the
 * company's currency over its quantity in stock units, so quotations in other units and currencies compare. Everything
 * the screen shows is worked out here; the screen computes nothing.
 */

const EPSILON = 1e-9;
/** A quotation in one of these is compared. */
const COMPARED_STATES = ['approved', 'active', 'completed'];
/** And in one of these can still be ordered from: "completed" has nothing left to give. */
const PICKABLE_STATES = ['approved', 'active'];

export interface Pick {
  readonly requestItemId: string;
  readonly quotationItemId: string;
}

interface Column {
  readonly header: Row;
  readonly taxes: readonly Row[];
  readonly lines: readonly Row[];
  readonly expired: boolean;
}

interface Cell {
  readonly column: Column;
  readonly line: Row;
  /** Company currency a stock unit, before tax. */
  readonly price: number;
  /** Of what is still needed (of everything asked once nothing is left), in company currency. */
  readonly amount: number;
  readonly leadTimeDays: number | null;
}

interface Entry {
  readonly line: Row;
  readonly id: string;
  readonly needed: number;
  readonly ordered: number;
  readonly remaining: number;
  /** By column; null where the supplier does not quote the line. */
  readonly cells: readonly (Cell | null)[];
}

export interface Comparison {
  readonly header: Row;
  readonly currency: string;
  readonly precision: number;
  readonly columns: readonly Column[];
  readonly entries: readonly Entry[];
  readonly suppliers: readonly Row[];
}

const newest = (left: Row, right: Row): number =>
  (dateText(right.transactionDate) ?? '').localeCompare(
    dateText(left.transactionDate) ?? '',
  ) || String(right.number).localeCompare(String(left.number));

/** The request, the latest quotation of each supplier the caller may view (`visible`), and what is already ordered. */
export async function loadComparison(
  tx: DatabaseConnection,
  rfqId: string,
  visible: ReadonlySet<string>,
): Promise<Comparison> {
  const header = await tx.query
    .selectFrom('requestForQuotations')
    .selectAll()
    .where('id', '=', rfqId)
    .executeTakeFirst<Row>();
  if (!header)
    throw new DocumentError('DOC_NOT_FOUND', 'The document does not exist.');
  const company = await readCompany(tx);
  const precision = precisionOf(company.defaultCurrency);
  const asked = await rfqLines(tx, rfqId);
  const suppliers = await tx.query
    .selectFrom('requestForQuotationSuppliers')
    .selectAll()
    .where('documentId', '=', rfqId)
    .orderBy('sort')
    .execute<Row>();

  const quotations = await tx.query
    .selectFrom('supplierQuotations')
    .selectAll()
    .where('requestForQuotation', '=', rfqId)
    .execute<Row>();
  const latest = new Map<string, Row>();
  for (const row of [...quotations].sort(newest))
    if (
      COMPARED_STATES.includes(String(row.status)) &&
      visible.has(String(row.id)) &&
      !latest.has(String(row.supplier))
    )
      latest.set(String(row.supplier), row);
  const ids = quotations.map((row) => String(row.id));
  const lines = ids.length
    ? await tx.query
        .selectFrom('supplierQuotationItems')
        .selectAll()
        .where('documentId', 'in', ids)
        .orderBy('sort')
        .execute<Row>()
    : [];
  const chosen = [...latest.values()].map((row) => String(row.id));
  const taxes = chosen.length
    ? await tx.query
        .selectFrom('supplierQuotationTaxes')
        .selectAll()
        .where('documentId', 'in', chosen)
        .orderBy('sort')
        .execute<Row>()
    : [];
  const day = today();
  // The columns follow the order the suppliers were asked in.
  const columns: Column[] = suppliers.flatMap((supplier) => {
    const quotation = latest.get(String(supplier.supplier));
    if (!quotation) return [];
    return [
      {
        header: quotation,
        lines: lines.filter((line) => line.documentId === quotation.id),
        taxes: taxes.filter((tax) => tax.documentId === quotation.id),
        expired: (dateText(quotation.validThrough) ?? '9999-12-31') < day,
      },
    ];
  });

  // What is ordered from any quotation of the request, drafts counted, by line of the request.
  const byQuotationLine = new Map(lines.map((line) => [String(line.id), line]));
  const askedIds = new Set(asked.map((line) => line.id));
  const orderedOn = new Map<string, number>();
  const loose = new Map<string, number>();
  for (const taking of await quotedTakings(tx, ids)) {
    const quoted = byQuotationLine.get(taking.quotationItem);
    if (!quoted) continue;
    const link = text(quoted.requestForQuotationItem);
    if (link && askedIds.has(link))
      orderedOn.set(link, (orderedOn.get(link) ?? 0) + taking.stockQty);
    else {
      const item = String(quoted.itemCode);
      loose.set(item, (loose.get(item) ?? 0) + taking.stockQty);
    }
  }
  // More than a line asked, or an order of an unlinked line, counts on the other lines of the same item.
  for (const line of asked) {
    const done = orderedOn.get(line.id) ?? 0;
    if (done > line.stockQty) {
      orderedOn.set(line.id, line.stockQty);
      loose.set(
        line.itemCode,
        (loose.get(line.itemCode) ?? 0) + done - line.stockQty,
      );
    }
  }
  for (const line of asked) {
    const spare = loose.get(line.itemCode) ?? 0;
    const room = line.stockQty - (orderedOn.get(line.id) ?? 0);
    const taken = Math.min(spare, Math.max(room, 0));
    if (taken <= 0) continue;
    orderedOn.set(line.id, (orderedOn.get(line.id) ?? 0) + taken);
    loose.set(line.itemCode, spare - taken);
  }

  const entries: Entry[] = asked.map((line) => {
    const ordered = roundTo(orderedOn.get(line.id) ?? 0, 9);
    const remaining = roundTo(Math.max(line.stockQty - ordered, 0), 9);
    const qty = remaining > EPSILON ? remaining : line.stockQty;
    return {
      line: line.row,
      id: line.id,
      needed: line.stockQty,
      ordered,
      remaining,
      cells: columns.map((column) => {
        const quoted =
          column.lines.find((row) => row.requestForQuotationItem === line.id) ??
          column.lines.find(
            (row) =>
              row.itemCode === line.itemCode &&
              !askedIds.has(text(row.requestForQuotationItem) ?? ''),
          );
        const stockQty = numberOf(quoted?.stockQty);
        // A line left without a price is a line not quoted.
        if (!quoted || !(stockQty > 0) || !(numberOf(quoted.netRate) > 0))
          return null;
        const price = numberOf(quoted.baseNetAmount) / stockQty;
        const lead = quoted.leadTimeDays ?? column.header.deliveryDays;
        return {
          column,
          line: quoted,
          price: roundTo(price, 9),
          amount: roundTo(price * qty, precision),
          leadTimeDays:
            lead === null || lead === undefined ? null : Number(lead),
        };
      }),
    };
  });
  return {
    header,
    currency: company.defaultCurrency,
    precision,
    columns,
    entries,
    suppliers,
  };
}

const selectable = (entry: Entry, cell: Cell): boolean =>
  entry.remaining > EPSILON &&
  !cell.column.expired &&
  PICKABLE_STATES.includes(String(cell.column.header.status));

/** The lowest price of a line among those that can be ordered; a tie goes to the quicker delivery. */
function lowestOf(entry: Entry): Cell | null {
  const open = entry.cells.filter(
    (cell): cell is Cell => !!cell && selectable(entry, cell),
  );
  return (
    open.sort(
      (a, b) =>
        a.price - b.price ||
        (a.leadTimeDays ?? Number.MAX_SAFE_INTEGER) -
          (b.leadTimeDays ?? Number.MAX_SAFE_INTEGER),
    )[0] ?? null
  );
}

interface Chosen {
  readonly entry: Entry;
  readonly cell: Cell;
}

/** The lines chosen, checked: each a line of the request still needed, from a quotation that can be ordered. */
export function resolvePicks(
  model: Comparison,
  picks: readonly Pick[],
): Chosen[] {
  const out: Chosen[] = [];
  const seen = new Set<string>();
  for (const [index, pick] of picks.entries()) {
    const entry = model.entries.find((one) => one.id === pick.requestItemId);
    const cell = entry?.cells.find(
      (one) => one && String(one.line.id) === pick.quotationItemId,
    );
    if (!entry || !cell || seen.has(entry.id))
      refuse(
        'PURCHASING_CMP_PICK',
        `Row ${index + 1}: choose again, the quotations changed.`,
        `picks.${index}.quotationItemId`,
      );
    seen.add(entry.id);
    const number = text(cell.column.header.number) ?? '';
    if (cell.column.expired)
      refuse(
        'PURCHASING_SQ_EXPIRED',
        `The quotation ${number} has expired.`,
        `picks.${index}.quotationItemId`,
        { number },
      );
    if (!selectable(entry, cell)) {
      const item = text(entry.line.itemName) ?? '';
      refuse(
        'PURCHASING_SQ_ORDERED',
        `${item} is already ordered.`,
        `picks.${index}.quotationItemId`,
        { item },
      );
    }
    out.push({ entry, cell });
  }
  return out;
}

/** One order a supplier and currency; an item twice in one of them goes to a further order. */
function groupsOf(chosen: readonly Chosen[]): Chosen[][] {
  const groups = new Map<string, Chosen[]>();
  const seen = new Map<string, number>();
  for (const one of chosen) {
    const head = one.cell.column.header;
    const pair = `${String(head.supplier)}|${String(head.currency)}`;
    const item = `${pair}|${String(one.entry.line.itemCode)}`;
    const at = seen.get(item) ?? 0;
    seen.set(item, at + 1);
    const key = `${pair}|${at}`;
    groups.set(key, [...(groups.get(key) ?? []), one]);
  }
  return [...groups.values()];
}

export type ComparisonLock =
  | 'notApproved'
  | 'closed'
  | 'noPermission'
  | 'noPrice'
  | 'nothingLeft'
  | 'nothingPicked';

export interface ComparisonAccess {
  /** Whether the person sees prices of quotations. */
  readonly priced: boolean;
  /** Whether the person may create purchase orders. */
  readonly order: boolean;
  /** Whether "Đặt hàng trước khi nhận" is on. */
  readonly ordering: boolean;
  /** Whether Kho is on: an order of stock goods then names the warehouse. */
  readonly stock: boolean;
}

/** Whether a line of goods has no warehouse to be received in: the person is then asked for one. */
async function warehouseMissing(
  tx: DatabaseConnection,
  access: ComparisonAccess,
  chosen: readonly Chosen[],
): Promise<boolean> {
  const open = chosen.filter((one) => !text(one.entry.line.warehouse));
  if (!access.stock || !open.length) return false;
  const items = await readItems(
    tx,
    open.map((one) => String(one.entry.line.itemCode)),
  );
  return open.some((one) => {
    const item = items.get(String(one.entry.line.itemCode));
    return !!item?.isStockItem && !item.defaultWarehouse;
  });
}

async function names(
  tx: DatabaseConnection,
  table: string,
  ids: readonly unknown[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.flatMap((id) => text(id) ?? []))];
  if (!wanted.length) return new Map();
  const rows = await tx.query
    .selectFrom(table)
    .select(['id', 'name'])
    .where('id', 'in', wanted)
    .execute<Row>();
  return new Map(rows.map((row) => [String(row.id), String(row.name)]));
}

const named = (map: ReadonlyMap<string, string>, id: unknown) => {
  const key = text(id);
  return key ? { id: key, name: map.get(key) ?? key } : null;
};

/** What the screen shows, for the lines in `picks` (the lowest of each line when none are sent). */
export async function presentComparison(
  tx: DatabaseConnection,
  model: Comparison,
  access: ComparisonAccess,
  picks?: readonly Pick[],
): Promise<Record<string, unknown>> {
  const { header, columns, entries, precision } = model;
  const { priced } = access;
  const money = (value: number) => (priced ? roundTo(value, precision) : null);
  const [items, uoms, suppliers, terms] = await Promise.all([
    names(
      tx,
      'items',
      entries.map((entry) => entry.line.itemCode),
    ),
    names(tx, 'uoms', [
      ...entries.flatMap((entry) => [entry.line.uom, entry.line.stockUom]),
      ...columns.flatMap((column) => column.lines.map((line) => line.uom)),
    ]),
    names(
      tx,
      'suppliers',
      model.suppliers.map((row) => row.supplier),
    ),
    names(
      tx,
      'paymentTermsTemplates',
      columns.map((column) => column.header.paymentTermsTemplate),
    ),
  ]);
  const lowest = new Map(
    entries.map((entry) => [entry.id, priced ? lowestOf(entry) : null]),
  );
  const chosen = picks
    ? resolvePicks(model, picks)
    : entries.flatMap((entry) => {
        const cell = lowest.get(entry.id);
        return cell ? [{ entry, cell }] : [];
      });
  const picked = new Set(chosen.map((one) => String(one.cell.line.id)));
  const groups = groupsOf(chosen);
  const total = chosen.reduce((all, one) => all + one.cell.amount, 0);

  const counted = entries.some((entry) => entry.remaining > EPSILON)
    ? entries.filter((entry) => entry.remaining > EPSILON)
    : entries;
  const singles = columns.map((column, at) => {
    const cells = counted.map((entry) => entry.cells[at]);
    const missing = counted
      .filter((_, index) => !cells[index])
      .map((entry) => items.get(String(entry.line.itemCode)) ?? '');
    const sum = cells.reduce((all, cell) => all + (cell?.amount ?? 0), 0);
    const complete = !missing.length;
    const usable = complete && !column.expired;
    return {
      quotationId: String(column.header.id),
      supplier: named(suppliers, column.header.supplier),
      total: money(sum),
      missing,
      complete,
      expired: column.expired,
      /** How much dearer than the lines chosen, and the orders it saves (decision 9.4: always said). */
      difference: usable && chosen.length ? money(sum - total) : null,
      ordersSaved:
        usable && chosen.length ? Math.max(groups.length - 1, 0) : null,
      picks: column.expired
        ? []
        : counted.flatMap((entry) => {
            const cell = entry.cells[at];
            return cell && selectable(entry, cell)
              ? [
                  {
                    requestItemId: entry.id,
                    quotationItemId: String(cell.line.id),
                  },
                ]
              : [];
          }),
    };
  });

  const status = String(header.status);
  const open = ['approved', 'active', 'completed'].includes(status);
  const reason: ComparisonLock | null =
    status === 'closed'
      ? 'closed'
      : !open
        ? 'notApproved'
        : !access.order
          ? 'noPermission'
          : !priced
            ? 'noPrice'
            : !entries.some((entry) => entry.remaining > EPSILON)
              ? 'nothingLeft'
              : !chosen.length
                ? 'nothingPicked'
                : null;
  const quoted = new Set(
    columns.map((column) => String(column.header.supplier)),
  );
  const needsWarehouse = await warehouseMissing(tx, access, chosen);
  return {
    id: String(header.id),
    number: text(header.number),
    status,
    transactionDate: dateText(header.transactionDate),
    currency: model.currency,
    priced,
    rows: entries.map((entry) => ({
      requestItemId: entry.id,
      item: named(items, entry.line.itemCode),
      description: text(entry.line.description),
      qty: numberOf(entry.line.qty),
      uom: named(uoms, entry.line.uom),
      stockUom: named(uoms, entry.line.stockUom),
      neededQty: entry.needed,
      orderedQty: entry.ordered,
      remainingQty: entry.remaining,
      cells: entry.cells.map((cell, at) =>
        cell
          ? {
              quotationId: String(columns[at].header.id),
              quotationItemId: String(cell.line.id),
              quoted: true,
              price: priced ? roundTo(cell.price, 6) : null,
              amount: money(cell.amount),
              qty: numberOf(cell.line.qty),
              uom: named(uoms, cell.line.uom),
              rate: priced ? numberOf(cell.line.rate) : null,
              currency: String(columns[at].header.currency),
              leadTimeDays: cell.leadTimeDays,
              lowest: lowest.get(entry.id) === cell,
              selectable: priced && selectable(entry, cell),
              picked: picked.has(String(cell.line.id)),
            }
          : {
              quotationId: String(columns[at].header.id),
              quotationItemId: null,
              quoted: false,
              selectable: false,
              picked: false,
              lowest: false,
            },
      ),
    })),
    quotations: columns.map((column) => ({
      id: String(column.header.id),
      number: text(column.header.number),
      supplierQuotationNumber: text(column.header.quotationNumber),
      supplier: named(suppliers, column.header.supplier),
      transactionDate: dateText(column.header.transactionDate),
      validTill: dateText(column.header.validTill),
      expired: column.expired,
      status: String(column.header.status),
      currency: String(column.header.currency),
      conversionRate: numberOf(column.header.conversionRate),
      deliveryDays:
        column.header.deliveryDays === null ||
        column.header.deliveryDays === undefined
          ? null
          : Number(column.header.deliveryDays),
      paymentTerms: named(terms, column.header.paymentTermsTemplate),
    })),
    /** Asked and not answered. */
    waiting: model.suppliers
      .filter((row) => !quoted.has(String(row.supplier)))
      .map((row) => named(suppliers, row.supplier)),
    singles,
    chosen: {
      picks: chosen.map((one) => ({
        requestItemId: one.entry.id,
        quotationItemId: String(one.cell.line.id),
      })),
      bySupplier: [
        ...new Set(
          chosen.map((one) => String(one.cell.column.header.supplier)),
        ),
      ].map((id) => {
        const own = chosen.filter(
          (one) => String(one.cell.column.header.supplier) === id,
        );
        return {
          supplier: named(suppliers, id),
          lineCount: own.length,
          total: money(own.reduce((all, one) => all + one.cell.amount, 0)),
        };
      }),
      total: money(total),
      orderCount: groups.length,
    },
    /** "1 USD = … ngày …" under the table. */
    footnotes: columns
      .filter((column) => String(column.header.currency) !== model.currency)
      .map((column) => ({
        currency: String(column.header.currency),
        conversionRate: numberOf(column.header.conversionRate),
        date: dateText(column.header.transactionDate),
        quotationNumber: text(column.header.number),
      })),
    actions: {
      createOrders: {
        shown: access.ordering,
        enabled: access.ordering && !reason,
        reason,
        count: groups.length,
        needsWarehouse,
      },
    },
  };
}

// ---------------------------------------------------------------- the orders

export interface CompareDeps {
  readonly documents: () => DocumentService;
  readonly closed: (
    tx: DatabaseConnection,
  ) => Promise<{ has(key: 'materialRequests' | 'accounting'): boolean }>;
}

export interface MadeOrder {
  readonly id: string;
  readonly number: string | null;
  readonly supplier: string;
}

const TAX_COLUMNS = [
  'category',
  'addDeductTax',
  'chargeType',
  'rowId',
  'includedInPrintRate',
  'accountHead',
  'costCenter',
  'description',
  'rate',
  'taxAmount',
  'vatDeductible',
] as const;

const TAX_BOOK_COLUMNS = new Set<string>(['accountHead', 'costCenter']);

/** A line's quantity of its own unit for `stock` stock units, whole where the unit is counted whole. */
async function inUnit(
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
  const value = dateText(day);
  return value && value > floor ? value : floor;
};

/**
 * Draft purchase orders of the lines chosen, at the prices quoted. Run inside the caller's transaction: the locks are
 * taken first (quotations, then the request) and every figure is read after them, so two people never order the same
 * quantity twice.
 */
export async function createComparisonOrders(
  tx: DatabaseConnection,
  deps: CompareDeps,
  caller: DocumentCaller,
  rfqId: string,
  picks: readonly Pick[],
  visible: ReadonlySet<string>,
  /** For the lines that have no warehouse of their own. */
  warehouse?: string,
): Promise<MadeOrder[]> {
  if (!picks.length)
    refuse('PURCHASING_CMP_NOTHING_PICKED', 'Choose at least one line.');
  const named = await tx.query
    .selectFrom('supplierQuotationItems')
    .select(['documentId'])
    .where(
      'id',
      'in',
      picks.map((pick) => pick.quotationItemId),
    )
    .execute<Row>();
  await lockEntries(tx, [
    ...new Set(
      named.map((row) => docKey(SUPPLIER_QUOTATION, String(row.documentId))),
    ),
  ]);
  await lockEntries(tx, [docKey(REQUEST_FOR_QUOTATION, rfqId)]);
  const model = await loadComparison(tx, rfqId, visible);
  const status = String(model.header.status);
  const number = text(model.header.number) ?? '';
  if (status === 'closed')
    refuse(
      'PURCHASING_RFQ_CLOSED',
      `The request ${number} is closed.`,
      undefined,
      { number },
    );
  if (!['approved', 'active', 'completed'].includes(status))
    refuse(
      'PURCHASING_RFQ_NOT_APPROVED',
      `The request ${number} is not approved.`,
      undefined,
      { number },
    );
  return makeOrders(tx, deps, caller, resolvePicks(model, picks), warehouse);
}

/** The draft orders of the lines chosen; the quotations and the request for quotation are already locked. */
async function makeOrders(
  tx: DatabaseConnection,
  deps: CompareDeps,
  caller: DocumentCaller,
  chosen: readonly Chosen[],
  fallback?: string,
): Promise<MadeOrder[]> {
  const closed = await deps.closed(tx);
  const requestIds = closed.has('materialRequests')
    ? []
    : [
        ...new Set(
          chosen.flatMap((one) => text(one.entry.line.materialRequest) ?? []),
        ),
      ];
  await lockEntries(
    tx,
    requestIds.map((id) => docKey(MATERIAL_REQUEST, id)),
  );
  const requests = requestIds.length
    ? await tx.query
        .selectFrom('materialRequests')
        .select(['id', 'number', 'status'])
        .where('id', 'in', requestIds)
        .execute<Row>()
    : [];
  for (const request of requests) {
    const own = text(request.number) ?? '';
    if (request.status === 'closed')
      refuse(
        'PURCHASING_MR_CLOSED',
        `The request ${own} is closed.`,
        undefined,
        { number: own },
      );
    if (!OPEN_REQUEST_STATES.includes(String(request.status)))
      refuse(
        'PURCHASING_MR_NOT_APPROVED',
        `The request ${own} is not approved.`,
        undefined,
        { number: own },
      );
  }
  // A request all ordered takes no further chain: the order is made of the quotation alone.
  const linkable = new Set(
    requests
      .filter((row) => ['approved', 'active'].includes(String(row.status)))
      .map((row) => String(row.id)),
  );

  const day = today();
  const booksOff = closed.has('accounting');
  const documents = deps.documents();
  const made: MadeOrder[] = [];
  for (const group of groupsOf(chosen)) {
    const column = group[0].cell.column;
    const head = column.header;
    const items: { values: Row }[] = [];
    const sources = new Set<string>();
    const warehouses: (string | null)[] = [];
    const days: string[] = [];
    let taken = 0;
    for (const { entry, cell } of group) {
      const line = cell.line;
      const qty = await inUnit(tx, line, entry.remaining);
      const stockQty = qty * (numberOf(line.conversionFactor) || 1);
      taken +=
        (numberOf(line.amount) * stockQty) / (numberOf(line.stockQty) || 1);
      const warehouse = text(entry.line.warehouse);
      warehouses.push(warehouse);
      const needed = later(entry.line.scheduleDate, day);
      days.push(needed);
      const request = text(entry.line.materialRequest);
      const link = request && linkable.has(request) ? request : null;
      if (link) sources.add(link);
      const listRate = numberOf(line.priceListRate) || numberOf(line.rate);
      items.push({
        values: {
          itemCode: String(line.itemCode),
          description: text(line.description),
          qty,
          uom: String(line.uom),
          conversionFactor: numberOf(line.conversionFactor) || 1,
          // The price before discount is sent too, so the price list is not read over the quoted price.
          priceListRate: listRate,
          discountPercentage: numberOf(line.discountPercentage),
          discountAmount: numberOf(line.discountAmount),
          rate: numberOf(line.rate),
          ...(text(line.itemTaxTemplate)
            ? { itemTaxTemplate: text(line.itemTaxTemplate) }
            : {}),
          ...(warehouse ? { warehouse } : {}),
          scheduleDate: needed,
          ...(link
            ? {
                materialRequest: link,
                materialRequestItem: text(entry.line.materialRequestItem),
              }
            : {}),
          supplierQuotation: String(head.id),
          supplierQuotationItem: String(line.id),
        },
      });
    }
    const total = numberOf(head.total);
    const share = total > 0 ? Math.min(taken / total, 1) : 1;
    const percent = numberOf(head.additionalDiscountPercentage);
    // Rows that are exactly the template's are left for the order to take; amounts typed are cut to the share taken.
    const taxes = column.taxes.map((row) => ({
      values: Object.fromEntries(
        TAX_COLUMNS.filter(
          (name) =>
            row[name] !== null &&
            row[name] !== undefined &&
            !(booksOff && TAX_BOOK_COLUMNS.has(name)) &&
            (name !== 'taxAmount' || row.chargeType === 'actual'),
        ).map((name) => [
          name,
          name === 'taxAmount'
            ? roundTo(
                numberOf(row.taxAmount) * share,
                precisionOf(String(head.currency)),
              )
            : name === 'includedInPrintRate' || name === 'vatDeductible'
              ? flag(row[name])
              : row[name],
        ]),
      ),
    }));
    const template = text(head.taxesAndCharges);
    const typed = column.taxes.some((row) => row.chargeType === 'actual');
    const warehouse = warehouses.every((one) => one === warehouses[0])
      ? (warehouses[0] ?? fallback)
      : warehouses.includes(null)
        ? fallback
        : null;
    const created = await documents.join(tx, () =>
      documents.create(caller, PURCHASE_ORDER, {
        values: {
          supplier: String(head.supplier),
          transactionDate: day,
          scheduleDate: [...days].sort()[0],
          currency: String(head.currency),
          ...(text(head.paymentTermsTemplate)
            ? { paymentTermsTemplate: text(head.paymentTermsTemplate) }
            : {}),
          ...(text(head.taxCategory)
            ? { taxCategory: text(head.taxCategory) }
            : {}),
          ...(template ? { taxesAndCharges: template } : {}),
          ...(text(head.applyDiscountOn)
            ? { applyDiscountOn: text(head.applyDiscountOn) }
            : {}),
          ...(percent
            ? { additionalDiscountPercentage: percent }
            : numberOf(head.discountAmount)
              ? {
                  discountAmount: roundTo(
                    numberOf(head.discountAmount) * share,
                    precisionOf(String(head.currency)),
                  ),
                }
              : {}),
          ...(text(head.tcName) ? { tcName: text(head.tcName) } : {}),
          ...(text(head.terms) ? { terms: text(head.terms) } : {}),
          ...(warehouse ? { setWarehouse: warehouse } : {}),
        },
        lines: {
          items,
          ...(taxes.length && (!template || typed) ? { taxes } : {}),
        },
        sources: [
          { type: SUPPLIER_QUOTATION, id: String(head.id) },
          ...[...sources].map((id) => ({ type: MATERIAL_REQUEST, id })),
        ],
      }),
    );
    made.push({
      id: String(created.id),
      number: text(created.number),
      supplier: String(head.supplier),
    });
  }
  return made;
}

// ------------------------------------------------------- one quotation alone

export type QuotationLock =
  'notApproved' | 'noPermission' | 'noPrice' | 'expired' | 'nothingLeft';

/** The lines of a quotation still to order, as the lines `makeOrders` takes. */
async function quotationChosen(
  tx: DatabaseConnection,
  header: Row,
): Promise<Chosen[]> {
  const id = String(header.id);
  const [lines, taxes, takings] = await Promise.all([
    tx.query
      .selectFrom('supplierQuotationItems')
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .execute<Row>(),
    tx.query
      .selectFrom('supplierQuotationTaxes')
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .execute<Row>(),
    quotedTakings(tx, [id]),
  ]);
  const rfqId = text(header.requestForQuotation);
  // The request for quotation holds the warehouse and the day each line is needed.
  const asked = new Map(
    (rfqId ? await rfqLines(tx, rfqId) : []).map((line) => [line.id, line.row]),
  );
  const ordered = new Map<string, number>();
  for (const taking of takings)
    ordered.set(
      taking.quotationItem,
      (ordered.get(taking.quotationItem) ?? 0) + taking.stockQty,
    );
  const column: Column = { header, taxes, lines, expired: false };
  return lines.flatMap((line) => {
    const needed = numberOf(line.stockQty);
    const done = ordered.get(String(line.id)) ?? 0;
    const remaining = roundTo(Math.max(needed - done, 0), 9);
    // A line left without a price is a line not quoted.
    if (!(remaining > EPSILON) || !(numberOf(line.netRate) > 0)) return [];
    const source = asked.get(text(line.requestForQuotationItem) ?? '');
    return [
      {
        entry: {
          line: {
            ...line,
            warehouse: source?.warehouse ?? null,
            scheduleDate: source?.scheduleDate ?? null,
          },
          id: String(line.id),
          needed,
          ordered: done,
          remaining,
          cells: [],
        },
        cell: { column, line, price: 0, amount: 0, leadTimeDays: null },
      },
    ];
  });
}

/** Whether "Lập đơn mua" of a quotation may be pressed, and how many orders it makes. */
export async function quotationOrdering(
  tx: DatabaseConnection,
  quotationId: string,
  access: ComparisonAccess,
): Promise<Record<string, unknown>> {
  const header = await tx.query
    .selectFrom('supplierQuotations')
    .selectAll()
    .where('id', '=', quotationId)
    .executeTakeFirst<Row>();
  const chosen = header ? await quotationChosen(tx, header) : [];
  const reason: QuotationLock | null = !PICKABLE_STATES.includes(
    String(header?.status),
  )
    ? 'notApproved'
    : (dateText(header?.validThrough) ?? '9999-12-31') < today()
      ? 'expired'
      : !access.order
        ? 'noPermission'
        : !access.priced
          ? 'noPrice'
          : !chosen.length
            ? 'nothingLeft'
            : null;
  return {
    shown: access.ordering,
    enabled: access.ordering && !reason,
    reason,
    count: groupsOf(chosen).length,
    needsWarehouse: await warehouseMissing(tx, access, chosen),
  };
}

/**
 * Draft purchase orders of what is left of one quotation (ERPNext `make_purchase_order` of a Supplier Quotation), with or
 * without a request for quotation. Same locks as the comparison, so the two never order the same quantity twice.
 */
export async function createQuotationOrders(
  tx: DatabaseConnection,
  deps: CompareDeps,
  caller: DocumentCaller,
  quotationId: string,
  warehouse?: string,
): Promise<MadeOrder[]> {
  await lockEntries(tx, [docKey(SUPPLIER_QUOTATION, quotationId)]);
  const header = await tx.query
    .selectFrom('supplierQuotations')
    .selectAll()
    .where('id', '=', quotationId)
    .executeTakeFirst<Row>();
  if (!header)
    throw new DocumentError('DOC_NOT_FOUND', 'The document does not exist.');
  const number = text(header.number) ?? '';
  const rfqId = text(header.requestForQuotation);
  if (rfqId) await lockEntries(tx, [docKey(REQUEST_FOR_QUOTATION, rfqId)]);
  if (!PICKABLE_STATES.includes(String(header.status)))
    refuse(
      'PURCHASING_SQ_CLOSED',
      `The quotation ${number} is no longer in use.`,
      undefined,
      { number },
    );
  if ((dateText(header.validThrough) ?? '9999-12-31') < today())
    refuse(
      'PURCHASING_SQ_EXPIRED',
      `The quotation ${number} has expired.`,
      undefined,
      { number },
    );
  const chosen = await quotationChosen(tx, header);
  if (!chosen.length)
    refuse(
      'PURCHASING_SQ_ALL_ORDERED',
      `Everything of the quotation ${number} is ordered.`,
      undefined,
      { number },
    );
  return makeOrders(tx, deps, caller, chosen, warehouse);
}
