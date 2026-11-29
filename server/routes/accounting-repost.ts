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
  LEDGER_MERGE_TYPE,
  ledgerMergeServiceToken,
} from '../accounting/ledger-merge.js';
import {
  REPOST_PAYMENT_TYPE,
  REPOST_TYPE,
  repostServiceToken,
} from '../accounting/repost.js';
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
const Started = z.object({ status: z.string() });

/**
 * The buttons of the repost tools and of the ledger merge (`start_repost`, `start_merge` and its Retry): the documents themselves are
 * ordinary types, saved, approved and cancelled through `/api/documents/...`. Starting runs the job for this request and answers its
 * status; a process that dies is replaced by the schedule's sweep. Mounting authenticates nothing: each route installs
 * `auth.required()` and asks for update on the document type (403 `ACTION_DENIED` without it).
 */
export const accountingRepostRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);

    const mayUpdate = async (
      context: Parameters<typeof callerOf>[0],
      typeKey: string,
    ): Promise<void> => {
      const type = app.container.resolve(documentRegistryToken).get(typeKey);
      if (
        !type ||
        (await app.container
          .resolve(documentServiceToken)
          .roleScope(callerOf(context), type, 'update')) === false
      )
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: 'accounting',
          message: 'You may not change this document.',
        });
    };

    const startRoute = (
      path: string,
      typeKey: string,
      operationId: string,
      summary: string,
      description: string,
      start: (id: string) => Promise<string>,
    ): void => {
      router.post(
        path,
        auth.required(),
        authz.middleware(),
        describeRoute({
          tags,
          summary,
          description,
          operationId,
          responses: { '200': dataResponse(Started), ...errors },
        }),
        apiValidator('param', Id),
        async (context) => {
          await mayUpdate(context, typeKey);
          const status = await translate(() =>
            start(context.req.valid('param').id),
          );
          return context.json({ data: { status } });
        },
      );
    };

    startRoute(
      '/accounting/repostAccountingLedgers/:id/start',
      REPOST_TYPE,
      'startRepostAccountingLedger',
      'Start or restart a Repost Accounting Ledger',
      'Runs the repost of an approved document (`start_repost`): a voucher at a time, each in its own transaction. A completed or cancelled repost is not started again (409 `ACCOUNTING_REPOST_FINISHED`), a running one is refused (409 `ACCOUNTING_REPOST_IN_PROGRESS`); the rows that failed are taken again. Answers the status the document ends with. Needs update on the type: 403 `ACTION_DENIED` otherwise.',
      (id) => app.container.resolve(repostServiceToken).start(REPOST_TYPE, id),
    );
    startRoute(
      '/accounting/repostPaymentLedgers/:id/start',
      REPOST_PAYMENT_TYPE,
      'startRepostPaymentLedger',
      'Start or restart a Repost Payment Ledger',
      'Runs the repost of an approved document: the payment ledger rows of each voucher are made again from what the voucher says now. Same rules as the accounting ledger repost. Needs update on the type: 403 `ACTION_DENIED` otherwise.',
      (id) =>
        app.container.resolve(repostServiceToken).start(REPOST_PAYMENT_TYPE, id),
    );
    startRoute(
      '/accounting/ledgerMerges/:id/start',
      LEDGER_MERGE_TYPE,
      'startLedgerMerge',
      'Start or retry a Ledger Merge',
      'Merges the listed accounts into the target one account at a time (`start_merge`); the rows that failed are tried again. A merge that already ended in success, or one that is running, is refused (409 `ACCOUNTING_MERGE_IN_PROGRESS`). Answers `pending`, `success`, `partialSuccess` or `error`. Needs update on the type: 403 `ACTION_DENIED` otherwise.',
      (id) => app.container.resolve(ledgerMergeServiceToken).start(id),
    );

    return router;
  });
