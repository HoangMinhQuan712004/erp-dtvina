import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { PLE_TABLE } from '../accounting/ledger-sql.js';
import { flag, text } from '../accounting/records.js';
import { approvedReturnNumbers } from './returns.js';
import { refuse, type Row } from './shared.js';

/**
 * An invoice with a return stays; a return whose credit was taken off another document stays until that is undone
 * (dot-4 1.7). Run before anything lets the allocations go.
 */
export async function assertReturnCancel(
  tx: DatabaseConnection,
  record: Row,
): Promise<void> {
  const id = String(record.id);
  if (!flag(record.isReturn)) {
    const returns = await approvedReturnNumbers(tx, 'purchaseInvoice', id);
    if (returns.length) {
      const list = returns.join(', ');
      refuse(
        'PURCHASING_PI_HAS_RETURN',
        `There is already a return ${list}.`,
        undefined,
        { list },
      );
    }
    return;
  }
  if (!text(record.returnBooking)) return;
  const knex = await tx.client<Knex>();
  const used: Row[] = await knex(PLE_TABLE)
    .where({ against_voucher_no: id, delinked: false })
    .whereNot('voucher_no', id)
    .select('voucher_type', 'voucher_no');
  if (!used.length) return;
  const numbers = (
    await tx.query
      .selectFrom('docRegistry')
      .select(['number'])
      .where(
        'recordId',
        'in',
        used.map((row) => String(row.voucher_no)),
      )
      .execute<Row>()
  ).map((row) => String(row.number));
  const list = [...new Set(numbers)].join(', ');
  refuse(
    'PURCHASING_RETURN_CREDIT_USED',
    `The amount owed back was taken off ${list}.`,
    undefined,
    { list },
  );
}
