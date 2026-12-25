/* eslint-disable @typescript-eslint/no-unsafe-member-access -- raw knex rows, narrowed by numberOf() and text() */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';
import { randomUUID } from 'node:crypto';

import { readCompany } from '../accounting/company.js';
import { dateText } from '../accounting/records.js';
import type {
  PostingService,
  PostingStepHandler,
} from '../accounting/posting.js';
import type {
  PostingBuildContext,
  PostingLine,
} from '../accounting/posting-types.js';
import { docKey } from '../documents/registry.js';
import { lockEntries } from '../process/progress.js';
import { readStockContext } from '../stock/context.js';
import { InventoryAccounts } from '../stock/gl.js';
import { LEDGER_TABLE, type StockLedgerService } from '../stock/ledger.js';
import { spreadValueChange, type SpreadLine } from '../stock/spread.js';
import { accountIdOfNumber } from '../stock/voucher-common.js';
import { costingError } from './costing-errors.js';
import { MANUFACTURE_CONSUMPTION } from './consumption.js';
import { MANUFACTURE_ENTRY } from './finished-goods.js';
import { numberOf, roundTo, text, type Row } from './material-common.js';
import { MANUFACTURE_TRANSFER } from './material-issue.js';
import { PRODUCTS } from './work-order-products.js';
import { WORK_ORDER } from './work-order-types.js';

/**
 * The period costing (Giá thành kỳ, docs/design/san-xuat-fields/dot-6-gia-thanh-ky.md): for a period of the company's calendar, what each work
 * order cost, what it made, the work in progress it leaves, and the entries that bring the books and the finished goods to that cost.
 *
 * Per order, with the figures of the period:
 *   I   = material + labour + overhead charged to it           (the books: 621, 622, 627 for TT99; the debits of 154 for TT133)
 *   W0  = the work in progress the previous costing left        (`endingWipValue` of the approved costing before the period)
 *   W1  = (W0 + I) x eq / (made + eq), eq = endingWipQty x endingWipPercent / 100     (nothing made: W1 = W0 + I)
 *         worked out for each cost element (material, labour, overhead) with its own percentage finished, so W0 and W1 are the three
 *         figures the cost card (S37-DN, S18-DNN) prints in the columns of the khoản mục; W1 is their sum
 *   C   = W0 + I - W1                                           the cost of what was made, loss included
 *   X   = excess loss qty x C / made                            the loss above the normal one is not in the cost of stock
 *   P   = what the entries of the period put into stock         (the provisional cost of dot 5)
 *   the entry:  Nợ 155 and Nợ 632 (what was sold) of (C - X - P),  Nợ 632 of X,  Có 154 of (C - P)       so 154 is left with W1
 *   TT99 first: Nợ 154 / Có 621, 622, 627 of I                  (TK 154 mục 6.a: the costs of the period are carried to 154)
 * The excess loss is the loss of an entry above `made x processLossPercentage / 100` of the bill of the order.
 */
export const PRODUCTION_COSTING = 'productionCosting';
export const COSTING_COLLECTION = 'productionCostings';
export const COSTING_LINES = 'lines';
export const COSTING_LINES_COLLECTION = 'productionCostingLines';

const EPS = 1e-9;

// ----------------------------------------------------------------------------------------------------------------- the figures

export interface EntryFact {
  readonly id: string;
  readonly made: number;
  readonly loss: number;
  /** What the entry put into stock: the provisional cost of the finished good. */
  readonly total: number;
  readonly itemId: string | null;
  readonly warehouseId: string | null;
}

/** The three khoản mục of the cost card: what a work in progress, a charge or a percentage finished is split into. */
export interface Parts {
  readonly material: number;
  readonly labor: number;
  readonly overhead: number;
}

export const partsTotal = (parts: Parts): number =>
  parts.material + parts.labor + parts.overhead;

export interface OrderInput {
  /** The work in progress at the start, in all. `openingParts` splits it; without it all of it is material. */
  readonly opening: number;
  readonly openingParts?: Parts;
  readonly material: number;
  readonly labor: number;
  readonly overhead: number;
  readonly entries: readonly EntryFact[];
  /** The normal loss of the bill, % of what is made. */
  readonly lossPercentage: number;
  readonly endingQty: number;
  /** The percentage finished of the ending work in progress, the same for the three khoản mục. */
  readonly endingPercent: number;
  /** One percentage for each khoản mục; when given it takes the place of `endingPercent`. */
  readonly endingPercents?: Parts;
}

export interface OrderFigures {
  readonly incurred: number;
  readonly completedQty: number;
  readonly lossQty: number;
  readonly normalLossQty: number;
  readonly excessLossQty: number;
  readonly excessLossValue: number;
  readonly provisionalCost: number;
  readonly endingWipValue: number;
  /** The work in progress at the start and at the end by khoản mục; each adds up to its total above. */
  readonly openingParts: Parts;
  readonly endingParts: Parts;
  readonly totalCost: number;
  readonly actualUnitCost: number;
  readonly provisionalUnitCost: number;
  /** What the finished goods of the period are worth more (or less) than the entries put them in at, after the excess loss left them. */
  readonly variance: number;
}

/** The figures of one order (the formulas at the head of this file), to `places` decimals. */
export function figure(input: OrderInput, places: number): OrderFigures {
  const round = (value: number) => roundTo(value, places);
  const incurred = round(input.material + input.labor + input.overhead);
  const completedQty = input.entries.reduce((all, one) => all + one.made, 0);
  const lossQty = input.entries.reduce((all, one) => all + one.loss, 0);
  const provisionalCost = round(
    input.entries.reduce((all, one) => all + one.total, 0),
  );
  const openingParts: Parts = input.openingParts ?? {
    material: input.opening,
    labor: 0,
    overhead: 0,
  };
  const percents: Parts = input.endingPercents ?? {
    material: input.endingPercent,
    labor: input.endingPercent,
    overhead: input.endingPercent,
  };
  const carried = round(input.opening + incurred);
  // Each khoản mục is carried on its own: what it opened with and what was charged to it, kept at its own percentage finished.
  const endingOf = (opening: number, charged: number, percent: number) => {
    const sum = round(opening + charged);
    const equivalent = (input.endingQty * percent) / 100;
    return completedQty > EPS
      ? round((sum * equivalent) / (completedQty + equivalent || 1))
      : sum;
  };
  const endingParts: Parts = {
    material: endingOf(openingParts.material, input.material, percents.material),
    labor: endingOf(openingParts.labor, input.labor, percents.labor),
    overhead: endingOf(openingParts.overhead, input.overhead, percents.overhead),
  };
  const endingWipValue = round(partsTotal(endingParts));
  const totalCost = round(carried - endingWipValue);
  const normalLossQty = input.entries.reduce(
    (all, one) => all + (one.made * input.lossPercentage) / 100,
    0,
  );
  // The loss of each entry is judged on its own: an entry under its norm does not make up for another over it.
  const excessLossQty = input.entries.reduce(
    (all, one) =>
      all + Math.max(0, one.loss - (one.made * input.lossPercentage) / 100),
    0,
  );
  const excessLossValue =
    completedQty > EPS ? round((excessLossQty * totalCost) / completedQty) : 0;
  const goodQty = completedQty - lossQty;
  return {
    incurred,
    completedQty,
    lossQty,
    normalLossQty: roundTo(normalLossQty, 9),
    excessLossQty: roundTo(excessLossQty, 9),
    excessLossValue,
    provisionalCost,
    endingWipValue,
    openingParts,
    endingParts,
    totalCost,
    actualUnitCost:
      goodQty > EPS ? roundTo((totalCost - excessLossValue) / goodQty, 9) : 0,
    provisionalUnitCost:
      goodQty > EPS ? roundTo(provisionalCost / goodQty, 9) : 0,
    variance:
      completedQty > EPS
        ? round(totalCost - excessLossValue - provisionalCost)
        : 0,
  };
}

/** `amount` shared in proportion to `weights`, to `places`; the heaviest takes the rounding, so the shares add up exactly. */
export function split(
  amount: number,
  weights: readonly number[],
  places: number,
): number[] {
  if (!weights.length) return [];
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let heaviest = 0;
  weights.forEach((weight, index) => {
    if (weight > weights[heaviest]) heaviest = index;
  });
  const shares = weights.map((weight) =>
    total > 0
      ? roundTo((amount * weight) / total, places)
      : roundTo(amount / weights.length, places),
  );
  const sum = shares.reduce((all, share) => all + share, 0);
  shares[heaviest] = roundTo(shares[heaviest] + amount - sum, places);
  return shares;
}

// ----------------------------------------------------------------------------------------------------------------- the facts

export interface Head {
  readonly id: string;
  readonly status: string;
  readonly from: string;
  readonly to: string;
  readonly costCenter: string | null;
}

export async function readHead(tx: DatabaseConnection, id: string): Promise<Head> {
  const row = await tx.query
    .selectFrom(COSTING_COLLECTION)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!row) throw new Error(`No period costing ${id}.`);
  const from = dateText(row.periodFrom);
  const to = dateText(row.periodTo);
  if (!from || !to || from > to)
    throw costingError(
      'ACCOUNTING_MFG_COSTING_PERIOD',
      'The period needs a first and a last day, the last not before the first.',
      'periodTo',
    );
  return {
    id,
    status: String(row.status),
    from,
    to,
    costCenter: text(row.costCenterId),
  };
}

/** Another approved costing of a day of this period and of the same cost centre (or of none) would take the cost twice. */
async function assertNoOverlap(
  tx: DatabaseConnection,
  head: Head,
): Promise<void> {
  const knex = await tx.client<Knex>();
  const rows = await knex('production_costings')
    .where('status', 'approved')
    .whereNot('id', head.id)
    .where('period_from', '<=', head.to)
    .where('period_to', '>=', head.from)
    .select('id', 'number', 'cost_center_id');
  for (const row of rows) {
    const other = text(row.cost_center_id);
    if (other && head.costCenter && other !== head.costCenter) continue;
    const number = text(row.number) ?? String(row.id);
    throw costingError(
      'ACCOUNTING_MFG_COSTING_OVERLAP',
      `The costing ${number} already covers a day of this period.`,
      'periodFrom',
      { number },
    );
  }
}

interface Account {
  readonly id: string;
  readonly number: string;
}

/** The detail accounts whose number starts with `prefix` (6221, 6222, ...: the chart splits 622 and 627). */
async function accountsStarting(
  knex: Knex,
  prefix: string,
): Promise<Account[]> {
  const rows = await knex('accounts')
    .where('is_group', false)
    .where('account_number', 'like', `${prefix}%`)
    .select('id', 'account_number');
  return rows.map((row) => ({
    id: String(row.id),
    number: String(row.account_number),
  }));
}

/** What an account came to in the period by cost centre, debit less credit, outside the vouchers named. */
async function netByCentre(
  knex: Knex,
  account: string,
  head: Head,
  except: readonly string[],
): Promise<{ costCenter: string | null; amount: number }[]> {
  const query = knex('gl_entries')
    .where({ account, is_cancelled: false })
    .whereBetween('posting_date', [head.from, head.to])
    .whereNotIn('voucher_type', [...except]);
  if (head.costCenter) query.where('cost_center', head.costCenter);
  const rows = (await query
    .groupBy('cost_center')
    .select('cost_center')
    .sum({ debit: 'debit', credit: 'credit' })) as unknown as Row[];
  return rows.map((row) => ({
    costCenter: text(row.cost_center),
    amount: numberOf(row.debit) - numberOf(row.credit),
  }));
}

/** The calendar months a period covers, a part month counting by its days (the normal capacity of a workstation is hours of a month). */
export function monthsOf(from: string, to: string): number {
  let months = 0;
  const end = Date.parse(`${to}T00:00:00Z`);
  let day = Date.parse(`${from}T00:00:00Z`);
  while (day <= end) {
    const at = new Date(day);
    const length = new Date(
      Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 0),
    ).getUTCDate();
    months += 1 / length;
    day += 86_400_000;
  }
  return months;
}

/** A charge of the period that no paper of an order carries: an account (and cost centre) and what it came to. */
export interface Charge {
  readonly account: string;
  readonly costCenter: string | null;
  readonly amount: number;
  /** Fixed overhead: marked in `manufacturingFixedOverheads` by its account or its cost centre. */
  readonly fixed: boolean;
}

export interface Facts {
  readonly framework: 'tt99' | 'tt133';
  /** The company counts stock at the end of the period (kiểm kê định kỳ): TT133 books the costs on 631, TT99 has no such account. */
  readonly periodic: boolean;
  /** The charges outside the papers: 622 and 627 (TT99), the debits of 154 (TT133), of 631 (TT133, periodic). */
  readonly labor: readonly Charge[];
  readonly overhead: readonly Charge[];
  /** Actual hours over normal capacity of the period, to 1: the share of the fixed overhead that goes into the cost. */
  readonly capacityRatio: number;
  /** The hours behind the ratio: what the job cards took, and the normal capacity of the workstations for the period; null with no workstation having one. */
  readonly capacity: { readonly hours: number; readonly normalHours: number } | null;
  readonly orders: Map<string, OrderRaw>;
}

/** One costing line is of a work order, or of one finished good of a work order of several items. */
const costKey = (orderId: unknown, productId: unknown): string =>
  `${String(orderId)}|${text(productId) ?? ''}`;

interface OrderRaw {
  readonly orderId: string;
  readonly productId: string | null;
  readonly orderNumber: string | null;
  readonly itemName: string | null;
  readonly itemId: string | null;
  readonly uomId: string | null;
  material: number;
  hours: number;
  opening: number;
  openingParts: Parts;
  lossPercentage: number;
  entries: EntryFact[];
}

const PAPER_TYPES = [
  MANUFACTURE_CONSUMPTION,
  MANUFACTURE_ENTRY,
  MANUFACTURE_TRANSFER,
  PRODUCTION_COSTING,
];

/** Reads the books and the papers of the period. */
export async function gather(
  tx: DatabaseConnection,
  head: Head,
): Promise<Facts> {
  const knex = await tx.client<Knex>();
  const stock = await readStockContext(tx);
  const framework = stock.company.framework === 'tt99' ? 'tt99' : 'tt133';
  const orders = new Map<string, OrderRaw>();
  const goods = new Map<string, Row[]>();
  const goodsOf = async (orderId: string): Promise<Row[]> => {
    const found = goods.get(orderId);
    if (found) return found;
    const rows = await tx.query
      .selectFrom(PRODUCTS)
      .selectAll()
      .where('documentId', '=', orderId)
      .orderBy('sort')
      .execute<Row>();
    goods.set(orderId, rows);
    return rows;
  };
  const orderOf = async (
    orderId: string,
    productId: string | null = null,
  ): Promise<OrderRaw> => {
    const key = costKey(orderId, productId);
    const found = orders.get(key);
    if (found) return found;
    const row = await tx.query
      .selectFrom('workOrders')
      .selectAll()
      .where('id', '=', orderId)
      .executeTakeFirst<Row>();
    // The finished good of an order of several items says what is made; the head says the rest.
    const good = productId
      ? (await goodsOf(orderId)).find((one) => one.id === productId)
      : undefined;
    const of = good ?? row;
    let lossPercentage = 0;
    if (of && text(of.bomId)) {
      const bom = await tx.query
        .selectFrom('boms')
        .select(['processLossPercentage'])
        .where('id', '=', String(of.bomId))
        .executeTakeFirst<Row>();
      lossPercentage = numberOf(bom?.processLossPercentage);
    }
    const made: OrderRaw = {
      orderId,
      productId,
      orderNumber: text(row?.number),
      itemName: text(of?.itemName),
      itemId: text(of?.itemId),
      uomId: text(of?.uomId) ?? text(of?.stockUomId),
      material: 0,
      hours: 0,
      opening: 0,
      openingParts: { material: 0, labor: 0, overhead: 0 },
      lossPercentage,
      entries: [],
    };
    orders.set(key, made);
    return made;
  };
  /**
   * Whose a paper's material is: the finished good it names, or, for a paper of the whole order (tiêu hao), every good by
   * its quantity (in equal parts when the units differ).
   */
  const takersOf = async (
    orderId: string,
    productId: string | null,
  ): Promise<{ readonly order: OrderRaw; readonly part: number }[]> => {
    const all = productId ? [] : await goodsOf(orderId);
    if (!all.length)
      return [{ order: await orderOf(orderId, productId), part: 1 }];
    const same = new Set(all.map((row) => String(row.uomId))).size === 1;
    const total = all.reduce((sum, row) => sum + numberOf(row.qty), 0);
    const out: { order: OrderRaw; part: number }[] = [];
    for (const row of all)
      out.push({
        order: await orderOf(orderId, String(row.id)),
        part:
          same && total > 0 ? numberOf(row.qty) / total : 1 / all.length,
      });
    return out;
  };

  // Material: what the papers of an order debited to 621 (TT99) or 154 (TT133) in the period; a company that counts at the end of the
  // period has no such entries (the papers post nothing), so it is what the stock ledger took out for them.
  const periodic = !stock.company.perpetual;
  let rows: { voucher_type: unknown; voucher_no: unknown; debit: unknown }[] =
    [];
  if (periodic) {
    const taken = (await knex(LEDGER_TABLE)
      .where({ is_cancelled: false })
      .whereIn('voucher_type', [MANUFACTURE_CONSUMPTION, MANUFACTURE_ENTRY])
      .whereBetween('posting_date', [head.from, head.to])
      .where('actual_qty', '<', 0)
      .groupBy('voucher_type', 'voucher_no')
      .select('voucher_type', 'voucher_no')
      .sum({ value: 'stock_value_difference' })) as unknown as Row[];
    rows = taken.map((row) => ({
      voucher_type: String(row.voucher_type),
      voucher_no: String(row.voucher_no),
      debit: -numberOf(row.value),
    }));
  } else {
    const materialAccount = await accountIdOfNumber(
      tx,
      framework === 'tt99' ? '621' : '154',
    );
    if (materialAccount)
      rows = await knex('gl_entries')
        .where({ account: materialAccount, is_cancelled: false })
        .whereBetween('posting_date', [head.from, head.to])
        .whereIn('voucher_type', [MANUFACTURE_CONSUMPTION, MANUFACTURE_ENTRY])
        .groupBy('voucher_type', 'voucher_no')
        .select('voucher_type', 'voucher_no')
        .sum({ debit: 'debit' });
  }
  for (const [type, table] of [
    [MANUFACTURE_CONSUMPTION, 'manufacture_consumptions'],
    [MANUFACTURE_ENTRY, 'manufacture_entries'],
  ] as const) {
    const mine = rows.filter((row) => row.voucher_type === type);
    if (!mine.length) continue;
    const papers = (await knex(table).whereIn(
      'id',
      mine.map((row) => String(row.voucher_no)),
    )) as Row[];
    const paperOf = new Map(papers.map((paper) => [String(paper.id), paper]));
    for (const row of mine) {
      const paper = paperOf.get(String(row.voucher_no));
      const orderId = text(paper?.work_order_id);
      if (!orderId) continue;
      for (const taker of await takersOf(
        orderId,
        text(paper?.work_order_product_id),
      ))
        taker.order.material += numberOf(row.debit) * taker.part;
    }
  }

  // Finished goods the entries of the period put into stock, at what the ledger holds for them.
  const entries = await knex('manufacture_entries')
    .where('status', 'approved')
    .whereBetween('posting_date', [head.from, head.to])
    .select(
      'id',
      'work_order_id',
      'work_order_product_id',
      'item_id',
      'to_warehouse_id',
      'fg_completed_qty',
      'process_loss_qty',
    );
  if (entries.length) {
    const values = await knex(LEDGER_TABLE)
      .where({ voucher_type: MANUFACTURE_ENTRY, is_cancelled: false })
      .whereIn(
        'voucher_no',
        entries.map((row) => String(row.id)),
      )
      .where('actual_qty', '>', 0)
      .select('voucher_no', 'voucher_detail_no', 'stock_value_difference');
    const total = new Map<string, number>();
    for (const row of values)
      if (String(row.voucher_detail_no) === String(row.voucher_no))
        total.set(
          String(row.voucher_no),
          (total.get(String(row.voucher_no)) ?? 0) +
            numberOf(row.stock_value_difference),
        );
    for (const row of entries) {
      const orderId = text(row.work_order_id);
      if (!orderId) continue;
      (
        await orderOf(orderId, text(row.work_order_product_id))
      ).entries.push({
        id: String(row.id),
        made: numberOf(row.fg_completed_qty),
        loss: numberOf(row.process_loss_qty),
        total: total.get(String(row.id)) ?? 0,
        itemId: text(row.item_id),
        warehouseId: text(row.to_warehouse_id),
      });
    }
  }

  // The hours of the job cards approved in the period: what labour and overhead are shared by.
  const cards = (await knex('job_cards')
    .where('status', 'approved')
    .whereBetween('posting_date', [head.from, head.to])
    .groupBy('work_order_id', 'work_order_product_id')
    .select('work_order_id', 'work_order_product_id')
    .sum({ minutes: 'total_time_in_mins' })) as unknown as Row[];
  for (const row of cards) {
    const orderId = text(row.work_order_id);
    if (orderId)
      (await orderOf(orderId, text(row.work_order_product_id))).hours +=
        numberOf(row.minutes) / 60;
  }

  // The work in progress the previous costing left.
  if (orders.size) {
    const opening = await knex('production_costing_lines as l')
      .join('production_costings as h', 'h.id', 'l.document_id')
      .where('h.status', 'approved')
      .where('h.period_to', '<', head.from)
      .whereIn('l.work_order_id', [
        ...new Set([...orders.values()].map((order) => order.orderId)),
      ])
      .orderBy('h.period_to', 'desc')
      .select(
        'l.work_order_id',
        'l.work_order_product_id',
        'l.ending_wip_value',
        'l.ending_wip_material',
        'l.ending_wip_labor',
        'l.ending_wip_overhead',
      );
    const seen = new Set<string>();
    for (const row of opening) {
      const orderId = String(row.work_order_id);
      const key = costKey(orderId, row.work_order_product_id);
      if (seen.has(key)) continue;
      seen.add(key);
      const order = await orderOf(orderId, text(row.work_order_product_id));
      order.opening = numberOf(row.ending_wip_value);
      const parts = {
        material: numberOf(row.ending_wip_material),
        labor: numberOf(row.ending_wip_labor),
        overhead: numberOf(row.ending_wip_overhead),
      };
      // A costing with no split (made before the columns) leaves all of its work in progress as material.
      order.openingParts =
        Math.abs(partsTotal(parts) - order.opening) < 1e-6
          ? parts
          : { material: order.opening, labor: 0, overhead: 0 };
    }
  }

  // Labour and overhead: the accounts of the chart, outside the entries of the papers and of an earlier costing. A charge is fixed when its
  // account or its cost centre is marked so (`manufacturingFixedOverheads`); with no mark everything is variable and goes into the cost.
  const marks = await knex('manufacturing_fixed_overheads').select(
    'kind',
    'target_id',
  );
  const fixedBy = (account: string, centre: string | null) =>
    marks.some(
      (mark) =>
        (mark.kind === 'account' && mark.target_id === account) ||
        (centre !== null &&
          mark.kind === 'costCenter' &&
          mark.target_id === centre),
    );
  const labor: Charge[] = [];
  const overhead: Charge[] = [];
  const collect = async (
    account: string,
    except: readonly string[],
    into: Charge[],
    canBeFixed: boolean,
  ) => {
    for (const one of await netByCentre(knex, account, head, except))
      if (one.amount > EPS)
        into.push({
          account,
          costCenter: one.costCenter,
          amount: one.amount,
          fixed: canBeFixed && fixedBy(account, one.costCenter),
        });
  };
  if (framework === 'tt99') {
    for (const [prefix, into, canBeFixed] of [
      ['622', labor, false],
      ['627', overhead, true],
    ] as const)
      for (const account of await accountsStarting(knex, prefix))
        // The entries of finished goods credit 622 and 627 with the operating cost they took (the stock and the books carry the same
        // figure, operating-cost.ts): that is not a charge of the period, the charge is what the accountants booked.
        await collect(
          account.id,
          [PRODUCTION_COSTING, MANUFACTURE_ENTRY],
          into,
          canBeFixed,
        );
  } else {
    // TT133 has no 621, 622, 627: labour and overhead are debited as they come, to 154, or to 631 when stock is counted at the end of the
    // period (Điều 61 khoản 1.c: 631 takes the four kinds of cost). The material that the closing voucher puts on 631 is the ledger's above.
    const account = await accountIdOfNumber(tx, periodic ? '631' : '154');
    if (account)
      await collect(
        account,
        periodic ? [...PAPER_TYPES, 'stockPeriodClosing'] : PAPER_TYPES,
        overhead,
        true,
      );
  }

  // Normal capacity: the hours of the workstations that have one for the months of the period, against the hours the job cards of those
  // workstations took. Nothing set, nothing to compare: all the overhead goes into the cost.
  let capacityRatio = 1;
  let capacity: Facts['capacity'] = null;
  const stations = await knex('workstations')
    .whereNotNull('normal_capacity_hours')
    .where('normal_capacity_hours', '>', 0)
    .select('id', 'normal_capacity_hours');
  if (stations.length) {
    const normal =
      stations.reduce<number>(
        (all, row) => all + numberOf(row.normal_capacity_hours),
        0,
      ) * monthsOf(head.from, head.to);
    const actual = await knex('job_cards')
      .where('status', 'approved')
      .whereBetween('posting_date', [head.from, head.to])
      .whereIn(
        'workstation_id',
        stations.map((row) => String(row.id)),
      )
      .sum({ minutes: 'total_time_in_mins' })
      .first();
    capacityRatio = Math.min(1, numberOf(actual?.minutes) / 60 / normal);
    capacity = { hours: numberOf(actual?.minutes) / 60, normalHours: normal };
  }
  return { framework, periodic, labor, overhead, capacityRatio, capacity, orders };
}

// ----------------------------------------------------------------------------------------------------------------- the run

export interface CostedLine extends OrderFigures {
  readonly id: string;
  readonly orderId: string;
  readonly productId: string | null;
  readonly orderNumber: string | null;
  readonly itemName: string | null;
  readonly itemId: string | null;
  readonly uomId: string | null;
  readonly opening: number;
  readonly material: number;
  readonly labor: number;
  readonly overhead: number;
  /** The fixed overhead of the order the low use of the workstations keeps out of the cost: to 632. */
  readonly unabsorbed: number;
  readonly hours: number;
  readonly endingQty: number;
  readonly endingPercents: Parts;
  readonly entries: readonly EntryFact[];
  readonly lossPercentage: number;
}

/** The labour and the overhead of the period shared between the orders by their hours, by what they made when no card has hours. */
function share(
  total: number,
  orders: readonly OrderRaw[],
  places: number,
  what: string,
): number[] {
  if (!(total > EPS)) return orders.map(() => 0);
  const hours = orders.map((order) => order.hours);
  if (hours.some((value) => value > EPS)) return split(total, hours, places);
  const made = orders.map((order) =>
    order.entries.reduce((all, one) => all + one.made, 0),
  );
  if (made.some((value) => value > EPS)) return split(total, made, places);
  throw costingError(
    'ACCOUNTING_MFG_COSTING_NO_BASIS',
    `There is ${what} to share, and neither hours of job cards nor finished goods to share it by.`,
    'periodFrom',
  );
}

/** Works out every line of the costing from the books and the papers, keeping what a person wrote for the ending work in progress. */
export async function work(
  tx: DatabaseConnection,
  head: Head,
): Promise<CostedLine[]> {
  const stock = await readStockContext(tx);
  const places = stock.precision.money;
  const facts = await gather(tx, head);
  const kept = new Map(
    (
      await tx.query
        .selectFrom(COSTING_LINES_COLLECTION)
        .selectAll()
        .where('documentId', '=', head.id)
        .execute<Row>()
    ).map((row) => [costKey(row.workOrderId, row.workOrderProductId), row]),
  );
  const orders = [...facts.orders.values()]
    .filter(
      (order) =>
        order.material > EPS ||
        order.entries.length ||
        order.hours > EPS ||
        order.opening > EPS,
    )
    .sort((a, b) =>
      costKey(a.orderId, a.productId).localeCompare(
        costKey(b.orderId, b.productId),
      ),
    );
  const labor = share(
    facts.labor.reduce((all, one) => all + one.amount, 0),
    orders,
    places,
    'labour cost',
  );
  const overheadTotal = facts.overhead.reduce(
    (all, one) => all + one.amount,
    0,
  );
  const fixedTotal = facts.overhead
    .filter((one) => one.fixed)
    .reduce((all, one) => all + one.amount, 0);
  // Fixed overhead is shared at the normal capacity (TK 627 khoản 6.d): a workstation used less than that takes into the cost only what its
  // use is of the normal one; the rest is cost of goods sold of the period.
  const unabsorbedTotal = roundTo(
    fixedTotal * (1 - facts.capacityRatio),
    places,
  );
  const overheadAll = share(overheadTotal, orders, places, 'overhead cost');
  const unabsorbedAll = share(unabsorbedTotal, orders, places, 'overhead cost');
  const overhead = overheadAll.map((one, at) =>
    roundTo(one - unabsorbedAll[at], places),
  );
  return orders.map((order, at) => {
    const old = kept.get(costKey(order.orderId, order.productId));
    const endingQty = numberOf(old?.endingWipQty);
    const endingPercents: Parts = {
      material: numberOf(old?.endingWipMaterialPercent),
      labor: numberOf(old?.endingWipLaborPercent),
      overhead: numberOf(old?.endingWipOverheadPercent),
    };
    const input: OrderInput = {
      opening: order.opening,
      openingParts: order.openingParts,
      material: roundTo(order.material, places),
      labor: labor[at],
      overhead: overhead[at],
      entries: order.entries,
      lossPercentage: order.lossPercentage,
      endingQty,
      endingPercent: 0,
      endingPercents,
    };
    return {
      ...figure(input, places),
      id: text(old?.id) ?? randomUUID(),
      orderId: order.orderId,
      productId: order.productId,
      orderNumber: order.orderNumber,
      itemName: order.itemName,
      itemId: order.itemId,
      uomId: order.uomId,
      opening: order.opening,
      material: input.material,
      labor: input.labor,
      overhead: input.overhead,
      unabsorbed: unabsorbedAll[at],
      hours: roundTo(order.hours, 9),
      endingQty,
      endingPercents,
      entries: order.entries,
      lossPercentage: order.lossPercentage,
    };
  });
}

/** Writes the lines and the totals of a run. */
async function store(
  tx: DatabaseConnection,
  head: Head,
  lines: readonly CostedLine[],
): Promise<void> {
  await tx.query
    .deleteFrom(COSTING_LINES_COLLECTION)
    .where('documentId', '=', head.id)
    .execute();
  let sort = 0;
  for (const line of lines)
    await tx.query
      .insertInto(COSTING_LINES_COLLECTION)
      .values({
        id: line.id,
        documentId: head.id,
        sort: sort++,
        workOrderId: line.orderId,
        workOrderProductId: line.productId,
        workOrderNumber: line.orderNumber,
        itemName: line.itemName,
        itemId: line.itemId,
        uomId: line.uomId,
        openingWipValue: line.opening,
        openingWipMaterial: line.openingParts.material,
        openingWipLabor: line.openingParts.labor,
        openingWipOverhead: line.openingParts.overhead,
        directMaterialCost: line.material,
        directLaborCost: line.labor,
        overheadCost: line.overhead,
        unabsorbedOverhead: line.unabsorbed,
        excessCost: line.excessLossValue,
        completedQty: line.completedQty,
        lossQty: line.lossQty,
        normalLossQty: line.normalLossQty,
        excessLossQty: line.excessLossQty,
        excessLossValue: line.excessLossValue,
        workHours: line.hours,
        provisionalCost: line.provisionalCost,
        totalCost: line.totalCost,
        endingWipQty: line.endingQty,
        endingWipMaterialPercent: line.endingPercents.material,
        endingWipLaborPercent: line.endingPercents.labor,
        endingWipOverheadPercent: line.endingPercents.overhead,
        endingWipMaterial: line.endingParts.material,
        endingWipLabor: line.endingParts.labor,
        endingWipOverhead: line.endingParts.overhead,
        endingWipValue: line.endingWipValue,
        actualUnitCost: line.actualUnitCost,
        provisionalUnitCost: line.provisionalUnitCost,
        variance: line.variance,
      })
      .execute();
  await tx.query
    .updateTable(COSTING_COLLECTION)
    .set({
      totalIncurred: roundTo(
        lines.reduce((all, line) => all + line.incurred, 0),
        9,
      ),
      totalExcess: roundTo(
        lines.reduce((all, line) => all + line.excessLossValue, 0),
        9,
      ),
      totalVariance: roundTo(
        lines.reduce((all, line) => all + line.variance, 0),
        9,
      ),
      runAt: new Date(),
    })
    .where('id', '=', head.id)
    .execute();
}

/** "Chạy giá thành": reads the books and the papers of the period and replaces the lines of a draft. Run again, it gives the same lines. */
export async function runCosting(
  tx: DatabaseConnection,
  id: string,
): Promise<CostedLine[]> {
  const head = await readHead(tx, id);
  if (head.status !== 'draft')
    throw costingError(
      'ACCOUNTING_MFG_COSTING_NOT_DRAFT',
      'Only a draft costing is run again.',
      'status',
    );
  await assertNoOverlap(tx, head);
  const lines = await work(tx, head);
  if (!lines.length)
    throw costingError(
      'ACCOUNTING_MFG_COSTING_NO_LINES',
      'No work order had cost or finished goods in this period.',
      'periodFrom',
    );
  await store(tx, head, lines);
  return lines;
}

// ----------------------------------------------------------------------------------------------------------------- the books

/** What the given entries of finished goods credited to the detail accounts of 622 and 627 (debit less credit, below zero), by account. */
async function absorbedByEntries(
  tx: DatabaseConnection,
  entryIds: readonly string[],
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!entryIds.length) return out;
  const knex = await tx.client<Knex>();
  const accounts = [
    ...(await accountsStarting(knex, '622')),
    ...(await accountsStarting(knex, '627')),
  ].map((one) => one.id);
  if (!accounts.length) return out;
  const rows = (await knex('gl_entries')
    .where({ voucher_type: MANUFACTURE_ENTRY, is_cancelled: false })
    .whereIn('voucher_no', [...entryIds])
    .whereIn('account', accounts)
    .groupBy('account')
    .select('account')
    .sum({ debit: 'debit', credit: 'credit' })) as unknown as Row[];
  for (const row of rows) {
    const held = roundTo(numberOf(row.credit) - numberOf(row.debit), 9);
    if (Math.abs(held) > EPS) out.set(String(row.account), held);
  }
  return out;
}

export interface BookingEntry {
  readonly account: string;
  readonly costCenter: string | null;
  /** Positive debits the account, negative credits it. */
  readonly amount: number;
  readonly detailNo: string;
}

export interface CostingDeps {
  readonly stock: () => StockLedgerService;
}

/**
 * The approval's work: reads the period again (the papers may have moved since the run), shares the change of value over the finished
 * goods of each entry with `spreadValueChange`, and keeps what the entries are built from.
 */
export async function confirmCosting(
  tx: DatabaseConnection,
  deps: CostingDeps,
  id: string,
  actorId: string | null,
): Promise<void> {
  const head = await readHead(tx, id);
  const company = await readCompany(tx);
  const stock = await readStockContext(tx);
  const places = stock.precision.money;
  await assertNoOverlap(tx, head);
  const orders = (
    await tx.query
      .selectFrom(COSTING_LINES_COLLECTION)
      .select(['workOrderId'])
      .where('documentId', '=', id)
      .execute<Row>()
  ).map((row) => docKey(WORK_ORDER, String(row.workOrderId)));
  await lockEntries(tx, [...new Set(orders)]);
  const lines = await work(tx, head);
  if (!lines.length)
    throw costingError(
      'ACCOUNTING_MFG_COSTING_NO_LINES',
      'No work order had cost or finished goods in this period.',
      'periodFrom',
    );
  await store(tx, head, lines);

  const facts = await gather(tx, head);
  const tt99 = facts.framework === 'tt99';
  const a154 = await accountIdOfNumber(tx, '154');
  const a632 = await accountIdOfNumber(tx, '632');
  const a621 = tt99 ? await accountIdOfNumber(tx, '621') : null;
  // TT133 counts costs on 631 when stock is counted at the end of the period (Điều 61); TT99 has no such account.
  const a631 =
    !tt99 && facts.periodic ? await accountIdOfNumber(tx, '631') : null;
  if (!a154 || !a632 || (tt99 && !a621) || (!tt99 && facts.periodic && !a631))
    throw costingError(
      'ACCOUNTING_MFG_COSTING_ACCOUNT',
      'The chart of accounts has no account 154, 632, (TT99) 621 or (TT133, stock counted at the end of the period) 631.',
      'periodFrom',
    );
  const centre = head.costCenter ?? company.costCenter;
  const booking: BookingEntry[] = [];
  const debit = (account: string, amount: number, detailNo: string) => {
    if (Math.abs(amount) > EPS)
      booking.push({ account, costCenter: centre, amount, detailNo });
  };

  // TT99: the costs of the period go from 621, 622, 627 to 154 (TK 154 mục 6.a, b, c); the fixed overhead the workstations did not earn
  // goes to 632 (mục 6.d). TT133 has debited 154 (631 when stock is counted at the end of the period) already.
  if (tt99) {
    for (const line of lines) {
      debit(a154, line.material + line.labor + line.overhead, line.id);
      debit(a621!, -line.material, line.id);
      debit(a632, line.unabsorbed, line.id);
    }
    // Each account of 622 and 627 gives what it held in the period; the orders took the same total between them. The entries of finished
    // goods credited these accounts with the operating cost they put into stock (operating-cost.ts) and 154 only with the rest of the value, so
    // the account gives back only what is still on it, and 154 is debited by that much less: the S36 ledger then shows the carry in two lines
    // (the entries' and the costing's) that add up to the cost of the period, and 154 is left with the work in progress and nothing else.
    const absorbed = await absorbedByEntries(
      tx,
      lines.flatMap((line) => line.entries.map((entry) => entry.id)),
    );
    const unspent = new Map(absorbed);
    for (const part of [...facts.labor, ...facts.overhead]) {
      const taken = unspent.get(part.account) ?? 0;
      unspent.delete(part.account);
      booking.push({
        account: part.account,
        costCenter: part.costCenter ?? centre,
        amount: -(part.amount - taken),
        detailNo: lines[0].id,
      });
    }
    // An account the entries credited and the accountants have not charged yet: the costing debits it back to nothing.
    for (const [account, amount] of unspent)
      debit(account, amount, lines[0].id);
    debit(
      a154,
      -[...absorbed.values()].reduce((all, value) => all + value, 0),
      lines[0].id,
    );
  } else
    for (const line of lines) {
      // T133:1434-1438: fixed overhead not taken into the cost is cost of goods sold (Có TK 154, Nợ TK 632).
      debit(a632, line.unabsorbed, line.id);
      debit(a631 ?? a154, -line.unabsorbed, line.id);
    }

  // The value of what was made, entry by entry: the ledger takes (C - X - P) over what the entries put in.
  const spreadLines: SpreadLine[] = [];
  const knex = await tx.client<Knex>();
  const inventory = new InventoryAccounts(knex, stock);
  for (const line of lines) {
    const adjust = roundTo(
      line.totalCost - line.excessLossValue - line.provisionalCost,
      places,
    );
    const weights = line.entries.map((entry) =>
      entry.total > 0 ? entry.total : entry.made - entry.loss,
    );
    if (facts.periodic) {
      if (tt99) {
        // TT99: the entries of the finished goods were not written as they came (there is no 631): the cost of what was made goes
        // Nợ 155 for what stays in stock, Nợ 632 for the excess loss, Có 154 for the whole.
        const shares = split(
          roundTo(line.totalCost - line.excessLossValue, places),
          weights,
          places,
        );
        for (const [at, entry] of line.entries.entries())
          debit(
            await inventory.of(String(entry.itemId), String(entry.warehouseId)),
            shares[at],
            line.id,
          );
        debit(a632, line.excessLossValue, line.id);
        debit(a154, -line.totalCost, line.id);
      } else {
        // TT133, Điều 61 khoản 2: Bên Nợ 631 the work in progress of the start; Bên Có 631 the cost of what was made to 632 and the work in
        // progress of the end to 154. The excess loss stays in 632 with the rest: the finished goods the count values come lower by it.
        debit(a631!, line.opening, line.id);
        debit(a154, -line.opening, line.id);
        debit(a154, line.endingWipValue, line.id);
        debit(a631!, -line.endingWipValue, line.id);
        debit(a632, line.totalCost, line.id);
        debit(a631!, -line.totalCost, line.id);
      }
    } else {
      // The excess loss to the cost of goods sold, the rest of the change against 154.
      debit(a632, line.excessLossValue, line.id);
      debit(a154, -(adjust + line.excessLossValue), line.id);
    }
    if (line.entries.length && Math.abs(adjust) >= EPS) {
      const shares = split(adjust, weights, places);
      line.entries.forEach((entry, at) =>
        spreadLines.push({
          receipt: {
            voucherType: MANUFACTURE_ENTRY,
            voucherId: entry.id,
            detailNo: entry.id,
          },
          amount: shares[at],
          detailNo: line.id,
        }),
      );
    }
  }
  const moving = spreadLines.filter((one) => Math.abs(one.amount) > EPS);
  if (moving.length) {
    const result = await spreadValueChange(tx, deps.stock(), {
      voucher: { voucherType: PRODUCTION_COSTING, voucherId: id },
      postingDate: head.to,
      actorId,
      lines: moving,
    });
    // A company that counts stock at the end of the period books the value of what is in stock from the ledger then (the closing voucher),
    // so what the spread moved there is not booked here.
    if (!facts.periodic)
      result.lines.forEach((made, at) => {
        const detailNo = String(moving[at].detailNo);
        for (const part of made.adjustments)
          debit(part.account, part.amount, detailNo);
        for (const part of made.issued)
          debit(part.account, part.amount, detailNo);
      });
  }

  await tx.query
    .updateTable(COSTING_COLLECTION)
    .set({ approvedAt: new Date(), booking: JSON.stringify(booking) })
    .where('id', '=', id)
    .execute();
}

/** The `accounting.build` of a costing: what the approval kept, so a rebuild gives the same entries. */
export async function buildCostingLines(
  context: PostingBuildContext,
): Promise<PostingLine[]> {
  const tx = context.connection;
  const row = await tx.query
    .selectFrom(COSTING_COLLECTION)
    .select(['booking', 'number'])
    .where('id', '=', String(context.record.id))
    .executeTakeFirst<Row>();
  const places = (await readStockContext(tx)).precision.money;
  const merged = new Map<string, BookingEntry>();
  const parsed: unknown =
    typeof row?.booking === 'string' ? JSON.parse(row.booking) : [];
  for (const entry of (Array.isArray(parsed) ? parsed : []) as BookingEntry[]) {
    const key = `${entry.account}|${entry.costCenter}|${entry.detailNo}`;
    merged.set(key, {
      ...entry,
      amount: roundTo((merged.get(key)?.amount ?? 0) + entry.amount, places),
    });
  }
  return [...merged.values()]
    .filter((entry) => Math.abs(entry.amount) > EPS)
    .map((entry) => ({
      account: entry.account,
      ...(entry.amount > 0
        ? { debit: entry.amount }
        : { credit: -entry.amount }),
      voucherDetailNo: entry.detailNo,
      costCenter: entry.costCenter,
    }));
}

/**
 * Takes the approval and cancel steps of the costing: the stock first, then the books, in the transaction of the step
 * (`PostingService.useStepHandler`). A cancel gives the value rows and the entries back.
 */
export function costingStepHandler(
  posting: PostingService,
  deps: CostingDeps,
): PostingStepHandler {
  return async (tx, step, plan) => {
    const request = {
      type: step.type,
      id: step.id,
      actorId: step.system ? null : step.actorId,
      plan,
    };
    if (
      step.to === 'approved' &&
      (step.transition === 'submit' || step.transition === 'approve')
    ) {
      await confirmCosting(tx, deps, step.id, request.actorId);
      await posting.post(tx, request);
    } else if (step.to === 'cancelled' && step.transition === 'cancel') {
      // Periodic inventory: the cancel of the stock rows below is refused (ACCOUNTING_STOCK_CLOSED) while the stock closing of the period is
      // approved, so 631 is never left half done (dot-6 "Nối sau commit", 9); the closing is cancelled first.
      await posting.reverse(tx, request);
      await deps.stock().cancel(tx, {
        voucherType: PRODUCTION_COSTING,
        voucherId: step.id,
        actorId: request.actorId,
      });
    }
  };
}

/**
 * Before a paper of a work order is cancelled (dot-6 "Nối sau commit", 3): an approved costing that covers its day and holds a line for the
 * work order would be left reading what is no longer there. The costing is cancelled first.
 */
export async function assertNotCosted(
  tx: DatabaseConnection,
  table: string,
  id: string,
): Promise<void> {
  const knex = await tx.client<Knex>();
  const paper: { work_order_id?: unknown; posting_date?: unknown } | undefined = await knex(table)
    .where({ id })
    .first('work_order_id', 'posting_date');
  const order = text(paper?.work_order_id);
  const day = paper?.posting_date ? dateText(paper.posting_date) : null;
  if (!order || !day) return;
  const costed: { id?: unknown } | undefined = await knex('production_costings as h')
    .join('production_costing_lines as l', 'l.document_id', 'h.id')
    .where('h.status', 'approved')
    .where('h.period_from', '<=', day)
    .where('h.period_to', '>=', day)
    .where('l.work_order_id', order)
    .first('h.id');
  if (costed)
    throw costingError(
      'ACCOUNTING_MFG_COSTING_PERIOD_COSTED',
      'This paper is in a period an approved costing covers: cancel the costing first, then the paper.',
      'status',
    );
}

// ----------------------------------------------------------------------------------------------------------- the fixed overhead screen

export interface FixedOverheadOption {
  readonly id: string;
  readonly number?: string;
  readonly name: string;
  readonly fixed: boolean;
  /** What it came to in the period of the latest costing run (debit less credit, outside the papers); null when none has run. */
  readonly amount: number | null;
}

export interface FixedOverheadView {
  readonly framework: 'tt99' | 'tt133';
  readonly accounts: readonly FixedOverheadOption[];
  readonly costCenters: readonly FixedOverheadOption[];
  /** The latest costing that was run: its period, and what the fixed overhead that goes unabsorbed came to. */
  readonly latest: {
    readonly id: string;
    readonly periodFrom: string;
    readonly periodTo: string;
    readonly approved: boolean;
    readonly unabsorbed: number;
  } | null;
}

/**
 * What the screen "Chi phí chung cố định" lists: the accounts a charge of overhead is booked to (the detail accounts of 627 for TT99, of
 * 154 for TT133, as `gather` reads them), the cost centres, which of them are marked, what each came to in the latest period costed, and
 * the figure of that costing's fixed overhead left out of the cost (its line `unabsorbedOverhead`, booked to 632 when the costing is approved).
 */
export async function fixedOverheadView(
  tx: DatabaseConnection,
): Promise<FixedOverheadView> {
  const knex = await tx.client<Knex>();
  const stock = await readStockContext(tx);
  const framework = stock.company.framework === 'tt99' ? 'tt99' : 'tt133';
  const marks = await knex('manufacturing_fixed_overheads').select('kind', 'target_id');
  const marked = (kind: string, id: string): boolean =>
    marks.some((mark) => mark.kind === kind && String(mark.target_id) === id);
  const prefix = framework === 'tt99' ? '627' : '154';
  const accounts = await knex('accounts')
    .where('is_group', false)
    .where('account_number', 'like', `${prefix}%`)
    .orderBy('account_number')
    .select('id', 'account_number', 'name');
  const centres = await knex('cost_centers')
    .where('is_group', false)
    .orderBy('lft')
    .select('id', 'name');
  // The latest period costed: the newest costing that holds at least one line (a run fills them).
  const row: { id: string } | undefined = await knex('production_costings')
    .whereIn('id', knex('production_costing_lines').select('document_id'))
    .orderBy('period_to', 'desc')
    .first('id');
  let latest: FixedOverheadView['latest'] = null;
  const byAccount = new Map<string, number>();
  const byCentre = new Map<string, number>();
  if (row) {
    const head = await readHead(tx, String(row.id));
    const facts = await gather(tx, head);
    for (const charge of facts.overhead) {
      byAccount.set(charge.account, (byAccount.get(charge.account) ?? 0) + charge.amount);
      if (charge.costCenter)
        byCentre.set(charge.costCenter, (byCentre.get(charge.costCenter) ?? 0) + charge.amount);
    }
    const sum: Row | undefined = await knex('production_costing_lines')
      .where('document_id', head.id)
      .sum({ value: 'unabsorbed_overhead' })
      .first();
    latest = {
      id: head.id,
      periodFrom: head.from,
      periodTo: head.to,
      approved: head.status === 'approved',
      unabsorbed: numberOf(sum?.value),
    };
  }
  return {
    framework,
    accounts: accounts.map((account) => ({
      id: String(account.id),
      number: String(account.account_number),
      name: String(account.name ?? ''),
      fixed: marked('account', String(account.id)),
      amount: row ? (byAccount.get(String(account.id)) ?? 0) : null,
    })),
    costCenters: centres.map((centre) => ({
      id: String(centre.id),
      name: String(centre.name ?? ''),
      fixed: marked('costCenter', String(centre.id)),
      amount: row ? (byCentre.get(String(centre.id)) ?? 0) : null,
    })),
    latest,
  };
}
