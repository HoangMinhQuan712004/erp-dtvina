import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { runDeferredJob } from '../accounting/deferred-auto.js';
import { deferredBookingToken } from '../accounting/deferred-booking.js';
import { planPeriods, planSettings } from '../accounting/deferred-plan.js';
import { PROCESS_DEFERRED } from '../accounting/deferred-types.js';
import { numberOf } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import {
  claimReceipt,
  finishReceipt,
  markReplayed,
  operationReceipt,
  receiptCall,
  releaseReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { callerOf, translate } from './documents.js';

const tags = ['Accounting'];
const id = z.string().min(1).max(64);
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

const Voucher = z
  .object({
    voucherType: z.enum(['salesInvoice', 'purchaseInvoice']),
    voucherId: id,
  })
  .strict();
const Periods = z.array(
  z.object({
    periodStart: z.string(),
    periodEnd: z.string(),
    bookedOn: z.string(),
    amount: z.number(),
    processId: z.string().nullable(),
    journalEntryId: z.string().nullable(),
    mode: z.string(),
  }),
);
const Schedule = z.object({
  rows: z.array(
    z.object({
      lineId: z.string(),
      itemName: z.string().nullable(),
      serviceStartDate: z.string().nullable(),
      serviceEndDate: z.string().nullable(),
      serviceStopDate: z.string().nullable(),
      holdingAccount: z.string().nullable(),
      total: z.number(),
      booked: z.number(),
      remaining: z.number(),
      periods: Periods,
      /** The periods still to book, worked out as the next runs will (`deferred-plan.ts`). */
      planned: z.array(
        z.object({
          periodStart: z.string(),
          periodEnd: z.string(),
          amount: z.number(),
        }),
      ),
    }),
  ),
});
const RunList = z
  .object({
    status: z
      .enum(['pending', 'running', 'done', 'partial', 'failed', 'cancelled'])
      .optional(),
    type: z.enum(['income', 'expense']).optional(),
    /** The Process Deferred Accounting document the runs belong to (the run its page shows). */
    processId: z.string().min(1).max(64).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();
const RunView = z.object({
  id: z.string(),
  source: z.string(),
  type: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  processId: z.string().nullable(),
  status: z.string(),
  booked: z.number(),
  errors: z.array(z.record(z.string(), z.unknown())),
  notes: z.string().nullable(),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
});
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
const RunDetail = RunView.extend({ bookings: z.array(BookedPeriod) });
const Id = z.object({ id }).strict();
const Swept = z.object({
  claimed: z.number(),
  booked: z.number(),
  failed: z.number(),
});

const parseErrors = (value: unknown): Record<string, unknown>[] => {
  if (typeof value !== 'string' || !value) return [];
  try {
    const found = JSON.parse(value) as unknown;
    return Array.isArray(found) ? (found as Record<string, unknown>[]) : [];
  } catch {
    return [];
  }
};
const iso = (value: unknown): string => new Date(value as string).toISOString();

/**
 * What the deferral screens need beyond `/api/documents` (B19, gd3-ngan-sach-phan-bo.md 3 and 7): the schedule of an invoice (what each
 * deferred row has booked and what is left), the list of runs of the hourly job and of the runs made by hand with the rows that failed, and
 * the "run now" of the job. The document Process Deferred Accounting itself is read and written through `/api/documents`. Mounting
 * authenticates nothing: each route installs `auth.required()` and asks for its own permission.
 */
export const accountingDeferredRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);

    const need = async (context: Context, action: 'create'): Promise<void> => {
      const caller = callerOf(context);
      const found = app.container
        .resolve(documentRegistryToken)
        .get(PROCESS_DEFERRED);
      if (
        !found ||
        (await documents().roleScope(caller, found, action)) === false
      )
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: 'accounting',
          message: `You may not ${action} ${PROCESS_DEFERRED}.`,
        });
    };

    router.get(
      '/accounting/deferredSchedule',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The deferral schedule of an invoice',
        description:
          'For each deferred row of an approved sales or purchase invoice: the service dates, the holding account, the net amount in the company currency, what the deferral runs have booked so far (the periods, each with the day it was booked, the run and the journal entry when it was booked through one), and what is left. Empty for an invoice with no deferred rows. Needs view of the invoice (and its data scope).',
        operationId: 'getDeferredSchedule',
        responses: { '200': dataResponse(Schedule), ...errors },
      }),
      apiValidator('query', Voucher),
      async (context) => {
        const query = context.req.valid('query');
        const caller = callerOf(context);
        await translate(() =>
          documents().assertCanView(caller, query.voucherType),
        );
        await translate(() =>
          documents().get(caller, query.voucherType, query.voucherId),
        );
        const sales = query.voucherType === 'salesInvoice';
        const flagColumn = sales
          ? 'enableDeferredRevenue'
          : 'enableDeferredExpense';
        const accountColumn = sales
          ? 'deferredRevenueAccount'
          : 'deferredExpenseAccount';
        const db = connection();
        const rows = await db.query
          .selectFrom(sales ? 'salesInvoiceItems' : 'purchaseInvoiceItems')
          .selectAll()
          .where('documentId', '=', query.voucherId)
          .where(flagColumn, '=', true)
          .orderBy('sort')
          .orderBy('id')
          .execute<Record<string, unknown>>();
        const markers = rows.length
          ? await db.query
              .selectFrom('deferredBookings')
              .selectAll()
              .where('voucherType', '=', query.voucherType)
              .where('voucherId', '=', query.voucherId)
              .orderBy('periodEnd')
              .execute<Record<string, unknown>>()
          : [];
        const plan = rows.length ? await planSettings(db) : undefined;
        return context.json({
          data: {
            rows: rows.map((row) => {
              const periods = markers
                .filter((marker) => marker.lineId === row.id)
                .map((marker) => ({
                  periodStart: dateText(marker.periodStart) ?? '',
                  periodEnd: dateText(marker.periodEnd) ?? '',
                  bookedOn: dateText(marker.bookedOn) ?? '',
                  amount: numberOf(marker.amount),
                  processId: text(marker.processId),
                  journalEntryId: text(marker.journalEntryId),
                  mode: text(marker.mode) ?? 'ledger',
                }));
              const booked = periods.reduce(
                (sum, period) => sum + period.amount,
                0,
              );
              const total = numberOf(row.baseNetAmount);
              const start = dateText(row.serviceStartDate);
              const end = dateText(row.serviceEndDate);
              const planned =
                plan && start && end
                  ? planPeriods(
                      {
                        facts: {
                          serviceStartDate: start,
                          serviceEndDate: end,
                          serviceStopDate: dateText(row.serviceStopDate),
                          baseNetAmount: total,
                          netAmount: numberOf(row.netAmount),
                        },
                        bookedUntil:
                          periods.reduce<string | null>(
                            (latest, period) =>
                              !latest || period.periodEnd > latest
                                ? period.periodEnd
                                : latest,
                            null,
                          ),
                        booked,
                      },
                      plan,
                    )
                  : [];
              return {
                lineId: String(row.id),
                itemName: text(row.itemName),
                serviceStartDate: dateText(row.serviceStartDate),
                serviceEndDate: dateText(row.serviceEndDate),
                serviceStopDate: dateText(row.serviceStopDate),
                holdingAccount: text(row[accountColumn]),
                total,
                booked,
                remaining: Math.round((total - booked) * 1e9) / 1e9,
                periods,
                planned,
              };
            }),
          },
        });
      },
    );

    const view = (row: Record<string, unknown>) => ({
      id: String(row.id),
      source: String(row.source),
      type: String(row.type),
      startDate: dateText(row.startDate) ?? '',
      endDate: dateText(row.endDate) ?? '',
      processId: text(row.processId),
      status: String(row.status),
      booked: numberOf(row.booked),
      errors: parseErrors(row.errors),
      notes: text(row.notes),
      startedAt: iso(row.startedAt),
      finishedAt: row.finishedAt ? iso(row.finishedAt) : null,
    });

    router.get(
      '/accounting/deferredRuns',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The deferral runs',
        description:
          'The runs of the hourly job and the runs made by hand, newest first: the type, the period, the Process Deferred Accounting document, how many periods were booked, the status (`running`, `done`, `partial` when some rows could not be booked, `failed` when the whole run failed and the next tick takes it again, `cancelled`) and the rows that failed with the reason. Needs view of Process Deferred Accounting.',
        operationId: 'listDeferredRuns',
        responses: { '200': dataResponse(z.array(RunView)), ...errors },
      }),
      apiValidator('query', RunList),
      async (context) => {
        const query = context.req.valid('query');
        await translate(() =>
          documents().assertCanView(callerOf(context), PROCESS_DEFERRED),
        );
        let select = connection().query.selectFrom('deferredRuns').selectAll();
        if (query.status) select = select.where('status', '=', query.status);
        if (query.type) select = select.where('type', '=', query.type);
        if (query.processId)
          select = select.where('processId', '=', query.processId);
        const rows = await select
          .orderBy('startedAt', 'desc')
          .orderBy('id')
          .limit(query.limit)
          .offset(query.offset)
          .execute<Record<string, unknown>>();
        return context.json({ data: rows.map(view) });
      },
    );

    router.get(
      '/accounting/deferredRuns/:id',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'One deferral run',
        description:
          'A run with the rows that failed (the invoice, the row, the period and the reason). 404 for an unknown run. Needs view of Process Deferred Accounting.',
        operationId: 'getDeferredRun',
        responses: { '200': dataResponse(RunDetail), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id: runId } = context.req.valid('param');
        await translate(() =>
          documents().assertCanView(callerOf(context), PROCESS_DEFERRED),
        );
        // The id of a run, or the id of its Process Deferred Accounting document (what the document's page knows).
        const row =
          (await connection()
            .query.selectFrom('deferredRuns')
            .selectAll()
            .where('id', '=', runId)
            .executeTakeFirst<Record<string, unknown>>()) ??
          (await connection()
            .query.selectFrom('deferredRuns')
            .selectAll()
            .where('processId', '=', runId)
            .executeTakeFirst<Record<string, unknown>>());
        if (!row)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'NOT_FOUND',
            domain: 'accounting',
            message: 'The run does not exist.',
          });
        // The periods this run's document booked, newest invoice first: what the run made, for its page.
        const processId = text(row.processId);
        const markers = processId
          ? await connection()
              .query.selectFrom('deferredBookings')
              .selectAll()
              .where('processId', '=', processId)
              .orderBy('voucherId')
              .orderBy('lineId')
              .orderBy('periodEnd')
              .limit(2000)
              .execute<Record<string, unknown>>()
          : [];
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
            ...view(row),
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

    router.post(
      '/accounting/deferredRuns/sweep',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Run the deferral job now',
        description:
          'Does what the hourly job does, for the months that have ended and are not booked yet: one Process Deferred Accounting for each (type, month), made and approved as the company person (the job does nothing when Accounts Settings turn the automatic booking off). The answer counts the runs claimed, the periods booked and the runs that failed as a whole. Running it twice books nothing twice. Needs create of Process Deferred Accounting.' +
          RECEIPT_NOTE,
        operationId: 'sweepDeferredRuns',
        responses: {
          '200': dataResponse(Swept),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      async (context) => {
        const caller = callerOf(context);
        await need(context, 'create');
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const call = receiptCall(receipt, {
          operation: 'accounting.deferredSweep',
          input: {},
          authorize: () => need(context, 'create'),
        })!;
        const db = connection();
        const claim = await claimReceipt<z.infer<typeof Swept>>(db, call);
        if (!claim.owned) {
          markReplayed(context, receipt);
          return context.json({ data: claim.value });
        }
        try {
          const done = await translate(() =>
            runDeferredJob({
              database: connection,
              documents,
              booking: () => app.container.resolve(deferredBookingToken),
              callerFor: () => caller,
              asCaller: caller,
            }),
          );
          await finishReceipt(db, call, done);
          return context.json({ data: done });
        } catch (error) {
          await releaseReceipt(db, call).catch(() => undefined);
          throw error;
        }
      },
    );

    return router;
  });
