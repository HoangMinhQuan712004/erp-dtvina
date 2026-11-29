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
    }),
  ),
});
const RunList = z
  .object({
    status: z
      .enum(['pending', 'running', 'done', 'partial', 'failed', 'cancelled'])
      .optional(),
    type: z.enum(['income', 'expense']).optional(),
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
        responses: { '200': dataResponse(RunView), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id: runId } = context.req.valid('param');
        await translate(() =>
          documents().assertCanView(callerOf(context), PROCESS_DEFERRED),
        );
        const row = await connection()
          .query.selectFrom('deferredRuns')
          .selectAll()
          .where('id', '=', runId)
          .executeTakeFirst<Record<string, unknown>>();
        if (!row)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'NOT_FOUND',
            domain: 'accounting',
            message: 'The run does not exist.',
          });
        return context.json({ data: view(row) });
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
