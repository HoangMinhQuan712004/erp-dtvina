import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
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
import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import { accountingServiceToken } from '../accounting/service.js';
import {
  SETUP_STEPS,
  SETUP_VALUATION_METHODS,
  SetupService,
} from '../accounting/setup.js';
import { documentServiceToken } from '../documents/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import { ensureFiscalYearFor } from '../accounting/fiscal-year.js';
import { FRAMEWORK_CHART_KEY } from '../accounting/framework.js';
import { postingServiceToken } from '../accounting/posting.js';
import type { FeaturesConfig } from '../config/features.js';
import { booksOff, companySettingsItem } from '../features/company-access.js';
import { writeDefaultMethod } from '../stock/context.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { callerOf, translate } from './documents.js';

const BASE = '/erp/setup';
const tags = ['Settings'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
};

const Declaration = z
  .object({
    companyName: z.string().max(255),
    taxId: z.string().max(32).nullable().optional(),
    chart: z.string().max(100).nullable().optional(),
    fiscalYearStart: z.string().max(10).nullable().optional(),
    valuationMethod: z.enum(SETUP_VALUATION_METHODS).optional(),
    vatMethod: z.enum(['deduction', 'direct']).optional(),
  })
  .strict();

const Status = z.object({
  declared: z.boolean(),
  company: z.object({ name: z.string(), taxId: z.string().nullable() }),
  chart: z.object({ loaded: z.boolean(), key: z.string().nullable() }),
  fiscalYear: z.object({ start: z.string() }).nullable(),
  guide: z
    .object({
      state: z.enum(['open', 'later', 'finished']),
      steps: z
        .array(
          z.object({
            key: z.enum(SETUP_STEPS),
            done: z.boolean(),
            skipped: z.boolean(),
            count: z.number(),
            capped: z.boolean(),
          }),
        )
        .nullable(),
    })
    .nullable(),
});

const GuideState = z.object({ state: z.enum(['open', 'later']) }).strict();
const SkippedStep = z.object({ step: z.enum(SETUP_STEPS) }).strict();

/**
 * `/api/erp/setup`: the first setup of an installation, shown on the home page (server/accounting/setup.ts). Reading it
 * needs `accounting.settings` read, declaring, putting the setup off
 * and skipping a step need update. Mounting authenticates nothing: every route
 * installs `auth.required()` and its own check.
 */
export const erpSetupRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const setup = (): SetupService =>
      new SetupService({
        connection: () =>
          app.container.resolve(databaseManagerToken).connection(),
        accounting: app.container.resolve(accountingServiceToken),
        documents: app.container.resolve(documentServiceToken),
        forget: () => app.container.resolve(postingServiceToken).forget(),
        unattended: async () => {
          if (!(await booksOff(app))) return undefined;
          const connection = () =>
            app.container.resolve(databaseManagerToken).connection();
          const regime =
            app.config.get<FeaturesConfig>('features')?.accountingRegime;
          return {
            chart: FRAMEWORK_CHART_KEY[regime === 'TT99' ? 'tt99' : 'tt133'],
            openYear: async (day) => {
              const type = app.container
                .resolve(documentRegistryToken)
                .get('fiscalYear');
              if (type) await ensureFiscalYearFor(connection(), type, day);
            },
            stockDefaults: async () => {
              await connection()
                .query.updateTable('companies')
                .set({ enableItemWiseInventoryAccount: true })
                .where('id', '=', 'main')
                .execute();
              // Only where nobody chose one on Thiết lập kho.
              const chosen = await connection()
                .query.selectFrom('stockSettings')
                .select(['valuationMethod'])
                .where('id', '=', 'main')
                .executeTakeFirst<{ valuationMethod: string | null }>();
              if (!chosen?.valuationMethod)
                await writeDefaultMethod(connection(), 'Moving Average');
              app.container.resolve(postingServiceToken).forget();
            },
          };
        },
      });

    const allowed = (action: 'read' | 'update') =>
      createMiddleware(async (context, next) => {
        const person = (
          context.var as unknown as { authz: AuthorizationContext }
        ).authz;
        const item = await companySettingsItem(app);
        if (
          !(await person.can({
            resource: { type: 'settings', id: item },
            action,
          }))
        )
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACCOUNTING_SETTINGS_FORBIDDEN',
            domain: 'accounting',
            message: `Needs ${item} ${action}.`,
          });
        await next();
      });

    router.use(BASE, auth.required(), authz.middleware());
    router.use(`${BASE}/*`, auth.required(), authz.middleware());

    router.get(
      BASE,
      allowed('read'),
      describeRoute({
        tags,
        summary: 'Where the first setup stands',
        description:
          'Whether a chart of accounts and a fiscal year exist (`declared`), what the declaration form starts with, and, once declared, whether the setup is open, put off or finished (`guide.state`) and how far each step is (`guide.steps`, null once finished; `count` stops at 1000). A setup whose steps are all done or skipped is finished from this read on. Needs `accounting.settings` read. With Kế toán off the permission is `erp.systemSettings`, `guide` is always null, and declaring takes only the name and tax code: the chart of the configured regime, the fiscal year of this calendar year and the stock accounting are set by the server.',
        operationId: 'getErpSetup',
        responses: { '200': dataResponse(Status), ...errors },
      }),
      async (context) => context.json({ data: await setup().status() }),
    );

    router.post(
      BASE,
      allowed('update'),
      describeRoute({
        tags,
        summary:
          'Declare the company, the accounting regime and the first fiscal year',
        description:
          'Saves the company name, tax code and, when given, the VAT method (`vatMethod`) and the default method of valuation (`valuationMethod`, ignored once stock has moved), loads the chart of accounts (`vn_tt99_2025` or `vn_tt133_2016`) and makes a twelve month fiscal year from `fiscalYearStart`. What already exists is left as it is, so a request that failed half way can be sent again. Circular 99 needs a start on or after 2026-01-01 (400 `ACCOUNTING_SETUP_TT99_START`). Needs `accounting.settings` update, and create on the fiscal years.' +
          RECEIPT_NOTE,
        operationId: 'declareErpSetup',
        responses: { '200': dataResponse(Status), ...errors },
      }),
      apiValidator('json', Declaration),
      async (context) => {
        const caller = callerOf(context);
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const input = context.req.valid('json');
        const status = await translate(() =>
          setup().declare(caller, input, receipt),
        );
        markReplayed(context, receipt);
        return context.json({ data: status });
      },
    );

    router.post(
      `${BASE}/guideState`,
      allowed('update'),
      describeRoute({
        tags,
        summary: 'Put the first setup off, or continue it',
        description:
          '`later` folds the setup on the home page into one strip, `open` shows it again; for everyone. A finished setup stays finished. Answers the status. Needs `accounting.settings` update.',
        operationId: 'setErpSetupGuideState',
        responses: { '200': dataResponse(Status), ...errors },
      }),
      apiValidator('json', GuideState),
      async (context) => {
        const service = setup();
        await service.setState(
          callerOf(context).userId,
          context.req.valid('json').state,
        );
        return context.json({ data: await service.status() });
      },
    );

    router.post(
      `${BASE}/skippedSteps`,
      allowed('update'),
      describeRoute({
        tags,
        summary: 'Skip one step of the first setup',
        description:
          'The step counts as done, for everyone; skipping it again changes nothing, and adding its data later marks it done. Answers the status. Needs `accounting.settings` update.',
        operationId: 'skipErpSetupStep',
        responses: { '200': dataResponse(Status), ...errors },
      }),
      apiValidator('json', SkippedStep),
      async (context) => {
        const service = setup();
        await service.skip(
          callerOf(context).userId,
          context.req.valid('json').step,
        );
        return context.json({ data: await service.status() });
      },
    );

    return router;
  });
