import { companySettingsItem } from '../features/company-access.js';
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
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { documentServiceToken } from '../documents/service.js';
import { submissionQueueServiceToken } from '../documents/submission-queue.js';
import { REPORT_ACCESS } from '../accounting/reports/shared.js';

const tags = ['Documents'];
const DOMAIN = 'documents';
const errors = {
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
const anyData = z.record(z.string(), z.unknown());
const typeKey = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,47}$/u);
const recordId = z.string().min(1).max(64);
const QueueParams = z.object({ id: recordId }).strict();
const RecordParams = z.object({ type: typeKey, id: recordId }).strict();
const ListQuery = z
  .object({
    refType: typeKey.optional(),
    refId: recordId.optional(),
    refLabel: z.string().max(64).optional(),
    status: z.enum(['queued', 'finished', 'failed']).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).max(100_000).default(0),
  })
  .strict();

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

/**
 * The Submission Queue of Frappe (`core/doctype/submission_queue`): the list and the detail of the requests, "Unlock Reference Document"
 * on one that is still queued (`submission_queue.js`, `unlock_doc`), and, for a document's own page, the latest request
 * (`get_latest_submissions`, the banner) and `unlock_document` (the "Force Unlock" of a refused save). Mounting authenticates nothing:
 * every route installs `auth.required()` and asks for what it needs. A person sees the requests they made (the Desk User's
 * `if_owner` read); whoever manages the accounting settings (`accounting.settings` update) sees every one and may unlock.
 */
export const submissionQueueRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const queue = () => app.container.resolve(submissionQueueServiceToken);
    const documents = () => app.container.resolve(documentServiceToken);

    const userOf = (
      context: Context,
    ): { userId: string; ctx: AuthorizationContext } => {
      const ctx = authzOf(context);
      const principal = ctx.identity.principal;
      if (principal.type !== 'user')
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'USER_REQUIRED',
          domain: DOMAIN,
          message: 'The submission queue is read by people.',
        });
      return { userId: principal.id, ctx };
    };
    const isManager = async (ctx: AuthorizationContext): Promise<boolean> =>
      ctx.can({
        resource: { type: 'settings', id: await companySettingsItem(app) },
        action: 'update',
      });
    /** Whoever may read the reports or the accounting settings opens the page; the rest of the rule is whose rows they see. */
    const requireReader = async (ctx: AuthorizationContext): Promise<void> => {
      if (
        (await ctx.can({
          resource: { type: 'settings', id: REPORT_ACCESS.id },
          action: 'view',
        })) ||
        (await ctx.can({
          resource: { type: 'settings', id: await companySettingsItem(app) },
          action: 'read',
        }))
      )
        return;
      throw new ApiError({
        status: 'PERMISSION_DENIED',
        reason: 'SUBMISSION_QUEUE_FORBIDDEN',
        domain: DOMAIN,
        message: `Needs ${REPORT_ACCESS.id} view or accounting.settings read.`,
      });
    };

    router.get(
      '/accounting/submissionQueues',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'List the submission queue',
        description:
          'The background submits and cancels, newest first, narrowed by `refType`, `refId` (the document), `refLabel` (its number) and `status`. A person sees their own; the manager of the accounting settings every one. `hasMore` says a request follows the page. Needs `accounting.reports` view or `accounting.settings` read.',
        operationId: 'listSubmissionQueues',
        responses: { '200': dataResponse(z.array(anyData)), ...errors },
      }),
      apiValidator('query', ListQuery),
      async (context) => {
        const { userId, ctx } = userOf(context);
        await requireReader(ctx);
        const query = context.req.valid('query');
        const all = await isManager(ctx);
        const page = await queue().list({
          ...(query.refType ? { refType: query.refType } : {}),
          ...(query.refId ? { refId: query.refId } : {}),
          ...(query.refLabel ? { refLabel: query.refLabel } : {}),
          ...(query.status ? { status: query.status } : {}),
          ...(all ? {} : { userId }),
          limit: query.limit,
          offset: query.offset,
        });
        return context.json({
          data: page.rows,
          hasMore: page.hasMore,
          canUnlock: all,
          types: queue().queueableTypes(),
        });
      },
    );

    router.get(
      '/accounting/submissionQueues/:id',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'One request of the submission queue',
        description:
          "Its document, action, state and, for a failure, the error. Another person's request is 404 unless the caller manages the accounting settings.",
        operationId: 'getSubmissionQueue',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', QueueParams),
      async (context) => {
        const { userId, ctx } = userOf(context);
        await requireReader(ctx);
        const row = await queue().get(context.req.valid('param').id);
        const all = await isManager(ctx);
        if (!row || (!all && row.enqueuedById !== userId))
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'SUBMISSION_QUEUE_NOT_FOUND',
            domain: DOMAIN,
            message: 'This request is not in the submission queue.',
          });
        return context.json({ data: row, canUnlock: all });
      },
    );

    router.post(
      '/accounting/submissionQueues/:id/unlockDocument',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Unlock the document of a queued request',
        description:
          '"Unlock Reference Document" (`submission_queue.js`, `unlock_doc`): only a request that is still `queued` has anything to unlock, and it unlocks every request of its document. The row stays `queued`; the job may still end it. Needs `accounting.settings` update.',
        operationId: 'unlockSubmissionQueueDocument',
        responses: {
          '200': dataResponse(z.object({ unlocked: z.boolean() })),
          ...errors,
        },
      }),
      apiValidator('param', QueueParams),
      async (context) => {
        const { userId, ctx } = userOf(context);
        if (!(await isManager(ctx)))
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'SUBMISSION_QUEUE_FORBIDDEN',
            domain: DOMAIN,
            message: 'Needs accounting.settings update.',
          });
        const id = context.req.valid('param').id;
        if (!(await queue().get(id)))
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'SUBMISSION_QUEUE_NOT_FOUND',
            domain: DOMAIN,
            message: 'This request is not in the submission queue.',
          });
        return context.json({
          data: { unlocked: await queue().unlockRequest(userId, id) },
        });
      },
    );

    router.get(
      '/documents/:type/records/:id/submissionQueue',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The latest queued request of a document',
        description:
          "`get_latest_submissions`: the document's latest request (its state and, for a failure, the last line of the error) and the lock it is under now. `latest` is null when it never queued. Needs the view of the document.",
        operationId: 'getDocumentSubmissionQueue',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', RecordParams),
      async (context) => {
        const { userId, ctx } = userOf(context);
        const { type, id } = context.req.valid('param');
        const found = await documents().canView(
          { authz: ctx, userId },
          type,
          id,
        );
        if (!found || !queue().queues(type))
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'DOC_NOT_FOUND',
            domain: DOMAIN,
            message: 'This document is not there.',
          });
        const latest = await queue().latest(type, id);
        const lock = await queue().lockOf(type, id);
        return context.json({
          data: {
            latest: latest
              ? { ...latest, error: lastLine(latest.error) }
              : null,
            lock: lock
              ? { queueId: lock.queueId, unlockable: lock.unlockable }
              : null,
          },
        });
      },
    );

    router.post(
      '/documents/:type/records/:id/unlock',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Force unlock a document',
        description:
          '`unlock_document`: takes the lock of a queued submit or cancel off the document (the "Force Unlock" of the refusal, offered after thirty minutes). Needs the update action on the document.',
        operationId: 'unlockDocument',
        responses: {
          '200': dataResponse(z.object({ unlocked: z.boolean() })),
          ...errors,
        },
      }),
      apiValidator('param', RecordParams),
      async (context) => {
        const { userId, ctx } = userOf(context);
        const { type, id } = context.req.valid('param');
        const caller = { authz: ctx, userId };
        const entry = app.container.resolve(documentServiceToken);
        const found = await entry.canView(caller, type, id);
        if (!found || !queue().queues(type))
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'DOC_NOT_FOUND',
            domain: DOMAIN,
            message: 'This document is not there.',
          });
        if (!(await entry.canAct(caller, entry.type(type), id, 'update')))
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: DOMAIN,
            message: 'Unlocking needs the update action on the document.',
          });
        return context.json({
          data: { unlocked: await queue().unlockDocument(userId, type, id) },
        });
      },
    );

    return router;
  });

/** `format_tb`: the last line of the error, which is what the banner shows. */
function lastLine(error: string | null): string | null {
  if (!error) return null;
  const lines = error.trim().split('\n');
  return lines[lines.length - 1] ?? null;
}
