/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- raw knex rows, narrowed by text() and numberOf() */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { depreciationAccounts } from '../accounting/asset-depreciation.js';
import { fixedAssetAccountOf } from '../accounting/asset-purchase.js';
import { buildRepairLines } from '../accounting/asset-adjust-posting.js';
import { readAsset } from '../accounting/asset-schedule.js';
import { companyToday } from '../accounting/company-today.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import type {
  PostingBuildContext,
  PostingLine,
} from '../accounting/posting-types.js';
import type { PostingService } from '../accounting/posting.js';
import { dateText, flag, text } from '../accounting/records.js';
import { readStockContext } from '../stock/context.js';
import {
  buildStockGl,
  liveRowsOf,
  toPostingLines,
  useStockGlComposer,
  type StockGlComposer,
} from '../stock/gl.js';
import type {
  StockEntryDraft,
  StockLedgerService,
  StockVoucher,
} from '../stock/ledger.js';
import { parseSerials } from '../stock/serials.js';
import { accountIdOfNumber, timeNow } from '../stock/voucher-common.js';
import { assetStockError } from './stock-link-errors.js';
import { checkStockRow } from './stock-rows.js';
import {
  REPAIR_STOCK_COLLECTION,
  REPAIR_VOUCHER,
} from './stock-link-names.js';

type Row = Record<string, unknown>;

/**
 * The stock a repair takes (docs/design/kho-fields/k57d-noi-kho-tai-san.md, 3): ERPNext `asset_repair.py` `stock_items` (asset_repair_consumed_item),
 * `decrease_stock_quantity` (:326), `set_consumed_items_cost_from_stock_entry` (:367), `validate_serial_no` (:392).
 *
 * erp2 has no Stock Entry behind the repair: the rows of the ledger carry `voucherType = 'assetRepair'` and the repair's own id, one row of the
 * ledger for each row of `stockItems` (`voucherDetailNo` = the id of the row). A repair that is cancelled takes them back with it, and nothing else
 * can cancel them (there is no other document), which is what ERPNext's `stock_entry.py:530` makes sure of.
 *
 * What the books say (k57d 4): the value of a row goes to the fixed-asset account of the card when the repair is added to the cost of the card
 * (`capitalizeRepairCost`), else to the expense account of the row. One entry for each row, from the ledger (`buildStockGl`), so a repost that changes
 * the value of the issue changes the entry with it.
 */

export async function readRepairStockRows(
  tx: DatabaseConnection,
  id: string,
): Promise<Row[]> {
  return tx.query
    .selectFrom(REPAIR_STOCK_COLLECTION)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
}

/** What the repair's own account of the cost is: the framework's account for work that is carried to the card later (TT99 2414, TT133 2413). */
const CARRY_ACCOUNT = { tt99: '2414', tt133: '2413' } as const;

/** The expense account of the place the asset is used: the one its depreciation is charged to (category, else company); `null` when none is set. */
async function usageExpenseAccount(
  tx: DatabaseConnection,
  header: Row,
): Promise<string | null> {
  const asset = text(header.asset) ? await readAsset(tx, String(header.asset)) : null;
  if (!asset) return null;
  try {
    return (await depreciationAccounts(tx, asset)).debit;
  } catch {
    return null;
  }
}

export interface RepairStockFacts {
  /** The rows with the fields the rules fill (item name, the quantity rounded, the account). Edited in place. */
  readonly rows: Row[];
  /** The value the rows will most likely have: quantity times the valuation rate of the item. The ledger gives the true one on approval. */
  readonly estimate: number;
}

/**
 * The rules of the rows on every save of a draft repair (`validate`, and the checks `decrease_stock_quantity` makes on approval). `booksOff` is
 * Kế toán off: the rows are the same, with no account to name (nothing is entered).
 */
export async function deriveRepairStock(
  tx: DatabaseConnection,
  header: Row,
  rows: Row[],
  booksOff: boolean,
): Promise<RepairStockFacts> {
  if (!rows.length) return { rows, estimate: 0 };
  const knex = await tx.client<Knex>();
  const context = await readStockContext(tx);
  const capitalize = !booksOff && flag(header.capitalizeRepairCost);
  if (capitalize && !context.company.perpetual)
    throw assetStockError(
      'ACCOUNTING_ASSET_STOCK_PERIODIC_CAPITALIZE',
      'A company that counts stock at the end of the period makes no entry when material is used, so its value cannot be added to the cost of the card. Turn off "add to the cost" or take the material by a count.',
      'capitalizeRepairCost',
    );
  const places = context.precision.money;
  let estimate = 0;
  for (const [index, row] of rows.entries()) {
    const at = `lines.stockItems.${index}`;
    const { qty, rate } = await checkStockRow(knex, row, index, 'stockItems', 'consumedQuantity');
    // The account: 241 when the cost is added to the card (the card gets it at completion); else the one the person names, or, when she names
    // none, the expense account of the place the asset is used (the account its depreciation goes to: TT99 TK 211 1.g, TT133 Điều 37).
    if (booksOff || capitalize) row.expenseAccount = null;
    else {
      const account =
        text(row.expenseAccount) ?? (await usageExpenseAccount(tx, header));
      row.expenseAccount = account;
      if (!account)
        throw assetStockError(
          'ACCOUNTING_ASSET_STOCK_ACCOUNT',
          `Row #${index + 1}: choose the account the value of the material goes to.`,
          `${at}.expenseAccount`,
        );
      const found = await knex('accounts')
        .where({ id: account })
        .first('id', 'is_group');
      if (!found || flag(found.is_group))
        throw assetStockError(
          'ACCOUNTING_ASSET_STOCK_ACCOUNT',
          `Row #${index + 1}: the account of the value must be an account that takes entries.`,
          `${at}.expenseAccount`,
        );
    }
    row.valuationRate = row.valuationRate ?? rate;
    row.totalValue = roundTo(qty * numberOf(row.valuationRate), places);
    estimate += numberOf(row.totalValue);
  }
  return { rows, estimate: roundTo(estimate, places) };
}

/**
 * The account a person is offered for "the value goes to" when the repair is not added to the cost of the card and the row has none:
 * 2414 under TT99 and 2413 under TT133 are the accounts of work carried to the card later (decision 6 of the 18/12/2026 list is only the
 * default of the capitalised case; see the spec for why the entry goes to the fixed-asset account instead).
 */
export async function carryAccountOf(
  tx: DatabaseConnection,
): Promise<string | null> {
  const { company } = await readStockContext(tx);
  const number = CARRY_ACCOUNT[company.framework === 'tt99' ? 'tt99' : 'tt133'];
  return accountIdOfNumber(tx, number);
}

/** The rows of a repair the ledger takes, as a voucher dated the day the repair was completed; `null` when the repair names no material. */
export async function repairStockVoucher(
  tx: DatabaseConnection,
  id: string,
): Promise<StockVoucher | null> {
  const rows = await readRepairStockRows(tx, id);
  if (!rows.length) return null;
  const head = await tx.query
    .selectFrom('assetRepairs')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!head)
    throw assetStockError(
      'ACCOUNTING_ASSET_STOCK_ITEM',
      'The repair does not exist.',
    );
  const completed = head.completionDate;
  const entries: StockEntryDraft[] = rows.map((row) => ({
    itemCode: String(row.itemCode),
    warehouse: String(row.warehouse),
    actualQty: -numberOf(row.consumedQuantity),
    voucherDetailNo: String(row.id),
    batchNo: text(row.batchNo),
    serialNos: parseSerials(row.serialNo),
  }));
  return {
    voucherType: REPAIR_VOUCHER,
    voucherId: id,
    voucherNumber: text(head.number),
    postingDate: dateText(completed) ?? companyToday(),
    postingTime: timeNow(),
    entries,
    serialLineTable: REPAIR_STOCK_COLLECTION,
  };
}

/**
 * After the ledger rows are written (or taken back): each row takes its true rate and value from the ledger, and the repair counts what the
 * material cost (`set_consumed_items_cost_from_stock_entry`, :367; `total_repair_cost = repair_cost + consumed_items_cost`, :411).
 * A cancellation keeps the figures (the document is cancelled, not rewritten), as ERPNext does.
 */
export async function afterRepairStockStep(
  tx: DatabaseConnection,
  step: { readonly id: string; readonly cancelling: boolean },
): Promise<void> {
  if (step.cancelling) return;
  const knex = await tx.client<Knex>();
  const rows = await readRepairStockRows(tx, step.id);
  if (!rows.length) return;
  const places = (await readStockContext(tx)).precision.money;
  const ledger = await liveRowsOf(knex, REPAIR_VOUCHER, step.id);
  let total = 0;
  for (const row of rows) {
    const taken = ledger.find((entry) => entry.voucherDetailNo === row.id);
    if (!taken) continue;
    const value = roundTo(Math.abs(taken.stockValueDifference), places);
    const qty = numberOf(row.consumedQuantity);
    total += value;
    await tx.query
      .updateTable(REPAIR_STOCK_COLLECTION)
      .set({
        totalValue: value,
        valuationRate: qty ? roundTo(value / qty, 9) : 0,
      })
      .where('id', '=', String(row.id))
      .execute();
  }
  total = roundTo(total, places);
  const head = await tx.query
    .selectFrom('assetRepairs')
    .select(['repairCost'])
    .where('id', '=', step.id)
    .executeTakeFirst<Row>();
  await tx.query
    .updateTable('assetRepairs')
    .set({
      consumedItemsCost: total,
      totalRepairCost: roundTo(numberOf(head?.repairCost) + total, places),
    })
    .where('id', '=', step.id)
    .execute();
}

/**
 * The other side of the entries of the rows: the fixed-asset account of the card when the cost is added to it, else the account of the row.
 * The cost centre is the row's, then the repair's.
 */
export function repairStockComposer(): StockGlComposer {
  return {
    counterAccount: async (tx, voucher, ledger) => {
      const head = await tx.query
        .selectFrom('assetRepairs')
        .select(['asset', 'capitalizeRepairCost'])
        .where('id', '=', voucher.id)
        .executeTakeFirst<Row>();
      // Added to the cost: the material goes to 241 first (TT99 TK 241 2414, TT133 TK 241 2413), `extraLines` moves it to the card.
      if (head && flag(head.capitalizeRepairCost)) return carryAccountOf(tx);
      const row = await tx.query
        .selectFrom(REPAIR_STOCK_COLLECTION)
        .select(['expenseAccount'])
        .where('id', '=', String(ledger.voucherDetailNo))
        .executeTakeFirst<Row>();
      return text(row?.expenseAccount);
    },
    extraLines: async (tx, voucher, ledger, amount) => {
      const head = await tx.query
        .selectFrom('assetRepairs')
        .select(['asset', 'capitalizeRepairCost'])
        .where('id', '=', voucher.id)
        .executeTakeFirst<Row>();
      if (!head || !flag(head.capitalizeRepairCost)) return [];
      const asset = await readAsset(tx, String(head.asset));
      const carry = await carryAccountOf(tx);
      const fixed = asset?.assetCategory
        ? await fixedAssetAccountOf(tx, asset.assetCategory)
        : null;
      if (!carry || !fixed) return [];
      const costCenter = await repairStockComposer().costCenter?.(tx, voucher, ledger);
      const common = { voucherDetailNo: ledger.voucherDetailNo, costCenter: costCenter ?? null };
      return [
        { account: fixed, debit: amount, credit: 0, against: carry, ...common },
        { account: carry, debit: 0, credit: amount, against: fixed, ...common },
      ];
    },
    costCenter: async (tx, voucher, ledger) => {
      const row = await tx.query
        .selectFrom(REPAIR_STOCK_COLLECTION)
        .select(['costCenter'])
        .where('id', '=', String(ledger.voucherDetailNo))
        .executeTakeFirst<Row>();
      if (text(row?.costCenter)) return text(row?.costCenter);
      const head = await tx.query
        .selectFrom('assetRepairs')
        .select(['costCenter'])
        .where('id', '=', voucher.id)
        .executeTakeFirst<Row>();
      return text(head?.costCenter);
    },
  };
}

/**
 * The `accounting.build` of a repair that may take stock: the entries the repair had before (the invoices of the cost added to the card) and,
 * after them, the entry of each row of material. A company that counts at period end has no entry for the material (`buildStockGl` says so).
 */
export async function buildRepairWithStock(
  context: PostingBuildContext,
): Promise<readonly PostingLine[]> {
  const own = await buildRepairLines(context);
  const stock = toPostingLines(
    await buildStockGl(context.connection, {
      type: REPAIR_VOUCHER,
      id: String(context.record.id),
    }),
  );
  const remarks = text(context.record.description) ?? 'Hạch toán sửa chữa tài sản';
  return [
    ...own,
    ...stock.map((line) => ({
      ...line,
      project: text(context.record.project),
      remarks,
    })),
  ];
}

/**
 * Joins the stock of the repair to the application: the composer of the entries, and the step that writes the ledger rows before the entries and
 * takes them back after the entries are reversed (`registerStockVoucherType` does this for a type that has no entries of its own; the repair
 * has them for the invoices, and a company that counts at period end must still post them, so the step is written out here).
 * The repair's `accounting.build` must be `buildRepairWithStock` (phase 2). Returns the way back.
 */
export function registerRepairStock(
  posting: PostingService,
  stock: StockLedgerService,
): () => void {
  const releaseComposer = useStockGlComposer(
    REPAIR_VOUCHER,
    repairStockComposer(),
  );
  const releaseStep = posting.useStepHandler(
    REPAIR_VOUCHER,
    async (tx, step, plan) => {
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
        const voucher = await repairStockVoucher(tx, step.id);
        if (voucher) await stock.post(tx, { ...voucher, actorId: request.actorId });
        await posting.post(tx, request);
        await afterRepairStockStep(tx, { id: step.id, cancelling: false });
      } else if (step.to === 'cancelled' && step.transition === 'cancel') {
        await posting.reverse(tx, request);
        if ((await readRepairStockRows(tx, step.id)).length)
          await stock.cancel(tx, {
            voucherType: REPAIR_VOUCHER,
            voucherId: step.id,
            actorId: request.actorId,
          });
        await afterRepairStockStep(tx, { id: step.id, cancelling: true });
      }
    },
  );
  return () => {
    releaseStep();
    releaseComposer();
  };
}
