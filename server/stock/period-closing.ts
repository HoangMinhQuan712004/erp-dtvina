/* eslint-disable @typescript-eslint/no-base-to-string, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access --
   The closing reads the ledger with raw knex (sums by pair, keyset reads); knex rows are untyped, so each value is narrowed where it is read. */
import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import type { PostingLine } from '../accounting/posting-types.js';
import type { PostingRequest, PostingService } from '../accounting/posting.js';
import { dateText } from '../accounting/records.js';
import {
  defineDocumentType,
  type DocumentFieldDefinition,
  type DocumentTypeDefinition,
} from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import {
  readStockContext,
  methodOfItem,
  type StockContext,
} from './context.js';
import { stockError } from './errors.js';
import { InventoryAccounts } from './gl.js';
import { LEDGER_TABLE, enqueueRepost, instantOf } from './ledger.js';
import { stockKindOf } from './methods.js';
import { PricingReader } from './pricing.js';
import { receipted } from './receipted.js';
import type { OperationReceipt } from '../shared/operation-receipt.js';

/**
 * The closing of the period of a company that counts stock at the end of it (docs/design/kho-fields/k1-phuong-phap.md 4.4 to 4.7, decisions
 * Q9 to Q11). One voucher ("Kết chuyển cuối kỳ", `stockPeriodClosing`, numbered KC) for one period: a month, a quarter or a year of the company's
 * calendar. A background run fills its lines from the ledger (`runPending`), the accountant reads and edits the split of the issued value over
 * the accounts that use it, and the approval writes the entries of the circular (`closingLines`):
 *
 * - TT133 Điều 22 khoản 12b, Điều 60, 61, 62 (TK133, kết cấu): the value of the stock at the start of the period leaves its account for 611
 *   ("Kết chuyển giá gốc hàng hóa, nguyên liệu, vật liệu, công cụ, dụng cụ tồn kho đầu kỳ (theo kết quả kiểm kê)", 611 bên Nợ), the counted value at the
 *   end comes back from 611 ("Kết chuyển giá gốc ... tồn kho cuối kỳ (theo kết quả kiểm kê)", 611 bên Có), and what was issued is carried from 611 to the
 *   account that used it ("giá gốc ... xuất sử dụng trong kỳ", 611 bên Có; the account facing it is not in the circular: Q10). Finished goods (155) go
 *   through 632 the same way: "Kết chuyển trị giá thực tế của thành phẩm tồn kho đầu kỳ" (155 bên Có, 632 mục 2.2.2 bên Nợ) and "... cuối kỳ" (155 bên Nợ, 632 bên Có).
 *   After them 611 has no balance ("Tài khoản 611 không có số dư cuối kỳ"); a closing that leaves one is refused.
 * - TT99 khoản 13b: the issued value is "Trị giá hàng tồn kho đầu kỳ + Tổng trị giá hàng nhập kho trong kỳ - Trị giá hàng tồn kho cuối kỳ"; the circular has no
 *   account 611 or 631, so the entries are the issue entries of the daily way, "Nợ các TK 621, 623, 627, 641, 642 ... / Có TK 152" and "Nợ TK 632 / Có TK 155, 156",
 *   written once, for that amount, on the last day of the period (Q9).
 */

export const STOCK_PERIOD_CLOSING = 'stockPeriodClosing';
export const STOCK_PERIOD_CLOSING_COLLECTION = 'stockPeriodClosings';
export const CLOSING_ITEMS = 'items';
export const CLOSING_ITEMS_COLLECTION = 'stockPeriodClosingItems';
export const CLOSING_SPLITS = 'splits';
export const CLOSING_SPLITS_COLLECTION = 'stockPeriodClosingSplits';
export const PERIOD_KINDS = ['month', 'quarter', 'year'] as const;
export type PeriodKind = (typeof PERIOD_KINDS)[number];
export const RUN_STATUSES = [
  'Draft',
  'Queued',
  'Running',
  'Completed',
  'Failed',
] as const;

const CHUNK = 100;
const STUCK_MINUTES = 15;

type Row = Record<string, unknown>;
const text = (value: unknown): string | null =>
  value === null || value === undefined || value === '' ? null : String(value);

// ----------------------------------------------------------------------------------------------------------------- the period

const pad = (value: number): string => String(value).padStart(2, '0');
const dayOf = (year: number, month: number, day: number): string =>
  `${year}-${pad(month)}-${pad(day)}`;
const lastDay = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

/** The day before a `YYYY-MM-DD` day. */
export const dayBefore = (day: string): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10);

/** Whether `start` to `end` is a whole month, quarter or year of the calendar, or a fiscal year of the company (Q11: the period of the company). */
export async function assertPeriod(
  knex: Knex,
  kind: string,
  start: string | null,
  end: string | null,
): Promise<void> {
  const bad = (field: string): never => {
    throw stockError(
      'ACCOUNTING_STOCK_CLOSING_PERIOD',
      'The period is not a whole month, quarter or year.',
      field,
      { kind, start, end },
    );
  };
  if (!start || !/^\d{4}-\d\d-\d\d$/u.test(start)) return bad('startDate');
  if (!end || !/^\d{4}-\d\d-\d\d$/u.test(end)) return bad('endDate');
  if (!(PERIOD_KINDS as readonly string[]).includes(kind))
    return bad('periodKind');
  const [year, month, day] = start.split('-').map(Number);
  const months = kind === 'month' ? 1 : kind === 'quarter' ? 3 : 12;
  const monthOk =
    kind === 'month' ||
    (kind === 'quarter' && (month - 1) % 3 === 0) ||
    kind === 'year';
  if (day === 1 && monthOk) {
    const last = month - 1 + months;
    const endYear = year + Math.floor((last - 1) / 12);
    const endMonth = ((last - 1) % 12) + 1;
    if (
      end === dayOf(endYear, endMonth, lastDay(endYear, endMonth)) &&
      (kind !== 'year' || month === 1)
    )
      return;
  }
  if (kind === 'year') {
    const fiscal = await knex('fiscal_years')
      .where({ year_start_date: start, year_end_date: end })
      .first('id');
    if (fiscal) return;
  }
  bad('endDate');
}

/** The order of the closings (4.7 step 1, "Mở lại kỳ chỉ khi kỳ sau chưa kết chuyển"): none overlaps, the period before is closed, none after is. */
export async function assertOrder(
  knex: Knex,
  id: string | null,
  start: string,
  end: string,
): Promise<void> {
  const others = () =>
    knex(
      STOCK_PERIOD_CLOSING_COLLECTION.replace(/([A-Z])/gu, '_$1').toLowerCase(),
    )
      .where({ status: 'approved' })
      .modify((q) => {
        if (id) void q.whereNot({ id });
      });
  const overlap = await others()
    .where('start_date', '<=', end)
    .where('end_date', '>=', start)
    .first('id');
  const later = await others().where('start_date', '>', end).first('id');
  if (overlap || later)
    throw stockError(
      'ACCOUNTING_STOCK_CLOSING_ORDER',
      'A later period is already closed: cancel it first.',
      'endDate',
      { start, end },
    );
  const earlier = await others()
    .where('end_date', '<', start)
    .orderBy('end_date', 'desc')
    .first('end_date');
  if (earlier && dateText(earlier.end_date) !== dayBefore(start))
    throw stockError(
      'ACCOUNTING_STOCK_CLOSING_ORDER',
      'The period before this one is not closed.',
      'startDate',
      { start },
    );
}

// ----------------------------------------------------------------------------------------------------------------- the figures

/** What the closing works out for one item in one warehouse (an item line of the voucher). */
export interface PairFigure {
  itemCode: string;
  warehouse: string;
  itemName: string | null;
  itemGroup: string | null;
  stockAccount: string;
  method: string;
  openingQty: number;
  openingValue: number;
  receiptQty: number;
  receiptValue: number;
  closingQty: number;
  closingValue: number;
  issueQty: number;
  issueValue: number;
  voucheredQty: number;
  lossValue: number;
  /** The quantity of the issue vouchers by the account the line names (empty: the account of the kind of stock). */
  byUse: Map<string, number>;
}

export interface SplitFigure {
  stockAccount: string;
  useAccount: string;
  amount: number;
}

export interface ClosingFigures {
  pairs: PairFigure[];
  splits: SplitFigure[];
  missing: { itemCode: string; warehouse: string }[];
}

const asRows = (value: unknown): Row[] => value as Row[];

/** The accounts a split falls back to: 632 for goods and finished goods, 631 (TT133) or 632 (TT99) for materials and tools (4.4, 4.7 step 5). */
async function defaultUses(
  knex: Knex,
  context: StockContext,
): Promise<(kind: ReturnType<typeof stockKindOf>) => string> {
  const find = async (number: string): Promise<string> => {
    const row = await knex('accounts')
      .where({ account_number: number, is_group: false })
      .first('id');
    if (!row)
      throw stockError(
        'ACCOUNTING_STOCK_ACCOUNT_MISSING',
        `The chart has no account ${number}.`,
        'stockAdjustmentAccount',
        { number },
      );
    return String(row.id);
  };
  const cost = await find('632');
  const production =
    context.company.framework === 'tt133' ? await find('631') : cost;
  return (kind) =>
    kind === 'material' || kind === 'tools' ? production : cost;
}

/** The pairs counted by a posted count on the last day of the period (4.7 step 1: the circular wants the count at the end of each period). */
async function countedPairs(knex: Knex, end: string): Promise<Set<string>> {
  const rows = asRows(
    await knex('stock_reconciliation_items as i')
      .join('stock_reconciliations as r', 'r.id', 'i.document_id')
      .where({
        'r.status': 'approved',
        'r.purpose': 'stockReconciliation',
        'r.posting_date': end,
      })
      .select('i.item_code', 'i.warehouse'),
  );
  return new Set(
    rows.map((row) => `${String(row.item_code)}\u0000${String(row.warehouse)}`),
  );
}

/**
 * Works the figures out for the items of the period (4.7 steps 1 to 3). Reads only; `preview` and the run both call it. `onChunk` is told how
 * many items are done.
 */
export async function computeClosing(
  knex: Knex,
  context: StockContext,
  range: { readonly start: string; readonly end: string },
  onChunk?: (done: number, total: number) => Promise<void>,
): Promise<ClosingFigures> {
  const places = context.precision.money;
  const live = (q: Knex.QueryBuilder) => q.where({ is_cancelled: false });
  const codes = asRows(
    await live(knex(LEDGER_TABLE))
      .where('posting_date', '<=', range.end)
      .distinct('item_code')
      .orderBy('item_code'),
  ).map((row) => String(row.item_code));
  const counted = await countedPairs(knex, range.end);
  const accounts = new InventoryAccounts(knex, context);
  const reader = new PricingReader(knex);
  const defaultUse = await defaultUses(knex, context);
  const pairs: PairFigure[] = [];
  const missing: { itemCode: string; warehouse: string }[] = [];
  const splitMap = new Map<string, SplitFigure>();
  const addSplit = (
    stockAccount: string,
    useAccount: string,
    amount: number,
  ): void => {
    if (!amount) return;
    const key = `${stockAccount}\u0000${useAccount}`;
    const found = splitMap.get(key);
    if (found) found.amount = roundTo(found.amount + amount, places);
    else splitMap.set(key, { stockAccount, useAccount, amount });
  };

  for (let at = 0; at < codes.length; at += CHUNK) {
    const chunk = codes.slice(at, at + CHUNK);
    const items = new Map(
      asRows(
        await knex('items')
          .whereIn('id', chunk)
          .select(
            'id',
            'name',
            'item_group',
            'valuation_method',
            'standard_price',
            'is_stock_item',
          ),
      ).map((row) => [String(row.id), row] as const),
    );
    const key = (item: string, warehouse: string): string =>
      `${item}\u0000${warehouse}`;
    const figures = new Map<string, PairFigure>();
    const figure = (item: string, warehouse: string): PairFigure => {
      let found = figures.get(key(item, warehouse));
      if (!found) {
        const row = items.get(item);
        found = {
          itemCode: item,
          warehouse,
          itemName: text(row?.name),
          itemGroup: text(row?.item_group),
          stockAccount: '',
          method: methodOfItem(
            { id: item, valuationMethod: text(row?.valuation_method) },
            context,
            range.end,
          ),
          openingQty: 0,
          openingValue: 0,
          receiptQty: 0,
          receiptValue: 0,
          closingQty: 0,
          closingValue: 0,
          issueQty: 0,
          issueValue: 0,
          voucheredQty: 0,
          lossValue: 0,
          byUse: new Map(),
        };
        figures.set(key(item, warehouse), found);
      }
      return found;
    };
    // The opening: everything before the period, and the opening stock vouchers dated inside it.
    for (const row of asRows(
      await live(knex(LEDGER_TABLE))
        .whereIn('item_code', chunk)
        .where('posting_date', '<', range.start)
        .groupBy('item_code', 'warehouse')
        .select('item_code', 'warehouse')
        .sum({ qty: 'actual_qty', value: 'stock_value_difference' }),
    )) {
      const found = figure(String(row.item_code), String(row.warehouse));
      found.openingQty += numberOf(row.qty);
      found.openingValue += numberOf(row.value);
    }
    const inside = asRows(
      await live(knex(LEDGER_TABLE))
        .whereIn('item_code', chunk)
        .whereBetween('posting_date', [range.start, range.end])
        .select(
          'item_code',
          'warehouse',
          'voucher_type',
          'voucher_no',
          'voucher_detail_no',
          'actual_qty',
          'stock_value_difference',
          'value_adjustment',
        ),
    );
    const purposeOf = async (
      table: string,
      type: string,
    ): Promise<Map<string, string>> => {
      const ids = [
        ...new Set(
          inside
            .filter((row) => row.voucher_type === type)
            .map((row) => String(row.voucher_no)),
        ),
      ];
      const map = new Map<string, string>();
      for (let part = 0; part < ids.length; part += 500)
        for (const row of asRows(
          await knex(table)
            .whereIn('id', ids.slice(part, part + 500))
            .select('id', 'purpose'),
        ))
          map.set(String(row.id), String(row.purpose));
      return map;
    };
    const entryPurpose = await purposeOf('stock_entries', 'stockEntry');
    const countPurpose = await purposeOf(
      'stock_reconciliations',
      'stockReconciliation',
    );
    const detailIds = inside
      .filter(
        (row) =>
          row.voucher_type === 'stockEntry' &&
          numberOf(row.actual_qty) < 0 &&
          row.voucher_detail_no,
      )
      .map((row) => String(row.voucher_detail_no));
    const useOfDetail = new Map<string, string>();
    for (let part = 0; part < detailIds.length; part += 500)
      for (const row of asRows(
        await knex('stock_entry_items')
          .whereIn('id', detailIds.slice(part, part + 500))
          .select('id', 'expense_account'),
      ))
        if (row.expense_account)
          useOfDetail.set(String(row.id), String(row.expense_account));
    for (const row of inside) {
      const found = figure(String(row.item_code), String(row.warehouse));
      const qty = numberOf(row.actual_qty);
      const value = numberOf(row.stock_value_difference);
      const type = String(row.voucher_type);
      // A change of value alone: value bought in the period, all of it entered, whether or not a row could hold it.
      if (!qty && row.value_adjustment !== null) {
        found.receiptValue += numberOf(row.value_adjustment);
        continue;
      }
      if (type === 'stockReconciliation') {
        if (countPurpose.get(String(row.voucher_no)) === 'openingStock') {
          found.openingQty += qty;
          found.openingValue += value;
        }
        continue;
      }
      if (
        type === 'stockEntry' &&
        entryPurpose.get(String(row.voucher_no)) === 'materialTransfer'
      )
        continue;
      if (qty > 0) {
        found.receiptQty += qty;
        found.receiptValue += value;
      } else {
        const use = useOfDetail.get(String(row.voucher_detail_no)) ?? '';
        found.voucheredQty += -qty;
        found.byUse.set(use, (found.byUse.get(use) ?? 0) - qty);
      }
    }
    for (const row of asRows(
      await live(knex(LEDGER_TABLE))
        .whereIn('item_code', chunk)
        .where('posting_date', '<=', range.end)
        .groupBy('item_code', 'warehouse')
        .select('item_code', 'warehouse')
        .sum({ qty: 'actual_qty', value: 'stock_value_difference' }),
    )) {
      const found = figure(String(row.item_code), String(row.warehouse));
      found.closingQty = numberOf(row.qty);
      found.closingValue = numberOf(row.value);
    }
    // The value of the count by the method of the item (4.7 step 2): the ledger already values FIFO and Specific Identification by what is left;
    // the average of the period is one price over the item's warehouses; the retail price is the price less the margin.
    const byItem = new Map<string, PairFigure[]>();
    for (const found of figures.values())
      byItem.set(found.itemCode, [
        ...(byItem.get(found.itemCode) ?? []),
        found,
      ]);
    for (const [item, list] of byItem) {
      const method = list[0].method;
      if (method === 'Weighted Average (Period)') {
        const qty = list.reduce(
          (all, one) => all + one.openingQty + one.receiptQty,
          0,
        );
        const value = list.reduce(
          (all, one) => all + one.openingValue + one.receiptValue,
          0,
        );
        if (qty > 0)
          for (const one of list)
            one.closingValue = (one.closingQty * value) / qty;
      } else if (method === 'Retail') {
        const info = items.get(item);
        for (const one of list) {
          const priced = await reader.retail(
            {
              id: item,
              itemGroup: text(info?.item_group),
              standardPrice: numberOf(info?.standard_price),
            },
            one.warehouse,
            range.end,
          );
          one.closingValue = one.closingQty * priced.rate;
        }
      }
    }
    for (const found of figures.values()) {
      const moved =
        found.receiptQty ||
        found.voucheredQty ||
        found.openingQty ||
        found.closingQty ||
        found.openingValue ||
        found.closingValue;
      if (!moved && !found.issueQty) continue;
      if (
        !counted.has(key(found.itemCode, found.warehouse)) &&
        (found.closingQty ||
          found.receiptQty ||
          found.voucheredQty ||
          found.openingQty)
      )
        missing.push({ itemCode: found.itemCode, warehouse: found.warehouse });
      found.stockAccount = await accounts.of(found.itemCode, found.warehouse);
      for (const field of [
        'openingValue',
        'receiptValue',
        'closingValue',
      ] as const)
        found[field] = roundTo(found[field], places);
      found.issueQty = roundTo(
        found.openingQty + found.receiptQty - found.closingQty,
        9,
      );
      found.issueValue = roundTo(
        found.openingValue + found.receiptValue - found.closingValue,
        places,
      );
      pairs.push(found);
      // The split: the vouchers' own accounts at the price of the period, the rest (the loss no voucher shows and the rounding) at the account of the kind (4.7 step 5).
      const accountNumber =
        text(
          (
            await knex('accounts')
              .where({ id: found.stockAccount })
              .first('account_number')
          )?.account_number,
        ) ?? '';
      const fallback = defaultUse(stockKindOf(accountNumber));
      const scale =
        found.issueQty > 0
          ? Math.min(1, found.issueQty / (found.voucheredQty || 1))
          : 0;
      const unit = found.issueQty > 0 ? found.issueValue / found.issueQty : 0;
      let given = 0;
      for (const [use, qty] of found.byUse) {
        const amount = roundTo(qty * scale * unit, places);
        given += amount;
        addSplit(found.stockAccount, use || fallback, amount);
      }
      found.lossValue = roundTo(found.issueValue - given, places);
      addSplit(found.stockAccount, fallback, found.lossValue);
    }
    await onChunk?.(Math.min(at + CHUNK, codes.length), codes.length);
  }
  return {
    pairs: pairs.sort((a, b) =>
      a.itemCode === b.itemCode
        ? a.warehouse < b.warehouse
          ? -1
          : 1
        : a.itemCode < b.itemCode
          ? -1
          : 1,
    ),
    splits: [...splitMap.values()],
    missing,
  };
}

// ----------------------------------------------------------------------------------------------------------------- the entries

interface ClosingEntryLine {
  readonly account: string;
  readonly debit: number;
  readonly credit: number;
}

/**
 * The entries of the closing from its saved lines (the type's `accounting.build`): see the head of this file for the circular's words. The sums are
 * by stock account, never by item, so the voucher stays short for any number of items.
 */
export async function closingLines(
  tx: DatabaseConnection,
  id: string,
): Promise<PostingLine[]> {
  const knex = await tx.client<Knex>();
  const context = await readStockContext(tx);
  const places = context.precision.money;
  const items = asRows(
    await knex(CLOSING_ITEMS_TABLE).where({ document_id: id }),
  );
  const splits = asRows(
    await knex(CLOSING_SPLITS_TABLE).where({ document_id: id }),
  );
  const numbers = new Map<string, string>();
  const numberOf611 = async (account: string): Promise<string> => {
    if (!numbers.has(account))
      numbers.set(
        account,
        text(
          (
            await knex('accounts')
              .where({ id: account })
              .first('account_number')
          )?.account_number,
        ) ?? '',
      );
    return numbers.get(account) as string;
  };
  const byAccount = new Map<string, { opening: number; closing: number }>();
  for (const row of items) {
    const account = String(row.stock_account);
    const found = byAccount.get(account) ?? { opening: 0, closing: 0 };
    found.opening += numberOf(row.opening_value);
    found.closing += numberOf(row.closing_value);
    byAccount.set(account, found);
  }
  const lines: ClosingEntryLine[] = [];
  const company = await knex('companies')
    .where('id', 'main')
    .first('cost_center');
  const costCenter = text(company?.cost_center);
  const profitAndLoss = new Set<string>();
  for (const row of asRows(
    await knex('accounts').where({ report_type: 'profitAndLoss' }).select('id'),
  ))
    profitAndLoss.add(String(row.id));
  const push = (account: string, debit: number, credit: number): void => {
    if (debit || credit)
      lines.push({
        account,
        debit: roundTo(debit, places),
        credit: roundTo(credit, places),
      });
  };
  if (context.company.framework === 'tt133') {
    const find = async (number: string): Promise<string> => {
      const row = await knex('accounts')
        .where({ account_number: number, is_group: false })
        .first('id');
      if (!row)
        throw stockError(
          'ACCOUNTING_STOCK_ACCOUNT_MISSING',
          `The chart has no account ${number}.`,
          'stockAdjustmentAccount',
          { number },
        );
      return String(row.id);
    };
    const buying = await find('611');
    const cost = await find('632');
    for (const [account, sum] of byAccount) {
      const through =
        stockKindOf(await numberOf611(account)) === 'finished' ? cost : buying;
      push(through, sum.opening, 0);
      push(account, 0, sum.opening);
      push(account, sum.closing, 0);
      push(through, 0, sum.closing);
      if (through === buying)
        for (const split of splits.filter(
          (row) => String(row.stock_account) === account,
        )) {
          const amount = numberOf(split.amount);
          push(String(split.use_account), amount, 0);
          push(buying, 0, amount);
        }
    }
  } else {
    for (const split of splits) {
      const amount = numberOf(split.amount);
      push(String(split.use_account), amount, 0);
      push(String(split.stock_account), 0, amount);
    }
  }
  return lines.map((line) => ({
    account: line.account,
    debit: line.debit,
    credit: line.credit,
    voucherDetailNo: null,
    // The accounts of profit and loss (611, 632, 641...) take the cost center of the company; the stock accounts do not.
    costCenter: profitAndLoss.has(line.account) ? costCenter : null,
  }));
}

const CLOSING_ITEMS_TABLE = 'stock_period_closing_items';
const CLOSING_SPLITS_TABLE = 'stock_period_closing_splits';
const CLOSING_TABLE = 'stock_period_closings';

/**
 * What the approval checks again inside its transaction: the run is done, the split adds up to the issued value of each stock account, the order of
 * the periods holds and, for TT133, account 611 has no balance after the entries (4.4, last paragraph).
 */
export async function assertPostable(
  tx: DatabaseConnection,
  id: string,
): Promise<void> {
  const knex = await tx.client<Knex>();
  const context = await readStockContext(tx);
  const places = context.precision.money;
  const header = (await knex(CLOSING_TABLE).where({ id }).first()) as
    Row | undefined;
  if (!header)
    throw stockError(
      'ACCOUNTING_STOCK_EMPTY',
      'The closing does not exist.',
      'id',
    );
  if (header.run_status !== 'Completed')
    throw stockError(
      'ACCOUNTING_STOCK_CLOSING_BUSY',
      'The figures of the closing are not worked out yet.',
      'runStatus',
    );
  const start = String(dateText(header.start_date));
  const end = String(dateText(header.end_date));
  await assertOrder(knex, id, start, end);
  const blocking = await knex('repost_item_valuations')
    .whereIn('status', ['Queued', 'In Progress'])
    .where('posting_date', '<=', end)
    .first('id');
  if (blocking)
    throw stockError(
      'ACCOUNTING_STOCK_CLOSING_BUSY',
      'Stock is still being valued again up to the end of the period.',
      'endDate',
    );
  const items = asRows(
    await knex(CLOSING_ITEMS_TABLE).where({ document_id: id }),
  );
  const splits = asRows(
    await knex(CLOSING_SPLITS_TABLE).where({ document_id: id }),
  );
  const accountNumbers = new Map<string, string>();
  const numberFor = async (account: string): Promise<string> => {
    if (!accountNumbers.has(account))
      accountNumbers.set(
        account,
        text(
          (
            await knex('accounts')
              .where({ id: account })
              .first('account_number')
          )?.account_number,
        ) ?? '',
      );
    return accountNumbers.get(account) as string;
  };
  const issued = new Map<string, number>();
  for (const row of items)
    issued.set(
      String(row.stock_account),
      (issued.get(String(row.stock_account)) ?? 0) + numberOf(row.issue_value),
    );
  const given = new Map<string, number>();
  for (const row of splits)
    given.set(
      String(row.stock_account),
      (given.get(String(row.stock_account)) ?? 0) + numberOf(row.amount),
    );
  const allow = 10 ** -places / 2 + 1e-9;
  for (const [account, value] of issued) {
    // TT133 enters the issue of finished goods through 632, by the difference of the opening and the closing: it has no split.
    if (
      context.company.framework === 'tt133' &&
      stockKindOf(await numberFor(account)) === 'finished'
    )
      continue;
    if (Math.abs(value - (given.get(account) ?? 0)) > allow)
      throw stockError(
        'ACCOUNTING_STOCK_CLOSING_SPLIT',
        'The split of the issued value does not add up to it.',
        'splits',
        {
          stockAccount: account,
          issued: roundTo(value, places),
          split: roundTo(given.get(account) ?? 0, places),
        },
      );
  }
  if (context.company.framework === 'tt133') {
    const buying = await knex('accounts')
      .where({ account_number: '611', is_group: false })
      .first('id');
    if (buying) {
      const own = (await closingLines(tx, id)).filter(
        (line) => line.account === String(buying.id),
      );
      const posted = await knex('gl_entries')
        .where({ account: String(buying.id), is_cancelled: false })
        .whereBetween('posting_date', [start, end])
        .sum({ debit: 'debit', credit: 'credit' })
        .first();
      const net =
        numberOf(posted?.debit) -
        numberOf(posted?.credit) +
        own.reduce(
          (all, line) => all + (line.debit ?? 0) - (line.credit ?? 0),
          0,
        );
      if (Math.abs(net) > allow)
        throw stockError(
          'ACCOUNTING_STOCK_CLOSING_BALANCE',
          'Account 611 would keep a balance after this closing.',
          'items',
          {
            balance: roundTo(net, places),
          },
        );
    }
  }
}

// ----------------------------------------------------------------------------------------------------------------- the service

export interface ClosingDeps {
  readonly database: () => DatabaseConnection;
  /** Runs after the transaction that queued a run commits. */
  readonly onQueued?: (tx: DatabaseConnection) => void;
  readonly now?: () => Date;
}

export class StockPeriodClosingService {
  constructor(private readonly deps: ClosingDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  /** The conditions of a run (4.7 step 1), checked before it is queued and again when it is posted. Reads only. */
  async assertRunnable(
    tx: DatabaseConnection,
    id: string,
  ): Promise<{ start: string; end: string }> {
    const knex = await tx.client<Knex>();
    const context = await readStockContext(tx);
    if (context.company.perpetual)
      throw stockError(
        'ACCOUNTING_STOCK_CLOSING_NOT_PERIODIC',
        'Only a company that counts at the end of the period closes the period.',
        'periodKind',
      );
    const header = (await knex(CLOSING_TABLE).where({ id }).first()) as
      Row | undefined;
    if (!header)
      throw stockError(
        'ACCOUNTING_STOCK_EMPTY',
        'The closing does not exist.',
        'id',
      );
    const start = dateText(header.start_date);
    const end = dateText(header.end_date);
    await assertPeriod(knex, String(header.period_kind), start, end);
    if (end! > context.today)
      throw stockError(
        'ACCOUNTING_STOCK_CLOSING_PERIOD',
        'The period has not ended yet.',
        'endDate',
        { end },
      );
    await assertOrder(knex, id, start!, end!);
    const blocking = await knex('repost_item_valuations')
      .whereIn('status', ['Queued', 'In Progress'])
      .where('posting_date', '<=', end)
      .first('id');
    if (blocking)
      throw stockError(
        'ACCOUNTING_STOCK_CLOSING_BUSY',
        'Stock is still being valued again up to the end of the period.',
        'endDate',
      );
    return { start: start!, end: end! };
  }

  /** Queues the run of a draft closing; a run that is already queued or running is left alone (the claim is one `UPDATE`). */
  async request(
    id: string,
    actorId: string | null,
    receipt?: OperationReceipt,
  ): Promise<{ id: string; runStatus: string }> {
    const connection = this.deps.database();
    return receipted(
      connection,
      receipt,
      `stock.periodClosingRun:${id}`,
      {},
      async (tx) => {
        await this.assertRunnable(tx, id);
        const knex = await tx.client<Knex>();
        const changed = await knex(CLOSING_TABLE)
          .where({ id, status: 'draft' })
          .whereIn('run_status', ['Draft', 'Completed', 'Failed'])
          .update({
            run_status: 'Queued',
            requested_by_id: actorId,
            requested_at: this.now(),
            error_log: null,
            items_done: 0,
            items_total: 0,
          });
        if (!changed)
          throw stockError(
            'ACCOUNTING_STOCK_CLOSING_BUSY',
            'The closing is running or already posted.',
            'runStatus',
          );
        this.deps.onQueued?.(tx);
        return { id, runStatus: 'Queued' };
      },
    );
  }

  /** What the closing would work out for a period, nothing written (4.7: "Có xem trước"). */
  async preview(range: {
    start: string;
    end: string;
    kind: string;
  }): Promise<{ figures: ClosingFigures; context: { framework: string } }> {
    return this.deps.database().transaction(async (tx) => {
      const knex = await tx.client<Knex>();
      const context = await readStockContext(tx);
      if (context.company.perpetual)
        throw stockError(
          'ACCOUNTING_STOCK_CLOSING_NOT_PERIODIC',
          'Only a company that counts at the end of the period closes the period.',
          'periodKind',
        );
      await assertPeriod(knex, range.kind, range.start, range.end);
      return {
        figures: await computeClosing(knex, context, range),
        context: { framework: context.company.framework },
      };
    });
  }

  /** Takes the next queued run and works it out; two processes never run the same one (the claim is one `UPDATE`). */
  async runPending(): Promise<number> {
    const connection = this.deps.database();
    const knex = await connection.client<Knex>();
    let ran = 0;
    for (;;) {
      const next = await knex(CLOSING_TABLE)
        .where({ run_status: 'Queued' })
        .orderBy('requested_at')
        .first('id');
      if (!next) return ran;
      const claimed = await knex(CLOSING_TABLE)
        .where({ id: String(next.id), run_status: 'Queued' })
        .update({ run_status: 'Running', started_at: this.now() });
      if (!claimed) continue;
      await this.run(String(next.id));
      ran += 1;
    }
  }

  /** A run `Running` for longer than a run takes belongs to a process that died: it goes back to the queue. */
  async recoverStuck(): Promise<void> {
    const knex = await this.deps.database().client<Knex>();
    await knex(CLOSING_TABLE)
      .where({ run_status: 'Running' })
      .where(
        'started_at',
        '<',
        new Date(this.now().getTime() - STUCK_MINUTES * 60_000),
      )
      .update({ run_status: 'Queued' });
  }

  private async run(id: string): Promise<void> {
    const connection = this.deps.database();
    const knex = await connection.client<Knex>();
    try {
      const figures = await connection.transaction(async (tx) => {
        const range = await this.assertRunnable(tx, id);
        const inner = await tx.client<Knex>();
        const context = await readStockContext(tx);
        // The counters go through the transaction's own connection: on SQLite a write through the root connection waits for it forever.
        const result = await computeClosing(
          inner,
          context,
          range,
          async (done, total) => {
            await inner(CLOSING_TABLE)
              .where({ id })
              .update({ items_done: done, items_total: total });
          },
        );
        if (result.missing.length)
          throw stockError(
            'ACCOUNTING_STOCK_CLOSING_COUNT_MISSING',
            `${result.missing.length} item and warehouse pairs have no posted count on the last day of the period.`,
            'items',
            {
              missing: result.missing.slice(0, 50),
              count: result.missing.length,
            },
          );
        await this.store(inner, context, id, result);
        return result;
      });
      void figures;
    } catch (error) {
      await knex(CLOSING_TABLE)
        .where({ id })
        .update({
          run_status: 'Failed',
          error_log: JSON.stringify({
            reason: (error as { reason?: string }).reason ?? 'ERROR',
            message: (error as Error).message,
            details: (error as { details?: unknown }).details ?? null,
          }),
          completed_at: this.now(),
        });
    }
  }

  private async store(
    knex: Knex,
    context: StockContext,
    id: string,
    figures: ClosingFigures,
  ): Promise<void> {
    const places = context.precision.money;
    await knex(CLOSING_ITEMS_TABLE).where({ document_id: id }).delete();
    await knex(CLOSING_SPLITS_TABLE).where({ document_id: id }).delete();
    const sum = (
      field: 'openingValue' | 'receiptValue' | 'closingValue' | 'issueValue',
    ): number =>
      roundTo(
        figures.pairs.reduce((all, pair) => all + pair[field], 0),
        places,
      );
    const rows = figures.pairs.map((pair, index) => ({
      id: randomUUID(),
      document_id: id,
      sort: index,
      item_code: pair.itemCode,
      item_name: pair.itemName,
      warehouse: pair.warehouse,
      item_group: pair.itemGroup,
      stock_account: pair.stockAccount,
      method: pair.method,
      opening_qty: pair.openingQty,
      opening_value: pair.openingValue,
      receipt_qty: pair.receiptQty,
      receipt_value: pair.receiptValue,
      closing_qty: pair.closingQty,
      closing_value: pair.closingValue,
      issue_qty: pair.issueQty,
      issue_value: pair.issueValue,
      vouchered_qty: pair.voucheredQty,
      loss_value: pair.lossValue,
    }));
    for (let at = 0; at < rows.length; at += 200)
      await knex(CLOSING_ITEMS_TABLE).insert(rows.slice(at, at + 200));
    const splits = figures.splits.map((split, index) => ({
      id: randomUUID(),
      document_id: id,
      sort: index,
      stock_account: split.stockAccount,
      use_account: split.useAccount,
      amount: split.amount,
      suggested_amount: split.amount,
    }));
    for (let at = 0; at < splits.length; at += 200)
      await knex(CLOSING_SPLITS_TABLE).insert(splits.slice(at, at + 200));
    await knex(CLOSING_TABLE)
      .where({ id })
      .update({
        run_status: 'Completed',
        completed_at: this.now(),
        error_log: null,
        total_opening_value: sum('openingValue'),
        total_receipt_value: sum('receiptValue'),
        total_closing_value: sum('closingValue'),
        total_issue_value: sum('issueValue'),
        updated_at: this.now(),
      });
  }
}

// ----------------------------------------------------------------------------------------------------------------- the step of the voucher

/**
 * After the entries are written (or reversed): the issue rows of an item priced by the average of the period take the price of the period (4.7 step 4:
 * "Gán lại giá cho dòng xuất trong kỳ để sổ kho khớp"), through the repost that already prices such rows from `periodRate`. The other methods already
 * hold their final value on the row.
 */
export async function afterClosingStep(
  tx: DatabaseConnection,
  step: { readonly id: string; readonly cancelling: boolean },
): Promise<void> {
  const knex = await tx.client<Knex>();
  const header = await knex(CLOSING_TABLE)
    .where({ id: step.id })
    .first('start_date', 'end_date');
  if (!header) return;
  const start = String(dateText(header.start_date));
  const end = String(dateText(header.end_date));
  const items = asRows(
    await knex(CLOSING_ITEMS_TABLE)
      .where({ document_id: step.id, method: 'Weighted Average (Period)' })
      .select(
        'item_code',
        'warehouse',
        'opening_qty',
        'opening_value',
        'receipt_qty',
        'receipt_value',
      ),
  );
  const byItem = new Map<
    string,
    { qty: number; value: number; warehouses: string[] }
  >();
  for (const row of items) {
    const found = byItem.get(String(row.item_code)) ?? {
      qty: 0,
      value: 0,
      warehouses: [],
    };
    found.qty += numberOf(row.opening_qty) + numberOf(row.receipt_qty);
    found.value += numberOf(row.opening_value) + numberOf(row.receipt_value);
    found.warehouses.push(String(row.warehouse));
    byItem.set(String(row.item_code), found);
  }
  for (const [item, found] of byItem) {
    for (const warehouse of found.warehouses) {
      const issues = knex(LEDGER_TABLE)
        .where({
          item_code: item,
          warehouse,
          is_cancelled: false,
          valuation_method: 'Weighted Average (Period)',
        })
        .whereBetween('posting_date', [start, end])
        .where('actual_qty', '<', 0)
        .where('outgoing_rate', '<=', 0);
      if (step.cancelling)
        await issues.update({ period_rate: null, is_provisional_rate: true });
      else if (found.qty > 0)
        await issues.update({
          period_rate: found.value / found.qty,
          is_provisional_rate: false,
        });
      await enqueueRepost(tx, {
        itemCode: item,
        warehouse,
        from: { postingDatetime: instantOf(start, '00:00:00'), seq: 0 },
        reason: 'Period closing',
        actorId: null,
      });
    }
  }
}

/** Posts and reverses the entries of a closing voucher and does what has to follow them. */
export function registerClosingStep(posting: PostingService): () => void {
  return posting.useStepHandler(
    STOCK_PERIOD_CLOSING,
    async (tx, step, plan) => {
      const request: PostingRequest = {
        type: step.type,
        id: step.id,
        actorId: step.system ? null : step.actorId,
        plan,
      };
      if (
        step.to === 'approved' &&
        (step.transition === 'submit' || step.transition === 'approve')
      ) {
        await assertPostable(tx, step.id);
        await posting.post(tx, request);
        await afterClosingStep(tx, { id: step.id, cancelling: false });
      } else if (step.to === 'cancelled' && step.transition === 'cancel') {
        // "Mở lại kỳ chỉ khi kỳ sau chưa kết chuyển": a period after this one that is closed keeps this one shut.
        const knex = await tx.client<Knex>();
        const header = await knex(CLOSING_TABLE)
          .where({ id: step.id })
          .first('end_date');
        const later = await knex(CLOSING_TABLE)
          .where({ status: 'approved' })
          .where('start_date', '>', String(dateText(header?.end_date)))
          .first('id');
        if (later)
          throw stockError(
            'ACCOUNTING_STOCK_CLOSING_ORDER',
            'A later period is already closed: cancel it first.',
            'endDate',
          );
        await posting.reverse(tx, request);
        await afterClosingStep(tx, { id: step.id, cancelling: true });
      }
    },
  );
}

// ----------------------------------------------------------------------------------------------------------------- the document type

const named =
  (ns: string) =>
  (
    name: string,
    definition: Omit<DocumentFieldDefinition, 'title'>,
  ): DocumentFieldDefinition => ({
    ...definition,
    title: `stockVouchers.${ns}.fields.${name}`,
  });
const head = named('stockPeriodClosing');
const itemField = named('stockPeriodClosingItem');
const splitField = named('stockPeriodClosingSplit');
const money = (
  field: ReturnType<typeof named>,
  name: string,
): DocumentFieldDefinition => field(name, { type: 'decimal', digits: [21, 9] });

/** The fields the run writes; a client cannot send them. */
const SERVER_FIELDS = [
  'runStatus',
  'itemsTotal',
  'itemsDone',
  'errorLog',
  'requestedById',
  'requestedAt',
  'startedAt',
  'completedAt',
  'totalOpeningValue',
  'totalReceiptValue',
  'totalClosingValue',
  'totalIssueValue',
  'postingDate',
] as const;

export function stockPeriodClosingDefinition(): DocumentTypeDefinition {
  return {
    key: STOCK_PERIOD_CLOSING,
    collection: STOCK_PERIOD_CLOSING_COLLECTION,
    kind: 'document',
    title: 'stockVouchers.stockPeriodClosing.title',
    subsystem: 'stock',
    numbering: {
      pattern: 'KC-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'postingDate',
    },
    fields: {
      periodKind: head('periodKind', {
        type: 'choice',
        options: PERIOD_KINDS.map((value) => ({
          value,
          title: `stockVouchers.options.periodKind.${value}`,
        })),
        default: 'month',
        required: true,
        filterable: true,
      }),
      startDate: head('startDate', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      endDate: head('endDate', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      postingDate: head('postingDate', { type: 'date', filterable: true }),
      runStatus: head('runStatus', {
        type: 'choice',
        options: RUN_STATUSES.map((value) => ({
          value,
          title: `stockVouchers.options.runStatus.${value}`,
        })),
        default: 'Draft',
        filterable: true,
      }),
      itemsTotal: head('itemsTotal', { type: 'integer' }),
      itemsDone: head('itemsDone', { type: 'integer' }),
      errorLog: head('errorLog', { type: 'text' }),
      requestedById: head('requestedById', { type: 'string', maxLength: 64 }),
      requestedAt: head('requestedAt', { type: 'datetime' }),
      startedAt: head('startedAt', { type: 'datetime' }),
      completedAt: head('completedAt', { type: 'datetime' }),
      totalOpeningValue: money(head, 'totalOpeningValue'),
      totalReceiptValue: money(head, 'totalReceiptValue'),
      totalClosingValue: money(head, 'totalClosingValue'),
      totalIssueValue: money(head, 'totalIssueValue'),
      remarks: head('remarks', { type: 'text', searchable: true }),
    },
    lines: [
      {
        key: CLOSING_ITEMS,
        collection: CLOSING_ITEMS_COLLECTION,
        title: 'stockVouchers.stockPeriodClosing.lines.items',
        fields: {
          itemCode: itemField('itemCode', {
            type: 'catalog',
            catalog: 'item',
            filterable: true,
          }),
          itemName: itemField('itemName', { type: 'string', maxLength: 255 }),
          warehouse: itemField('warehouse', {
            type: 'catalog',
            catalog: 'warehouse',
            filterable: true,
          }),
          itemGroup: itemField('itemGroup', { type: 'string', maxLength: 255 }),
          stockAccount: itemField('stockAccount', {
            type: 'catalog',
            catalog: 'account',
            filterable: true,
          }),
          method: itemField('method', { type: 'string', maxLength: 40 }),
          openingQty: money(itemField, 'openingQty'),
          openingValue: money(itemField, 'openingValue'),
          receiptQty: money(itemField, 'receiptQty'),
          receiptValue: money(itemField, 'receiptValue'),
          closingQty: money(itemField, 'closingQty'),
          closingValue: money(itemField, 'closingValue'),
          issueQty: money(itemField, 'issueQty'),
          issueValue: money(itemField, 'issueValue'),
          voucheredQty: money(itemField, 'voucheredQty'),
          lossValue: money(itemField, 'lossValue'),
        },
      },
      {
        key: CLOSING_SPLITS,
        collection: CLOSING_SPLITS_COLLECTION,
        title: 'stockVouchers.stockPeriodClosing.lines.splits',
        fields: {
          stockAccount: splitField('stockAccount', {
            type: 'catalog',
            catalog: 'account',
            filterable: true,
          }),
          useAccount: splitField('useAccount', {
            type: 'catalog',
            catalog: 'account',
            filterable: true,
          }),
          amount: money(splitField, 'amount'),
          suggestedAmount: money(splitField, 'suggestedAmount'),
        },
      },
    ],
    process: {
      rules: {
        submit: async ({ lineCount }) =>
          (await lineCount(CLOSING_ITEMS)) > 0 || {
            code: 'ACCOUNTING_STOCK_CLOSING_COUNT_MISSING',
            field: 'lines',
            message: 'The figures of the closing are not worked out yet.',
          },
      },
    },
    accounting: {
      postingDate: 'postingDate',
      balanceAllowance: 'half',
      build: async (context) =>
        closingLines(context.connection, String(context.record.id)),
    },
  };
}

export const stockPeriodClosingType = () =>
  defineDocumentType(stockPeriodClosingDefinition());

/** What a save derives: the posting day is the last day of the period, the run's own fields are never the client's, and the period is whole. */
export function stockPeriodClosingRules(): DocumentRules {
  return {
    lines: async (context, change) => {
      const knex = await context.tx.client<Knex>();
      const merged: Row = { ...(change.before ?? {}), ...change.values };
      for (const name of SERVER_FIELDS)
        if (name in change.values) delete change.values[name];
      const stock = await readStockContext(context.tx);
      if (stock.company.perpetual)
        throw stockError(
          'ACCOUNTING_STOCK_CLOSING_NOT_PERIODIC',
          'Only a company that counts at the end of the period closes the period.',
          'periodKind',
        );
      const start = dateText(merged.startDate);
      const end = dateText(merged.endDate);
      await assertPeriod(
        knex,
        String(merged.periodKind ?? 'month'),
        start,
        end,
      );
      if (
        change.before &&
        change.values.runStatus === undefined &&
        (change.before.status as string) === 'draft' &&
        ('startDate' in change.values || 'endDate' in change.values)
      ) {
        // A new period means new figures: the old ones are dropped and the run is asked for again.
        const id = String(change.id);
        await knex(CLOSING_ITEMS_TABLE).where({ document_id: id }).delete();
        await knex(CLOSING_SPLITS_TABLE).where({ document_id: id }).delete();
        await knex(CLOSING_TABLE).where({ id }).update({
          run_status: 'Draft',
          items_done: 0,
          items_total: 0,
          error_log: null,
        });
      }
      change.values.postingDate = end;
    },
  };
}
