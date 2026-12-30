import type { DatabaseConnection } from '@nocobase/db';

import { companyToday } from '../../../accounting/company-today.js';
import { AccountingError } from '../../../accounting/errors.js';
import { numberOf } from '../../../accounting/posting-math.js';
import { dateText, text } from '../../../accounting/records.js';
import type { DocumentRules } from '../../../documents/rules.js';
import { DocumentError } from '../../../documents/values.js';
import { INSPECTION_DEFECTS, WAIVER } from './types.js';

type Row = Record<string, unknown>;

/** The states of a work order that has something to inspect. */
export const INSPECTED_ORDERS = ['approved', 'active', 'paused', 'completed'];

const invalid = (field: string, message: string): DocumentError =>
  new DocumentError('INVALID_VALUE', message, field);

async function orderOf(tx: DatabaseConnection, id: string): Promise<Row> {
  const order = await tx.query
    .selectFrom('workOrders')
    .select(['number', 'status', 'itemId'])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!order || !INSPECTED_ORDERS.includes(String(order.status)))
    throw new AccountingError(
      'ACCOUNTING_DTV_KCS_ORDER',
      'The work order is not in production.',
      'workOrderId',
      { number: text(order?.number) ?? '' },
    );
  return order;
}

/** Every save is checked whole, so a draft can always be confirmed. */
export const inspectionRules = (): DocumentRules => ({
  async lines({ tx }, { id, before, values, lines }) {
    for (const name of WAIVER) delete values[name];
    const now: Row = { ...before, ...values };
    const workOrderId = text(now.workOrderId);
    // The framework says that it is required.
    if (!workOrderId) return;
    const order = await orderOf(tx, workOrderId);
    values.itemId = text(order.itemId);

    const operationId = text(now.operationId);
    if (operationId) {
      const step = await tx.query
        .selectFrom('workOrderOperations')
        .select(['id'])
        .where('documentId', '=', workOrderId)
        .where('operationId', '=', operationId)
        .executeTakeFirst<Row>();
      if (!step)
        throw invalid('operationId', 'The work order has no such operation.');
    }
    if ((dateText(now.inspectedOn) ?? '') > companyToday())
      throw invalid('inspectedOn', 'The day of the check is still to come.');

    const checked = numberOf(now.checkedQty);
    const failed = numberOf(now.failedQty);
    if (!(checked > 0))
      throw invalid('checkedQty', 'The quantity checked must be above 0.');
    if (failed > checked)
      throw invalid('failedQty', 'More failed than were checked.');
    values.failedQty = failed;
    values.passedQty = checked - failed;

    if (now.result !== 'fail' && !failed) return;
    // An edit of the head alone sends no lines: the stored ones stand.
    const defects =
      lines?.defects ??
      (id
        ? await tx.query
            .selectFrom(INSPECTION_DEFECTS)
            .select(['id'])
            .where('documentId', '=', id)
            .limit(1)
            .execute<Row>()
        : []);
    if (!defects.length)
      throw new AccountingError(
        'ACCOUNTING_DTV_KCS_NO_DEFECT',
        'Say at least one defect.',
        'defects',
      );
  },
});
