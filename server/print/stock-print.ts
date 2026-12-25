import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { liveGlOf } from '../accounting/ledger-sql.js';
import { ledgerQty } from '../purchasing/receipt.js';
import type { DocumentRecord, DocumentRefs } from '../documents/service.js';
import { numberText, wordsText } from './format.js';
import type { PrintLanguage } from './language.js';

/**
 * What the print of a stock voucher reads besides the fields themselves (docs `.agents/rules/print.md`, "Mẫu in của chứng từ kho"):
 * the figures of Mẫu số 01 - VT (Phiếu nhập kho), 02 - VT (Phiếu xuất kho) and 05 - VT (Biên bản kiểm kê) laid out as the forms
 * lay them, under `d.vt`. Nothing here is worked out afresh: the amounts are the ones the voucher holds, the accounts (Nợ, Có)
 * are those of the entries the voucher really made, and a place on the form that the application has no data for stays empty,
 * so the template prints its dots (`{d.vt.x}` empty is dots).
 */

export const STOCK_PRINT_TYPES: ReadonlySet<string> = new Set([
  'stockEntry',
  'stockReconciliation',
  // A goods receipt of Mua hàng is printed on Mẫu số 01 - VT too.
  'purchaseReceipt',
  // A delivery note of Bán hàng leaves on 02 - VT too, with or without the money.
  'deliveryNote',
]);

type Row = Record<string, unknown>;

const text = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number' || typeof value === 'boolean'
      ? String(value)
      : '';

const num = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** The money of a voucher is kept to the cent of a đồng the way the ledger keeps it (9 digits would show noise). */
const round = (value: number): number => Math.round(value * 1e4) / 1e4;

/** A quantity or price as written in Vietnam, an empty string for nothing. */
const qtyText = (value: number): string => numberText(round(value), 6);
const rateText = (value: number): string => numberText(round(value), 4);
const moneyText = (value: number): string => numberText(round(value), 2);

const label = (
  refs: DocumentRefs,
  catalog: string,
  id: unknown,
): { code: string; name: string } => {
  const key = text(id);
  const found = key ? refs.catalogs[catalog]?.[key] : undefined;
  return { code: found?.code ?? '', name: found?.name ?? '' };
};

const unique = (values: readonly string[]): string[] => [
  ...new Set(values.filter(Boolean)),
];

/** The numbers of the accounts the voucher's live entries debit and credit, in the order the entries were written. */
export async function voucherAccounts(
  connection: DatabaseConnection,
  type: string,
  id: string,
): Promise<{ debit: string[]; credit: string[] }> {
  const entries = await liveGlOf(connection, type, id);
  if (!entries.length) return { debit: [], credit: [] };
  const knex = await connection.client<Knex>();
  const ids = unique(entries.map((entry) => text(entry.account)));
  const numbers = new Map<string, string>();
  const rows: Row[] = await knex<Row>('accounts')
    .whereIn('id', ids)
    .select('id', 'account_number');
  for (const found of rows)
    numbers.set(text(found.id), text(found.account_number));
  const side = (field: 'debit' | 'credit'): string[] =>
    unique(
      entries
        .filter((entry) => num(entry[field]) > 0)
        .map((entry) => numbers.get(text(entry.account)) ?? ''),
    );
  return { debit: side('debit'), credit: side('credit') };
}

/** The address of a warehouse as one line: "địa điểm" of the form. */
async function addresses(
  connection: DatabaseConnection,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  // The query builder maps the names of the fields (`addressLine1`), whatever the columns are called.
  const found = await connection.query
    .selectFrom('warehouses')
    .select(['id', 'addressLine1', 'city'])
    .where('id', 'in', [...ids])
    .execute<Row>();
  for (const row of found)
    out.set(
      text(row.id),
      [row.addressLine1, row.city].map(text).filter(Boolean).join(', '),
    );
  return out;
}

const lines = (record: DocumentRecord): Row[] =>
  ((record.lines ?? {}) as Record<string, Row[]>).items ?? [];

export const isReturn = (record: DocumentRecord): boolean =>
  record.isReturn === true || record.isReturn === 1;

/** `08:30:00` as `08:30`; nothing for anything else. */
const clock = (value: unknown): string => {
  const match = /^(\d{1,2}):(\d{2})/u.exec(text(value));
  return match ? `${match[1].padStart(2, '0')}:${match[2]}` : '';
};

/** The reason an entry gives: the person's remarks, or the entry type's name when there are none; a transfer also names the warehouse it goes to. */
function reasonOf(
  type: string,
  remarks: string,
  purpose: string,
  to: readonly string[],
): string {
  let reason = remarks || type;
  if (purpose === 'materialTransfer' && to.length)
    reason += `${reason ? ', ' : ''}chuyển đến ${to.join(', ')}`;
  return reason;
}

/**
 * Whether the reader was sent the money of every row: a hidden field is not in the record at all (a real zero is). Without it the price,
 * amount and "bằng chữ" places of the paper stay empty, never "0" and "Không đồng".
 */
const sent = (rows: readonly object[], ...fields: string[]): boolean =>
  rows.every((row) => fields.every((field) => field in row));

export async function entryPrint(
  connection: DatabaseConnection,
  record: DocumentRecord,
  refs: DocumentRefs,
  language: PrintLanguage,
): Promise<Record<string, unknown>> {
  const rows = lines(record);
  const purpose = text(record.purpose);
  const receipt = purpose === 'materialReceipt';
  const names = (field: 'sWarehouse' | 'tWarehouse'): string[] =>
    unique(rows.map((row) => label(refs, 'warehouse', row[field]).name));
  const ids = (field: 'sWarehouse' | 'tWarehouse'): string[] =>
    unique(rows.map((row) => text(row[field])));
  // The form names one warehouse: the one stock goes into (01 - VT), the one it leaves (02 - VT, also a transfer's).
  const from = names('sWarehouse');
  const to = names('tWarehouse');
  const warehouseNames = receipt ? to : from;
  const warehouseIds = receipt ? ids('tWarehouse') : ids('sWarehouse');
  const places = await addresses(connection, warehouseIds);
  const accounts = await voucherAccounts(
    connection,
    'stockEntry',
    text(record.id),
  );
  const priced = sent(rows, 'amount');
  let total = 0;
  const printed = rows.map((row, index) => {
    const qty = num(row.qty);
    const amount = num(row.amount);
    total += amount;
    // The price is that of the unit printed, so quantity times price is the amount.
    const converted = (num(row.conversionFactor) || 1) !== 1;
    const price =
      (converted ? 0 : num(row.valuationRate)) || (qty ? amount / qty : 0);
    const item = label(refs, 'item', row.itemCode);
    const unit = label(refs, 'uom', row.uom || row.stockUom);
    return {
      no: index + 1,
      code: item.code,
      name: text(row.itemName) || item.name,
      uom: unit.name,
      // The form's "theo chứng từ" and "yêu cầu" columns: the application keeps no such quantity, so they stay empty.
      documentQtyText: '',
      qtyText: qtyText(qty),
      rateText: priced ? rateText(price) : '',
      amountText: priced ? moneyText(amount) : '',
    };
  });
  total = round(total);
  return {
    debit: accounts.debit.join(', '),
    credit: accounts.credit.join(', '),
    warehouse: warehouseNames.join(', '),
    warehouseAddress: warehouseIds
      .map((id) => places.get(id) ?? '')
      .filter(Boolean)
      .join('; '),
    reason: reasonOf(
      label(refs, 'stockEntryType', record.stockEntryType).name,
      text(record.remarks),
      purpose,
      to,
    ),
    rows: printed,
    ...(priced ? { total } : {}),
    totalText: priced && rows.length ? moneyText(total) : '',
    totalWords: priced && rows.length ? wordsText(total, 'VND', language) : '',
  };
}

export async function countPrint(
  connection: DatabaseConnection,
  record: DocumentRecord,
  refs: DocumentRefs,
  language: PrintLanguage,
): Promise<Record<string, unknown>> {
  void language;
  const rows = lines(record);
  const header = label(refs, 'warehouse', record.setWarehouse).name;
  const named = unique(
    rows.map((row) => label(refs, 'warehouse', row.warehouse).name),
  );
  const ids = unique([
    text(record.setWarehouse),
    ...rows.map((row) => text(row.warehouse)),
  ]);
  const places = await addresses(connection, ids);
  const sums = { book: 0, counted: 0, surplus: 0, shortage: 0 };
  const priced = sent(rows, 'amount', 'currentAmount');
  const printed = rows.map((row, index) => {
    const bookQty = num(row.currentQty);
    const countedQty = num(row.qty);
    const bookAmount = num(row.currentAmount);
    const countedAmount = num(row.amount);
    const gap = countedQty - bookQty;
    const money = countedAmount - bookAmount;
    sums.book += bookAmount;
    sums.counted += countedAmount;
    if (money > 0) sums.surplus += money;
    if (money < 0) sums.shortage -= money;
    const item = label(refs, 'item', row.itemCode);
    const unit = label(refs, 'uom', row.stockUom);
    const price = num(row.currentValuationRate) || num(row.valuationRate);
    return {
      no: index + 1,
      code: item.code,
      name: text(row.itemName) || item.name,
      uom: unit.name,
      rateText: priced ? rateText(price) : '',
      bookQtyText: qtyText(bookQty),
      bookAmountText: priced ? moneyText(bookAmount) : '',
      countedQtyText: qtyText(countedQty),
      countedAmountText: priced ? moneyText(countedAmount) : '',
      surplusQtyText: gap > 0 ? qtyText(gap) : '',
      surplusAmountText: money > 0 ? moneyText(money) : '',
      shortageQtyText: gap < 0 ? qtyText(-gap) : '',
      shortageAmountText: money < 0 ? moneyText(-money) : '',
    };
  });
  const any = priced && rows.length > 0;
  return {
    // The place of a count: the warehouse the count names, else the one the rows name (a form is made for one warehouse).
    warehouse: header || named.join(', '),
    warehouseAddress: ids
      .map((id) => places.get(id) ?? '')
      .filter(Boolean)
      .join('; '),
    // "Thời điểm kiểm kê ... giờ": only a time the person set is a time of the count.
    hour:
      record.setPostingTime === true || record.setPostingTime === 1
        ? clock(record.postingTime)
        : '',
    rows: printed,
    bookAmountText: any ? moneyText(sums.book) : '',
    countedAmountText: any ? moneyText(sums.counted) : '',
    surplusAmountText: any ? moneyText(sums.surplus) : '',
    shortageAmountText: any ? moneyText(sums.shortage) : '',
  };
}

/** An opening stock: what the books start with, by item and warehouse, and its total. */
export async function openingPrint(
  record: DocumentRecord,
  refs: DocumentRefs,
): Promise<Record<string, unknown>> {
  const rows = lines(record);
  const priced = sent(rows, 'amount');
  let total = 0;
  const printed = rows.map((row, index) => {
    const qty = num(row.qty);
    const amount = num(row.amount);
    total += amount;
    const price = num(row.valuationRate) || (qty ? amount / qty : 0);
    const item = label(refs, 'item', row.itemCode);
    return {
      no: index + 1,
      code: item.code,
      name: text(row.itemName) || item.name,
      warehouse: label(refs, 'warehouse', row.warehouse).name,
      uom: label(refs, 'uom', row.stockUom).name,
      qtyText: qtyText(qty),
      rateText: priced ? rateText(price) : '',
      amountText: priced ? moneyText(amount) : '',
    };
  });
  return {
    rows: printed,
    totalText: priced && rows.length ? moneyText(round(total)) : '',
  };
}

/**
 * What Mẫu số 03 - VT reads of a goods receipt: the paper the goods came with (the supplier's invoice when the receipt was made from
 * one, their delivery note otherwise), and each line's quantity on that paper, accepted and not accepted.
 */
async function inspectionPrint(
  connection: DatabaseConnection,
  record: DocumentRecord,
  refs: DocumentRefs,
): Promise<Record<string, unknown>> {
  const supplier =
    text(record.supplierName) || label(refs, 'supplier', record.supplier).name;
  const invoiceIds = unique(
    lines(record).map((row) => text(row.purchaseInvoice)),
  );
  const invoices = invoiceIds.length
    ? await connection.query
        .selectFrom('purchaseInvoices')
        .select(['billNo', 'billDate'])
        .where('id', 'in', invoiceIds)
        .execute<Row>()
    : [];
  const billed = invoices.filter((row) => text(row.billNo));
  const note = text(record.supplierDeliveryNote);
  // Several invoices name their numbers and leave the date to be written.
  // A date comes back as text from SQLite and as a Date from PostgreSQL.
  const raw = billed.length === 1 ? billed[0].billDate : '';
  const date =
    raw instanceof Date
      ? `${raw.getFullYear()}-${String(raw.getMonth() + 1).padStart(2, '0')}-${String(raw.getDate()).padStart(2, '0')}`
      : text(raw).slice(0, 10);
  const [year = '', month = '', day = ''] = date.split('-');
  const basis = billed.length ? 'hoá đơn' : note ? 'phiếu giao hàng' : '';
  return {
    basis,
    basisNo: billed.length
      ? billed.map((row) => text(row.billNo)).join(', ')
      : note,
    basisDay: day,
    basisMonth: month,
    basisYear: year,
    basisOf: basis ? supplier : '',
    inspectionRows: lines(record).map((row, index) => {
      const accepted = num(row.qty);
      const rejected = num(row.rejectedQty);
      const onPaper = num(row.documentQty) || accepted + rejected;
      const short = round(onPaper - accepted - rejected);
      const surplus = num(row.surplusQty);
      const item = label(refs, 'item', row.itemCode);
      return {
        no: index + 1,
        code: item.code,
        name: text(row.itemName) || item.name,
        uom: label(refs, 'uom', row.uom || row.stockUom).name,
        documentQtyText: qtyText(onPaper),
        qtyText: qtyText(accepted),
        rejectedQtyText: rejected ? qtyText(rejected) : '',
        note: [
          text(row.rejectedReason),
          short > 0 ? `Thiếu ${qtyText(short)}` : '',
          surplus > 0 ? `Thừa ${qtyText(surplus)}` : '',
        ]
          .filter(Boolean)
          .join('; '),
      };
    }),
  };
}

/** A goods receipt on Mẫu số 01 - VT: what went into stock, at the value the books took it. */
export async function purchaseReceiptPrint(
  connection: DatabaseConnection,
  record: DocumentRecord,
  refs: DocumentRefs,
  language: PrintLanguage,
): Promise<Record<string, unknown>> {
  // Rejected goods and a surplus held for the supplier never came in.
  const rows = lines(record)
    .map((row) => ({ row, qty: ledgerQty(row) }))
    .filter((line) => line.qty > 0);
  const ids = unique(rows.map((line) => text(line.row.warehouse)));
  const places = await addresses(connection, ids);
  const accounts = await voucherAccounts(
    connection,
    'purchaseReceipt',
    text(record.id),
  );
  const priced = sent(
    rows.map((line) => line.row),
    'baseNetAmount',
  );
  let total = 0;
  const printed = rows.map(({ row, qty }, index) => {
    const amount = num(row.baseNetAmount);
    total += amount;
    const item = label(refs, 'item', row.itemCode);
    return {
      no: index + 1,
      code: item.code,
      name: text(row.itemName) || item.name,
      uom: label(refs, 'uom', row.uom || row.stockUom).name,
      documentQtyText: num(row.documentQty)
        ? qtyText(num(row.documentQty))
        : '',
      qtyText: qtyText(qty),
      rateText: priced ? rateText(amount / qty) : '',
      amountText: priced ? moneyText(amount) : '',
    };
  });
  total = round(total);
  return {
    debit: accounts.debit.join(', '),
    credit: accounts.credit.join(', '),
    warehouse: unique(
      rows.map((line) => label(refs, 'warehouse', line.row.warehouse).name),
    ).join(', '),
    warehouseAddress: ids
      .map((id) => places.get(id) ?? '')
      .filter(Boolean)
      .join('; '),
    reason: text(record.remarks),
    rows: printed,
    ...(priced ? { total } : {}),
    totalText: priced && rows.length ? moneyText(total) : '',
    totalWords: priced && rows.length ? wordsText(total, 'VND', language) : '',
  };
}

/** The `d.vt` block of a stock voucher's print. */
/**
 * A return to the supplier on Mẫu số 02 - VT, from a goods receipt or an invoice with the return flag: the goods that leave
 * again, written as positive figures at the value of the return. A person without the price fields gets the price and
 * amount places empty.
 */
export async function returnPrint(
  connection: DatabaseConnection,
  typeKey: string,
  record: DocumentRecord,
  refs: DocumentRefs,
  language: PrintLanguage,
): Promise<Record<string, unknown>> {
  // An invoice's row without a line of the returned invoice takes no goods back.
  const rows = lines(record).filter(
    (row) =>
      num(row.qty) < 0 &&
      (typeKey !== 'purchaseInvoice' || text(row.returnAgainstItem)),
  );
  const ids = unique(rows.map((row) => text(row.warehouse)));
  const places = await addresses(connection, ids);
  const accounts = await voucherAccounts(connection, typeKey, text(record.id));
  const prices = rows.every((row) => row.baseNetAmount !== undefined);
  let total = 0;
  const printed = rows.map((row, index) => {
    const qty = Math.abs(num(row.qty));
    const amount = Math.abs(num(row.baseNetAmount));
    total += amount;
    const item = label(refs, 'item', row.itemCode);
    return {
      no: index + 1,
      code: item.code,
      name: text(row.itemName) || item.name,
      uom: label(refs, 'uom', row.uom || row.stockUom).name,
      documentQtyText: '',
      qtyText: qtyText(qty),
      rateText: prices ? rateText(amount / qty) : '',
      amountText: prices ? moneyText(amount) : '',
    };
  });
  total = round(total);
  const priced = prices && rows.length > 0;
  return {
    debit: accounts.debit.join(', '),
    credit: accounts.credit.join(', '),
    receiver: text(record.collectedBy),
    receiverPlace:
      text(record.supplierName) ||
      label(refs, 'supplier', record.supplier).name,
    warehouse: unique(
      rows.map((row) => label(refs, 'warehouse', row.warehouse).name),
    ).join(', '),
    warehouseAddress: ids
      .map((id) => places.get(id) ?? '')
      .filter(Boolean)
      .join('; '),
    reason: [
      'Trả lại hàng cho người bán',
      ...unique(rows.map((row) => text(row.returnReason))),
    ].join(', '),
    rows: printed,
    totalText: priced ? moneyText(total) : '',
    totalWords: priced ? wordsText(total, 'VND', language) : '',
  };
}

/**
 * A delivery note on Mẫu số 02 - VT (docs/design/ban-hang-fields/dot-2-giao-hang.md 7): the goods that leave for the customer. The
 * price and amount places carry the cost the stock ledger valued the goods at (`incomingRate`), the way 02 - VT is an issue slip;
 * a person without the "Giá" group is not sent those fields, so the places stay empty and `priced` is false.
 */
export async function deliveryPrint(
  connection: DatabaseConnection,
  typeKey: string,
  record: DocumentRecord,
  refs: DocumentRefs,
  language: PrintLanguage,
): Promise<Record<string, unknown>> {
  // A return is the same goods coming back: its quantities are negative on the note and written as they are on the paper.
  const back = isReturn(record);
  const signed = (value: unknown): number =>
    back ? Math.abs(num(value)) : num(value);
  const rows = lines(record).filter((row) => signed(row.qty) > 0);
  const ids = unique(rows.map((row) => text(row.warehouse)));
  const places = await addresses(connection, ids);
  const accounts = await voucherAccounts(connection, typeKey, text(record.id));
  const priced = rows.every((row) => row.incomingRate !== undefined);
  // "In giá vốn" off: the goods received note of a return, unlike a delivery note, has no second form without the money.
  const costed =
    priced &&
    text(record.status) !== 'draft' &&
    !(back && (record.printWithoutAmount === true || record.printWithoutAmount === 1));
  let total = 0;
  const printed = rows.map((row, index) => {
    const qty = signed(row.qty) * (num(row.conversionFactor) || 1);
    const stockQty = signed(row.stockQty) || qty;
    const rate = num(row.incomingRate);
    const amount = round(rate * stockQty);
    total += amount;
    const item = label(refs, 'item', row.itemCode);
    return {
      no: index + 1,
      code: item.code,
      name: text(row.itemName) || item.name,
      uom: label(refs, 'uom', row.uom || row.stockUom).name,
      // "Theo chứng từ" of a goods received note is the sender's paper: a customer's return brings none here.
      documentQtyText: back ? '' : qtyText(signed(row.qty)),
      qtyText: qtyText(signed(row.qty)),
      rateText:
        costed && rate > 0
          ? rateText((rate * stockQty) / (signed(row.qty) || 1))
          : '',
      amountText: costed && rate > 0 ? moneyText(amount) : '',
    };
  });
  total = round(total);
  return {
    priced,
    debit: accounts.debit.join(', '),
    credit: accounts.credit.join(', '),
    receiver: text(record.contactPerson),
    // "Địa chỉ (bộ phận)": the customer and the address it is delivered to.
    receiverPlace: [
      text(record.customerName) ||
        label(refs, 'customer', record.customer).name,
      // Left empty, the goods go to the customer's own address, which the server keeps on the note.
      text(record.shippingAddress) || text(record.customerAddress),
    ]
      .filter(Boolean)
      .join(', '),
    warehouse: unique(
      rows.map((row) => label(refs, 'warehouse', row.warehouse).name),
    ).join(', '),
    warehouseAddress: ids
      .map((id) => places.get(id) ?? '')
      .filter(Boolean)
      .join('; '),
    reason: back
      ? [
          'Khách hàng trả lại hàng',
          ...unique(rows.map((row) => text(row.returnReason))),
        ]
          .filter(Boolean)
          .join(', ')
      : 'Xuất kho giao hàng cho khách',
    rows: printed,
    totalText: costed && total > 0 ? moneyText(total) : '',
    totalWords: costed && total > 0 ? wordsText(total, 'VND', language) : '',
  };
}

export async function stockPrint(
  connection: DatabaseConnection,
  typeKey: string,
  record: DocumentRecord,
  refs: DocumentRefs,
  language: PrintLanguage,
): Promise<Record<string, unknown>> {
  return {
    vt:
      typeKey === 'deliveryNote'
        ? await deliveryPrint(connection, typeKey, record, refs, language)
        : typeKey === 'purchaseReceipt' && isReturn(record)
          ? await returnPrint(connection, typeKey, record, refs, language)
          : typeKey === 'purchaseReceipt'
            ? {
                ...(await purchaseReceiptPrint(
                  connection,
                  record,
                  refs,
                  language,
                )),
                ...(await inspectionPrint(connection, record, refs)),
              }
            : typeKey === 'stockEntry'
              ? await entryPrint(connection, record, refs, language)
              : text(record.purpose) === 'openingStock'
                ? await openingPrint(record, refs)
                : await countPrint(connection, record, refs, language),
  };
}

const tag = (
  path: string,
  example: string,
  kind = 'text',
): { tag: string; kind: string; titleKey: null; example: string } => ({
  tag: `{d.vt.${path}}`,
  kind,
  titleKey: null,
  example,
});

/** The tags of `d.vt` for the "Thẻ dữ liệu" screen and the check of an uploaded template. */
export function stockTags(typeKey: string) {
  const row = (name: string, example: string) =>
    ({ ...tag(`rows[i].${name}`, example, 'rows'), line: 'vt.rows' }) as const;
  const place = [
    tag('warehouse', 'Kho thành phẩm'),
    tag('warehouseAddress', '12 Nguyễn Huệ, Quận 1'),
  ];
  // A purchase invoice reads `d.vt` when it is a return (Mẫu số 02 - VT).
  if (
    typeKey === 'stockEntry' ||
    typeKey === 'purchaseReceipt' ||
    typeKey === 'purchaseInvoice' ||
    typeKey === 'deliveryNote'
  )
    return [
      // 03 - VT, the record of inspection of a goods receipt.
      ...(typeKey === 'purchaseReceipt'
        ? [
            tag('basis', 'hoá đơn'),
            tag('basisNo', '0000123'),
            tag('basisDay', '05'),
            tag('basisMonth', '12'),
            tag('basisYear', '2026'),
            tag('basisOf', 'Công ty TNHH Thép Việt'),
            ...(
              [
                ['no', '1'],
                ['code', 'VT-001'],
                ['name', 'Thép tấm 3 ly'],
                ['uom', 'Kg'],
                ['documentQtyText', '130'],
                ['qtyText', '125'],
                ['rejectedQtyText', '5'],
                ['note', 'Cong vênh'],
              ] as const
            ).map(
              ([name, example]) =>
                ({
                  ...tag(`inspectionRows[i].${name}`, example, 'rows'),
                  line: 'vt.inspectionRows',
                }) as const,
            ),
          ]
        : []),
      tag('debit', '156'),
      tag('credit', '331'),
      ...place,
      tag('reason', 'Xuất kho bán hàng'),
      // Who takes returned goods back, on 02 - VT of a purchase return.
      tag('receiver', 'Đỗ Văn Tài'),
      tag('receiverPlace', 'Công ty TNHH Thép Việt'),
      tag('totalText', '1.250.000'),
      tag('totalWords', 'Một triệu hai trăm năm mươi nghìn đồng chẵn'),
      row('no', '1'),
      row('code', 'VT-001'),
      row('name', 'Thép tấm 3 ly'),
      row('uom', 'Kg'),
      row('documentQtyText', ''),
      row('qtyText', '125'),
      row('rateText', '10.000'),
      row('amountText', '1.250.000'),
    ];
  return [
    ...place,
    tag('hour', '08:30'),
    tag('bookAmountText', '1.250.000'),
    tag('countedAmountText', '1.150.000'),
    tag('surplusAmountText', '0'),
    tag('shortageAmountText', '100.000'),
    row('no', '1'),
    row('code', 'VT-001'),
    row('name', 'Thép tấm 3 ly'),
    row('uom', 'Kg'),
    row('rateText', '10.000'),
    row('bookQtyText', '125'),
    row('bookAmountText', '1.250.000'),
    row('countedQtyText', '115'),
    row('countedAmountText', '1.150.000'),
    row('surplusQtyText', ''),
    row('surplusAmountText', ''),
    row('shortageQtyText', '10'),
    row('shortageAmountText', '100.000'),
    // The opening stock's sheet.
    tag('totalText', '1.250.000'),
    row('warehouse', 'Kho thành phẩm'),
    row('qtyText', '125'),
    row('amountText', '1.250.000'),
  ];
}

/**
 * The Ministry's forms keep their "Nợ" and "Có" with nothing written while Kế toán is off (Q3): the accounts of the voucher are blanked in
 * the figures a stock print is made from. Nothing changes while Kế toán is on, or for a form that has no such line.
 */
export function blankAccountsWhenClosed(
  figures: { readonly vt?: unknown },
  closed: { has(key: string): boolean } | undefined,
): void {
  if (!closed?.has('accounting')) return;
  const vt = figures.vt as Record<string, unknown> | undefined;
  if (vt && 'debit' in vt) Object.assign(vt, { debit: '', credit: '' });
}
