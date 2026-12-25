import { today } from '../../accounting/invoices/draft.js';
import { textOf } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';

/**
 * What a person reads a quotation as. `approved` with no order is open ("Mở"); the engine's `active` is a partly ordered one and
 * `completed` a fully ordered one; lost and expired are flags the server keeps apart from the process.
 */
export type QuotationShown =
  | 'draft'
  | 'review'
  | 'returned'
  | 'cancelled'
  | 'open'
  | 'partlyOrdered'
  | 'ordered'
  | 'lost'
  | 'expired'
  | 'superseded';

export function quotationShown(source: object): QuotationShown {
  const record = source as {
    readonly status?: unknown;
    readonly isLost?: unknown;
    readonly isExpired?: unknown;
    readonly isSuperseded?: unknown;
    readonly validTill?: unknown;
  };
  const status = textOf(record.status ?? 'draft');
  if (status === 'cancelled') return 'cancelled';
  if (
    record.isSuperseded === true &&
    (status === 'approved' || status === 'active')
  )
    return 'superseded';
  if (record.isLost === true && (status === 'approved' || status === 'active'))
    return 'lost';
  // By the day too: the nightly job that sets the flag may not have run yet.
  const last = textOf(record.validTill).slice(0, 10);
  if (status === 'approved')
    return record.isExpired === true || (last !== '' && last < today())
      ? 'expired'
      : 'open';
  if (status === 'active') return 'partlyOrdered';
  if (status === 'completed') return 'ordered';
  return status as QuotationShown;
}

/** What a person reads a sales order as, from its status and what was delivered and invoiced. */
export type OrderShown =
  | 'draft'
  | 'review'
  | 'returned'
  | 'cancelled'
  | 'paused'
  | 'closed'
  | 'toDeliver'
  | 'toBill'
  | 'toDeliverAndBill'
  | 'completed';

export function orderShown(source: object): OrderShown {
  const record = source as {
    readonly status?: unknown;
    readonly progressDelivered?: unknown;
    readonly progressInvoiced?: unknown;
    readonly skipDeliveryNote?: unknown;
  };
  const status = textOf(record.status ?? 'draft');
  if (status === 'completed') return 'completed';
  if (status !== 'approved' && status !== 'active') return status as OrderShown;
  const delivered =
    record.skipDeliveryNote === true || numberOf(record.progressDelivered) >= 100;
  const invoiced = numberOf(record.progressInvoiced) >= 100;
  if (delivered && invoiced) return 'completed';
  if (delivered) return 'toBill';
  return invoiced ? 'toDeliver' : 'toDeliverAndBill';
}

/** What a person reads a delivery note as: its status, then how far it is invoiced (`progressInvoiced`). */
export type DeliveryShown =
  | 'draft'
  | 'review'
  | 'returned'
  | 'cancelled'
  | 'return'
  | 'goodsReturned'
  | 'toBill'
  | 'partlyBilled'
  | 'completed';

export function deliveryShown(source: object): DeliveryShown {
  const record = source as {
    readonly status?: unknown;
    readonly isReturn?: unknown;
    readonly progressInvoiced?: unknown;
    readonly progressReturned?: unknown;
  };
  const status = textOf(record.status ?? 'draft');
  if (status !== 'approved' && status !== 'active' && status !== 'completed')
    return status as DeliveryShown;
  if (record.isReturn === true) return 'return';
  // Every row came back (Bán hàng dot 4): the source note is "Đã trả hàng", whatever its invoice says.
  if (numberOf(record.progressReturned) >= 100) return 'goodsReturned';
  const billed = numberOf(record.progressInvoiced);
  if (status === 'completed' || billed >= 100) return 'completed';
  return billed > 0 ? 'partlyBilled' : 'toBill';
}
