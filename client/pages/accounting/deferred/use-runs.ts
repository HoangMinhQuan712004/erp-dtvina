import { useListData } from '#hooks/use-list-data';

import type { RunBooking } from './model.js';

/**
 * The periods a Process Deferred Accounting booked (`GET /api/accounting/processDeferred/:id/bookings`). Read only while `enabled`
 * (an approved or cancelled document); it reads again when a document or an invoice changes, so a booking that finishes in the
 * background shows without a reload.
 */
export function useProcessBookings(
  id: string,
  enabled: boolean,
): {
  readonly bookings: readonly RunBooking[] | undefined;
  readonly loading: boolean;
  readonly failed: boolean;
} {
  const read = useListData<{ data: { bookings: RunBooking[] } }>(
    `accounting/processDeferred/${encodeURIComponent(id)}/bookings`,
    {
      active: enabled && Boolean(id),
      scopes: [
        'documents/processDeferredAccounting',
        'documents/salesInvoice',
        'documents/purchaseInvoice',
      ],
    },
  );
  return {
    bookings: read.data?.data.bookings,
    loading: read.loading,
    failed: Boolean(read.error),
  };
}
