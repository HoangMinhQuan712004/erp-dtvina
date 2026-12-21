import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { JournalReferenceResolver } from '../accounting/journal-references.js';
import { ADVANCE_TABLE, advancePaidOf } from '../accounting/ledger-sql.js';
import { numberOf } from '../accounting/posting-math.js';
import { text } from '../accounting/records.js';

/**
 * Money a customer pays ahead against a sales order (docs/design/ban-hang-fields/dot-5-cong-no-thu-tien.md, 3; ERPNext
 * `advance_paid` of the Sales Order): the order registers as a payment reference, so a receipt may name it, and `salesOrders.advancePaid`
 * follows the advance ledger as the receipts are approved and cancelled. An invoice made from the order takes the money by itself
 * (`allocateAdvancesAutomatically`, the advance rows of the invoice).
 */
export const SALES_ORDER_TYPE = 'salesOrder';

/** Statuses of an order that was confirmed (the process engine's `approved` and everything after it). */
const CONFIRMED = ['approved', 'active', 'paused', 'completed', 'closed'];

export const salesOrderReference: JournalReferenceResolver = {
  async read(tx: DatabaseConnection, id: string) {
    const row = await tx.query
      .selectFrom('salesOrders')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<Record<string, unknown>>();
    if (!row) return null;
    return {
      kind: 'order' as const,
      number: text(row.number),
      approved: CONFIRMED.includes(String(row.status)),
      party: text(row.customer),
      fullyBilled: numberOf(row.progressInvoiced) >= 100,
      closed: row.status === 'closed',
      total: numberOf(row.baseGrandTotal),
      advancePaid: numberOf(row.advancePaid),
    };
  },
};

/** After a payment or a journal entry is posted or cancelled: the orders it was paid against read their advance again. */
export async function writeSalesAdvancePaid(
  tx: DatabaseConnection,
  voucher: { readonly type: string; readonly id: string },
): Promise<void> {
  if (voucher.type !== 'paymentEntry' && voucher.type !== 'journalEntry')
    return;
  const knex = await tx.client<Knex>();
  const rows = (await knex(ADVANCE_TABLE)
    .distinct('against_voucher_no')
    .where({
      voucher_type: voucher.type,
      voucher_no: voucher.id,
      against_voucher_type: SALES_ORDER_TYPE,
    })) as Record<string, unknown>[];
  for (const row of rows) {
    const id = String(row.against_voucher_no);
    await tx.query
      .updateTable('salesOrders')
      .set({ advancePaid: await advancePaidOf(tx, SALES_ORDER_TYPE, id) })
      .where('id', '=', id)
      .execute();
  }
}
