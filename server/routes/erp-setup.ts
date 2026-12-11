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
import { SetupService } from '../accounting/setup.js';
import { documentServiceToken } from '../documents/service.js';
import { ACCOUNTING_SETTINGS } from '../providers/accounting.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { callerOf, translate } from './documents.js';

const SETTINGS = { type: 'settings', id: ACCOUNTING_SETTINGS.id } as const;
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
  })
  .strict();

const Status = z.object({
  declared: z.boolean(),
  company: z.object({ name: z.string(), taxId: z.string().nullable() }),
  chart: z.object({ loaded: z.boolean(), key: z.string().nullable() }),
  fiscalYear: z.object({ start: z.string() }).nullable(),
  guide: z
    .object({
      hidden: z.boolean(),
      items: z.record(z.string(), z.boolean()).nullable(),
    })
    .nullable(),
});

/**
 * `/api/erp/setup`: the first setup of an installation, shown on the home page (server/accounting/setup.ts). Reading it
 * needs `accounting.settings` read, declaring and hiding the list need update. Mounting authenticates nothing: every route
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
      });
    const allowed = (action: 'read' | 'update') =>
      createMiddleware(async (context, next) => {
        const person = (
          context.var as unknown as { authz: AuthorizationContext }
        ).authz;
        if (!(await person.can({ resource: SETTINGS, action })))
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACCOUNTING_SETTINGS_FORBIDDEN',
            domain: 'accounting',
            message: `Needs ${ACCOUNTING_SETTINGS.id} ${action}.`,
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
          'Whether a chart of accounts and a fiscal year exist (`declared`), what the declaration form starts with, and, once declared, which of the things to do are done (`guide.items`, null once the list is hidden). Needs `accounting.settings` read.',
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
          'Saves the company name and tax code, loads the chart of accounts (`vn_tt99_2025` or `vn_tt133_2016`) and makes a twelve month fiscal year from `fiscalYearStart`. What already exists is left as it is, so a request that failed half way can be sent again. Circular 99 needs a start on or after 2026-01-01 (400 `ACCOUNTING_SETUP_TT99_START`). Needs `accounting.settings` update, and create on the fiscal years.' +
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
      `${BASE}/hideGuide`,
      allowed('update'),
      describeRoute({
        tags,
        summary: 'Hide the list of things to do after the first setup',
        description:
          'For everyone and for good; calling it again changes nothing. Needs `accounting.settings` update.',
        operationId: 'hideErpSetupGuide',
        responses: {
          '200': dataResponse(z.object({ hidden: z.literal(true) })),
          ...errors,
        },
      }),
      async (context) => {
        await setup().hideGuide(callerOf(context).userId);
        return context.json({ data: { hidden: true } });
      },
    );

    return router;
  });
