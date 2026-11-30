import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono } from 'hono';
import { z } from 'zod';

import { PROCESS_DEFERRED } from '../accounting/deferred-types.js';
import { numberOf } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import { documentServiceToken } from '../documents/service.js';
import { callerOf, translate } from './documents.js';

const tags = ['Accounting'];
const id = z.string().min(1).max(64);
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

/** A period a run booked: the invoice and row it belongs to, the period, the amount and the journal entry when it went through one. */
const BookedPeriod = z.object({
  voucherType: z.string(),
  voucherId: z.string(),
  voucherNumber: z.string().nullable(),
  itemName: z.string().nullable(),
  periodStart: z.string(),
  periodEnd: z.string(),
  bookedOn: z.string(),
  amount: z.number(),
  journalEntryId: z.string().nullable(),
  mode: z.string(),
});
const Id = z.object({ id }).strict();

/**
 * What the Process Deferred Accounting screen needs beyond `/api/documents` (B19, gd3-ngan-sach-phan-bo.md 3 and 7): the periods the
 * document booked, read from the markers of its approval. The document itself is read and written through `/api/documents`; ERPNext
 * has no run log (the document is the record). Mounting authenticates nothing: each route installs `auth.required()` and asks for its
 * own permission.
 */
export const accountingDeferredRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);

    router.get(
      '/accounting/processDeferred/:id/bookings',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The periods a Process Deferred Accounting booked',
        description:
          'The periods the approval of the document booked, with the invoice and the row of each, the amount and the journal entry when the booking went through one. 404 for an unknown document. Needs view of the document.',
        operationId: 'listProcessDeferredBookings',
        responses: {
          '200': dataResponse(z.object({ bookings: z.array(BookedPeriod) })),
          ...errors,
        },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id: processId } = context.req.valid('param');
        await translate(() =>
          documents().assertCanView(callerOf(context), PROCESS_DEFERRED),
        );
        // The document itself must be visible to the caller (data scope).
        await translate(() =>
          documents().get(callerOf(context), PROCESS_DEFERRED, processId),
        );
        const markers = await connection()
          .query.selectFrom('deferredBookings')
          .selectAll()
          .where('processId', '=', processId)
          .orderBy('voucherId')
          .orderBy('lineId')
          .orderBy('periodEnd')
          .limit(2000)
          .execute<Record<string, unknown>>();
        const numbers = new Map<string, string | null>();
        const names = new Map<string, string | null>();
        for (const [type, invoices, items] of [
          ['salesInvoice', 'salesInvoices', 'salesInvoiceItems'],
          ['purchaseInvoice', 'purchaseInvoices', 'purchaseInvoiceItems'],
        ] as const) {
          const own = markers.filter((marker) => marker.voucherType === type);
          if (!own.length) continue;
          const voucherIds = [...new Set(own.map((m) => String(m.voucherId)))];
          const lineIds = [...new Set(own.map((m) => String(m.lineId)))];
          for (const found of await connection()
            .query.selectFrom(invoices)
            .select(['id', 'number'])
            .where('id', 'in', voucherIds)
            .execute<Record<string, unknown>>())
            numbers.set(String(found.id), text(found.number));
          for (const found of await connection()
            .query.selectFrom(items)
            .select(['id', 'itemName'])
            .where('id', 'in', lineIds)
            .execute<Record<string, unknown>>())
            names.set(String(found.id), text(found.itemName));
        }
        return context.json({
          data: {
            bookings: markers.map((marker) => ({
              voucherType: String(marker.voucherType),
              voucherId: String(marker.voucherId),
              voucherNumber: numbers.get(String(marker.voucherId)) ?? null,
              itemName: names.get(String(marker.lineId)) ?? null,
              periodStart: dateText(marker.periodStart) ?? '',
              periodEnd: dateText(marker.periodEnd) ?? '',
              bookedOn: dateText(marker.bookedOn) ?? '',
              amount: numberOf(marker.amount),
              journalEntryId: text(marker.journalEntryId),
              mode: text(marker.mode) ?? 'ledger',
            })),
          },
        });
      },
    );

    return router;
  });
