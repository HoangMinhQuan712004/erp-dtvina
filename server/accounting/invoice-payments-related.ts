import type { DatabaseConnection } from '@nocobase/db';

import type { RelatedHook } from '../documents/service.js';
import { PAYMENT_TYPE } from './payment-types.js';

type Row = Record<string, unknown>;

/** The most payments one invoice lists under "Liên quan" (the page's own cap is the same order of size). */
const CAP = 100;

/**
 * "Liên quan" of an invoice: the payment entries that name it in their reference rows (ERPNext `Payment Entry Reference`,
 * `reference_doctype` and `reference_name`). A payment is made against an invoice by that row, not by a chain link, so without
 * this the "Thanh toán" tab of a paid invoice read 0 and listed nothing. Shown only (`DocumentService.useRelated`): they never
 * stop the invoice from being cancelled, the payment's own unreconcile and cancel rules do. A cancelled payment is left out.
 */
export function invoicePaymentsRelated(
  referenceType: 'salesInvoice' | 'purchaseInvoice',
): RelatedHook {
  return async (tx: DatabaseConnection, id: string) => {
    const references = await tx.query
      .selectFrom('paymentEntryReferences')
      .select(['documentId'])
      .where('referenceDoctype', '=', referenceType)
      .where('referenceName', '=', id)
      .limit(CAP)
      .execute<Row>();
    const ids = [
      ...new Set(
        references
          .map((row) => row.documentId)
          .filter((value): value is string => typeof value === 'string'),
      ),
    ];
    if (!ids.length) return {};
    const live = await tx.query
      .selectFrom('paymentEntries')
      .select(['id'])
      .where('id', 'in', ids)
      .where('status', '!=', 'cancelled')
      .orderBy('createdAt')
      .execute<Row>();
    return {
      descendants: live.map((row) => ({
        type: PAYMENT_TYPE,
        id: String(row.id),
      })),
    };
  };
}
