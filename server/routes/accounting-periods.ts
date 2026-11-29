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
import { Hono } from 'hono';
import { z } from 'zod';

import { closableTypes, PCV_TYPE, PERIOD_TYPE } from '../accounting/period.js';
import { periodClosingServiceToken } from '../accounting/period-closing-type.js';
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
const Year = z.object({ fiscalYear: z.string().min(1).max(64) }).strict();

const ProgressSchema = z.object({
  status: z.string(),
  done: z.number(),
  total: z.number(),
  days: z.array(
    z.object({
      date: z.string(),
      reportType: z.string(),
      parentField: z.string(),
      status: z.string(),
      attempts: z.number(),
    }),
  ),
});

/**
 * What the period and the period closing voucher need beyond the generic `/api/documents/...` routes (the voucher and the period
 * are ordinary document types, saved, approved and cancelled there): the types a period can close, the dates a new voucher starts
 * with, the progress of the background job and its resume. Mounting authenticates nothing: each route installs `auth.required()`
 * and asks the person's roles (decision 8 of the coordinator, 2026-11-28: as ERPNext, the accounting users) for the action it needs.
 */
export const accountingPeriodRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);

    router.get(
      '/accounting/periods/closableTypes',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The document types an accounting period can close',
        description:
          'The types that post to the ledger plus the period closing voucher (`period_closing_doctypes`), for the table of closed documents. 403 `ACTION_DENIED` without view on the Accounting Period type.',
        operationId: 'listClosableTypes',
        responses: { '200': dataResponse(z.array(z.string())), ...errors },
      }),
      async (context) => {
        const caller = callerOf(context);
        await translate(() =>
          app.container
            .resolve(documentServiceToken)
            .assertCanView(caller, PERIOD_TYPE),
        );
        return context.json({
          data: closableTypes(app.container.resolve(documentRegistryToken)),
        });
      },
    );

    router.get(
      '/accounting/periodClosing/defaults',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The dates a new period closing voucher starts with',
        description:
          'For a fiscal year: `periodStartDate` (the day after the last approved voucher of the year, else the first day of the year) and `periodEndDate` (the last day of the year), as `get_pcv_dates`. 404 when the year does not exist. 403 `ACTION_DENIED` without view on the Period Closing Voucher type.',
        operationId: 'getPeriodClosingDefaults',
        responses: {
          '200': dataResponse(
            z.object({
              periodStartDate: z.string(),
              periodEndDate: z.string(),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('query', Year),
      async (context) => {
        const caller = callerOf(context);
        await translate(() =>
          app.container
            .resolve(documentServiceToken)
            .assertCanView(caller, PCV_TYPE),
        );
        const found = await app.container
          .resolve(periodClosingServiceToken)
          .defaults(context.req.valid('query').fiscalYear);
        if (!found)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'ACCOUNTING_FISCAL_YEAR_NOT_FOUND',
            domain: 'accounting',
            message: 'The fiscal year does not exist.',
          });
        return context.json({ data: found });
      },
    );

    router.get(
      '/accounting/periodClosing/:id/progress',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The progress of a period closing voucher',
        description:
          'The state of the background job of an approved voucher: its status, the days done and in all, and each day with its report type, status and attempts. 404 when the voucher has no job. 403 `ACTION_DENIED` without view on the Period Closing Voucher type.',
        operationId: 'getPeriodClosingProgress',
        responses: { '200': dataResponse(ProgressSchema), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const caller = callerOf(context);
        await translate(() =>
          app.container
            .resolve(documentServiceToken)
            .assertCanView(caller, PCV_TYPE),
        );
        const progress = await app.container
          .resolve(periodClosingServiceToken)
          .progress(context.req.valid('param').id);
        if (!progress)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'ACCOUNTING_PCV_PROCESS_NOT_FOUND',
            domain: 'accounting',
            message: 'The voucher has no closing job.',
          });
        return context.json({ data: progress });
      },
    );

    router.post(
      '/accounting/periodClosing/:id/resume',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Resume a failed or paused period closing job',
        description:
          'Puts the failed or paused days of an approved voucher back in the queue and runs the job (`resume_pcv_processing`). `resumed` is false when there is nothing to resume. Needs update on the Period Closing Voucher type: 403 `ACTION_DENIED` otherwise.',
        operationId: 'resumePeriodClosing',
        responses: {
          '200': dataResponse(z.object({ resumed: z.boolean() })),
          ...errors,
        },
      }),
      apiValidator('param', Id),
      async (context) => {
        const caller = callerOf(context);
        const documents = app.container.resolve(documentServiceToken);
        const type = app.container.resolve(documentRegistryToken).get(PCV_TYPE);
        if (
          !type ||
          (await documents.roleScope(caller, type, 'update')) === false
        )
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: 'accounting',
            message: 'You may not change period closing vouchers.',
          });
        const closing = app.container.resolve(periodClosingServiceToken);
        const id = context.req.valid('param').id;
        const resumed = await closing.resume(id);
        if (resumed) void closing.run(id).catch(() => undefined);
        return context.json({ data: { resumed } });
      },
    );

    return router;
  });
