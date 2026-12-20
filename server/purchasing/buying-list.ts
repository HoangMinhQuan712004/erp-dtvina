import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { readCompany } from '../accounting/company.js';
import { diffFields } from '../audit/service.js';
import type { InvoiceLines } from '../accounting/invoice-store.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { normalizeSearch, searchTextOf } from '../documents/search.js';
import { CASH_LIMIT, purchasesOf, sellerDays } from './cash-rule.js';
import { PURCHASING_TYPES } from './types.js';
import { readItems, refuse, type PurchasingDeps, type Row } from './shared.js';

/**
 * Bảng kê thu mua (docs/design/mua-hang-fields/dot-4-tra-hang-va-chi-phi.md, mục 3): a purchase invoice of kind `buyingList`.
 * It has no tax row and no tax template, is made in dong, does not come from an order or a receipt, needs no supplier's
 * invoice number, and names the seller (address, identity number) and the place of buying. The seller is a supplier: one
 * already known is filled in, a new name makes an individual supplier in the same transaction, and what is corrected on the
 * sheet goes back to the supplier. The sheet keeps the facts it was made with.
 */

export const BUYING_LIST = 'buyingList';

export const isBuyingList = (row: Row | undefined | null): boolean =>
  text(row?.purchaseKind) === BUYING_LIST;

/** The tax of a line cannot be deducted, so these columns carry nothing on a sheet. */
const NO_TAX_ROW = ['itemTaxTemplate', 'itemTaxRate'] as const;

/** What the seller is called when a supplier carries no name yet. */
const supplierView = async (
  tx: DatabaseConnection,
  id: string,
): Promise<Row | undefined> =>
  tx.query
    .selectFrom('suppliers')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();

/** The code of a new supplier: the next of its series; its name (a taken one gets ` - N`) only when numbering is not running. */
async function supplierCode(
  tx: DatabaseConnection,
  deps: PurchasingDeps,
  values: Row,
): Promise<{ code: string; name: string }> {
  const name = String(values.name);
  const numbering = deps.numbering?.();
  if (numbering) {
    const plan = await numbering.plan(
      'supplier',
      { ...values, unitId: null, referenceNo: null },
      tx,
    );
    return { code: (await numbering.issue(tx, plan)).number, name };
  }
  const taken = async (code: string): Promise<boolean> =>
    (
      await tx.query
        .selectFrom('suppliers')
        .select(['code'])
        .where('searchText', 'like', `|${normalizeSearch(code)}|%`)
        .execute<Row>()
    ).some(
      (row) => normalizeSearch(String(row.code)) === normalizeSearch(code),
    );
  let candidate = name.slice(0, 100);
  for (let n = 2; await taken(candidate); n += 1)
    candidate = `${name.slice(0, 90)} - ${n}`;
  return { code: candidate, name: candidate === name ? name : candidate };
}

/** A new individual supplier, in the saving transaction. */
async function createSeller(
  tx: DatabaseConnection,
  deps: PurchasingDeps,
  userId: string,
  seller: {
    readonly name: string;
    readonly address: string | null;
    readonly idNumber: string | null;
    readonly phone: string | null;
    readonly place: string | null;
  },
): Promise<string> {
  const type = PURCHASING_TYPES.find((one) => one.key === 'supplier');
  if (!type) throw new Error('The supplier type is not registered.');
  const id = randomUUID();
  const now = new Date();
  const { code, name } = await supplierCode(tx, deps, { name: seller.name });
  const record: Row = {
    id,
    code,
    name,
    active: true,
    supplierType: 'individual',
    address: seller.address,
    idNumber: seller.idNumber,
    phone: seller.phone,
    buyingPlace: seller.place,
    ownerId: userId || null,
    createdById: userId || null,
    updatedById: userId || null,
    createdAt: now,
    updatedAt: now,
  };
  record.searchText = searchTextOf(type, record);
  await tx.query.insertInto('suppliers').values(record).execute();
  // A supplier made from a sheet is a change of the catalog like any other: its row says which sheet made it.
  await deps.audit?.()?.record(tx, {
    category: 'data',
    action: 'record.create',
    objectType: 'supplier',
    objectId: id,
    objectLabel: code,
    changes: {
      fields: diffFields(undefined, record, [
        'code',
        'name',
        'supplierType',
        'address',
        'idNumber',
        'phone',
        'buyingPlace',
      ]),
      details: { source: BUYING_LIST },
    },
  });
  return id;
}

export interface PreparedBuyingList {
  /** The header values to write, over what was typed. */
  readonly set: Row;
}

/**
 * Before the invoice is checked and saved: the rules of the sheet (dot-4 3.2). Changes `header` and the rows in place and
 * answers what the header must carry.
 */
export async function prepareBuyingList(
  tx: DatabaseConnection,
  deps: PurchasingDeps,
  input: {
    readonly userId: string;
    readonly header: Row;
    readonly lines: InvoiceLines;
    readonly before: Row | undefined;
    /** The names the person typed in this write: only these are copied back to the supplier. */
    readonly typed: ReadonlySet<string>;
    /** The person's level on the identity group: a sheet is made only by someone who may see (and type) the number. */
    readonly identity: 'edit' | 'view' | 'hidden';
  },
): Promise<Row> {
  const { header, lines, before, userId } = input;
  const set: Row = {};
  const put = (name: string, value: unknown): void => {
    header[name] = value;
    set[name] = value;
  };
  const kind = text(header.purchaseKind) ?? 'invoice';
  if (before && (text(before.purchaseKind) ?? 'invoice') !== kind)
    refuse(
      'PURCHASING_BL_KIND',
      'The kind of a saved document cannot change.',
      'purchaseKind',
    );
  if (kind !== BUYING_LIST) return set;
  const closed = await deps.closed(tx);
  if (closed.has('buyingLists'))
    refuse('PURCHASING_BL_OFF', 'Buying lists are switched off.');
  if (!before && input.identity !== 'edit')
    refuse(
      'PURCHASING_BL_IDENTITY',
      'You need the right to see identity numbers to make a buying list.',
      'sellerIdNumber',
    );
  const rows = lines.items;
  if (
    flag(header.isReturn) ||
    flag(header.isOpening) ||
    flag(header.isImport) ||
    flag(header.isSupplierAdjustment) ||
    rows.some(
      (row) =>
        text(row.purchaseOrderItem) ||
        text(row.purchaseReceiptItem) ||
        text(row.purchaseOrder) ||
        text(row.purchaseReceipt),
    )
  )
    refuse(
      'PURCHASING_BL_SOURCE',
      'A buying list is not made from an order or a receipt, and is not a return.',
    );
  // No deductible tax: the person who sends a tax row or a template is told, as the rule says.
  if (lines.taxes.length || text(header.taxesAndCharges))
    refuse(
      'PURCHASING_BL_TAX',
      'A buying list has no deductible tax.',
      'taxesAndCharges',
    );
  for (const row of rows) for (const name of NO_TAX_ROW) row[name] = null;
  const company = (await readCompany(tx)).defaultCurrency;
  const currency = text(header.currency);
  if (
    (currency && currency !== company) ||
    (numberOf(header.conversionRate) && numberOf(header.conversionRate) !== 1)
  )
    refuse(
      'PURCHASING_BL_FOREIGN',
      'A buying list is made in Vietnamese dong only.',
      'currency',
    );
  put('currency', company);
  put('conversionRate', 1);
  // A seller with no invoice has no number to keep, and none to check twice.
  put('billNo', null);
  put('billDate', null);
  put('onHold', false);

  // The seller: a supplier already known, one found by the identity number, or a new individual.
  let supplier = text(header.supplier);
  let known = supplier ? await supplierView(tx, supplier) : undefined;
  const typedId = text(header.sellerIdNumber);
  if (!known && typedId) {
    known = await tx.query
      .selectFrom('suppliers')
      .selectAll()
      .where('idNumber', '=', typedId)
      .where('active', '=', true)
      .orderBy('createdAt')
      .limit(1)
      .executeTakeFirst<Row>();
    if (known) {
      supplier = String(known.id);
      put('supplier', supplier);
    }
  }
  const sellerName = text(header.sellerName) ?? text(known?.name);
  const sellerAddress = text(header.sellerAddress) ?? text(known?.address);
  const sellerId = typedId ?? text(known?.idNumber);
  const sellerPhone = text(header.sellerPhone) ?? text(known?.phone);
  if (!sellerName)
    refuse('PURCHASING_BL_NAME', 'Enter the seller’s name.', 'sellerName');
  if (!sellerAddress || !sellerId)
    refuse(
      'PURCHASING_BL_SELLER',
      'A buying list needs the address and identity number of the seller.',
      !sellerAddress ? 'sellerAddress' : 'sellerIdNumber',
    );
  const place = text(header.buyingPlace) ?? text(known?.buyingPlace);
  if (!place)
    refuse('PURCHASING_BL_PLACE', 'Choose the place of buying.', 'buyingPlace');
  if (!supplier) {
    supplier = await createSeller(tx, deps, userId, {
      name: sellerName,
      address: sellerAddress,
      idNumber: sellerId,
      phone: sellerPhone,
      place,
    });
    put('supplier', supplier);
  } else if (known) {
    // What was corrected on the sheet goes back to the supplier; older sheets keep what they were made with.
    const changes: Row = {};
    const supplierType = PURCHASING_TYPES.find((one) => one.key === 'supplier');
    if (
      input.typed.has('sellerAddress') &&
      sellerAddress !== text(known.address)
    )
      changes.address = sellerAddress;
    if (input.typed.has('sellerIdNumber') && sellerId !== text(known.idNumber))
      changes.idNumber = sellerId;
    if (input.typed.has('sellerPhone') && sellerPhone !== text(known.phone))
      changes.phone = sellerPhone;
    if (input.typed.has('buyingPlace') && place !== text(known.buyingPlace))
      changes.buyingPlace = place;
    if (Object.keys(changes).length) {
      await tx.query
        .updateTable('suppliers')
        .set({
          ...changes,
          ...(supplierType
            ? {
                searchText: searchTextOf(supplierType, {
                  ...known,
                  ...changes,
                }),
              }
            : {}),
          updatedAt: new Date(),
          updatedById: userId || null,
        })
        .where('id', '=', supplier)
        .execute();
      await deps.audit?.()?.record(tx, {
        category: 'data',
        action: 'record.update',
        objectType: 'supplier',
        objectId: supplier,
        objectLabel: text(known.code) ?? text(known.name) ?? undefined,
        changes: {
          fields: diffFields(
            known,
            { ...known, ...changes },
            Object.keys(changes),
          ),
          details: { source: BUYING_LIST },
        },
      });
    }
  }
  put('sellerName', sellerName);
  put('sellerAddress', sellerAddress);
  put('sellerIdNumber', sellerId);
  put('sellerPhone', sellerPhone);
  put('buyingPlace', place);
  if (!text(header.buyerName)) {
    const person = userId
      ? await tx.query
          .selectFrom('user')
          .select(['name'])
          .where('id', '=', userId)
          .executeTakeFirst<Row>()
      : undefined;
    if (person) put('buyerName', text(person.name));
  }

  // The goods come in at the same confirmation as the payment: a stock item enters the warehouse with the sheet.
  let stocked = false;
  if (!closed.has('stock')) {
    const items = await readItems(
      tx,
      rows.map((row) => text(row.itemCode) ?? ''),
    );
    stocked = rows.some((row) => {
      const item = items.get(text(row.itemCode) ?? '');
      return item?.isStockItem && !flag(row.isFixedAsset);
    });
  }
  put('updateStock', stocked);
  return set;
}

/**
 * Whether paying this sheet in cash reaches 5,000,000 with what the seller was bought from that day: the other approved
 * sheets of the same supplier or the same identity number, invoices and costs paid in cash that day (`sellerDays`), and this
 * one. Only a reminder about corporate income tax (NĐ 320, Điều 9 khoản 1.b): nothing is refused and no entry is changed.
 */
export async function buyingListWarning(
  tx: DatabaseConnection,
  input: {
    readonly id: string | null;
    readonly supplier: string | null;
    readonly idNumber: string | null;
    readonly date: string;
    /** Company currency. */
    readonly amount: number;
  },
): Promise<boolean> {
  if (!(input.amount > 0)) return false;
  const days = await sellerDays(
    tx,
    { supplier: input.supplier, idNumber: input.idNumber },
    { date: input.date, exceptInvoice: input.id },
  );
  const day = days.get(input.date);
  const others = day ? purchasesOf(day) : 0;
  return roundTo(others + input.amount, 2) >= CASH_LIMIT;
}

/** What the cash reminder names: who, how much that day, and the other documents of the day (with a way to open them). */
export interface CashWarningDetail {
  readonly seller: string;
  readonly date: string;
  /** This sheet and everything else bought from the seller that day, company currency. */
  readonly dayTotal: number;
  readonly thisAmount: number;
  /** Other approved invoices or sheets of the seller of that day. */
  readonly others: readonly {
    readonly id: string;
    readonly number: string;
    readonly amount: number;
  }[];
  /** The rest of the day that has no document to open: costs paid in cash on receipts and cost vouchers. */
  readonly costs: number;
}

/** The detail behind `cashWarning` of one saved sheet: the same people and day as `buyingListWarning` counts. */
export async function buyingListWarningDetail(
  tx: DatabaseConnection,
  input: {
    readonly id: string;
    readonly seller: string;
    readonly supplier: string | null;
    readonly idNumber: string | null;
    readonly date: string;
    readonly amount: number;
  },
): Promise<CashWarningDetail> {
  const days = await sellerDays(
    tx,
    { supplier: input.supplier, idNumber: input.idNumber },
    { date: input.date, exceptInvoice: input.id },
  );
  const day = days.get(input.date);
  const knex = await tx.client<Knex>();
  const query = knex('purchase_invoices as i')
    .whereNot('i.id', input.id)
    .where('i.status', 'approved')
    .where('i.is_return', false)
    .where((inner) => {
      if (input.supplier) void inner.orWhere('i.supplier', input.supplier);
      if (input.idNumber)
        void inner.orWhere((same) => {
          void same
            .where('i.seller_id_number', input.idNumber)
            .where('i.purchase_kind', BUYING_LIST);
        });
    })
    .orderBy('i.number')
    .select(
      'i.id as id',
      'i.number as number',
      'i.bill_date as billDate',
      'i.posting_date as postingDate',
      'i.base_grand_total as amount',
    );
  const others = ((await query) as Row[])
    .filter(
      (row) =>
        (dateText(row.billDate) ?? dateText(row.postingDate)) === input.date,
    )
    .map((row) => ({
      id: String(row.id),
      number: text(row.number) ?? '',
      amount: numberOf(row.amount),
    }));
  return {
    seller: input.seller,
    date: input.date,
    dayTotal: roundTo((day ? purchasesOf(day) : 0) + input.amount, 2),
    thisAmount: input.amount,
    others,
    costs: roundTo(day?.costs ?? 0, 2),
  };
}
