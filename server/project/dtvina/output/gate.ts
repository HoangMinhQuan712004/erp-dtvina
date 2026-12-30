import type { DatabaseConnection } from '@nocobase/db';

import { AccountingError } from '../../../accounting/errors.js';
import { text } from '../../../accounting/records.js';
import {
  numberOf,
  readOrder,
  type Row,
} from '../../../manufacturing/material-common.js';
import { nothingIssued } from './material.js';

/**
 * Finished goods made of material that never left the warehouse. The core refuses them too, but by the stock of the workshop, item
 * by item; this says why first. A paper with less material than the BOM is the person's to judge, so it is left to the core.
 */
export async function checkIssued(
  tx: DatabaseConnection,
  entryId: string,
): Promise<void> {
  const entry = await tx.query
    .selectFrom('manufactureEntries')
    .select(['workOrderId'])
    .where('id', '=', entryId)
    .executeTakeFirst<Row>();
  const workOrderId = text(entry?.workOrderId);
  if (!workOrderId) return;
  const used = await tx.query
    .selectFrom('manufactureEntryItems')
    .select(['qty'])
    .where('documentId', '=', entryId)
    .execute<Row>();
  if (!used.some((row) => numberOf(row.qty) > 0)) return;
  const order = await readOrder(tx, workOrderId);
  if (!nothingIssued(order)) return;
  throw new AccountingError(
    'ACCOUNTING_DTV_ENTRY_NO_MATERIAL',
    'No material was issued to this work order.',
    undefined,
    { number: text(order.head.number) ?? '' },
  );
}
