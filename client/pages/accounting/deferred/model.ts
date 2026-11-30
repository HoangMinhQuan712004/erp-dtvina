/** What the deferral screens read from the server (B19): the document type and the periods a Process Deferred Accounting booked. Pure, so the tests hold it. */

export const PROCESS_DEFERRED_TYPE = 'processDeferredAccounting';

/** A period a document booked, with the invoice's number and the row's item (`processDeferred/:id/bookings`). */
export interface RunBooking {
  readonly voucherType: 'salesInvoice' | 'purchaseInvoice';
  readonly voucherId: string;
  readonly voucherNumber: string | null;
  readonly itemName: string | null;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly bookedOn: string;
  readonly amount: number;
  readonly journalEntryId: string | null;
  readonly mode: string;
}
