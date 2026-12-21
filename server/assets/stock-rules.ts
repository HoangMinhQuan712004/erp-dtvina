import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { readStockContext } from '../stock/context.js';
import type { DocumentRules } from '../documents/rules.js';
import type { BeforeApprovalHook } from '../documents/service.js';
import {
  deriveCapitalizationStock,
  readCapitalizationStockRows,
} from './capitalization-stock.js';
import { deriveRepairStock, readRepairStockRows } from './repair-stock.js';
import {
  CAPITALIZATION_STOCK_COLLECTION,
  REPAIR_STOCK_COLLECTION,
} from './stock-link-names.js';

type Row = Record<string, unknown>;

/** What the rules of the stock of a repair and of a capitalisation ask of the application: the switch, and Kế toán off. */
export interface AssetStockRulesDeps {
  /** `assetStock` is on (it needs Kho and Tài sản; it is a switch of its own, off until someone turns it on). */
  readonly on: (tx?: DatabaseConnection) => Promise<boolean>;
  readonly booksOff: (tx?: DatabaseConnection) => Promise<boolean>;
  readonly database: () => DatabaseConnection;
}

const places = async (tx: DatabaseConnection): Promise<number> =>
  (await readStockContext(tx)).precision.money;

/** Writes what the rules worked out on the rows back to the table (a draft saved with its header alone keeps the account the rules named). */
async function persist(
  tx: DatabaseConnection,
  collection: string,
  rows: readonly Row[],
  columns: readonly string[],
): Promise<void> {
  for (const row of rows) {
    const set: Row = {};
    for (const column of columns) set[column] = row[column] ?? null;
    await tx.query
      .updateTable(collection)
      .set(set)
      .where('id', '=', String(row.id))
      .execute();
  }
}

/**
 * The `lines` rule of a repair, with the rows of material: after the repair's own, the rows are checked (`deriveRepairStock`) and the
 * estimate of their value is counted in the cost of the repair, as `calculate_total_repair_cost` does (asset_repair.py:228).
 */
export function repairRulesWithStock(
  base: DocumentRules,
  deps: AssetStockRulesDeps,
): DocumentRules {
  return {
    ...base,
    lines: async (context, change) => {
      await base.lines?.(context, change);
      const { tx } = context;
      if (change.before && change.before.status !== 'draft') return;
      if (!(await deps.on(tx))) return;
      const sent = change.lines?.stockItems;
      const rows =
        sent ?? (change.id ? await readRepairStockRows(tx, change.id) : []);
      if (!rows.length) {
        change.values.consumedItemsCost = 0;
        return;
      }
      const header: Row = { ...(change.before ?? {}), ...change.values };
      const facts = await deriveRepairStock(
        tx,
        header,
        rows,
        await deps.booksOff(tx),
      );
      change.values.consumedItemsCost = facts.estimate;
      change.values.totalRepairCost = roundTo(
        numberOf(change.values.repairCost) + facts.estimate,
        await places(tx),
      );
    },
  };
}

/** Before the repair is approved: the rows again, as the cards and the stock are now; stored with what the rules named. */
export function repairBeforeWithStock(
  base: BeforeApprovalHook,
  deps: AssetStockRulesDeps,
): BeforeApprovalHook {
  return async (caller, step) => {
    await base(caller, step);
    const connection = deps.database();
    if (!(await deps.on(connection))) return;
    await connection.transaction(async (tx: DatabaseConnection) => {
      const head = await tx.query
        .selectFrom('assetRepairs')
        .selectAll()
        .where('id', '=', step.id)
        .executeTakeFirst<Row>();
      if (!head || head.status !== 'draft') return;
      const rows = await readRepairStockRows(tx, step.id);
      if (!rows.length) return;
      const facts = await deriveRepairStock(
        tx,
        head,
        rows,
        await deps.booksOff(tx),
      );
      await persist(tx, REPAIR_STOCK_COLLECTION, rows, [
        'itemName',
        'consumedQuantity',
        'valuationRate',
        'totalValue',
        'expenseAccount',
      ]);
      await tx.query
        .updateTable('assetRepairs')
        .set({
          consumedItemsCost: facts.estimate,
          totalRepairCost: roundTo(
            numberOf(head.repairCost) + facts.estimate,
            await places(tx),
          ),
        })
        .where('id', '=', step.id)
        .execute();
    });
  };
}

/** The `lines` rule of a capitalisation, with the rows of material: they are checked and their estimate is part of the total value. */
export function capitalizationRulesWithStock(
  base: DocumentRules,
  deps: AssetStockRulesDeps,
): DocumentRules {
  return {
    ...base,
    lines: async (context, change) => {
      await base.lines?.(context, change);
      const { tx } = context;
      if (change.before && change.before.status !== 'draft') return;
      if (!(await deps.on(tx))) return;
      const sent = change.lines?.stockItems;
      const rows =
        sent ??
        (change.id ? await readCapitalizationStockRows(tx, change.id) : []);
      const estimate = await deriveCapitalizationStock(tx, rows);
      const total = roundTo(
        numberOf(change.values.totalValue) + estimate,
        await places(tx),
      );
      change.values.stockItemsTotal = estimate;
      change.values.totalValue = total;
      change.values.targetIncomingRate = total;
    },
  };
}

/** Before the capitalisation is approved: the rows again, stored; the total value counts them. */
export function capitalizationBeforeWithStock(
  base: BeforeApprovalHook,
  deps: AssetStockRulesDeps,
): BeforeApprovalHook {
  return async (caller, step) => {
    // The rows count as a source: the base hook's own check asks the table.
    await base(caller, step);
    const connection = deps.database();
    if (!(await deps.on(connection))) return;
    await connection.transaction(async (tx: DatabaseConnection) => {
      const head = await tx.query
        .selectFrom('assetCapitalizations')
        .selectAll()
        .where('id', '=', step.id)
        .executeTakeFirst<Row>();
      if (!head || head.status !== 'draft') return;
      const rows = await readCapitalizationStockRows(tx, step.id);
      if (!rows.length) return;
      const estimate = await deriveCapitalizationStock(tx, rows);
      await persist(tx, CAPITALIZATION_STOCK_COLLECTION, rows, [
        'itemName',
        'stockQty',
        'stockUom',
        'valuationRate',
        'amount',
      ]);
      const total = roundTo(
        numberOf(head.assetItemsTotal) +
          numberOf(head.serviceItemsTotal) +
          estimate,
        await places(tx),
      );
      await tx.query
        .updateTable('assetCapitalizations')
        .set({
          stockItemsTotal: estimate,
          totalValue: total,
          targetIncomingRate: total,
        })
        .where('id', '=', step.id)
        .execute();
    });
  };
}
