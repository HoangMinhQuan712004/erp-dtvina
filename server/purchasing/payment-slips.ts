import type { DatabaseConnection } from '@nocobase/db';

import { text } from '../accounting/records.js';
import type { NumberingService } from '../numbering/service.js';
import { refuse, type Row } from './shared.js';

/**
 * Money paid at once on a voucher that is no payment entry still has its payment slip: each such charge line takes a number
 * from the payment entries' series when the voucher is confirmed (dot-4 mục 8, 3). The cash book records it. A line that
 * has one keeps it.
 */
export async function assignSlipNumbers(
  tx: DatabaseConnection,
  numbering: NumberingService,
  table: 'landedCostCharges' | 'purchaseReceiptCharges',
  rows: readonly Row[],
  date: string,
  unitId: string | null,
): Promise<void> {
  for (const row of rows) {
    if (!text(row.paymentSource) || text(row.paymentNumber)) continue;
    const plan = await numbering.plan(
      'paymentEntry',
      { paymentType: 'pay', postingDate: date, unitId },
      tx,
    );
    const { number } = await numbering.issueReserved(tx, plan);
    await tx.query
      .updateTable(table)
      .set({ paymentNumber: number })
      .where('id', '=', String(row.id))
      .execute();
  }
}

/** Whether a payment slip of a voucher already has this number. */
export async function slipNumberTaken(
  tx: DatabaseConnection,
  number: string,
): Promise<boolean> {
  for (const table of [
    'landedCostCharges',
    'purchaseReceiptCharges',
  ] as const) {
    const row = await tx.query
      .selectFrom(table)
      .select(['id'])
      .where('paymentNumber', '=', number)
      .executeTakeFirst();
    if (row) return true;
  }
  return false;
}

/** Money is recorded as paid at once only by whoever may make a payment (dot-4 2.6). */
export function refusePayment(
  charges: readonly Row[],
  canPay: boolean,
  field: (index: number) => string,
): void {
  if (canPay) return;
  const at = charges.findIndex((row) => text(row.paymentSource));
  if (at >= 0)
    refuse(
      'PURCHASING_LC_PAY_DENIED',
      'Without the right to pay money the charge stays owed.',
      field(at),
    );
}
