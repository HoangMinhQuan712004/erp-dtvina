import type { DatabaseConnection } from '@nocobase/db';

/** A share of one invoice's payment, with the payment request it pays when there is one. */
export interface RequestRef {
  readonly referenceDoctype: string;
  readonly referenceName: string;
  readonly allocatedAmount: number;
  readonly paymentRequest?: string;
}

interface Asked {
  readonly id: string;
  readonly referenceName: string;
  readonly outstandingAmount: unknown;
}

/**
 * Names the approved payment requests a supplier payment settles, oldest first (ERPNext fills `payment_request` on the
 * reference rows the same way): without the name the request would stay unpaid after the money went out. An amount larger
 * than what a request still asks is split, the rest paying the invoice without a request.
 */
export async function withPaymentRequests(
  db: DatabaseConnection,
  rows: readonly RequestRef[],
): Promise<RequestRef[]> {
  const invoices = rows
    .filter((row) => row.referenceDoctype === 'purchaseInvoice')
    .map((row) => row.referenceName);
  if (!invoices.length) return [...rows];
  const asked = await db.query
    .selectFrom('paymentRequests')
    .select(['id', 'referenceName', 'outstandingAmount'])
    .where('referenceDoctype', '=', 'purchaseInvoice')
    .where('referenceName', 'in', invoices)
    .where('paymentRequestType', '=', 'outward')
    .where('status', 'in', ['approved', 'active'])
    .orderBy('createdAt', 'asc')
    .execute<Asked>();
  const places = 1e6;
  return rows.flatMap((row) => {
    let rest = row.allocatedAmount;
    const made: RequestRef[] = [];
    for (const request of asked) {
      if (request.referenceName !== row.referenceName) continue;
      const share = Math.min(rest, Number(request.outstandingAmount ?? 0));
      if (share <= 0) continue;
      made.push({ ...row, allocatedAmount: share, paymentRequest: request.id });
      rest = Math.round((rest - share) * places) / places;
    }
    if (rest > 0 || !made.length) made.push({ ...row, allocatedAmount: rest });
    return made;
  });
}
