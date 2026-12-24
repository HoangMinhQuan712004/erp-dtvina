import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import { userAdministrationServiceToken } from '@nocobase/app-plugin-authentication/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import {
  ApiError,
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type ApiErrorStatus,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import {
  ApprovalError,
  approvalServiceToken,
  type ApprovalErrorReason,
} from '../approval/service.js';
import { orderTaskFacts } from '../approval/facts.js';
import { conditionFields } from '../approval/flow.js';
import { flowChanges, versionUse } from '../approval/log.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { userDirectoryToken } from '../users/directory.js';
import { PROCESS_SETTINGS } from '../providers/process.js';
import { callerOf, translate as translateDocuments } from './documents.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
  type OperationReceipt,
} from '../shared/operation-receipt.js';

const SETTINGS = { type: 'settings', id: PROCESS_SETTINGS.id } as const;
type ProcessAction = (typeof PROCESS_SETTINGS.actions)[number];
const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const STATUS: Record<ApprovalErrorReason, ApiErrorStatus> = {
  DOC_TYPE_NOT_FOUND: 'NOT_FOUND',
  DOC_NOT_FOUND: 'NOT_FOUND',
  TASK_NOT_FOUND: 'NOT_FOUND',
  TASK_NOT_PENDING: 'ABORTED',
  NOT_ALLOWED: 'FAILED_PRECONDITION',
  SELF_APPROVAL: 'INVALID_ARGUMENT',
  USER_NOT_FOUND: 'INVALID_ARGUMENT',
  RETURN_TARGET_INVALID: 'INVALID_ARGUMENT',
  REASON_REQUIRED: 'INVALID_ARGUMENT',
  NOT_INVOLVED: 'PERMISSION_DENIED',
  FLOW_NOT_FOUND: 'NOT_FOUND',
  FLOW_INVALID: 'INVALID_ARGUMENT',
  FLOW_CONFLICT: 'ABORTED',
  FLOW_DEFAULT: 'FAILED_PRECONDITION',
  FLOW_USED: 'FAILED_PRECONDITION',
  FLOW_ORDER_INVALID: 'INVALID_ARGUMENT',
  DELEGATION_NOT_FOUND: 'NOT_FOUND',
  DELEGATION_INVALID: 'INVALID_ARGUMENT',
  DELEGATION_OVERLAP: 'ALREADY_EXISTS',
};

/** Approval errors in the `approval` domain; document errors (a step refused, a stale plan) as the documents API. */
async function translate<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await translateDocuments(work);
  } catch (error) {
    if (error instanceof ApprovalError)
      throw new ApiError({
        status: STATUS[error.reason],
        reason: error.reason,
        domain: 'approval',
        message: error.message,
        ...(error.metadata ? { metadata: error.metadata } : {}),
        ...(error.field
          ? {
              fieldViolations: [
                { field: error.field, description: error.message },
              ],
            }
          : {}),
      });
    throw error;
  }
}

const id = z.string().min(1).max(64);
const typeKey = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,47}$/u);
const comment = z.string().max(2000);
const TaskParams = z.object({ taskId: id }).strict();
const DocParams = z.object({ type: typeKey, id }).strict();
const FlowParams = z.object({ flowId: id }).strict();
const VersionParams = z
  .object({ flowId: id, version: z.coerce.number().int().min(1) })
  .strict();
const TypeParams = z.object({ type: typeKey }).strict();
const ChangesParams = z
  .object({ type: typeKey, version: z.coerce.number().int().min(1) })
  .strict();
const ChangesQuery = z
  .object({ against: z.coerce.number().int().min(1).optional() })
  .strict();
const DelegationParams = z.object({ delegationId: id }).strict();
const TasksQuery = z
  .object({
    view: z.enum(['pending', 'handled', 'submitted']).optional(),
    type: typeKey.optional(),
    overdue: z.enum(['true', 'false']).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    cursor: z.string().max(400).optional(),
  })
  .strict();
const ApproveInput = z.object({ comment: comment.optional() }).strict();
const RejectInput = z
  .object({
    reason: z.string().min(1).max(2000),
    /** A level index the level lets the rejecter choose, or `submitter`. */
    returnTo: z
      .union([z.literal('submitter'), z.number().int().min(0).max(100)])
      .optional(),
    /** The lines to fix, by line id; the screen marks them for the submitter. */
    lineIds: z.array(id).max(1000).optional(),
  })
  .strict();
const PeopleInput = z
  .object({
    userIds: z.array(id).min(1).max(20),
    comment: comment.optional(),
  })
  .strict();
const PeopleOnlyInput = z
  .object({ userIds: z.array(id).min(1).max(20) })
  .strict();
const PersonInput = z.object({ userId: id }).strict();
const TransferInput = z
  .object({ userId: id, reason: z.string().min(1).max(2000) })
  .strict();
const AnswerInput = z
  .object({ agree: z.boolean(), comment: comment.optional() })
  .strict();
const CommentInput = z
  .object({ comment: z.string().min(1).max(2000) })
  .strict();
const FlowsQuery = z.object({ type: typeKey }).strict();
const TypeFlowInput = z
  .object({
    /** The whole diagram (schema 2); 400 `FLOW_INVALID` with `metadata.node` and `metadata.code`. */
    definition: z.unknown().optional(),
    active: z.boolean().optional(),
    /** The version the editor loaded; 0 when the type had no flow. */
    expectedVersion: z.number().int().min(0),
  })
  .strict();
const DelegationInput = z
  .object({
    toUserId: id,
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
    /** Only these document types; all of them when absent. */
    types: z.array(typeKey).max(100).nullable().optional(),
    /** Move the tasks already waiting for the person when it starts. */
    moveExisting: z.boolean().optional(),
  })
  .strict();
const AdminDelegationInput = DelegationInput.extend({
  fromUserId: id,
}).strict();
const DelegationsQuery = z
  .object({
    userId: id.optional(),
    includeEnded: z.enum(['true', 'false']).optional(),
  })
  .strict();
const UserOptionsQuery = z
  .object({
    search: z.string().max(100).optional(),
    page: z.coerce.number().int().min(1).optional(),
  })
  .strict();
const ReplaceInput = z
  .object({
    fromUserId: id,
    toUserId: id,
    /** Move the tasks pending for `fromUserId` too (default yes). */
    moveOpen: z.boolean().optional(),
  })
  .strict();
const ReplacePreviewQuery = z.object({ fromUserId: id }).strict();
const MineQuery = z
  .object({ includeEnded: z.enum(['true', 'false']).optional() })
  .strict();

const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '500': apiErrorResponse(500),
};
const conflict = { '409': apiErrorResponse(409) };
const Anything = z.record(z.string(), z.unknown());
const Done = dataResponse(z.object({ ok: z.literal(true) }));

/**
 * `/api/approvals` (approval.md; build-plan.md, phase 9). Every signed-in person reads and acts on their own tasks: a
 * task of someone else reads as 404, whatever the role ("Server kiểm theo việc duyệt, không theo vai trò"). The
 * progress of a document needs only the right to view it, which approvers have. Flows are System settings › Quy trình
 * (`settings:process` read to read, `approvalFlows` to change); delegations are each person's own, and anybody's with
 * `delegations`.
 */
export const approvalRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const service = () => app.container.resolve(approvalServiceToken);
    const documents = () => app.container.resolve(documentServiceToken);
    const allowed = (action: ProcessAction) =>
      createMiddleware(async (context, next) => {
        await authzOf(context).require({ resource: SETTINGS, action });
        await next();
      });
    /** Display names by user id; empty without the user administration service. */
    const namesOf = async (
      ids: readonly string[],
    ): Promise<Record<string, string>> => {
      const unique = [...new Set(ids.filter(Boolean))].slice(0, 100);
      if (!unique.length || !app.container.has(userAdministrationServiceToken))
        return {};
      const page = await app.container
        .resolve(userAdministrationServiceToken)
        .list({ userIds: unique, pageSize: 100, kind: 'all' });
      return Object.fromEntries(page.items.map((user) => [user.id, user.name]));
    };
    const ok = (context: Context) => context.json({ data: { ok: true } });
    /** The caller's operation key for a decision or a change that must run once (approval.md, "Submission keys"). */
    const keyed = (context: Context) => {
      const caller = callerOf(context);
      return {
        caller,
        userId: caller.userId,
        receipt: operationReceipt(context, app.appName, caller.userId),
      };
    };
    /**
     * The business fields of a type with their title keys, for the approver's summary of the document: an approver
     * reads every information group (approval.md, "Quyền"), so nothing here is hidden from them.
     */
    const businessFields = (typeKey: string) => {
      const type = app.container.resolve(documentRegistryToken).get(typeKey);
      return type
        ? Object.entries(type.fields).map(([name, field]) => ({
            name,
            type: field.type,
            title: field.title,
            ...(field.ref ? { ref: field.ref } : {}),
          }))
        : [];
    };

    router.use('/approvals/*', auth.required(), authz.middleware());

    // ---- The Inbox: my tasks ------------------------------------------------------------------------------------

    router.get(
      '/approvals/tasks',
      describeRoute({
        tags: ['Approvals'],
        summary: 'My approval tasks',
        description:
          '`view=pending` (default) the tasks waiting for me, newest first; `handled` those I decided, transferred or answered, by decision time; `submitted` the approval rounds of documents I sent. `type` keeps one document type, `overdue=true` the tasks past their deadline. `nextCursor` is passed back as `cursor` for the next page.',
        operationId: 'listApprovalTasks',
        responses: {
          '200': dataResponse(
            z.object({
              items: z.array(Anything),
              nextCursor: z.string().nullable(),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('query', TasksQuery),
      async (context) => {
        const query = context.req.valid('query');
        const caller = callerOf(context);
        return context.json({
          data: await translate(() =>
            service().inbox(
              caller.userId,
              {
                view: query.view ?? 'pending',
                ...(query.type ? { type: query.type } : {}),
                ...(query.overdue === 'true' ? { overdue: true } : {}),
                ...(query.limit ? { limit: query.limit } : {}),
                ...(query.cursor ? { cursor: query.cursor } : {}),
              },
              (type) => documents().seesTotal(caller, type),
            ),
          ),
        });
      },
    );

    router.get(
      '/approvals/tasks/count',
      describeRoute({
        tags: ['Approvals'],
        summary: 'How many approval tasks wait for me',
        description:
          'The number on the Inbox: one indexed count of my pending tasks.',
        operationId: 'countApprovalTasks',
        responses: {
          '200': dataResponse(z.object({ pending: z.number(), ever: z.boolean() })),
          ...errors,
        },
      }),
      async (context) => {
        const { userId } = callerOf(context);
        return context.json({
          data: {
            pending: await service().pendingCount(userId),
            ever: await service().everAssigned(userId),
          },
        });
      },
    );

    router.get(
      '/approvals/tasks/:taskId',
      describeRoute({
        tags: ['Approvals'],
        summary: 'One of my approval tasks',
        description:
          'The task, its level, what I may do on it now (`actions`), the levels a rejection may return to (`returnTargets`), and the document as I see it (`document`, every information group: approvers see them all). Someone else’s task is 404.',
        operationId: 'getApprovalTask',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('param', TaskParams),
      async (context) => {
        const { taskId } = context.req.valid('param');
        const caller = callerOf(context);
        return context.json({
          data: await translate(async () => {
            const task = await service().task(caller.userId, taskId);
            const document = await documents()
              .get(caller, String(task.type), String(task.recordId))
              .catch(() => null);
            return {
              ...task,
              document,
              fields: businessFields(String(task.type)),
            };
          }),
        });
      },
    );

    router.get(
      '/approvals/tasks/:taskId/facts',
      describeRoute({
        tags: ['Approvals'],
        summary: 'The figures beside an order waiting for my approval',
        description:
          'For a sales order or a purchase order: stock per line, what it is bought for, and, only with the price group of the document, unit prices, the price change against last time and the debt. Other types answer empty lines. Someone else’s task is 404.',
        operationId: 'getApprovalTaskFacts',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('param', TaskParams),
      async (context) => {
        const { taskId } = context.req.valid('param');
        const caller = callerOf(context);
        return context.json({
          data: await translate(async () => {
            const task = await service().task(caller.userId, taskId);
            const key = String(task.type);
            if (key !== 'salesOrder' && key !== 'purchaseOrder')
              return { lines: {} };
            const record = await documents().get(
              caller,
              key,
              String(task.recordId),
            );
            const type = app.container.resolve(documentRegistryToken).get(key);
            const levels = type
              ? await documents().groupLevels(caller, type)
              : null;
            const group = key === 'salesOrder' ? 'price' : 'cost';
            return orderTaskFacts(
              app.container.resolve(databaseManagerToken).connection(),
              documents(),
              caller,
              key,
              record,
              { priced: !!levels && levels.get(group) !== 'hidden' },
            );
          }),
        });
      },
    );

    const action = <S extends z.ZodType>(
      path: string,
      summary: string,
      description: string,
      operationId: string,
      schema: S,
      run: (
        userId: string,
        taskId: string,
        input: z.infer<S>,
        receipt: OperationReceipt,
      ) => Promise<void>,
    ) =>
      router.post(
        `/approvals/tasks/:taskId/${path}`,
        describeRoute({
          tags: ['Approvals'],
          summary,
          description: `${description} Someone else’s task is 404; a task already decided or no longer needed is 409 \`TASK_NOT_PENDING\`.${RECEIPT_NOTE}`,
          operationId,
          responses: { '200': Done, ...conflict, ...errors },
        }),
        apiValidator('param', TaskParams),
        apiValidator('json', schema),
        async (context) => {
          const { taskId } = context.req.valid('param');
          const input = context.req.valid('json') as z.infer<S>;
          const { userId, receipt } = keyed(context);
          await translate(() => run(userId, taskId, input, receipt));
          markReplayed(context, receipt);
          return ok(context);
        },
      );

    action(
      'approve',
      'Approve',
      'With an optional comment. The level moves on by its groups’ decision modes; the last level approves the document.',
      'approveApprovalTask',
      ApproveInput,
      (userId, taskId, input, receipt) =>
        service().approve(userId, taskId, input, receipt),
    );
    action(
      'reject',
      'Reject',
      'A reason is required. The level returns the document as configured: to the submitter (Bị trả lại), to the previous level, to a level chosen with `returnTo` when the level allows it, or ends it (Đã huỷ).',
      'rejectApprovalTask',
      RejectInput,
      (userId, taskId, input, receipt) =>
        service().reject(userId, taskId, input, receipt),
    );
    action(
      'consult',
      'Ask for opinions first ("trước tôi")',
      'When the level allows adding people. Each person answers Đồng ý or Không đồng ý; my task waits until all answered. The submitter is never added (400 `SELF_APPROVAL`).',
      'consultApprovalTask',
      PeopleInput,
      (userId, taskId, input, receipt) =>
        service().consult(userId, taskId, input, receipt),
    );
    action(
      'answer',
      'Answer a request for an opinion',
      'Only on a consultation task. The answer is for reference; the asker decides.',
      'answerApprovalTask',
      AnswerInput,
      (userId, taskId, input, receipt) =>
        service().answer(userId, taskId, input, receipt),
    );
    action(
      'addAfter',
      'Add someone after me ("sau tôi")',
      'When the level allows adding people. Their task starts once I approve, in the same level.',
      'addAfterApprovalTask',
      PersonInput,
      (userId, taskId, input, receipt) =>
        service().addAfter(userId, taskId, input, receipt),
    );
    action(
      'addWith',
      'Add people with me ("cùng tôi")',
      'When the level allows adding people. They join my groups and decide by each group’s mode.',
      'addWithApprovalTask',
      PeopleOnlyInput,
      (userId, taskId, input, receipt) =>
        service().addWith(userId, taskId, input, receipt),
    );
    action(
      'transfer',
      'Transfer my task',
      'When the level allows transferring. A reason is required; my task becomes Đã chuyển.',
      'transferApprovalTask',
      TransferInput,
      (userId, taskId, input, receipt) =>
        service().transfer(userId, taskId, input, receipt),
    );

    // ---- A document's approval ----------------------------------------------------------------------------------

    router.get(
      '/approvals/documents/:type/:id/summary',
      describeRoute({
        tags: ['Approvals'],
        summary:
          'What a record page needs to know about the approval of a document',
        description:
          "`hasRuns`: the document was sent for approval at least once. `taskId`: the caller's pending task on its running round, or null. Needs the right to view the document (404 otherwise).",
        operationId: 'getApprovalSummary',
        responses: {
          '200': dataResponse(
            z.object({ hasRuns: z.boolean(), taskId: z.string().nullable() }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', DocParams),
      async (context) => {
        const { type, id: recordId } = context.req.valid('param');
        const caller = callerOf(context);
        return context.json({
          data: await translate(async () => {
            await documents().get(caller, type, recordId);
            return service().documentSummary(caller.userId, type, recordId);
          }),
        });
      },
    );

    router.get(
      '/approvals/documents/:type/:id/progress',
      describeRoute({
        tags: ['Approvals'],
        summary: 'Approval progress of a document',
        description:
          'Every round, newest first: its flow and version, each level with status (skipped ones with `skipReason`), its groups and members, and every task with result, comment and time. Needs the right to view the document (404 otherwise).',
        operationId: 'getApprovalProgress',
        responses: { '200': dataResponse(z.array(Anything)), ...errors },
      }),
      apiValidator('param', DocParams),
      async (context) => {
        const { type, id: recordId } = context.req.valid('param');
        const caller = callerOf(context);
        return context.json({
          data: await translate(async () => {
            await documents().get(caller, type, recordId);
            return service().documentProgress(type, recordId);
          }),
        });
      },
    );

    router.post(
      '/approvals/documents/:type/:id/comments',
      describeRoute({
        tags: ['Approvals'],
        summary: 'Comment without deciding ("Cho ý kiến")',
        description:
          'By the submitter or a person who holds or held a task on the document (403 `NOT_INVOLVED` otherwise). Kept in the document’s activity (audit trail).' +
          RECEIPT_NOTE,
        operationId: 'commentApproval',
        responses: { '200': Done, ...errors },
      }),
      apiValidator('param', DocParams),
      apiValidator('json', CommentInput),
      async (context) => {
        const { type, id: recordId } = context.req.valid('param');
        const input = context.req.valid('json');
        const { caller, receipt } = keyed(context);
        await translate(async () => {
          await documents().get(caller, type, recordId);
          await service().comment(
            caller.userId,
            type,
            recordId,
            input.comment,
            receipt,
          );
        });
        markReplayed(context, receipt);
        return ok(context);
      },
    );

    // ---- Delegations --------------------------------------------------------------------------------------------

    router.get(
      '/approvals/delegations',
      describeRoute({
        tags: ['Approvals'],
        summary: 'My delegations',
        description:
          'Given by me or to me; ended and cancelled ones only with `includeEnded=true`. `state` is scheduled, active, ended or cancelled.',
        operationId: 'listMyApprovalDelegations',
        responses: { '200': dataResponse(z.array(Anything)), ...errors },
      }),
      apiValidator('query', MineQuery),
      async (context) => {
        const query = context.req.valid('query');
        const { userId } = callerOf(context);
        return context.json({
          data: await service().listDelegations({
            userId,
            includeEnded: query.includeEnded === 'true',
          }),
        });
      },
    );

    router.post(
      '/approvals/delegations',
      describeRoute({
        tags: ['Approvals'],
        summary: 'Delegate my approvals',
        description:
          'From `startsAt` to `endsAt`, new tasks of mine go to `toUserId` (one hop; never when they sent the document). `moveExisting` also moves the tasks waiting when it starts. Two of my delegations never overlap (409 `DELEGATION_OVERLAP`).' +
          RECEIPT_NOTE,
        operationId: 'createMyApprovalDelegation',
        responses: {
          '200': dataResponse(z.object({ id: z.string() })),
          ...conflict,
          ...errors,
        },
      }),
      apiValidator('json', DelegationInput),
      async (context) => {
        const input = context.req.valid('json');
        const { userId, receipt } = keyed(context);
        const created = await translate(() =>
          service().createDelegation(
            userId,
            {
              fromUserId: userId,
              toUserId: input.toUserId,
              startsAt: new Date(input.startsAt),
              endsAt: new Date(input.endsAt),
              types: input.types ?? null,
              moveExisting: input.moveExisting ?? false,
            },
            receipt,
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data: { id: created } });
      },
    );

    router.post(
      '/approvals/delegations/:delegationId/cancel',
      describeRoute({
        tags: ['Approvals'],
        summary: 'End a delegation now',
        description:
          'My own, or anybody’s with `settings:process` `delegations`. Tasks it already moved stay where they are.' +
          RECEIPT_NOTE,
        operationId: 'cancelApprovalDelegation',
        responses: { '200': Done, ...errors },
      }),
      apiValidator('param', DelegationParams),
      async (context) => {
        const { delegationId } = context.req.valid('param');
        const { userId, receipt } = keyed(context);
        const row = await service().delegation(delegationId);
        const own = row && String(row.fromUserId) === userId;
        if (!own) {
          const admin = await authzOf(context)
            .can({ resource: SETTINGS, action: 'delegations' })
            .catch(() => false);
          if (!row || !admin)
            throw new ApiError({
              status: 'NOT_FOUND',
              reason: 'DELEGATION_NOT_FOUND',
              domain: 'approval',
              message: 'This delegation does not exist or ended already.',
            });
        }
        await translate(() =>
          service().cancelDelegation(userId, delegationId, receipt),
        );
        markReplayed(context, receipt);
        return ok(context);
      },
    );

    router.get(
      '/approvals/admin/delegations',
      allowed('delegations'),
      describeRoute({
        tags: ['Approvals'],
        summary: 'Every delegation',
        description:
          'System settings › Quy trình, with `delegations`. `userId` keeps those given by or to one person.',
        operationId: 'listApprovalDelegations',
        responses: { '200': dataResponse(z.array(Anything)), ...errors },
      }),
      apiValidator('query', DelegationsQuery),
      async (context) => {
        const query = context.req.valid('query');
        return context.json({
          data: await service().listDelegations({
            ...(query.userId ? { userId: query.userId } : {}),
            includeEnded: query.includeEnded === 'true',
          }),
        });
      },
    );

    router.post(
      '/approvals/admin/delegations',
      allowed('delegations'),
      describeRoute({
        tags: ['Approvals'],
        summary: 'Delegate the approvals of someone',
        description:
          'An administrator sets a delegation for `fromUserId` (when they are away). Same rules as delegating one’s own.' +
          RECEIPT_NOTE,
        operationId: 'createApprovalDelegation',
        responses: {
          '200': dataResponse(z.object({ id: z.string() })),
          ...conflict,
          ...errors,
        },
      }),
      apiValidator('json', AdminDelegationInput),
      async (context) => {
        const input = context.req.valid('json');
        const { userId, receipt } = keyed(context);
        const created = await translate(() =>
          service().createDelegation(
            userId,
            {
              fromUserId: input.fromUserId,
              toUserId: input.toUserId,
              startsAt: new Date(input.startsAt),
              endsAt: new Date(input.endsAt),
              types: input.types ?? null,
              moveExisting: input.moveExisting ?? false,
            },
            receipt,
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data: { id: created } });
      },
    );

    router.post(
      '/approvals/admin/delegations/preview',
      allowed('delegations'),
      describeRoute({
        tags: ['Approvals'],
        summary: 'What a delegation of someone would do, without saving it',
        description:
          'Read-only: `moving` is how many tasks pending for `fromUserId` the delegation would move when `moveExisting` is on (the first five listed), `overlap` whether it covers part of another delegation of the same person. Needs the `delegations` action; nothing is written.',
        operationId: 'previewApprovalDelegation',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('json', AdminDelegationInput),
      async (context) => {
        const input = context.req.valid('json');
        return context.json({
          data: await translate(() =>
            service().previewDelegation({
              fromUserId: input.fromUserId,
              toUserId: input.toUserId,
              startsAt: new Date(input.startsAt),
              endsAt: new Date(input.endsAt),
              types: input.types ?? null,
            }),
          ),
        });
      },
    );

    // ---- Flows (System settings › Quy trình, tab Luồng duyệt) ---------------------------------------------------

    router.get(
      '/approvals/flows',
      allowed('read'),
      describeRoute({
        tags: ['Approvals'],
        summary: 'The approval flows of a document type',
        description:
          'In the order they are tried; the default (`isDefault`) last. Each with its current definition and version.',
        operationId: 'listApprovalFlows',
        responses: { '200': dataResponse(z.array(Anything)), ...errors },
      }),
      apiValidator('query', FlowsQuery),
      async (context) => {
        const { type } = context.req.valid('query');
        return context.json({
          data: await translate(() => service().listFlows(type)),
        });
      },
    );

    router.get(
      '/approvals/types/:type/flow',
      allowed('read'),
      describeRoute({
        tags: ['Approvals'],
        summary: 'The approval flow of a document type, as a diagram',
        description:
          'The diagram (`graph`, schema 2), its `version`, whether it is `active`, `legacy` (still of the first shape: levels, read as steps) and what the checker finds in it (`issues`, each with `code`, `level`, `node`).',
        operationId: 'getApprovalTypeFlow',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('param', TypeParams),
      async (context) => {
        const { type } = context.req.valid('param');
        return context.json({
          data: await translate(() => service().getTypeFlow(type)),
        });
      },
    );

    router.put(
      '/approvals/types/:type/flow',
      allowed('approvalFlows'),
      describeRoute({
        tags: ['Approvals'],
        summary: 'Save the approval flow of a document type',
        description:
          'Saves the whole diagram as the next version; open runs keep theirs. `expectedVersion` is the version the editor loaded (0 for none): 409 `FLOW_CONFLICT` when newer. 400 `FLOW_INVALID` names the node (`metadata.node`, `metadata.code`) of the first error.' +
          RECEIPT_NOTE,
        operationId: 'saveApprovalTypeFlow',
        responses: {
          '200': dataResponse(
            z.object({ version: z.number(), flowId: z.string() }),
          ),
          ...conflict,
          ...errors,
        },
      }),
      apiValidator('param', TypeParams),
      apiValidator('json', TypeFlowInput),
      async (context) => {
        const { type } = context.req.valid('param');
        const input = context.req.valid('json');
        const { userId, receipt } = keyed(context);
        const saved = await translate(() =>
          service().putTypeFlow(userId, type, input, receipt),
        );
        markReplayed(context, receipt);
        return context.json({ data: saved });
      },
    );

    router.get(
      '/approvals/types/:type/flowVersions',
      allowed('read'),
      describeRoute({
        tags: ['Approvals'],
        summary: 'The saved versions of the flow of a document type',
        description:
          'The Nhật ký tab of a type’s flow page: newest first, each with the version, when it was saved, who saved it (`savedByName`), how many steps it has and its `schema` (1 the old levels, 2 a diagram). A version is read with `GET /approvals/flows/:flowId/versions/:version`.',
        operationId: 'listApprovalTypeFlowVersions',
        responses: { '200': dataResponse(z.array(Anything)), ...errors },
      }),
      apiValidator('param', TypeParams),
      async (context) => {
        const { type } = context.req.valid('param');
        return context.json({
          data: await translate(() => service().typeFlowVersions(type)),
        });
      },
    );

    router.get(
      '/approvals/types/:type/flowVersions/:version/changes',
      allowed('read'),
      describeRoute({
        tags: ['Approvals'],
        summary: 'What one version of a type’s flow changed',
        description:
          'Every change (`diffFlows`: `op`, `what`, `node`, …) of version `version` of the type’s current flow against `against` (the version before by default), in the order the diagram is read. `comparable` is false when either version is of the old shape (levels), with no changes. 404 `FLOW_NOT_FOUND` when a version does not exist.',
        operationId: 'getApprovalTypeFlowChanges',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('param', ChangesParams),
      apiValidator('query', ChangesQuery),
      async (context) => {
        const { type, version } = context.req.valid('param');
        const { against } = context.req.valid('query');
        const connection = app.container
          .resolve(databaseManagerToken)
          .connection();
        const found = await flowChanges(connection, type, version, against);
        if (!found)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'FLOW_NOT_FOUND',
            domain: 'approval',
            message: 'This flow version does not exist.',
          });
        return context.json({ data: found });
      },
    );

    router.get(
      '/approvals/admin/lockedApprovers',
      allowed('delegations'),
      describeRoute({
        tags: ['Approvals'],
        summary: 'Locked accounts that are still counted on to approve',
        description:
          'Read-only, for the suggestion of the tab Uỷ quyền: the people whose account is locked and who are still named by a "người cụ thể" step of a current flow (`steps`: type, step id and title) or still have pending approval tasks (`tasks`). Most tasks first. Needs `delegations`; nothing is written. The way to replace them is `POST /approvals/admin/replaceApprover` or a delegation.',
        operationId: 'listLockedApprovers',
        responses: { '200': dataResponse(z.array(Anything)), ...errors },
      }),
      async (context) => {
        const loads = await translate(() => service().approverLoads());
        const people = await app.container.resolve(userDirectoryToken).people();
        return context.json({
          data: people
            .filter((person) => person.disabled && loads.has(person.id))
            .map((person) => {
              const load = loads.get(person.id)!;
              return {
                userId: person.id,
                name: person.name,
                tasks: load.tasks,
                steps: load.steps,
              };
            })
            .filter((item) => item.tasks > 0 || item.steps.length > 0)
            .sort((a, b) => b.tasks - a.tasks || a.name.localeCompare(b.name))
            .slice(0, 100),
        });
      },
    );

    router.get(
      '/approvals/admin/replaceApprover/preview',
      allowed('approvalFlows'),
      allowed('delegations'),
      describeRoute({
        tags: ['Approvals'],
        summary: 'What "Thay hẳn một người" would touch',
        description:
          'Read-only. `steps` are the steps of the current flows that name `fromUserId` in a "người cụ thể" source (type, flow id, step id and title); `tasks` and `taskTypes` are the approval tasks pending for them; `peers` are up to twenty enabled people who approve the same types now (most pending tasks first), for the picker of the new person. Needs both `approvalFlows` and `delegations`.',
        operationId: 'previewReplaceApprover',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('query', ReplacePreviewQuery),
      async (context) => {
        const { fromUserId } = context.req.valid('query');
        const { peerIds, ...found } = await translate(() =>
          service().replacePreview(fromUserId),
        );
        // Who approves the same types now, by name and only enabled accounts: the picker lists them first.
        const people = peerIds.length
          ? await app.container.resolve(userDirectoryToken).people()
          : [];
        const byId = new Map(people.map((person) => [person.id, person]));
        return context.json({
          data: {
            ...found,
            peers: peerIds.flatMap((id) => {
              const person = byId.get(id);
              return person && !person.disabled
                ? [{ id, name: person.name }]
                : [];
            }),
          },
        });
      },
    );

    router.post(
      '/approvals/admin/replaceApprover',
      allowed('approvalFlows'),
      allowed('delegations'),
      describeRoute({
        tags: ['Approvals'],
        summary: 'Replace one approver by another everywhere',
        description:
          'For a person who leaves or changes job. In one transaction every current flow that names `fromUserId` in a "người cụ thể" source gets a new version naming `toUserId` (saved by the caller, so the flow’s Nhật ký shows it); with `moveOpen` the pending tasks of `fromUserId` move to `toUserId` like a transfer, with a reason on the document’s trail. A task whose new holder submitted the document stays (`kept`). Runs already open keep their own snapshot. Needs both `approvalFlows` and `delegations`; 400 when both ids are equal or the new person is not an active account.',
        operationId: 'replaceApprover',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('json', ReplaceInput),
      async (context) => {
        const input = context.req.valid('json');
        const { userId } = keyed(context);
        return context.json({
          data: await translate(() =>
            service().replaceApprover(userId, {
              fromUserId: input.fromUserId,
              toUserId: input.toUserId,
              moveOpen: input.moveOpen ?? true,
            }),
          ),
        });
      },
    );

    router.get(
      '/approvals/types/:type/fields',
      allowed('read'),
      describeRoute({
        tags: ['Approvals'],
        summary: 'The fields a flow of a document type may read',
        description:
          'What the flow editor offers for a condition and for the "người trong trường" source: the common fields (`unitId`, `ownerId`, `createdById`, `referenceNo`, titled `documents.columns.*`) and the type\'s own, with their kind, `ref` (user or unit) and title key. The same list `normalizeFlow` accepts.',
        operationId: 'listApprovalFlowFields',
        responses: { '200': dataResponse(z.array(Anything)), ...errors },
      }),
      apiValidator('param', TypeParams),
      (context) => {
        const { type: key } = context.req.valid('param');
        const type = app.container.resolve(documentRegistryToken).get(key);
        if (!type || type.kind !== 'document')
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'DOC_TYPE_NOT_FOUND',
            domain: 'approval',
            message: 'This document type does not exist.',
          });
        return context.json({
          data: Object.entries(conditionFields(type)).map(([name, field]) => {
            const own = type.fields[name];
            return {
              name,
              kind: field.kind,
              ...(field.ref ? { ref: field.ref } : {}),
              title: own?.title ?? `documents.columns.${name}`,
              // The choices of a choice field (titles are translation keys): the splitter offers one chip per value.
              ...(own?.options ? { options: own.options } : {}),
              ...(own?.catalog ? { catalog: own.catalog } : {}),
            };
          }),
        });
      },
    );

    router.get(
      '/approvals/userOptions',
      describeRoute({
        tags: ['Approvals'],
        summary: 'People to pick for an approval',
        description:
          'Enabled people by name, twenty per page, searched without accents over name, username and email: whom to consult, add or hand a task to, whom to delegate to, and the people of a flow. Any signed-in person; the action itself checks the rest.',
        operationId: 'listApprovalUserOptions',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({ id: z.string(), name: z.string(), email: z.string() }),
            ),
          ),
          ...errors,
        },
      }),
      apiValidator('query', UserOptionsQuery),
      async (context) => {
        const query = context.req.valid('query');
        const page = query.page ?? 1;
        const result = await app.container.resolve(userDirectoryToken).options({
          search: query.search,
          includeDisabled: false,
          exclude: new Set<string>(),
          page,
          pageSize: 20,
        });
        return context.json({
          data: result.items.map((user) => ({
            id: user.id,
            name: user.name,
            email: user.email,
          })),
          meta: { total: result.total, page, pageSize: 20 },
        });
      },
    );

    router.get(
      '/approvals/flows/:flowId',
      allowed('read'),
      describeRoute({
        tags: ['Approvals'],
        summary: 'One approval flow',
        description:
          'Its current definition, its versions (newest first, without definitions) and whether documents went through it (`used`: then it can only be turned off).',
        operationId: 'getApprovalFlow',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('param', FlowParams),
      async (context) => {
        const { flowId } = context.req.valid('param');
        return context.json({
          data: await translate(() => service().getFlow(flowId)),
        });
      },
    );

    router.get(
      '/approvals/flows/:flowId/versions/:version',
      allowed('read'),
      describeRoute({
        tags: ['Approvals'],
        summary: 'One saved version of a flow',
        description:
          'Versions never change; a run keeps the one it took, and the browser keeps the answer for good (`Cache-Control: immutable`). `savedByName`, and `usedFrom` / `usedTo`: when the version was saved and when the next one replaced it (`usedTo` is null while it is the latest).',
        operationId: 'getApprovalFlowVersion',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('param', VersionParams),
      async (context) => {
        const { flowId, version } = context.req.valid('param');
        const found = await translate(() =>
          service().getFlowVersion(flowId, version),
        );
        const connection = app.container
          .resolve(databaseManagerToken)
          .connection();
        const use = await versionUse(connection, flowId, version);
        const names = await namesOf(found.savedById ? [found.savedById] : []);
        // A saved version never changes: the browser may keep it for good.
        context.header('Cache-Control', 'private, max-age=31536000, immutable');
        return context.json({
          data: {
            ...found,
            savedByName: found.savedById
              ? (names[found.savedById] ?? null)
              : null,
            ...use,
          },
        });
      },
    );

    return router;
  });
