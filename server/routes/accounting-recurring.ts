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

import { autoRepeatServiceToken } from '../accounting/auto-repeat-service.js';
import {
  defaultBankCashAccount,
  fillFromTemplate,
  JOURNAL_TEMPLATE_TYPE,
} from '../accounting/journal-template.js';
import { todayOf } from '../accounting/invoice-build.js';
import { dateText, flag, text } from '../accounting/records.js';
import { billingHeatmap } from '../accounting/subscription-heatmap.js';
import { subscriptionServiceToken } from '../accounting/subscription-service.js';
import { cycleOf, type GenerateAt } from '../accounting/subscription.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { callerOf, translate } from './documents.js';

const tags = ['Accounting'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
const Id = z.object({ id: z.string().min(1).max(64) }).strict();
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const Row = z.record(z.string(), z.unknown());

/**
 * The routes of the recurring part of the accounting module (B14): the journal entry template's "From Template", the auto repeat's
 * schedule and run log, and the subscription's cancel, restart, force fetch, process and run log. Mounting
 * authenticates nothing: each route installs `auth.required()` and asks the document service for the scope of the type it works on
 * (`view` to read, `update` to act, and `create` of the entry for the template's fill).
 */
export const accountingRecurringRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();

    /** 403 `ACTION_DENIED` unless the caller has `action` on `typeKey`; then 404 unless the record can be seen. */
    const may = async (
      context: Context,
      typeKey: string,
      action: 'view' | 'update' | 'create',
      id?: string,
    ): Promise<void> => {
      const caller = callerOf(context);
      const type = app.container.resolve(documentRegistryToken).get(typeKey);
      const documents = app.container.resolve(documentServiceToken);
      if (!type || (await documents.roleScope(caller, type, action)) === false)
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: 'accounting',
          message: `You may not ${action} ${typeKey}.`,
        });
      if (id) await translate(() => documents.get(caller, typeKey, id));
    };

    // ---- The journal entry template -------------------------------------------------------------------------------------

    router.get(
      '/accounting/journalEntryTemplates/defaultAccount',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The default bank or cash account for a template row',
        description:
          "`get_default_bank_cash_account`: the company's default bank (or cash) account, else the only active ledger account of that type; `null` when there is none or several. The template's screen adds this row when the entry type is a bank or cash entry. Needs view of the journal entry template.",
        operationId: 'journalTemplateDefaultAccount',
        responses: {
          '200': dataResponse(z.object({ account: z.string().nullable() })),
          ...errors,
        },
      }),
      apiValidator('query', z.object({ accountType: z.enum(['bank', 'cash']) }).strict()),
      async (context) => {
        await may(context, JOURNAL_TEMPLATE_TYPE, 'view');
        const { accountType } = context.req.valid('query');
        const account = await defaultBankCashAccount(connection(), accountType);
        return context.json({ data: { account } });
      },
    );

    router.get(
      '/accounting/journalEntryTemplates/:id/fill',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Fill a journal entry from a template',
        description:
          '"From Template" of the journal entry: the entry type, `isOpening`, `multiCurrency`, `fromTemplate` and the account rows (account, party type, party, cost centre, project) of the template, to be saved through `POST /api/documents/journalEntry` like any entry; nothing is saved here, so every rule of an entry applies to what comes out. Needs view of the template and create of the journal entry.',
        operationId: 'fillJournalEntryFromTemplate',
        responses: {
          '200': dataResponse(z.object({ values: Row, lines: z.object({ accounts: z.array(Row) }) })),
          ...errors,
        },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id } = context.req.valid('param');
        await may(context, JOURNAL_TEMPLATE_TYPE, 'view', id);
        await may(context, 'journalEntry', 'create');
        const filled = await fillFromTemplate(connection(), id);
        if (!filled)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'NOT_FOUND',
            domain: 'accounting',
            message: 'The template does not exist.',
          });
        return context.json({ data: filled });
      },
    );

    // ---- The auto repeat -----------------------------------------------------------------------------------------------

    router.get(
      '/accounting/autoRepeats/:id/schedule',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The dates an auto repeat will make a document on',
        description:
          '`get_auto_repeat_schedule`: every date from the start to the end date, or only the next date when there is no end date. Needs view of the record.',
        operationId: 'autoRepeatSchedule',
        responses: { '200': dataResponse(z.array(z.object({ scheduledDate: DATE }))), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id } = context.req.valid('param');
        await may(context, 'autoRepeat', 'view', id);
        const dates = await app.container
          .resolve(autoRepeatServiceToken)
          .scheduleDates(id);
        return context.json({
          data: (dates ?? []).map((scheduledDate) => ({ scheduledDate })),
        });
      },
    );

    router.get(
      '/accounting/autoRepeats/:id/runs',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The documents an auto repeat made, date by date',
        description:
          'One row for each date the job worked on: `created` with the document it made, `failed` with the reason (a skipped date says the owner could not read the source), or `claimed` while a process is on it. Newest first. Needs view of the record.',
        operationId: 'autoRepeatRuns',
        responses: { '200': dataResponse(z.array(Row)), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id } = context.req.valid('param');
        await may(context, 'autoRepeat', 'view', id);
        const rows = await connection()
          .query.selectFrom('autoRepeatRuns')
          .select(['scheduleDate', 'runStatus', 'documentId', 'error', 'createdAt'])
          .where('autoRepeat', '=', id)
          .orderBy('scheduleDate', 'desc')
          .limit(200)
          .execute<Record<string, unknown>>();
        // The made document is of the source's own type; its number lets the screen name it (a missing one stays unnamed).
        const owner = await connection()
          .query.selectFrom('autoRepeats')
          .select(['referenceDoctype'])
          .where('id', '=', id)
          .executeTakeFirst<Record<string, unknown>>();
        const documentType = typeof owner?.referenceDoctype === 'string' ? owner.referenceDoctype : '';
        const collection = app.container.resolve(documentRegistryToken).get(documentType)?.collection;
        const ids = rows.map((row) => row.documentId).filter(Boolean);
        const numbers = new Map<string, unknown>();
        if (collection && ids.length > 0) {
          const found = await connection()
            .query.selectFrom(collection)
            .select(['id', 'number'])
            .where('id', 'in', ids as string[])
            .execute<Record<string, unknown>>();
          for (const item of found) numbers.set(String(item.id), item.number);
        }
        return context.json({
          data: rows.map((row) => ({
            ...row,
            documentType: row.documentId ? documentType : null,
            documentNumber: numbers.get(String(row.documentId)) ?? null,
          })),
        });
      },
    );

    // ---- The subscription ----------------------------------------------------------------------------------------------

    const subscriptions = () => app.container.resolve(subscriptionServiceToken);
    const Ok = z.object({ ok: z.literal(true) });

    router.post(
      '/accounting/subscriptions/:id/cancel',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Cancel a subscription',
        description:
          '`cancel_subscription`: stops the invoices; one for the part of the period up to today is made first when the subscription is active and bills at the end of the period or days before it. 400 `ACCOUNTING_SUB_ALREADY_CANCELLED` when it already is, 400 `ACCOUNTING_SUB_BUSY` while the job works on it. Needs update of the subscription.',
        operationId: 'cancelSubscription',
        responses: { '200': dataResponse(Ok), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id } = context.req.valid('param');
        await may(context, 'subscription', 'update', id);
        await translate(() => subscriptions().cancel(id));
        return context.json({ data: { ok: true as const } });
      },
    );

    router.post(
      '/accounting/subscriptions/:id/restart',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Restart a cancelled subscription',
        description:
          '`restart_subscription`: active again, the cancelation date cleared, the billing period counted again from `postingDate` (today when left out). 400 `ACCOUNTING_SUB_NOT_CANCELLED` unless it is cancelled. Needs update of the subscription.',
        operationId: 'restartSubscription',
        responses: { '200': dataResponse(Ok), ...errors },
      }),
      apiValidator('param', Id),
      apiValidator('json', z.object({ postingDate: DATE.optional() }).strict()),
      async (context) => {
        const { id } = context.req.valid('param');
        await may(context, 'subscription', 'update', id);
        const { postingDate } = context.req.valid('json');
        await translate(() => subscriptions().restart(id, postingDate ?? null));
        return context.json({ data: { ok: true as const } });
      },
    );

    router.post(
      '/accounting/subscriptions/:id/forceFetch',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Fetch the subscription updates now',
        description:
          '`force_fetch_subscription_updates`: processes the subscription as of its billing date (the period start, end, or N days before it, by when it bills) even when today is not that day. 400 `ACCOUNTING_SUB_FUTURE` when the next period has not started. Needs update of the subscription.',
        operationId: 'forceFetchSubscription',
        responses: { '200': dataResponse(Ok), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id } = context.req.valid('param');
        await may(context, 'subscription', 'update', id);
        await translate(() => subscriptions().forceFetch(id));
        return context.json({ data: { ok: true as const } });
      },
    );

    router.post(
      '/accounting/subscriptions/:id/process',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Process one subscription now',
        description:
          'The daily job for this one subscription: its invoices up to today, its billing period and its status. `busy` is true when the job holds it at the moment. Needs update of the subscription.',
        operationId: 'processSubscription',
        responses: {
          '200': dataResponse(z.object({ busy: z.boolean(), invoicesMade: z.number() })),
          ...errors,
        },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id } = context.req.valid('param');
        await may(context, 'subscription', 'update', id);
        const outcome = await translate(() => subscriptions().processOne(id, null));
        return context.json({
          data:
            outcome === 'busy'
              ? { busy: true, invoicesMade: 0 }
              : { busy: false, invoicesMade: outcome.invoicesMade },
        });
      },
    );

    router.post(
      '/accounting/subscriptions/process',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Process every subscription now',
        description:
          '`process_all` as a person asks for it (the job also runs every hour): every subscription that is not cancelled, one at a time. Answers the counts, which are also written to the run log. Needs update of the subscription type.',
        operationId: 'processSubscriptions',
        responses: {
          '200': dataResponse(
            z.object({ processed: z.number(), invoicesMade: z.number(), failed: z.number(), busy: z.number() }),
          ),
          ...errors,
        },
      }),
      async (context) => {
        await may(context, 'subscription', 'update');
        const data = await translate(() =>
          subscriptions().processAll(undefined, 'manual', callerOf(context).userId),
        );
        return context.json({ data });
      },
    );

    /**
     * The invoices of a subscription the caller may see (their own scope on the invoice type): the rows the "Hoá đơn" tab lists and the
     * heatmap colours. An empty list when the caller has no view of the invoice type.
     */
    const subscriptionInvoices = async (
      context: Context,
      id: string,
    ): Promise<Record<string, unknown>[]> => {
      const caller = callerOf(context);
      const documents = app.container.resolve(documentServiceToken);
      const registry = app.container.resolve(documentRegistryToken);
      const sub = await connection()
        .query.selectFrom('subscriptions')
        .select(['partyType'])
        .where('id', '=', id)
        .executeTakeFirst<Record<string, unknown>>();
      const typeKey = sub?.partyType === 'supplier' ? 'purchaseInvoice' : 'salesInvoice';
      const type = registry.get(typeKey);
      if (!type || (await documents.roleScope(caller, type, 'view')) === false)
        return [];
      const found = await connection()
        .query.selectFrom(type.collection)
        .select([
          'id',
          'number',
          'status',
          'paymentStatus',
          'postingDate',
          'dueDate',
          'fromDate',
          'toDate',
          'grandTotal',
          'outstandingAmount',
          'isReturn',
          'returnAgainst',
        ])
        .where('subscription', '=', id)
        .orderBy('fromDate', 'asc')
        .execute<Record<string, unknown>>();
      // Only what the caller's own scope on the invoice lets them see.
      const rows: Record<string, unknown>[] = [];
      for (const row of found)
        try {
          await documents.get(caller, typeKey, String(row.id));
          rows.push(row);
        } catch {
          /* outside the caller's scope */
        }
      return rows;
    };

    router.get(
      '/accounting/subscriptions/runs',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The run log of the subscription job',
        description:
          'The latest 100 runs of the job and of "Process every subscription": how many subscriptions it worked on, invoices it made, failures and the error text. Newest first. Needs view of the subscription type.',
        operationId: 'subscriptionRuns',
        responses: { '200': dataResponse(z.array(Row)), ...errors },
      }),
      async (context) => {
        await may(context, 'subscription', 'view');
        const rows = await connection()
          .query.selectFrom('processSubscriptions')
          .selectAll()
          .orderBy('startedAt', 'desc')
          .limit(100)
          .execute<Record<string, unknown>>();
        return context.json({ data: rows });
      },
    );

    router.get(
      '/accounting/subscriptions/:id/invoices',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The invoices of a subscription',
        description:
          'The invoices the subscription made, by billing period (`fromDate` to `toDate`), with their payment status. Needs view of the subscription and of the invoice type.',
        operationId: 'subscriptionInvoices',
        responses: { '200': dataResponse(z.array(Row)), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id } = context.req.valid('param');
        await may(context, 'subscription', 'view', id);
        return context.json({ data: await subscriptionInvoices(context, id) });
      },
    );

    router.get(
      '/accounting/subscriptions/:id/heatmap',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The billing heatmap of a subscription',
        description:
          '`get_billing_heatmap`: one cell for each day of twelve months from the first day of the month the subscription starts in, with the state of the billing period the day falls in (`paid`, `unpaid`, `overdue`, `cancelled`, `refunded` or `planned`), the invoice and its amount. Needs view of the subscription and of the invoice type.',
        operationId: 'subscriptionHeatmap',
        responses: { '200': dataResponse(z.array(Row)), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id } = context.req.valid('param');
        await may(context, 'subscription', 'view', id);
        const sub = await connection()
          .query.selectFrom('subscriptions')
          .selectAll()
          .where('id', '=', id)
          .executeTakeFirst<Record<string, unknown>>();
        if (!sub) throw new ApiError(404, 'NOT_FOUND', 'The subscription was not found.');
        const plans = await connection()
          .query.selectFrom('subscriptionPlanDetails')
          .select(['plan'])
          .where('documentId', '=', id)
          .execute<Record<string, unknown>>();
        const planRows = plans.length
          ? await connection()
              .query.selectFrom('subscriptionPlans')
              .select(['billingInterval', 'billingIntervalCount'])
              .where('id', 'in', plans.map((line) => String(line.plan)))
              .execute<Record<string, unknown>>()
          : [];
        const invoices = (await subscriptionInvoices(context, id)).map(
          (row) => ({
            id: String(row.id),
            fromDate: dateText(row.fromDate) ?? null,
            toDate: dateText(row.toDate) ?? null,
            lifecycle: text(row.status) ?? '',
            paymentStatus: text(row.paymentStatus) ?? null,
            dueDate: dateText(row.dueDate) ?? null,
            grandTotal: Number(row.grandTotal ?? 0),
            isReturn: flag(row.isReturn),
            returnAgainst: text(row.returnAgainst) ?? null,
          }),
        );
        const today = todayOf();
        const cells = billingHeatmap(
          {
            startDate: dateText(sub.startDate) ?? '',
            endDate: dateText(sub.endDate) ?? null,
            trialPeriodStart: dateText(sub.trialPeriodStart) ?? null,
            trialPeriodEnd: dateText(sub.trialPeriodEnd) ?? null,
            nextBillingPeriodStart: dateText(sub.nextBillingPeriodStart) ?? null,
            nextBillingPeriodEnd: dateText(sub.nextBillingPeriodEnd) ?? null,
            followCalendarMonths: flag(sub.followCalendarMonths),
            generateInvoiceAt: String(sub.generateInvoiceAt) as GenerateAt,
            numberOfDays: Number(sub.numberOfDays ?? 0),
          },
          cycleOf(planRows as never),
          invoices,
          today,
        );
        return context.json({ data: cells });
      },
    );

    return router;
  });
