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

import {
  PROCESS_RECONCILIATION,
  autoReconcileServiceToken,
} from '../accounting/auto-reconcile.js';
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
const Status = z.object({ status: z.string() });
const Progress = z.object({
  status: z.string(),
  logStatus: z.string().nullable(),
  processed: z.number(),
  total: z.number(),
  errorLog: z.string().nullable(),
});
const Log = z.object({
  log: z.record(z.string(), z.unknown()).nullable(),
  allocations: z.array(z.record(z.string(), z.unknown())),
});

/**
 * The buttons of the process payment reconciliation (`trigger_job_for_doc`, `pause_job_for_doc`, `get_reconciled_count`) and the log
 * the job writes. The document itself is an ordinary type saved, approved (queued) and cancelled through `/api/documents/...`; the
 * schedule starts the queued ones when Auto Reconciliation is on. Mounting authenticates nothing: each route installs
 * `auth.required()` and asks for update (or read) on the document type (403 `ACTION_DENIED` without it).
 */
export const accountingAutoReconcileRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const service = () => app.container.resolve(autoReconcileServiceToken);

    const may = async (
      context: Parameters<typeof callerOf>[0],
      action: 'view' | 'update',
    ): Promise<void> => {
      const type = app.container.resolve(documentRegistryToken).get(PROCESS_RECONCILIATION);
      if (
        !type ||
        (await app.container
          .resolve(documentServiceToken)
          .roleScope(callerOf(context), type, action)) === false
      )
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: 'accounting',
          message: 'You may not use this document.',
        });
    };

    router.post(
      '/accounting/processPaymentReconciliations/:id/start',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Start or resume a process payment reconciliation',
        description:
          'The Start button (`trigger_job_for_doc`): a queued process starts, a paused one carries on; the job runs on this call, a batch (all the pairs of one payment) at a time, and answers the status it ends with (`completed`, `partiallyReconciled`, `failed`, `paused`). 400 `ACCOUNTING_AUTORECON_DISABLED` when Auto Reconciliation of Payments is off in the Accounts Settings, `ACCOUNTING_AUTORECON_NOT_APPROVED`, `ACCOUNTING_AUTORECON_NOT_STARTABLE`. Needs update on the type: 403 `ACTION_DENIED` otherwise.',
        operationId: 'startProcessPaymentReconciliation',
        responses: { '200': dataResponse(Status), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        await may(context, 'update');
        const status = await translate(() =>
          service().start(context.req.valid('param').id),
        );
        return context.json({ data: { status } });
      },
    );

    router.post(
      '/accounting/processPaymentReconciliations/:id/pause',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Pause a process payment reconciliation',
        description:
          'The Pause button (`pause_job_for_doc`): the process and its log become `paused`; a running job stops after the batch it is on. Only a queued or running process can be paused (400 `ACCOUNTING_AUTORECON_NOT_PAUSABLE`). Resume it with Start. Needs update on the type: 403 `ACTION_DENIED` otherwise.',
        operationId: 'pauseProcessPaymentReconciliation',
        responses: { '200': dataResponse(Status), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        await may(context, 'update');
        const status = await translate(() =>
          service().pause(context.req.valid('param').id),
        );
        return context.json({ data: { status } });
      },
    );

    router.get(
      '/accounting/processPaymentReconciliations/:id/progress',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'How far a process payment reconciliation is',
        description:
          'The status, the status of its log, how many allocations are reconciled out of how many (`get_reconciled_count`) and the error log. Needs view on the type: 403 `ACTION_DENIED` otherwise.',
        operationId: 'getProcessPaymentReconciliationProgress',
        responses: { '200': dataResponse(Progress), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        await may(context, 'view');
        const data = await translate(() =>
          service().progress(context.req.valid('param').id),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/processPaymentReconciliations/:id/log',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The log of a process payment reconciliation',
        description:
          'The log the job wrote (status, counters, error log) and its allocations: each pair of a payment and an invoice with its amount and whether it is reconciled. Read-only: the log is the trail and is never deleted. Needs view on the type: 403 `ACTION_DENIED` otherwise.',
        operationId: 'getProcessPaymentReconciliationLog',
        responses: { '200': dataResponse(Log), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        await may(context, 'view');
        const data = await translate(() =>
          service().log(context.req.valid('param').id),
        );
        return context.json({ data });
      },
    );

    return router;
  });
