 
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import {
  buildCapitalizationLines,
  capitalizationTargetAccount,
} from '../accounting/asset-adjust-posting.js';
import { companyToday } from '../accounting/company-today.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import type {
  PostingBuildContext,
  PostingLine,
} from '../accounting/posting-types.js';
import type { PostingService } from '../accounting/posting.js';
import { dateText, text } from '../accounting/records.js';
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
import { timeNow, timeText } from '../stock/voucher-common.js';
import {
  CAPITALIZATION_STOCK_COLLECTION,
  CAPITALIZATION_VOUCHER,
} from './stock-link-names.js';
import { assetStockError } from './stock-link-errors.js';
import { checkStockRow } from './stock-rows.js';

type Row = Record<string, unknown>;

/**
 * The stock a capitalisation takes (docs/design/kho-fields/k57d-noi-kho-tai-san.md, 4): ERPNext `asset_capitalization.py` `stock_items`
 * (asset_capitalization_stock_item), `update_stock_ledger` (:427) and the stock part of its `gl_composer.py` (:44-76).
 *
 * As ERPNext does, the rows go to the ledger under the capitalisation itself (no Stock Entry): `voucherType = 'assetCapitalization'`. The
 * value of each row, from the ledger, is Nợ the account of the target card (its capital work in progress when the category keeps one, else its
 * fixed-asset account) and Có the stock account of the row. The total of the rows is part of `totalValue`, which the target card takes.
 */

export async function readCapitalizationStockRows(
  tx: DatabaseConnection,
  id: string,
): Promise<Row[]> {
  return tx.query
    .selectFrom(CAPITALIZATION_STOCK_COLLECTION)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
}

/**
 * The rules of the rows on every save of a draft (`validate_stock_items`-like checks of the rows; the rows that name the same item and
 * warehouse stay separate here, each with its own serial and batch). Edits the rows in place. Returns the estimate of their value, quantity
 * times the valuation rate of the item; the ledger gives the true value on approval.
 */
export async function deriveCapitalizationStock(
  tx: DatabaseConnection,
  rows: Row[],
): Promise<number> {
  if (!rows.length) return 0;
  const knex = await tx.client<Knex>();
  const context = await readStockContext(tx);
  const places = context.precision.money;
  if (!context.company.perpetual)
    throw assetStockError(
      'ACCOUNTING_ASSET_STOCK_PERIODIC_CAPITALIZE',
      'A company that counts stock at the end of the period makes no entry when material is used, so its value cannot be added to the cost of a card.',
      'stockItems',
    );
  let estimate = 0;
  for (const [index, row] of rows.entries()) {
    const { qty, rate, uom } = await checkStockRow(
      knex,
      row,
      index,
      'stockItems',
      'stockQty',
    );
    row.stockUom = uom;
    row.valuationRate = row.valuationRate ?? rate;
    row.amount = roundTo(qty * numberOf(row.valuationRate), places);
    estimate += numberOf(row.amount);
  }
  return roundTo(estimate, places);
}

export async function capitalizationStockVoucher(
  tx: DatabaseConnection,
  id: string,
): Promise<StockVoucher | null> {
  const rows = await readCapitalizationStockRows(tx, id);
  if (!rows.length) return null;
  const head = await tx.query
    .selectFrom('assetCapitalizations')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!head)
    throw assetStockError(
      'ACCOUNTING_ASSET_STOCK_ITEM',
      'The capitalisation does not exist.',
    );
  const entries: StockEntryDraft[] = rows.map((row) => ({
    itemCode: String(row.itemCode),
    warehouse: String(row.warehouse),
    actualQty: -numberOf(row.stockQty),
    voucherDetailNo: String(row.id),
    batchNo: text(row.batchNo),
    serialNos: parseSerials(row.serialNo),
  }));
  return {
    voucherType: CAPITALIZATION_VOUCHER,
    voucherId: id,
    voucherNumber: text(head.number),
    postingDate: dateText(head.postingDate) ?? companyToday(),
    postingTime: text(head.postingTime) ? timeText(head.postingTime) : timeNow(),
    entries,
    serialLineTable: CAPITALIZATION_STOCK_COLLECTION,
  };
}

/**
 * After the ledger: each row takes its true rate and amount, and the document counts them (`stock_items_total`) into `totalValue`, the figure
 * the target card takes in the step that follows (`add_to_target_asset_cost`). A cancellation keeps the figures.
 */
export async function afterCapitalizationStockStep(
  tx: DatabaseConnection,
  step: { readonly id: string; readonly cancelling: boolean },
): Promise<void> {
  if (step.cancelling) return;
  const rows = await readCapitalizationStockRows(tx, step.id);
  if (!rows.length) return;
  const knex = await tx.client<Knex>();
  const places = (await readStockContext(tx)).precision.money;
  const ledger = await liveRowsOf(knex, CAPITALIZATION_VOUCHER, step.id);
  let total = 0;
  for (const row of rows) {
    const taken = ledger.find((entry) => entry.voucherDetailNo === row.id);
    if (!taken) continue;
    const value = roundTo(Math.abs(taken.stockValueDifference), places);
    const qty = numberOf(row.stockQty);
    total += value;
    await tx.query
      .updateTable(CAPITALIZATION_STOCK_COLLECTION)
      .set({ amount: value, valuationRate: qty ? roundTo(value / qty, 9) : 0 })
      .where('id', '=', String(row.id))
      .execute();
  }
  total = roundTo(total, places);
  const head = await tx.query
    .selectFrom('assetCapitalizations')
    .select(['assetItemsTotal', 'serviceItemsTotal'])
    .where('id', '=', step.id)
    .executeTakeFirst<Row>();
  const all = roundTo(
    numberOf(head?.assetItemsTotal) + numberOf(head?.serviceItemsTotal) + total,
    places,
  );
  await tx.query
    .updateTable('assetCapitalizations')
    .set({ stockItemsTotal: total, totalValue: all, targetIncomingRate: all })
    .where('id', '=', step.id)
    .execute();
}

/** The other side of each row's entry: the account of the target card (`get_target_account`, asset_capitalization.py:465). */
export function capitalizationStockComposer(): StockGlComposer {
  return {
    counterAccount: async (tx, voucher) => {
      const head = await tx.query
        .selectFrom('assetCapitalizations')
        .select(['targetAsset'])
        .where('id', '=', voucher.id)
        .executeTakeFirst<Row>();
      return head
        ? (await capitalizationTargetAccount(tx, String(head.targetAsset)))
            .account
        : null;
    },
    costCenter: async (tx, voucher, ledger) => {
      const row = await tx.query
        .selectFrom(CAPITALIZATION_STOCK_COLLECTION)
        .select(['costCenter'])
        .where('id', '=', String(ledger.voucherDetailNo))
        .executeTakeFirst<Row>();
      if (text(row?.costCenter)) return text(row?.costCenter);
      const head = await tx.query
        .selectFrom('assetCapitalizations')
        .select(['costCenter'])
        .where('id', '=', voucher.id)
        .executeTakeFirst<Row>();
      return text(head?.costCenter);
    },
  };
}

/** The `accounting.build` of a capitalisation that may take stock: what it had (cards and services), then the entry of each stock row. */
export async function buildCapitalizationWithStock(
  context: PostingBuildContext,
): Promise<readonly PostingLine[]> {
  const own = await buildCapitalizationLines(context);
  const stock = toPostingLines(
    await buildStockGl(context.connection, {
      type: CAPITALIZATION_VOUCHER,
      id: String(context.record.id),
    }),
  );
  const remarks = 'Hạch toán tài sản';
  return [
    ...own,
    ...stock.map((line) => ({
      ...line,
      project: text(context.record.project),
      remarks,
    })),
  ];
}

/** As `registerRepairStock`: the composer and the step of the capitalisation. */
export function registerCapitalizationStock(
  posting: PostingService,
  stock: StockLedgerService,
): () => void {
  const releaseComposer = useStockGlComposer(
    CAPITALIZATION_VOUCHER,
    capitalizationStockComposer(),
  );
  const releaseStep = posting.useStepHandler(
    CAPITALIZATION_VOUCHER,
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
        const voucher = await capitalizationStockVoucher(tx, step.id);
        if (voucher) await stock.post(tx, { ...voucher, actorId: request.actorId });
        await posting.post(tx, request);
        await afterCapitalizationStockStep(tx, { id: step.id, cancelling: false });
      } else if (step.to === 'cancelled' && step.transition === 'cancel') {
        await posting.reverse(tx, request);
        if ((await readCapitalizationStockRows(tx, step.id)).length)
          await stock.cancel(tx, {
            voucherType: CAPITALIZATION_VOUCHER,
            voucherId: step.id,
            actorId: request.actorId,
          });
      }
    },
  );
  return () => {
    releaseStep();
    releaseComposer();
  };
}
