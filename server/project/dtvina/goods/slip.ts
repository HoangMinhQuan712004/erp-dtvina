import type { DatabaseConnection } from '@nocobase/db';

import { readCompany } from '../../../accounting/company.js';
import { AccountingError } from '../../../accounting/errors.js';
import { defaultItemTaxTemplate } from '../../../accounting/invoice-store.js';
import {
  numberOf,
  precisionOf,
  roundTo,
} from '../../../accounting/posting-math.js';
import type { PostingStepHandler } from '../../../accounting/posting.js';
import { dateText, text } from '../../../accounting/records.js';
import { readSettings } from '../../../accounting/settings.js';
import { docKey } from '../../../documents/registry.js';
import type { DocumentRules } from '../../../documents/rules.js';
import { DocumentError } from '../../../documents/values.js';
import { lockEntries } from '../../../process/progress.js';
import { computeMoney, itemTaxRowsOf } from '../../../purchasing/money.js';
import { advanceRows, giveBack, takenFromOrder } from './advances.js';
import {
  cancelHidden,
  HIDDEN_TABLES,
  IN_FORCE,
  writeHidden,
  type GoodsDeps,
  type HiddenInvoice,
} from './hidden.js';

/**
 * What the slip of goods in (`receipt.ts`) and the slip of goods out (`issue.ts`) share: the lines of one order, the part of
 * its discount and charges a slip carries, the rounding of the last slip, and the step that writes the core's voucher.
 */
export type Row = Record<string, unknown>;

/** One direction the goods go: whose order, in which tables, under which names. */
export interface Side {
  readonly kind: 'purchase' | 'sales';
  readonly slips: string;
  readonly slipItems: string;
  readonly party: 'supplierId' | 'customerId';
  readonly orderId: 'purchaseOrderId' | 'salesOrderId';
  readonly orderLineId: 'purchaseOrderItemId' | 'salesOrderItemId';
  readonly orders: {
    readonly type: 'purchaseOrder' | 'salesOrder';
    readonly table: string;
    readonly items: string;
    readonly taxes: string;
    readonly taxDetails: string;
    readonly party: 'supplier' | 'customer';
    /** What of a line has moved already, kept by the core. */
    readonly moved: 'receivedQty' | 'deliveredQty';
  };
  /** How far over the order a slip may go, in percent. */
  readonly allowance: (tx: DatabaseConnection) => Promise<number>;
  /** The core's voucher for the slip, before the last slip of an order evens out the rounding. */
  readonly voucherOf: (
    slip: Row,
    rows: readonly Row[],
    money: Money,
  ) => HiddenInvoice;
  /** What else a save fills in. */
  readonly fill?: (values: Row, before: Row | null, order: Row | null) => void;
}

/** What the voucher takes from the order: its share of the discount, the tax rows, and of each line what the order says. */
export interface Money {
  readonly discount: Row;
  readonly taxes: readonly Row[];
  readonly lines: readonly {
    readonly orderLine: Row | null;
    readonly values: Row;
  }[];
}

interface OrderView {
  readonly head: Row;
  readonly lines: readonly Row[];
  readonly taxes: readonly Row[];
  /** VAT of each order line, by the line's id. */
  readonly vat: ReadonlyMap<string, number>;
  /** The prices hold the VAT already. */
  readonly vatInside: boolean;
}

const cell = (index: number, name: string): string =>
  `lines.items.${index}.${name}`;
const places = (): number => precisionOf('VND');
export const wrap = (rows: readonly Row[]) =>
  rows.map((values) => ({ values }));

async function readOrder(
  tx: DatabaseConnection,
  side: Side,
  id: string,
): Promise<OrderView> {
  const rows = (table: string) =>
    tx.query
      .selectFrom(table)
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .execute<Row>();
  const head = await tx.query
    .selectFrom(side.orders.table)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!head)
    throw new DocumentError(
      'SOURCE_NOT_FOUND',
      `Order ${id} was not found.`,
      side.orderId,
    );
  const lines = await rows(side.orders.items);
  const taxes = await rows(side.orders.taxes);
  const vat = new Map<string, number>();
  // `itemRow` is the place of the line in the order, counted from 1.
  for (const detail of await rows(side.orders.taxDetails)) {
    const line = lines[numberOf(detail.itemRow) - 1];
    if (line)
      vat.set(
        String(line.id),
        (vat.get(String(line.id)) ?? 0) + numberOf(detail.rate),
      );
  }
  return {
    head,
    lines,
    taxes,
    vat,
    vatInside: taxes.some((tax) => Boolean(tax.includedInPrintRate)),
  };
}

/** The one order the lines take from, or null for goods that come with none; never both on one slip. */
function orderOf(
  side: Side,
  rows: readonly Row[],
  claimed: string | null,
): string | null {
  const orders = new Set(rows.map((row) => text(row[side.orderId])));
  const [order = null] = orders;
  if (orders.size > 1 || (claimed && claimed !== order))
    throw new DocumentError(
      'LINE_NOT_ALLOWED',
      'Every line of the slip must come from its one order.',
      side.orderId,
    );
  return order;
}

const lineOf = (
  side: Side,
  order: OrderView | null,
  row: Row,
): Row | undefined =>
  order?.lines.find((line) => String(line.id) === text(row[side.orderLineId]));

/** The order line of a row, or a refusal at the row: what the order no longer has is not taken from it. */
function orderLineOf(
  side: Side,
  order: OrderView,
  row: Row,
  index: number,
): Row {
  const line = lineOf(side, order, row);
  if (!line || String(line.itemCode) !== String(row.itemId))
    throw new DocumentError(
      'LINE_NOT_ALLOWED',
      `Line ${index + 1} is not a line of the order.`,
      cell(index, 'itemId'),
    );
  return line;
}

/** Price and VAT are the order's as it stands now, whatever the slip says: another price is a change of the order. */
function pricedByOrder(
  side: Side,
  order: OrderView,
  rows: readonly Row[],
): void {
  for (const [index, row] of rows.entries()) {
    const line = orderLineOf(side, order, row, index);
    row.rate = line.rate;
    row.vatPercent = order.vat.get(String(line.id)) ?? 0;
  }
}

/** What a save fills in: the party, price and VAT of the order, the warehouse of the slip, the total. */
export const slipRules = (side: Side): DocumentRules => ({
  // An edit of the head alone reaches no line, so what the lines decided holds: without it a slip of an order that lost its
  // party would move goods nobody is owed for, and the order would wait for them still.
  async beforeUpdate(_context, { before, values }) {
    const order = text(before[side.orderId]);
    if (side.orderId in values && text(values[side.orderId]) !== order)
      throw new DocumentError(
        'LINE_NOT_ALLOWED',
        'The order of a slip is that of its lines.',
        side.orderId,
      );
    if (order && side.party in values) values[side.party] = before[side.party];
  },
  async lines({ tx }, { id, before, values, lines }) {
    // Who is owed decides whether there is VAT, so a new party alone counts the total again.
    const rows =
      lines?.items ??
      (id && before && side.party in values
        ? await storedRows(tx, side, id)
        : null);
    if (!rows) return;
    const orderId = orderOf(
      side,
      rows,
      text(values[side.orderId]) ?? text(before?.[side.orderId]),
    );
    const order = orderId ? await readOrder(tx, side, orderId) : null;
    values[side.orderId] = orderId;
    if (order) values[side.party] = order.head[side.orders.party];
    side.fill?.(values, before ?? null, order?.head ?? null);
    const warehouse = text(values.warehouseId) ?? text(before?.warehouseId);
    for (const [index, row] of rows.entries()) {
      if (!(numberOf(row.qty) > 0))
        throw new DocumentError(
          'INVALID_VALUE',
          'The quantity must be above 0.',
          cell(index, 'qty'),
        );
      row.warehouseId ??= warehouse;
      if (!text(row.warehouseId))
        throw new DocumentError(
          'INVALID_VALUE',
          'Choose the warehouse of the goods.',
          cell(index, 'warehouseId'),
        );
    }
    if (order) pricedByOrder(side, order, rows);
    const slip = { ...before, ...values, id: id ?? null };
    values.totalAmount = (
      await buildVoucher(tx, side, slip, rows, order)
    ).total;
  },
});

const storedRows = (
  tx: DatabaseConnection,
  side: Side,
  id: string,
): Promise<Row[]> =>
  tx.query
    .selectFrom(side.slipItems)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();

const worth = (order: OrderView, quantity: (line: Row) => unknown): number =>
  order.lines.reduce(
    (sum, line) => sum + numberOf(quantity(line)) * numberOf(line.rate),
    0,
  );

const worthOf = (rows: readonly Row[]): number =>
  rows.reduce((sum, row) => sum + numberOf(row.qty) * numberOf(row.rate), 0);

/**
 * The part this slip carries of what the other slips left of an amount of the whole order (its discount, a freight charge),
 * by what the goods are worth. The last slip takes the rest, so the parts add up whatever the rounding, and whatever was
 * corrected on the order or cancelled in between.
 */
function partOf(
  side: Side,
  order: OrderView,
  rows: readonly Row[],
  left: number,
): number {
  const waiting =
    worth(order, (line) => line.qty) -
    worth(order, (line) => line[side.orders.moved]);
  const here = worthOf(rows);
  return here >= waiting - 1e-6
    ? left
    : roundTo((left * here) / waiting, places());
}

const signed = (tax: Row): number =>
  numberOf(tax.taxAmountAfterDiscountAmount) *
  (tax.addDeductTax === 'deduct' ? -1 : 1);

/**
 * The discount of the whole order as the hidden invoice takes it, whichever way the order says it. The core's arithmetic in
 * đồng leaves two of the four ways out of balance, and an invoice that does not balance is refused: a discount after VAT on
 * prices without it (by one, in a quarter of the cases), and one before VAT on prices with it (by up to five). So prices
 * without VAT take what came off the goods, and prices with VAT what came off the total.
 */
function discountOf(order: OrderView): Row {
  const { head, taxes, vatInside } = order;
  if (!vatInside)
    return {
      applyDiscountOn: 'netTotal',
      discountAmount: numberOf(head.total) - numberOf(head.netTotal),
    };
  const outside = taxes
    .filter((tax) => !tax.includedInPrintRate)
    .reduce((sum, tax) => sum + signed(tax), 0);
  return {
    applyDiscountOn: 'grandTotal',
    discountAmount: numberOf(head.total) + outside - numberOf(head.grandTotal),
  };
}

/** The other slips of an order that stand, with what their vouchers took. */
interface Standing {
  readonly id: string;
  readonly totalAmount: number;
  readonly discount: number;
  /** The fixed charges among the tax rows, by the place of the row: the voucher keeps the order's rows in their order. */
  readonly charges: ReadonlyMap<number, number>;
}

async function standingSlips(
  tx: DatabaseConnection,
  side: Side,
  order: OrderView,
  slipId: string | null,
): Promise<Standing[]> {
  let query = tx.query
    .selectFrom(side.slips)
    .select(['id', 'totalAmount', 'hiddenId'])
    .where(side.orderId, '=', String(order.head.id))
    .where('status', 'in', IN_FORCE);
  if (slipId) query = query.where('id', '!=', slipId);
  const slips = await query.execute<Row>();
  if (!slips.length) return [];
  const vouchers = await tx.query
    .selectFrom(HIDDEN_TABLES[INVOICE[side.kind]])
    .select(['id', 'discountAmount'])
    .where(
      'id',
      'in',
      slips.map((slip) => String(slip.hiddenId)),
    )
    .execute<Row>();
  const taxes = await tx.query
    .selectFrom(`${INVOICE[side.kind]}Taxes`)
    .select(['documentId', 'chargeType', 'taxAmount'])
    .where(
      'documentId',
      'in',
      vouchers.map((voucher) => String(voucher.id)),
    )
    .orderBy('sort')
    .execute<Row>();
  const discounts = new Map(
    vouchers.map((row) => [String(row.id), numberOf(row.discountAmount)]),
  );
  return slips.map((slip) => ({
    id: String(slip.id),
    totalAmount: numberOf(slip.totalAmount),
    discount: discounts.get(String(slip.hiddenId)) ?? 0,
    charges: new Map(
      taxes
        .filter((tax) => tax.documentId === slip.hiddenId)
        .flatMap((tax, index) =>
          tax.chargeType === 'actual'
            ? [[index, numberOf(tax.taxAmount)] as const]
            : [],
        ),
    ),
  }));
}

const INVOICE = { purchase: 'purchaseInvoice', sales: 'salesInvoice' } as const;

function discountShare(
  side: Side,
  order: OrderView,
  rows: readonly Row[],
  standing: readonly Standing[],
): Row {
  const whole = discountOf(order);
  const left =
    roundTo(numberOf(whole.discountAmount), places()) -
    standing.reduce((sum, slip) => sum + slip.discount, 0);
  const discountAmount = left > 0 ? partOf(side, order, rows, left) : 0;
  return discountAmount ? { ...whole, discountAmount } : {};
}

/** What only a purchase says of a tax row: what it counts towards, and which way. */
const taxRow = (side: Side, values: Row): Row =>
  side.kind === 'purchase'
    ? { category: 'total', addDeductTax: 'add', ...values }
    : values;

/** VAT of goods that come with no order: one rate, or an amount for each rate when the lines differ. */
function vatOfLines(side: Side, rows: readonly Row[]): Row[] {
  const byRate = new Map<number, number>();
  for (const row of rows) {
    const rate = numberOf(row.vatPercent);
    byRate.set(
      rate,
      (byRate.get(rate) ?? 0) +
        roundTo(numberOf(row.qty) * numberOf(row.rate), places()),
    );
  }
  if (byRate.size === 1) {
    const [rate] = byRate.keys();
    return rate ? [taxRow(side, { chargeType: 'onNetTotal', rate })] : [];
  }
  return [...byRate]
    .filter(([rate]) => rate)
    .map(([rate, net]) =>
      taxRow(side, {
        chargeType: 'actual',
        rate,
        description: `Thuế GTGT ${rate}%`,
        taxAmount: roundTo((net * rate) / 100, places()),
      }),
    );
}

/** The fields of an order's row that hold something: left out, the core fills its own. */
const said = (row: Row, names: readonly string[]): Row =>
  Object.fromEntries(
    names.filter((name) => text(row[name])).map((name) => [name, row[name]]),
  );

/** The tax rows of the hidden invoice: the order's own, each fixed amount cut to the share of the slip. */
function taxesOf(
  side: Side,
  order: OrderView | null,
  rows: readonly Row[],
  standing: readonly Standing[],
): Row[] {
  if (!order) return vatOfLines(side, rows);
  return order.taxes.map((tax, index) => ({
    chargeType: tax.chargeType,
    rowId: tax.rowId ?? null,
    accountHead: tax.accountHead,
    description: tax.description,
    ...said(tax, ['costCenter']),
    ...(side.kind === 'purchase'
      ? {
          category: tax.category,
          addDeductTax: tax.addDeductTax,
          vatDeductible: Boolean(tax.vatDeductible),
        }
      : {}),
    includedInPrintRate: Boolean(tax.includedInPrintRate),
    rate: tax.rate,
    ...(tax.chargeType === 'actual'
      ? {
          taxAmount: partOf(
            side,
            order,
            rows,
            standing.reduce(
              (left, slip) => left - (slip.charges.get(index) ?? 0),
              numberOf(tax.taxAmount),
            ),
          ),
        }
      : {}),
  }));
}

/**
 * The VAT template a line needs to keep the VAT it says. The core gives a line without one the template of its item, which
 * would then win over the VAT of the order or the VAT typed on the slip; so such a line names the template of its own rate.
 */
async function templateOf(
  tx: DatabaseConnection,
  side: Side,
  row: Row,
  index: number,
  day: string,
): Promise<string | null> {
  const item = await tx.query
    .selectFrom('items')
    .select(['id', 'itemGroup'])
    .where('id', '=', String(row.itemId))
    .executeTakeFirst<Row>();
  const own =
    item &&
    (await defaultItemTaxTemplate(
      tx,
      { id: String(item.id), itemGroup: text(item.itemGroup) },
      day,
    ));
  if (!own) return null;
  const templates = await tx.query
    .selectFrom('itemTaxTemplates')
    .select(['id'])
    .where('active', '=', true)
    .where('vatKind', '=', 'byRate')
    .orderBy('id')
    .execute<Row>();
  for (const { id } of templates) {
    const rates = await itemTaxRowsOf(tx, String(id), side.kind);
    if (
      rates.length &&
      rates.every(
        (rate) =>
          !rate.notApplicable &&
          numberOf(rate.taxRate) === numberOf(row.vatPercent),
      )
    )
      return String(id);
  }
  throw new AccountingError(
    'ACCOUNTING_DTV_NO_VAT_TEMPLATE',
    `Line ${index + 1}: no VAT template says ${numberOf(row.vatPercent)} %.`,
    cell(index, 'vatPercent'),
    { rate: numberOf(row.vatPercent) },
  );
}

async function moneyOf(
  tx: DatabaseConnection,
  side: Side,
  slip: Row,
  rows: readonly Row[],
  order: OrderView | null,
  standing: readonly Standing[],
): Promise<Money> {
  const byItem = (await readSettings(tx)).addTaxesFromItemTaxTemplate;
  const day = dateText(slip.postingDate) ?? '9999-12-31';
  const lines: { orderLine: Row | null; values: Row }[] = [];
  for (const [index, row] of rows.entries()) {
    const orderLine = lineOf(side, order, row) ?? null;
    const itemTaxTemplate =
      text(orderLine?.itemTaxTemplate) ??
      (byItem ? await templateOf(tx, side, row, index, day) : null);
    lines.push({
      orderLine,
      values: {
        ...(orderLine
          ? {
              uom: orderLine.uom,
              conversionFactor: orderLine.conversionFactor,
              ...said(orderLine, ['costCenter', 'project', 'expenseAccount']),
              // Goods given away: their price and a discount of all of it, or the core takes the nought for a missing price.
              ...(numberOf(orderLine.rate)
                ? {}
                : {
                    priceListRate: orderLine.priceListRate,
                    discountPercentage: orderLine.discountPercentage,
                    discountAmount: orderLine.discountAmount,
                  }),
            }
          : {}),
        ...(itemTaxTemplate ? { itemTaxTemplate } : {}),
      },
    });
  }
  return {
    discount: order ? discountShare(side, order, rows, standing) : {},
    taxes: taxesOf(side, order, rows, standing),
    lines,
  };
}

const valuesOf = (invoice: HiddenInvoice, name: string): Row[] =>
  (invoice.lines?.[name] ?? []).map((line) => ({ ...line.values }));

/** What the core will make the voucher come to. */
async function totalOf(
  tx: DatabaseConnection,
  side: Side,
  voucher: HiddenInvoice,
): Promise<number> {
  if (voucher.type === 'stockEntry')
    return valuesOf(voucher, 'items').reduce(
      (sum, row) =>
        sum + roundTo(numberOf(row.qty) * numberOf(row.basicRate), places()),
      0,
    );
  const { calc } = await computeMoney(tx, {
    kind: side.kind,
    currency: (await readCompany(tx)).defaultCurrency,
    conversionRate: 1,
    items: valuesOf(voucher, 'items'),
    taxes: valuesOf(voucher, 'taxes'),
    applyDiscountOn: voucher.values.applyDiscountOn,
    discountAmount: voucher.values.discountAmount,
  });
  return calc.grandTotal;
}

interface Built {
  readonly voucher: HiddenInvoice;
  readonly total: number;
  /** Why it may not take effect. */
  readonly refusal?: DocumentError;
}

/**
 * The voucher of a slip and what it comes to: the same for a draft, which shows the total, and for the step that writes it.
 *
 * Each invoice rounds its own amounts, so the parts of an order may add up to a few đồng more or less than the order. The
 * slip that completes the order evens it out with a row of its own on the company's round-off account: goods and VAT stay as
 * counted. (The core refuses a negative discount.) Only what rounding can leave is evened out; anything larger has another
 * cause, and the slip is refused rather than the debt changed without a word.
 */
async function buildVoucher(
  tx: DatabaseConnection,
  side: Side,
  slip: Row,
  rows: readonly Row[],
  order: OrderView | null,
): Promise<Built> {
  const standing = order
    ? await standingSlips(tx, side, order, text(slip.id))
    : [];
  const voucher = side.voucherOf(
    slip,
    rows,
    await moneyOf(tx, side, slip, rows, order, standing),
  );
  const total = await totalOf(tx, side, voucher);
  const moved = order ? [...(await rowsOf(tx, side, standing)), ...rows] : [];
  if (!order || !completes(side, order, moved)) return { voucher, total };
  const owed = standing.reduce((sum, one) => sum + one.totalAmount, total);
  const left = roundTo(numberOf(order.head.grandTotal) - owed, places());
  if (!left) return { voucher, total };
  // Every voucher rounds each of its lines, each of its tax rows and its discount once, by half a đồng at most; so does the
  // order, which has no more of any than the slips together.
  const most = moved.length + (standing.length + 1) * (order.taxes.length + 1);
  if (Math.abs(left) > most)
    return { voucher, total, refusal: notRounding(-left) };
  const account = (await readCompany(tx)).roundOffAccount;
  return {
    voucher: {
      ...voucher,
      lines: {
        ...voucher.lines,
        taxes: [
          ...(voucher.lines?.taxes ?? []),
          ...wrap([
            {
              chargeType: 'actual',
              accountHead: account,
              description: 'Làm tròn',
              // A sales row has no "deduct": its amount carries the sign.
              ...(side.kind === 'purchase'
                ? {
                    category: 'total',
                    addDeductTax: left > 0 ? 'add' : 'deduct',
                    taxAmount: Math.abs(left),
                    vatDeductible: false,
                  }
                : { taxAmount: left }),
            },
          ]),
        ],
      },
    },
    total: roundTo(total + left, places()),
    ...(account
      ? {}
      : {
          refusal: new AccountingError(
            'ACCOUNTING_DTV_ROUND_OFF_ACCOUNT',
            'The company has no round-off account: declare it before the last slip of this order.',
          ),
        }),
  };
}

const notRounding = (difference: number): AccountingError =>
  new AccountingError(
    'ACCOUNTING_DTV_NOT_ROUNDING',
    `With this slip the debt would differ from the order by ${difference}, which rounding does not explain.`,
    undefined,
    { difference },
  );

const rowsOf = async (
  tx: DatabaseConnection,
  side: Side,
  slips: readonly Standing[],
): Promise<Row[]> =>
  slips.length
    ? tx.query
        .selectFrom(side.slipItems)
        .select([side.orderLineId, 'qty'])
        .where(
          'documentId',
          'in',
          slips.map((slip) => slip.id),
        )
        .execute<Row>()
    : [];

/** Whether the rows, of every slip that stands and of this one, leave nothing of the order to move. */
const completes = (
  side: Side,
  order: OrderView,
  rows: readonly Row[],
): boolean =>
  order.lines.every(
    (line) =>
      Math.abs(
        rows
          .filter((row) => text(row[side.orderLineId]) === String(line.id))
          .reduce((sum, row) => sum + numberOf(row.qty), 0) -
          numberOf(line.qty),
      ) < 1e-6,
  );

/** An order on hold, closed or cancelled since the slip was saved. The core says so too, in the words of the hidden invoice. */
function assertOrderOpen(order: OrderView): void {
  const { status, number } = order.head;
  if (status === 'paused')
    throw new DocumentError(
      'SOURCE_PAUSED',
      `${text(number)} is on hold.`,
      undefined,
      undefined,
      { number },
    );
  if (!['approved', 'active', 'completed'].includes(String(status)))
    throw new DocumentError(
      'SOURCE_NOT_READY',
      `${text(number)} is not an order in force.`,
    );
}

/**
 * No more than the order still waits for, with the allowance of the settings. The core refuses it too, but in the words of
 * the invoice behind the slip, which the person never sees.
 */
async function assertOrderWaits(
  tx: DatabaseConnection,
  side: Side,
  order: OrderView,
  rows: readonly Row[],
): Promise<void> {
  const allowance = await side.allowance(tx);
  const taken = new Map<string, number>();
  for (const [index, row] of rows.entries()) {
    const line = lineOf(side, order, row);
    if (!line) continue;
    const id = String(line.id);
    const before = numberOf(line[side.orders.moved]) + (taken.get(id) ?? 0);
    const most = numberOf(line.qty) * (1 + allowance / 100);
    if (before + numberOf(row.qty) > most + 1e-6) {
      const left = roundTo(Math.max(most - before, 0), 6);
      throw new DocumentError(
        'QUANTITY_EXCEEDED',
        `Line ${index + 1}: at most ${left} remains on the order.`,
        cell(index, 'qty'),
        undefined,
        { left },
      );
    }
    taken.set(id, (taken.get(id) ?? 0) + numberOf(row.qty));
  }
}

/** The settings do not let the money of a voucher go: the core refuses in the words of the invoice behind the slip. */
const stillPaid = (error: unknown): unknown =>
  error instanceof DocumentError &&
  error.reason === 'ACCOUNTING_PE_INVOICE_HAS_PAYMENTS'
    ? new AccountingError(
        'ACCOUNTING_DTV_SLIP_PAID',
        'Money is allocated to this slip, and the settings do not let it go when a voucher is cancelled.',
      )
    : error;

/** Takes the place of the posting steps for the slip (`PostingService.useStepHandler`), in the transaction of the step. */
export const slipStep =
  (side: Side, deps: GoodsDeps): PostingStepHandler =>
  async (tx, step) => {
    const approving =
      step.to === 'approved' &&
      (step.transition === 'submit' || step.transition === 'approve');
    const cancelling = step.to === 'cancelled' && step.transition === 'cancel';
    if (!approving && !cancelling) return;
    const slip = await tx.query
      .selectFrom(side.slips)
      .selectAll()
      .where('id', '=', step.id)
      .executeTakeFirst<Row>();
    if (!slip) throw new Error(`Goods slip ${step.id} is gone.`);
    const actor = { userId: step.actorId };
    const hiddenId = text(slip.hiddenId);
    const orderId = text(slip[side.orderId]);
    // Slips of one order, and a correction of it, go one after the other: what each reads of the order is what the one before
    // it left. The core takes the same lock, but only when its own invoice is written.
    if (orderId) await lockEntries(tx, [docKey(side.orders.type, orderId)]);

    if (cancelling) {
      if (!hiddenId) return;
      const taken = orderId
        ? await takenFromOrder(tx, INVOICE[side.kind], hiddenId)
        : [];
      await cancelHidden(
        tx,
        deps,
        actor,
        { hiddenType: String(slip.hiddenType), hiddenId },
        text(step.input.reason) ?? '',
      ).catch((error: unknown) => {
        throw stillPaid(error);
      });
      if (orderId && taken.length)
        await giveBack(
          tx,
          deps.posting(),
          {
            type: side.orders.type,
            table: side.orders.table,
            head: (await readOrder(tx, side, orderId)).head,
          },
          { type: INVOICE[side.kind], id: hiddenId },
          taken,
        );
      return;
    }

    if (hiddenId)
      throw new Error(`Goods slip ${step.id} already has its voucher.`);
    const rows = await storedRows(tx, side, step.id);
    const order = orderId ? await readOrder(tx, side, orderId) : null;
    if (order) {
      assertOrderOpen(order);
      // The order may have been corrected since the slip was saved.
      pricedByOrder(side, order, rows);
      for (const row of rows)
        await tx.query
          .updateTable(side.slipItems)
          .set({ rate: row.rate, vatPercent: row.vatPercent })
          .where('id', '=', String(row.id))
          .execute();
      await assertOrderWaits(tx, side, order, rows);
    }
    const built = await buildVoucher(tx, side, slip, rows, order);
    if (built.refusal) throw built.refusal;
    const party = text(slip[side.party]);
    const advances = party
      ? await advanceRows(
          tx,
          {
            invoice: INVOICE[side.kind],
            party,
            order: orderId ? { type: side.orders.type, id: orderId } : null,
          },
          built.total,
        )
      : [];
    const voucher = advances.length
      ? {
          ...built.voucher,
          lines: { ...built.voucher.lines, advances: wrap(advances) },
        }
      : built.voucher;
    const hidden = await writeHidden(tx, deps, actor, voucher, {
      id: step.id,
      number: String(slip.number),
      ownerId: text(slip.ownerId),
      unitId: text(slip.unitId),
      scopeUsers: text(slip.scopeUsers) ?? '',
      scopeUnits: text(slip.scopeUnits) ?? '',
    }).catch((error: unknown) => {
      throw onTheSlip(error, rows);
    });
    const total = await tx.query
      .selectFrom(HIDDEN_TABLES[hidden.type])
      .select([
        hidden.type === 'stockEntry'
          ? 'totalIncomingValue as total'
          : 'grandTotal as total',
      ])
      .where('id', '=', hidden.id)
      .executeTakeFirst<Row>();
    const owed = numberOf(total?.total);
    // Goods with no price take the one they have in stock; an invoice comes to what was counted, or something is wrong.
    if (hidden.type !== 'stockEntry' && Math.abs(owed - built.total) > 1e-6)
      throw notRounding(owed - built.total);
    await tx.query
      .updateTable(side.slips)
      .set({
        hiddenType: hidden.type,
        hiddenId: hidden.id,
        totalAmount: owed,
      })
      .where('id', '=', step.id)
      .execute();
  };

/** Goods the warehouse does not have: the core names them, this puts the refusal on the quantity of the slip's line. */
function onTheSlip(error: unknown, rows: readonly Row[]): unknown {
  if (
    !(error instanceof DocumentError) ||
    error.reason !== 'ACCOUNTING_STOCK_NEGATIVE'
  )
    return error;
  const short = error.metadata?.shortages as
    readonly { itemCode: string; warehouse: string }[] | undefined;
  const index = rows.findIndex((row) =>
    short?.some(
      (one) =>
        one.itemCode === String(row.itemId) &&
        one.warehouse === String(row.warehouseId),
    ),
  );
  return index < 0
    ? error
    : new DocumentError(
        error.reason,
        error.message,
        cell(index, 'qty'),
        undefined,
        error.metadata,
      );
}
