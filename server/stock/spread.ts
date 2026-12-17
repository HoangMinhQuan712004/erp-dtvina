/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access --
   The stock core reads the ledger with raw knex; knex rows are untyped, so each value is narrowed where it is read. */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { companyToday } from '../accounting/company-today.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import { methodOfItem, readStockContext } from './context.js';
import { stockError } from './errors.js';
import { accountNumberOf, InventoryAccounts, purchasesAccounts } from './gl.js';
import {
  clockOf,
  instantOf,
  instantOfRow,
  lastLiveOf,
  LEDGER_TABLE,
  lockPairs,
  pairKey,
  piecesOf,
  queueOf,
  sleRowOf,
  type SleRow,
  type StockLedgerService,
  type ValueVoucher,
} from './ledger.js';
import { PERIOD_METHODS } from './methods.js';
import { traceLayers } from './trace.js';

/**
 * A change in the value of goods already received (docs/design/mua-hang-fields/dot-2-hoa-don-va-tra-tien.md 4.2): an invoice at
 * another price, a discount given later, tax that can no longer be deducted, a cost of buying that comes late. The amount is shared
 * between the goods still in stock, which get rows of value in the ledger, and the goods already gone, which the caller enters on the
 * accounts returned. Every figure is read at the instant of the voucher that changes the value; issues written after that instant, or
 * back-dated later, are valued again by the repost queue.
 */

export interface SpreadLine {
  /** The receipt line: its voucher and `voucherDetailNo` in the ledger (a goods receipt, or an invoice that received the goods). */
  readonly receipt: {
    readonly voucherType: string;
    readonly voucherId: string;
    readonly detailNo: string;
  };
  /** In company currency; positive raises the cost. */
  readonly amount: number;
  /** The line of the changing voucher the rows and entries belong to. */
  readonly detailNo?: string | null;
  /** What the line still counts as received, in the stock unit, when returns took some back; the ledger row's quantity by default. */
  readonly receivedQty?: number;
}

export interface SpreadRequest {
  readonly voucher: {
    readonly voucherType: string;
    readonly voucherId: string;
    readonly voucherNumber?: string | null;
  };
  readonly postingDate: string;
  /** `HH:mm:ss`; left out, the time now when the day is today, else the end of the day. */
  readonly postingTime?: string | null;
  readonly actorId?: string | null;
  readonly lines: readonly SpreadLine[];
}

export interface SpreadAdjustment {
  readonly warehouse: string;
  readonly batchNo: string | null;
  readonly amount: number;
  /** The account the caller enters this on: the stock account of the warehouse (periodic TT133: 611, finished goods 632). */
  readonly account: string;
}

export interface SpreadIssued {
  readonly account: string;
  readonly costCenter: string | null;
  readonly amount: number;
}

export interface SpreadLineResult {
  readonly detailNo: string | null;
  readonly itemCode: string;
  readonly amount: number;
  readonly receivedQty: number;
  /** How much of the received quantity the amount treats as still in stock. */
  readonly remainingQty: number;
  /** `toStock + toIssued` is `amount`, to the unit. */
  readonly toStock: number;
  readonly toIssued: number;
  readonly adjustments: readonly SpreadAdjustment[];
  readonly issued: readonly SpreadIssued[];
}

export interface SpreadResult {
  readonly lines: readonly SpreadLineResult[];
  readonly adjustments: readonly SpreadAdjustment[];
  readonly issued: readonly SpreadIssued[];
}

/** `amount` shared in proportion to `weights`, to `places`; the heaviest takes the rounding, so the shares add up exactly. */
function split(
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
    total > 0 ? roundTo((amount * weight) / total, places) : 0,
  );
  const sum = shares.reduce((all, share) => all + share, 0);
  shares[heaviest] = roundTo(shares[heaviest] + amount - sum, places);
  return shares;
}

/** Where stock of a receipt is. `qty` and `value` are brought down as lines of one call use them. */
interface Holder {
  readonly warehouse: string;
  qty: number;
  value: number;
}

interface Found {
  readonly remaining: number;
  readonly holders: readonly { holder: Holder; weight: number }[];
}

const nowTime = (): string =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(new Date());

const chunks = <T>(list: readonly T[], size = 200): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, at) =>
    list.slice(at * size, (at + 1) * size),
  );

const sourceKey = (type: string, id: string, detail: string): string =>
  `${type}|${id}|${detail}`;

/** The ledger row of every receipt line, in the order of the lines. */
async function receiptRows(
  knex: Knex,
  lines: readonly SpreadLine[],
): Promise<SleRow[]> {
  const found = new Map<string, SleRow>();
  for (const part of chunks(lines)) {
    const rows = (await knex(LEDGER_TABLE)
      .whereIn('voucher_no', [...new Set(part.map((l) => l.receipt.voucherId))])
      .whereIn('voucher_detail_no', [
        ...new Set(part.map((l) => l.receipt.detailNo)),
      ])
      .where('is_cancelled', false)
      .where('actual_qty', '>', 0)) as Record<string, unknown>[];
    for (const row of rows.map(sleRowOf))
      found.set(
        sourceKey(row.voucherType, row.voucherNo, row.voucherDetailNo ?? ''),
        row,
      );
  }
  return lines.map((line) => {
    const { voucherType, voucherId, detailNo } = line.receipt;
    const row = found.get(sourceKey(voucherType, voucherId, detailNo));
    if (!row)
      throw stockError(
        'ACCOUNTING_STOCK_VALUE_SOURCE',
        'The goods whose value changes are not in the stock ledger.',
        'lines',
        { voucherType, voucherId, detailNo },
      );
    return row;
  });
}

/** The counter accounts of the issues that took goods: the debit side of the entry each row made. */
async function consumerAccounts(
  knex: Knex,
  consumers: readonly SleRow[],
): Promise<Map<string, { account: string; costCenter: string | null }>> {
  const found = new Map<
    string,
    { account: string; costCenter: string | null }
  >();
  for (const part of chunks([...new Set(consumers.map((r) => r.voucherNo))])) {
    const rows = await knex('gl_entries as g')
      .join('accounts as a', 'a.id', 'g.account')
      .whereIn('g.voucher_no', part)
      .where('g.is_cancelled', false)
      .where('g.debit', '>', 0)
      // A return of purchase faces the payable: the change of what is gone is a cost, not a debt.
      .where((q) => {
        void q
          .whereNull('a.account_type')
          .orWhereNotIn('a.account_type', ['payable', 'receivable', 'stock']);
      })
      .orderBy('g.debit', 'desc')
      .select(
        'g.voucher_type',
        'g.voucher_no',
        'g.voucher_detail_no',
        'g.account',
        'g.cost_center',
      );
    for (const row of rows) {
      const key = sourceKey(
        String(row.voucher_type),
        String(row.voucher_no),
        String(row.voucher_detail_no ?? ''),
      );
      if (!found.has(key))
        found.set(key, {
          account: String(row.account),
          costCenter: (row.cost_center as string | null) ?? null,
        });
    }
  }
  return found;
}

/**
 * Shares the change over the goods of each receipt line and writes the value rows (`postValueAdjustment`, in the name of `voucher`).
 * The caller enters the returned accounts against the other side (331, 111, …) in the same transaction; `stock.cancel` of the voucher
 * takes the rows back.
 */
export async function spreadValueChange(
  tx: DatabaseConnection,
  stock: StockLedgerService,
  request: SpreadRequest,
): Promise<SpreadResult> {
  if (!request.lines.length) return { lines: [], adjustments: [], issued: [] };
  const knex = await tx.client<Knex>();
  const context = await readStockContext(tx);
  const places = context.precision.money;
  const receipts = await receiptRows(knex, request.lines);
  const distinct = [...new Map(receipts.map((r) => [r.id, r])).values()];

  let postingDate = request.postingDate;
  let postingTime = request.postingTime
    ? clockOf(request.postingTime)
    : postingDate === companyToday(new Date())
      ? nowTime()
      : '23:59:59';
  // Value never changes before the goods are there.
  for (const row of distinct)
    if (instantOfRow(row) > instantOf(postingDate, postingTime).getTime()) {
      postingDate = row.postingDate;
      postingTime = row.postingTime;
    }
  const at = instantOf(postingDate, postingTime);

  const itemCodes = [...new Set(distinct.map((r) => r.itemCode))];
  const items = new Map<
    string,
    { valuationMethod: string | null; batched: boolean }
  >();
  for (const part of chunks(itemCodes))
    for (const row of await knex('items')
      .whereIn('id', part)
      .select('id', 'valuation_method', 'has_batch_no'))
      items.set(String(row.id), {
        valuationMethod: (row.valuation_method as string | null) ?? null,
        batched: row.has_batch_no === true || row.has_batch_no === 1,
      });
  // Every bin of the items is locked before anything is read, so two changes of one item follow each other.
  const pairs: { item: string; warehouse: string }[] = [];
  for (const part of chunks(itemCodes))
    for (const bin of await knex('stock_bins')
      .whereIn('item_code', part)
      .select('item_code', 'warehouse'))
      pairs.push({
        item: String(bin.item_code),
        warehouse: String(bin.warehouse),
      });
  await lockPairs(tx, pairs);

  const methodOf = (itemCode: string): string =>
    methodOfItem(
      {
        id: itemCode,
        valuationMethod: items.get(itemCode)?.valuationMethod ?? null,
      },
      context,
      postingDate,
    );
  const batchOf = (row: SleRow): string | null =>
    items.get(row.itemCode)?.batched ? row.batchNo : null;
  const perpetual = context.company.perpetual;

  // What each pair and each batch held at the instant.
  const balances: {
    item: string;
    warehouse: string;
    batch: string | null;
    qty: number;
    value: number;
  }[] = [];
  for (const part of chunks(itemCodes))
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- tsc types the grouped row without it
    for (const row of (await knex(LEDGER_TABLE)
      .whereIn('item_code', part)
      .where('is_cancelled', false)
      .where('posting_datetime', '<=', at)
      .groupBy('item_code', 'warehouse', 'batch_no')
      .select('item_code', 'warehouse', 'batch_no')
      .sum({ qty: 'actual_qty', value: 'stock_value_difference' })) as Record<
      string,
      unknown
    >[])
      balances.push({
        item: String(row.item_code),
        warehouse: String(row.warehouse),
        batch: (row.batch_no as string | null) ?? null,
        qty: numberOf(row.qty),
        value: numberOf(row.value),
      });
  const pairHolders = new Map<string, Holder>();
  const itemHolders = new Map<string, Holder[]>();
  for (const row of balances) {
    const key = pairKey(row.item, row.warehouse);
    let holder = pairHolders.get(key);
    if (!holder) {
      holder = { warehouse: row.warehouse, qty: 0, value: 0 };
      pairHolders.set(key, holder);
      itemHolders.set(row.item, [...(itemHolders.get(row.item) ?? []), holder]);
    }
    holder.qty += row.qty;
    holder.value += row.value;
  }

  // FIFO: the layers of each receipt, from the queue each warehouse had at the instant.
  const fifoItems = new Set(
    perpetual ? itemCodes.filter((code) => methodOf(code) === 'FIFO') : [],
  );
  for (const code of fifoItems)
    if (
      distinct.some(
        (row) =>
          row.itemCode === code &&
          !queueOf(row.stockQueue).some((layer) => layer[2] === row.id),
      )
    )
      await traceLayers(tx, context, code);
  const fifoPairs = pairs.filter((pair) => fifoItems.has(pair.item));
  const states = await lastLiveOf(knex, fifoPairs, at);

  const found = new Map<string, Found>();
  const holdersOf = (receipt: SleRow, received: number): Found => {
    const known = found.get(receipt.id);
    if (known) return known;
    const code = receipt.itemCode;
    const method = methodOf(code);
    const own = pairHolders.get(pairKey(code, receipt.warehouse)) ?? {
      warehouse: receipt.warehouse,
      qty: 0,
      value: 0,
    };
    let holders: Holder[];
    let remaining: number | undefined;
    let shared = false;
    if (!perpetual) {
      // A company that counts at the end of the period enters all of it now; the row keeps the value of its stock right.
      holders = [own];
      remaining = received;
    } else if (method === 'FIFO') {
      holders = [];
      for (const pair of fifoPairs.filter((p) => p.item === code)) {
        const state = states.get(pairKey(code, pair.warehouse));
        const layers = queueOf(state?.stockQueue ?? null).filter(
          (layer) => layer[2] === receipt.id && layer[0] > 0,
        );
        if (!layers.length) continue;
        holders.push({
          warehouse: pair.warehouse,
          qty: layers.reduce((sum, layer) => sum + layer[0], 0),
          value: layers.reduce((sum, layer) => sum + layer[0] * layer[1], 0),
        });
      }
    } else if (method === 'Specific Identification') {
      holders = balances
        .filter(
          (row) =>
            row.item === code && row.batch === receipt.batchNo && row.qty > 0,
        )
        .map((row) => ({
          warehouse: row.warehouse,
          qty: row.qty,
          value: row.value,
        }));
    } else if ((PERIOD_METHODS as readonly string[]).includes(method)) {
      // The close of the period shares it: one row, in the warehouse that received, else one that holds stock.
      const holder =
        own.qty > 0
          ? own
          : [...(itemHolders.get(code) ?? [])]
              .sort((a, b) => b.qty - a.qty)
              .find((h) => h.qty > 0);
      holders = holder ? [holder] : [];
      remaining = holder ? received : 0;
    } else {
      holders = (itemHolders.get(code) ?? []).filter((h) => h.qty > 0);
      shared = true;
    }
    const held = holders.reduce((sum, holder) => sum + holder.qty, 0);
    const left = remaining ?? Math.min(held, received);
    const result: Found = {
      remaining: left,
      // The holders of a shared pool are the same objects for every receipt, so the next one finds what is left of them.
      holders: holders.map((holder) => ({ holder, weight: holder.qty })),
    };
    // Two receipts of one item share the same stock: what one has taken is not there for the next.
    if (shared && held > 0)
      for (const holder of holders) holder.qty -= (left * holder.qty) / held;
    found.set(receipt.id, result);
    return result;
  };

  // Who took the goods that are gone, and the accounts they were entered on: one statement for each method, not one for each item.
  const consumersOf = new Map<string, { row: SleRow; qty: number }[]>();
  for (const method of perpetual
    ? (['FIFO', 'Specific Identification'] as const)
    : [])
    for (const mine of chunks(
      distinct.filter((row) => methodOf(row.itemCode) === method),
      100,
    )) {
      const query = knex(LEDGER_TABLE)
        .whereIn('item_code', [...new Set(mine.map((row) => row.itemCode))])
        .where('is_cancelled', false)
        .where('actual_qty', '<', 0)
        // The issue leg of a transfer takes nothing out of the company.
        .whereNull('dependant_sle_voucher_detail_no')
        .where('posting_datetime', '<=', at);
      if (method === 'FIFO')
        void query
          .where(
            'posting_datetime',
            '>=',
            new Date(Math.min(...mine.map(instantOfRow))),
          )
          .where((q) => {
            for (const row of mine)
              void q.orWhere('consumed_layers', 'like', `%"${row.id}"%`);
          });
      else
        void query.whereIn('batch_no', [
          ...new Set(mine.map((row) => row.batchNo ?? '')),
        ]);
      const rows = ((await query) as Record<string, unknown>[]).map(sleRowOf);
      const taken = new Map<string, { row: SleRow; qty: number }[]>();
      const note = (receipt: string, row: SleRow, qty: number): void => {
        if (!(qty > 0)) return;
        const list = taken.get(receipt) ?? [];
        list.push({ row, qty });
        taken.set(receipt, list);
      };
      for (const row of rows)
        if (method === 'FIFO')
          for (const [source, qty] of piecesOf(row.consumedLayers))
            note(source, row, qty);
        else
          for (const receipt of mine)
            if (
              receipt.itemCode === row.itemCode &&
              receipt.batchNo === row.batchNo
            )
              note(receipt.id, row, -row.actualQty);
      for (const receipt of mine)
        consumersOf.set(receipt.id, taken.get(receipt.id) ?? []);
    }
  const accountsBy = await consumerAccounts(
    knex,
    [...consumersOf.values()].flat().map((entry) => entry.row),
  );

  const stockAccounts = new InventoryAccounts(knex, context);
  const purchases =
    !perpetual && context.company.framework === 'tt133'
      ? await purchasesAccounts(knex)
      : null;
  const numbers = new Map<string, string>();
  const numberFor = async (account: string): Promise<string> => {
    const number =
      numbers.get(account) ?? (await accountNumberOf(knex, account));
    numbers.set(account, number);
    return number;
  };
  const stockAccount = async (
    itemCode: string,
    warehouse: string,
  ): Promise<string> => {
    const account = await stockAccounts.of(itemCode, warehouse);
    return purchases
      ? purchases.of(await numberFor(account), account)
      : account;
  };
  const company = await knex('companies')
    .where('id', 'main')
    .first('cost_center');
  const costCenter = (company?.cost_center as string | null) ?? null;
  const cost = await knex('accounts')
    .where({ account_number: '632', is_group: false })
    .first('id');
  const defaultAccount = (): string => {
    const account =
      (cost?.id as string | undefined) ??
      context.company.stockAdjustmentAccount;
    if (!account)
      throw stockError(
        'ACCOUNTING_STOCK_ACCOUNT_MISSING',
        'The company has no account for the cost of goods sold.',
        'stockAdjustmentAccount',
      );
    return account;
  };

  const results: SpreadLineResult[] = [];
  const entries: ValueVoucher['entries'][number][] = [];
  for (const [index, line] of request.lines.entries()) {
    const receipt = receipts[index];
    const amount = roundTo(line.amount, places);
    const received = line.receivedQty ?? receipt.actualQty;
    const share = holdersOf(receipt, received);
    const left = Math.max(0, Math.min(share.remaining, received));
    const whole = !(received > 0)
      ? 0
      : left >= received - 1e-9
        ? amount
        : roundTo((amount * left) / received, places);
    const parts = split(
      whole,
      share.holders.map((h) => h.weight),
      places,
    );
    const adjustments: SpreadAdjustment[] = [];
    let toStock = 0;
    const add = async (warehouse: string, value: number): Promise<void> => {
      const batchNo = batchOf(receipt);
      toStock = roundTo(toStock + value, places);
      adjustments.push({
        warehouse,
        batchNo,
        amount: value,
        account: await stockAccount(receipt.itemCode, warehouse),
      });
      entries.push({
        itemCode: receipt.itemCode,
        warehouse,
        amount: value,
        sourceSleId: receipt.id,
        batchNo,
        voucherDetailNo: line.detailNo ?? null,
      });
    };
    for (const [at, { holder }] of share.holders.entries()) {
      let part = parts[at];
      // A reduction takes no more than the value there; the rest belongs to what is gone.
      if (perpetual && part < 0)
        part = Math.max(part, -roundTo(Math.max(holder.value, 0), places));
      if (!part) continue;
      holder.value += part;
      await add(holder.warehouse, part);
    }
    const toIssued = roundTo(amount - toStock, places);
    const issued: SpreadIssued[] = [];
    if (toIssued) {
      const byAccount = new Map<
        string,
        { account: string; costCenter: string | null; qty: number }
      >();
      const weigh = (
        account: string,
        center: string | null,
        qty: number,
      ): void => {
        const key = `${account}|${center ?? ''}`;
        const row = byAccount.get(key) ?? {
          account,
          costCenter: center,
          qty: 0,
        };
        row.qty += qty;
        byAccount.set(key, row);
      };
      let traced = 0;
      for (const { row, qty } of consumersOf.get(receipt.id) ?? []) {
        const own = accountsBy.get(
          sourceKey(row.voucherType, row.voucherNo, row.voucherDetailNo ?? ''),
        );
        traced += qty;
        if (own) weigh(own.account, own.costCenter, qty);
        else weigh(defaultAccount(), costCenter, qty);
      }
      // What no issue accounts for, and a reduction past the value of the stock, go to the cost of goods sold.
      const rest = received - left - traced;
      if (rest > 1e-9) weigh(defaultAccount(), costCenter, rest);
      if (!byAccount.size) weigh(defaultAccount(), costCenter, 1);
      const rows = [...byAccount.values()];
      split(
        toIssued,
        rows.map((row) => row.qty),
        places,
      ).forEach((value, at) => {
        if (value)
          issued.push({
            account: rows[at].account,
            costCenter: rows[at].costCenter,
            amount: value,
          });
      });
    }
    results.push({
      detailNo: line.detailNo ?? null,
      itemCode: receipt.itemCode,
      amount,
      receivedQty: received,
      remainingQty: left,
      toStock,
      toIssued,
      adjustments,
      issued,
    });
  }

  await stock.postValueAdjustment(tx, {
    ...request.voucher,
    postingDate,
    postingTime,
    actorId: request.actorId ?? null,
    entries,
  });

  const total = <T extends { amount: number }>(
    list: readonly T[],
    key: (entry: T) => string,
  ): T[] => {
    const sums = new Map<string, T>();
    for (const entry of list) {
      const id = key(entry);
      const sum = sums.get(id);
      sums.set(
        id,
        sum
          ? { ...sum, amount: roundTo(sum.amount + entry.amount, places) }
          : { ...entry },
      );
    }
    return [...sums.values()];
  };
  return {
    lines: results,
    adjustments: total(
      results.flatMap((line) => line.adjustments),
      (a) => `${a.warehouse}|${a.batchNo ?? ''}|${a.account}`,
    ),
    issued: total(
      results.flatMap((line) => line.issued),
      (a) => `${a.account}|${a.costCenter ?? ''}`,
    ),
  };
}
