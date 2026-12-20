import type { DatabaseConnection } from '@nocobase/db';

import { AccountingError } from '../accounting/errors.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import { text } from '../accounting/records.js';

type Row = Record<string, unknown>;

/** The statuses a work order counts for its sales order: ERPNext `docstatus = 1` (work_order status.py:538 `update_work_order_qty_in_so`). */
const SUBMITTED = ['approved', 'active', 'paused', 'completed', 'closed'];

/**
 * What the work orders of one line of a sales order bring: for each submitted order the larger of what it made and what it asked less
 * the process loss; a closed order only what it made (`qty_against_sales_order`, work_order/services/status.py:631). Written on the
 * sales order's line as `workOrderQty` (sales_order_item.json:722). `producedQty` of the line is what the orders have made
 * (:777), the quantity the line's own screens read.
 */
export async function refreshSalesOrderLine(
  tx: DatabaseConnection,
  lineId: string | null,
): Promise<void> {
  if (!lineId) return;
  const orders = await tx.query
    .selectFrom('workOrders')
    .select(['qty', 'producedQty', 'processLossQty', 'status'])
    .where('salesOrderLineId', '=', lineId)
    .where('status', 'in', SUBMITTED)
    .execute<Row>();
  let asked = 0;
  let made = 0;
  for (const order of orders) {
    const produced = numberOf(order.producedQty);
    const output =
      order.status === 'closed'
        ? produced
        : Math.max(
            produced,
            numberOf(order.qty) - numberOf(order.processLossQty),
          );
    asked += output;
    made += produced;
  }
  await tx.query
    .updateTable('salesOrderItems')
    .set({ workOrderQty: roundTo(asked, 9), producedQty: roundTo(made, 9) })
    .where('id', '=', lineId)
    .execute();
}

/** `validate_cancel` (work_order.py:1055): nothing was issued for it and nothing made, or the paper below is cancelled first. */
async function assertNothingDone(
  tx: DatabaseConnection,
  id: string,
): Promise<void> {
  const head = await tx.query
    .selectFrom('workOrders')
    .select([
      'producedQty',
      'materialTransferredForManufacturing',
      'additionalTransferredQty',
    ])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  const issued = await tx.query
    .selectFrom('workOrderItems')
    .select(['transferredQty'])
    .where('documentId', '=', id)
    .where('transferredQty', '>', 0)
    .executeTakeFirst<Row>();
  if (
    numberOf(head?.producedQty) > 0 ||
    numberOf(head?.materialTransferredForManufacturing) > 0 ||
    numberOf(head?.additionalTransferredQty) > 0 ||
    issued
  )
    throw new AccountingError(
      'ACCOUNTING_MFG_WO_HAS_ENTRIES',
      'Cannot cancel: materials were already issued or goods already made for this work order. Cancel those papers first.',
    );
}

/**
 * What a step of a work order does in its transaction (work_order.py `on_submit` 747, `on_cancel` 761, `on_close_or_cancel`): approving,
 * cancelling and closing each bring the quantity of the sales order's line up to date; cancelling first checks that nothing was issued
 * or made. The sales order's line is recomputed from all its work orders, so a repeated call changes nothing.
 */
export async function workOrderStep(
  tx: DatabaseConnection,
  step: {
    readonly id: string;
    readonly transition: string;
    readonly to: string;
    readonly actorId?: string;
  },
): Promise<void> {
  if (step.transition === 'cancel') await assertNothingDone(tx, step.id);
  const head = await tx.query
    .selectFrom('workOrders')
    .select(['salesOrderLineId'])
    .where('id', '=', step.id)
    .executeTakeFirst<Row>();
  await refreshSalesOrderLine(tx, text(head?.salesOrderLineId));
}

/** The one thing a person still types on an approved order that moves a figure: the extra cost (`total_operating_cost`, operations.py:78). */
export async function workOrderAfterApproval(
  tx: DatabaseConnection,
  change: { readonly id: string; readonly changed: readonly string[] },
): Promise<void> {
  if (!change.changed.includes('additionalOperatingCost')) return;
  const head = await tx.query
    .selectFrom('workOrders')
    .select([
      'plannedOperatingCost',
      'actualOperatingCost',
      'additionalOperatingCost',
    ])
    .where('id', '=', change.id)
    .executeTakeFirst<Row>();
  if (!head) return;
  const variable =
    numberOf(head.actualOperatingCost) || numberOf(head.plannedOperatingCost);
  await tx.query
    .updateTable('workOrders')
    .set({
      totalOperatingCost: roundTo(
        numberOf(head.additionalOperatingCost) + variable,
        9,
      ),
    })
    .where('id', '=', change.id)
    .execute();
}
