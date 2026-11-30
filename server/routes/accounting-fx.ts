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

import type { AuthorizationContext } from '@nocobase/app-plugin-authorization/server';

import { auditServiceToken } from '../audit/service.js';
import { exchangeGainLossServiceToken } from '../accounting/exchange-gain-loss.js';
import { getExchangeRate } from '../accounting/fx.js';
import { fxFetchServiceToken, readSourceView, updateSource } from '../accounting/fx-source.js';
import { todayOf } from '../accounting/invoice-build.js';
import { revaluationServiceToken } from '../accounting/revaluation.js';
import { EXCHANGE_RATE_REVALUATION } from '../accounting/fx-types.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { ACCOUNTING_SETTINGS } from '../providers/accounting.js';
import { callerOf, translate } from './documents.js';

const tags = ['Accounting'];
const SETTINGS = { type: 'settings', id: ACCOUNTING_SETTINGS.id } as const;
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const code = z.string().regex(/^[A-Z]{3}$/u);
const id = z.string().min(1).max(64);
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

const authzOf = (context: Context): AuthorizationContext =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const Rate = z
  .object({
    from: code,
    to: code,
    date: day.optional(),
    side: z.enum(['forBuying', 'forSelling']).optional(),
    /** The voucher type whose form asks: the caller needs view on it. */
    forType: z.string().min(1).max(64),
  })
  .strict();
const Source = z
  .object({
    serviceProvider: z.string().min(1).max(64).optional(),
    apiEndpoint: z.string().max(500).nullable().optional(),
    disabled: z.boolean().optional(),
    accessKey: z.string().max(500).nullable().optional(),
    reqParams: z
      .array(z.object({ key: z.string().max(140), value: z.string().max(500) }).strict())
      .max(50)
      .optional(),
    resultKey: z.array(z.object({ key: z.string().max(140) }).strict()).max(20).optional(),
  })
  .strict();
const SourceView = z.object({
  serviceProvider: z.string(),
  apiEndpoint: z.string().nullable(),
  url: z.string().nullable(),
  disabled: z.boolean(),
  hasAccessKey: z.boolean(),
  reqParams: z.array(z.object({ key: z.string(), value: z.string() })),
  resultKey: z.array(z.object({ key: z.string() })),
});
const Entries = z
  .object({
    postingDate: day,
    roundingLossAllowance: z.coerce.number().min(0).max(1).default(0),
  })
  .strict();
const Id = z.object({ id }).strict();
const Reverse = z.object({ postingDate: day.optional() }).strict();

/**
 * What the foreign currency screens need beyond `/api/documents`: the rate of a day (`get_exchange_rate`), the source of rates and its
 * fetch button, the "Get Entries" of the revaluation, its two "make journals" and "reverse" buttons, and the retry of a gain or loss
 * journal that could not be made after a payment (B17, gd3-ngoai-te.md). Mounting authenticates nothing: each route installs
 * `auth.required()` and asks for its own permission.
 */
export const accountingFxRoutes: AppApiRouteContribution<Application> = defineApiRoutes(
  (app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = () => app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);
    const forbidden = (message: string): never => {
      throw new ApiError({
        status: 'PERMISSION_DENIED',
        reason: 'ACCOUNTING_SETTINGS_FORBIDDEN',
        domain: 'accounting',
        message,
      });
    };
    const needSettings = async (context: Context, action: 'read' | 'update') => {
      if (!(await authzOf(context).can({ resource: SETTINGS, action })))
        forbidden(`Needs ${ACCOUNTING_SETTINGS.id} ${action}.`);
    };
    const need = async (
      context: Context,
      type: string,
      action: 'update' | 'create',
    ): Promise<void> => {
      const caller = callerOf(context);
      const found = app.container.resolve(documentRegistryToken).get(type);
      if (!found || (await documents().roleScope(caller, found, action)) === false)
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: 'accounting',
          message: `You may not ${action} ${type}.`,
        });
    };

    router.get(
      '/accounting/exchangeRate',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The exchange rate of a day',
        description:
          'ERPNext `get_exchange_rate`: the stored rate of the pair on `date` (today when left out), then the inverse of the opposite pair, then the source of rates when it is on. `rate` is 0 when none is found (the form asks the person to enter one). `side` picks a buying or selling rate. Needs view on `forType`, the voucher type whose form asks.',
        operationId: 'getExchangeRate',
        responses: { '200': dataResponse(z.object({ rate: z.number() })), ...errors },
      }),
      apiValidator('query', Rate),
      async (context) => {
        const query = context.req.valid('query');
        await translate(() => documents().assertCanView(callerOf(context), query.forType));
        const rate = await translate(() =>
          getExchangeRate(connection(), query.from, query.to, query.date ?? todayOf(), query.side),
        );
        return context.json({ data: { rate } });
      },
    );

    router.get(
      '/accounting/exchangeRateSource',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The source of exchange rates',
        description:
          'Currency Exchange Settings: the provider, address, parameters and result path. The access key is never sent, only whether one is set. Needs `accounting.settings` read.',
        operationId: 'getExchangeRateSource',
        responses: { '200': dataResponse(SourceView), ...errors },
      }),
      async (context) => {
        await needSettings(context, 'read');
        return context.json({ data: await readSourceView(connection()) });
      },
    );

    router.put(
      '/accounting/exchangeRateSource',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Save the source of exchange rates',
        description:
          'The fields sent change, the rest stay; a provider of the list fills its own parameters. A source that is on is tried once with USD to INR (400 `ACCOUNTING_FX_SOURCE_FAILED`); exchangerate.host needs an access key (400 `ACCOUNTING_FX_ACCESS_KEY`). Written to the audit trail. Needs `accounting.settings` update.',
        operationId: 'updateExchangeRateSource',
        responses: { '200': dataResponse(SourceView), ...errors },
      }),
      apiValidator('json', Source),
      async (context) => {
        await needSettings(context, 'update');
        const caller = callerOf(context);
        const body = context.req.valid('json');
        const audit = app.container.has(auditServiceToken)
          ? app.container.resolve(auditServiceToken)
          : undefined;
        const view = await translate(() =>
          connection().transaction((tx) =>
            updateSource(tx, body, { userId: caller.userId, audit, today: todayOf() }),
          ),
        );
        return context.json({ data: view });
      },
    );

    router.get(
      '/accounting/exchangeRateSource/runs',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The recent fetches of exchange rates',
        description:
          'The last fifty days-and-pairs the daily fetch tried (`fxFetchRuns`), newest first: the day, the pair, `status` (`pending`, `done` or `failed`) and for a failed one the `reason`. Needs `accounting.settings` read.',
        operationId: 'listExchangeRateFetchRuns',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                runDate: z.string(),
                fromCurrency: z.string(),
                toCurrency: z.string(),
                status: z.string(),
                reason: z.string().nullable(),
                updatedAt: z.string(),
              }),
            ),
          ),
          ...errors,
        },
      }),
      async (context) => {
        await needSettings(context, 'read');
        const rows = await connection()
          .query.selectFrom('fxFetchRuns')
          .select(['runDate', 'fromCurrency', 'toCurrency', 'status', 'reason', 'updatedAt'])
          .orderBy('updatedAt', 'desc')
          .limit(50)
          .execute<Record<string, unknown>>();
        return context.json({
          data: rows.map((row) => ({
            runDate: String(row.runDate).slice(0, 10),
            fromCurrency: String(row.fromCurrency),
            toCurrency: String(row.toCurrency),
            status: String(row.status),
            reason: row.reason === null || row.reason === undefined ? null : String(row.reason),
            updatedAt: new Date(row.updatedAt as string | Date).toISOString(),
          })),
        });
      },
    );

    router.post(
      '/accounting/exchangeRateSource/fetch',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Fetch today\'s exchange rates now',
        description:
          'Runs the fetch for the day, when a person asks (no schedule runs it): one rate for each enabled currency that is not the company\'s. A rate typed by hand is kept. Needs `accounting.settings` update. Nothing is called while the source is off.',
        operationId: 'fetchExchangeRates',
        responses: {
          '200': dataResponse(
            z.object({ written: z.number(), skipped: z.number(), failed: z.number() }),
          ),
          ...errors,
        },
      }),
      async (context) => {
        await needSettings(context, 'update');
        const result = await translate(() =>
          app.container.resolve(fxFetchServiceToken).fetchDay(todayOf()),
        );
        return context.json({ data: result });
      },
    );

    router.get(
      '/accounting/exchangeRateRevaluation/entries',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The accounts to revalue (Get Entries)',
        description:
          'ERPNext `fetch_and_calculate_accounts_data`: every balance sheet account in a foreign currency and every party account with a foreign balance on `postingDate`, with the balance at the old and the new rate and its gain or loss; the rows with no gain or loss are left out. 400 `ACCOUNTING_ERR_NO_ACCOUNTS` when nothing is in a foreign currency. Needs view on the Exchange Rate Revaluation type.',
        operationId: 'listRevaluationEntries',
        responses: { '200': dataResponse(z.array(z.record(z.string(), z.unknown()))), ...errors },
      }),
      apiValidator('query', Entries),
      async (context) => {
        const query = context.req.valid('query');
        await translate(() =>
          documents().assertCanView(callerOf(context), EXCHANGE_RATE_REVALUATION),
        );
        const rows = await translate(() =>
          app.container
            .resolve(revaluationServiceToken)
            .entries(query.postingDate, query.roundingLossAllowance),
        );
        return context.json({ data: rows as unknown as Record<string, unknown>[] });
      },
    );

    router.post(
      '/accounting/exchangeRateRevaluation/:id/journals',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Make the journal entries of a revaluation',
        description:
          'ERPNext `make_jv_entries`: the zero balance journal (when a row is a balance left to zero) and the revaluation journal, both drafts. The revaluation must be approved (400 `ACCOUNTING_ERR_NOT_APPROVED`) and have an unrealized account (400 `ACCOUNTING_ERR_UNREALIZED_ACCOUNT`). Needs update of the revaluation type and create of journal entries.',
        operationId: 'makeRevaluationJournals',
        responses: {
          '200': dataResponse(
            z.object({ revaluation: z.string().nullable(), zeroBalance: z.string().nullable() }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id: documentId } = context.req.valid('param');
        const caller = callerOf(context);
        await need(context, EXCHANGE_RATE_REVALUATION, 'update');
        await need(context, 'journalEntry', 'create');
        await translate(() => documents().get(caller, EXCHANGE_RATE_REVALUATION, documentId));
        const made = await translate(() =>
          app.container.resolve(revaluationServiceToken).makeJournals(caller, documentId),
        );
        return context.json({ data: made });
      },
    );

    router.post(
      '/accounting/exchangeRateRevaluation/:id/reverse',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Reverse the journals of a revaluation',
        description:
          'The "Đảo" button (ERPNext `make_reverse_journal`): one reversing journal, a draft, for each approved journal made from the revaluation, dated `postingDate` (the revaluation\'s own date when left out). 400 `ACCOUNTING_ERR_NOTHING_TO_REVERSE` when none is approved. Needs update of the revaluation type and create of journal entries.',
        operationId: 'reverseRevaluationJournals',
        responses: { '200': dataResponse(z.object({ journals: z.array(z.string()) })), ...errors },
      }),
      apiValidator('param', Id),
      apiValidator('json', Reverse),
      async (context) => {
        const { id: documentId } = context.req.valid('param');
        const caller = callerOf(context);
        await need(context, EXCHANGE_RATE_REVALUATION, 'update');
        await need(context, 'journalEntry', 'create');
        const head = await translate(() =>
          documents().get(caller, EXCHANGE_RATE_REVALUATION, documentId),
        );
        const body = context.req.valid('json');
        const postingDate =
          body.postingDate ?? String((head as Record<string, unknown>).postingDate).slice(0, 10);
        const journals = await translate(() =>
          app.container
            .resolve(revaluationServiceToken)
            .reverse(caller, documentId, postingDate),
        );
        return context.json({ data: { journals } });
      },
    );

    router.post(
      '/accounting/paymentEntries/:id/exchangeGainLoss',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Book the exchange gain or loss of a payment again',
        description:
          'The journals of a payment are made right after it is approved; when one could not be made the payment shows it and this runs it again. Pairs that already have a journal are left alone. Needs update of payment entries and create of journal entries.',
        operationId: 'bookPaymentExchangeGainLoss',
        responses: { '200': dataResponse(z.object({ journals: z.array(z.string()) })), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id: documentId } = context.req.valid('param');
        const caller = callerOf(context);
        await need(context, 'paymentEntry', 'update');
        await need(context, 'journalEntry', 'create');
        await translate(() => documents().get(caller, 'paymentEntry', documentId));
        const booked = await translate(() =>
          app.container
            .resolve(exchangeGainLossServiceToken)
            .bookForPayment(documentId, caller.userId),
        );
        return context.json({
          data: { journals: booked.map((item) => item.id) },
        });
      },
    );

    return router;
  },
);
