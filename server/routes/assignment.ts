import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { userAdministrationServiceToken } from '@nocobase/app-plugin-authentication/server';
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
  type ApiErrorStatus,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import {
  AssignmentService,
  assignmentServiceToken,
  MAX_DUE_HOURS,
  TARGET_RULES,
  WorkError,
  type WorkErrorReason,
  type WorkItem,
} from '../assignment/service.js';
import { RECEIVE_MODES } from '../assignment/receivers.js';
import { approvalServiceToken } from '../approval/service.js';
import { AUDIT_TABLE } from '../audit/service.js';
import { describeSources } from '../assignment/describe.js';
import { documentPath, previewPath } from '../process/path.js';
import { documentRegistryToken } from '../documents/registry.js';
import {
  documentServiceToken,
  type DocumentCaller,
} from '../documents/service.js';
import { OrgError, organizationServiceToken } from '../organization/service.js';
import {
  AUTO_MODES,
  dispatchersOf,
  INTAKE_MODES,
  intakeOf,
  type OrgSnapshot,
} from '../organization/tree.js';
import { PROCESS_SETTINGS } from '../providers/process.js';
import { callerOf, translate as translateDocuments } from './documents.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
  type OperationReceipt,
} from '../shared/operation-receipt.js';

const PROCESS = { type: 'settings', id: PROCESS_SETTINGS.id } as const;
const ROLES = {
  type: 'settings',
  id: 'authorization.permission-sets',
} as const;
const ORG = { type: 'settings', id: 'org.units' } as const;
const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const STATUS: Record<WorkErrorReason, ApiErrorStatus> = {
  ITEM_NOT_FOUND: 'NOT_FOUND',
  ITEM_TAKEN: 'ABORTED',
  ITEM_NOT_OPEN: 'FAILED_PRECONDITION',
  NOT_ALLOWED: 'PERMISSION_DENIED',
  REASON_REQUIRED: 'INVALID_ARGUMENT',
  TARGET_INVALID: 'INVALID_ARGUMENT',
  LINES_INVALID: 'INVALID_ARGUMENT',
  STEP_NOT_FOUND: 'NOT_FOUND',
  STEP_INVALID: 'INVALID_ARGUMENT',
  STEP_CONFLICT: 'ABORTED',
};

/** Work errors in the `assignment` domain, organisation errors in `org`, document errors as the documents API. */
export async function translate<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await translateDocuments(work);
  } catch (error) {
    if (error instanceof WorkError)
      throw new ApiError({
        status: STATUS[error.reason],
        reason: error.reason,
        domain: 'assignment',
        message: error.message,
        ...(error.field
          ? {
              fieldViolations: [
                { field: error.field, description: error.message },
              ],
            }
          : {}),
        ...(error.details ? { metadata: error.details } : {}),
      });
    if (error instanceof OrgError)
      throw new ApiError({
        status:
          error.reason === 'UNIT_NOT_FOUND' ? 'NOT_FOUND' : 'INVALID_ARGUMENT',
        reason: error.reason,
        domain: 'org',
        message: error.message,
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
const stepId = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9_]{0,47}\.[A-Za-z][A-Za-z0-9_]{0,31}$/u);
const ItemParams = z.object({ itemId: id }).strict();
const UnitParams = z.object({ unitId: id }).strict();
const StepParams = z.object({ stepId }).strict();
const DocParams = z.object({ type: typeKey, id }).strict();
const ItemsQuery = z
  .object({
    view: z.enum(['mine', 'queue', 'done', 'unit', 'unitDone']).optional(),
    unitId: id.optional(),
    /** With `view=mine`: what this person holds, for whoever may lock their account. */
    userId: id.optional(),
    limit: z.coerce.number().int().min(1).max(200).optional(),
    cursor: z.string().max(200).optional(),
  })
  .strict();
const ReceiversQuery = z.object({ role: id.optional() }).strict();
const ReceiversInput = z
  .object({
    changes: z
      .array(
        z
          .object({
            type: typeKey,
            roleKey: id.nullable(),
            mode: z.enum(RECEIVE_MODES),
            assigneeId: id.nullish(),
            version: z.number().int().min(0),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();
const ItemIds = z.array(id).min(1).max(100);
const DispatchInput = z
  .object({
    itemIds: ItemIds,
    /** One of them: a member or dispatcher of the unit holding the items, or a unit directly under it. */
    userId: id.optional(),
    unitId: id.optional(),
    /** Change who does work already given ("Người làm"). */
    reassign: z.boolean().optional(),
  })
  .strict();
const ItemsInput = z.object({ itemIds: ItemIds }).strict();
const ReasonInput = z
  .object({ reason: z.string().trim().min(1).max(500) })
  .strict();
const SplitInput = z.object({ lineIds: z.array(id).min(1).max(1000) }).strict();
const StepsQuery = z.object({ type: typeKey.optional() }).strict();
const hours = z.number().int().min(1).max(MAX_DUE_HOURS).nullable();
const PreviewInput = z
  .object({
    type: typeKey,
    id: id.optional(),
    values: z.record(z.string(), z.unknown()).optional(),
    items: z.array(z.string().max(64)).max(1000).optional(),
  })
  .strict();
const StepInput = z
  .object({
    enabled: z.boolean(),
    targetRule: z.enum(TARGET_RULES),
    targetUnitId: id.nullable().optional(),
    targetField: z.string().max(64).nullable().optional(),
    dispatchDueHours: hours.optional(),
    workDueHours: hours.optional(),
    /** The version the page showed; a newer one answers 409 `STEP_CONFLICT`. */
    expectedVersion: z.number().int().min(0).optional(),
  })
  .strict();
const IntakeInput = z
  .object({
    mode: z.enum(INTAKE_MODES),
    assigneeId: id.nullable().optional(),
    autoMode: z.enum(AUTO_MODES).nullable().optional(),
    dispatcherIds: z.array(id).max(100).optional(),
    autoAssigneeIds: z.array(id).max(500).optional(),
  })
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
 * `/api/work` (assignment.md; build-plan.md, phase 10). Every signed-in person reads and acts on the work they hold,
 * dispatch or may claim: anybody else's item reads as 404, whatever the role ("Chia, nhận, trả lại việc không phải
 * quyền tích trong trang Vai trò"). The steps are System settings › Quy trình (`settings:process` read to read,
 * `assignment` to change); a unit's intake is Tổ chức (`settings:org.units` read and update).
 */
export const assignmentRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const service = (): AssignmentService =>
      app.container.resolve(assignmentServiceToken);
    const organization = () => app.container.resolve(organizationServiceToken);
    const require = (
      resource: typeof PROCESS | typeof ORG | typeof ROLES,
      action: string,
    ) =>
      createMiddleware(async (context, next) => {
        await authzOf(context).require({ resource, action });
        await next();
      });
    const ok = (context: Context) => context.json({ data: { ok: true } });

    const names = async (ids: readonly string[]) => {
      const result = new Map<string, string>();
      const users = app.container.has(userAdministrationServiceToken)
        ? app.container.resolve(userAdministrationServiceToken)
        : undefined;
      const wanted = [...new Set(ids)];
      for (let at = 0; at < wanted.length && users; at += 100) {
        const page = await users.list({
          userIds: wanted.slice(at, at + 100),
          pageSize: 100,
          kind: 'all',
        });
        for (const user of page.items) result.set(user.id, user.name);
      }
      return result;
    };
    /** Who last gave back each waiting item that carries a reason, from the trail, in one statement. */
    const returnersOf = async (items: readonly WorkItem[]) => {
      const result = new Map<string, string>();
      const wanted = items.filter(
        (item) => item.status === 'queued' && item.note,
      );
      if (!wanted.length) return result;
      const rows = await app.container
        .resolve(databaseManagerToken)
        .connection()
        .query.selectFrom(AUDIT_TABLE)
        .select(['actorId', 'changes'])
        .where('action', '=', 'work.return')
        .where('objectId', 'in', [...new Set(wanted.map((i) => i.sourceId))])
        .orderBy('occurredAt')
        .execute<{ actorId: string | null; changes: unknown }>();
      const ids = new Set(wanted.map((item) => item.id));
      for (const row of rows) {
        const changes = (
          typeof row.changes === 'string'
            ? JSON.parse(row.changes)
            : row.changes
        ) as { details?: { workItemId?: string } } | null;
        const itemId = changes?.details?.workItemId;
        if (itemId && ids.has(itemId) && row.actorId)
          result.set(itemId, row.actorId);
      }
      return result;
    };

    /** An item as the Inbox reads it: titles as translation keys, people and units by name, never a field value. */
    const present = async (
      items: readonly WorkItem[],
      snapshot: OrgSnapshot,
      caller: DocumentCaller,
    ) => {
      const registry = app.container.resolve(documentRegistryToken);
      const toneOf = (key: string) => {
        const type = registry.get(key);
        return type ? registry.toneOf(type) : null;
      };
      const returners = await returnersOf(items);
      const people = await names(
        [
          ...items.flatMap((item) => [item.assigneeId, item.assignedById]),
          ...returners.values(),
        ].filter((value): value is string => !!value),
      );
      const summaries = await describeSources(
        {
          database: app.container.resolve(databaseManagerToken),
          registry,
          documents: app.container.resolve(documentServiceToken),
          work: service(),
        },
        caller,
        items,
      );
      const steps = new Map(
        service()
          .declaredSteps()
          .map((step) => [step.id, step]),
      );
      const now = Date.now();
      return items.map((item) => ({
        id: item.id,
        stepId: item.stepId,
        status: item.status,
        queueKind: item.queueKind,
        source: {
          type: item.sourceType,
          id: item.sourceId,
          number: item.sourceNumber,
          typeTitle: registry.get(item.sourceType)?.title ?? item.sourceType,
          tone: toneOf(item.sourceType),
        },
        target: {
          type: item.targetType,
          typeTitle: registry.get(item.targetType)?.title ?? item.targetType,
          tone: toneOf(item.targetType),
        },
        lineIds: item.lineIds,
        // Whether the module lets this work be split by lines ("Tách dòng" in Hàng chờ's actions).
        splitLines: Boolean(steps.get(item.stepId)?.splitLines),
        /** The step's name ("Giao hàng"), a translation key. */
        title: steps.get(item.stepId)?.title ?? null,
        summary: summaries.get(item.id) ?? null,
        assignedBy: item.assignedById
          ? {
              id: item.assignedById,
              name: people.get(item.assignedById) ?? item.assignedById,
            }
          : null,
        unit: item.holderUnitId
          ? {
              id: item.holderUnitId,
              title:
                snapshot.units.get(item.holderUnitId)?.title ??
                item.holderUnitId,
            }
          : null,
        assignee: item.assigneeId
          ? {
              id: item.assigneeId,
              name: people.get(item.assigneeId) ?? item.assigneeId,
            }
          : null,
        arrivedAt: item.arrivedAt.toISOString(),
        assignedAt: item.assignedAt?.toISOString() ?? null,
        dueAt: item.dueAt?.toISOString() ?? null,
        overdue: !!item.dueAt && item.dueAt.getTime() <= now,
        downstream: item.downstreamId
          ? { type: item.downstreamType, id: item.downstreamId }
          : null,
        doneAt: item.doneAt?.toISOString() ?? null,
        cancelledAt: item.cancelledAt?.toISOString() ?? null,
        note: item.note,
        /** Who gave it back, while it waits again. */
        returnedBy: returners.has(item.id)
          ? {
              id: returners.get(item.id)!,
              name:
                people.get(returners.get(item.id)!) ?? returners.get(item.id)!,
            }
          : null,
        updatedAt: item.updatedAt.toISOString(),
      }));
    };

    router.use('/work/*', auth.required(), authz.middleware());

    const pathDeps = () => ({
      database: app.container.resolve(databaseManagerToken),
      registry: app.container.resolve(documentRegistryToken),
      documents: app.container.resolve(documentServiceToken),
      approval: app.container.resolve(approvalServiceToken),
      work: service(),
      organization: organization(),
      ...(app.container.has(userAdministrationServiceToken)
        ? { users: app.container.resolve(userAdministrationServiceToken) }
        : {}),
    });

    router.post(
      '/work/route/preview',
      describeRoute({
        tags: ['Work'],
        summary: 'The road of a document before it is sent',
        description:
          '`type`, the header `values` being typed, the goods on its lines (`items`, so only the steps they give work to are named) and, for a saved document, `id`. Needs create on the type, or submit/update on the record. `approval` is what Gửi duyệt would do (the same computation): steps with their people and stand-ins, the flow diagram and the branch taken; `blocked`/`problems` what would refuse it; `downstream` the departments that get work afterwards; `fields` the header fields to ask again on. Figures of a hidden information group are left out. Reads only.',
        operationId: 'previewDocumentRoute',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('json', PreviewInput),
      async (context) => {
        const input = context.req.valid('json');
        const caller = callerOf(context);
        return context.json({
          data: await translate(() =>
            previewPath(pathDeps(), caller, {
              type: input.type,
              ...(input.id ? { id: input.id } : {}),
              ...(input.values ? { values: input.values } : {}),
              ...(input.items ? { items: input.items } : {}),
            }),
          ),
        });
      },
    );

    router.get(
      '/work/route/:type/:id',
      describeRoute({
        tags: ['Work'],
        summary: 'The road of a saved document',
        description:
          'Needs the right to view the document. `rounds`: every time it was sent, newest first, with the diagram of the flow version it took, the steps, the resubmission note and what changed; `work`: the work it sent on, to each person, with the documents made; `events`, `next`, `pending`.',
        operationId: 'getDocumentRoute',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('param', DocParams),
      async (context) => {
        const { type, id: recordId } = context.req.valid('param');
        const caller = callerOf(context);
        return context.json({
          data: await translate(() =>
            documentPath(pathDeps(), caller, type, recordId),
          ),
        });
      },
    );

    // ---- The Inbox ------------------------------------------------------------------------------------------------

    router.get(
      '/work/count',
      describeRoute({
        tags: ['Work'],
        summary: 'How much work waits for me',
        description:
          '`assigned`: open items assigned to me; `queue`: items waiting in the queues I dispatch or share. Indexed counts.',
        operationId: 'countWork',
        responses: {
          '200': dataResponse(
            z.object({ assigned: z.number(), queue: z.number() }),
          ),
          ...errors,
        },
      }),
      async (context) => {
        const { userId } = callerOf(context);
        return context.json({ data: await service().counts(userId) });
      },
    );

    router.get(
      '/work/badge',
      describeRoute({
        tags: ['Work'],
        summary: 'The number on "Công việc"',
        description:
          '`mine`: my open work and ToDo; `approvals`: what waits for my decision; `unclaimed`: work nobody has in the units I dispatch or share; `total`: the three. One statement.',
        operationId: 'countWorkBadge',
        responses: {
          '200': dataResponse(
            z.object({
              mine: z.number(),
              approvals: z.number(),
              unclaimed: z.number(),
              total: z.number(),
            }),
          ),
          ...errors,
        },
      }),
      async (context) =>
        context.json({
          data: await service().badge(callerOf(context).userId),
        }),
    );

    router.get(
      '/work/tabs',
      describeRoute({
        tags: ['Work'],
        summary: 'The department tabs of "Công việc"',
        description:
          'Each unit I give work in (`role` `dispatch`) or share a queue of (`pool`) that a step feeds or that holds work: `queued` waiting for somebody, `open` not finished.',
        operationId: 'listWorkTabs',
        responses: { '200': dataResponse(z.array(Anything)), ...errors },
      }),
      async (context) =>
        context.json({
          data: await service().tabs(callerOf(context).userId),
        }),
    );

    router.get(
      '/work/items/:itemId/lines',
      describeRoute({
        tags: ['Work'],
        summary: 'The lines of an item, for "Chia từng món"',
        description:
          'Every line of the source that still has something left for the step of this item, with the open piece holding it and its person. Someone else’s item is 404.',
        operationId: 'listWorkLines',
        responses: { '200': dataResponse(z.array(Anything)), ...errors },
      }),
      apiValidator('param', ItemParams),
      async (context) => {
        const { itemId } = context.req.valid('param');
        const caller = callerOf(context);
        return context.json({
          data: await translate(async () => {
            const rows = await service().splitLinesOf(caller.userId, itemId);
            const connection = app.container
              .resolve(databaseManagerToken)
              .connection();
            const itemIds = [
              ...new Set(rows.flatMap((row) => row.line.itemId ?? [])),
            ];
            const uomIds = [
              ...new Set(rows.flatMap((row) => row.line.uomId ?? [])),
            ];
            const goods = itemIds.length
              ? await connection.query
                  .selectFrom('items')
                  .select(['id', 'name', 'imageFileId'])
                  .where('id', 'in', itemIds)
                  .execute<Record<string, unknown>>()
              : [];
            const uoms = uomIds.length
              ? await connection.query
                  .selectFrom('uoms')
                  .select(['id', 'name'])
                  .where('id', 'in', uomIds)
                  .execute<Record<string, unknown>>()
              : [];
            const good = new Map(goods.map((row) => [String(row.id), row]));
            const unit = new Map(
              uoms.map((row) => [String(row.id), String(row.name)]),
            );
            const people = await names(
              rows.flatMap((row) => row.piece!.assigneeId ?? []),
            );
            return rows.map(({ line, piece }) => ({
              lineId: line.lineId,
              name:
                (good.get(line.itemId ?? '')?.name as string | undefined) ??
                line.name,
              qty: line.left,
              uom: line.uomId ? (unit.get(line.uomId) ?? line.uomId) : null,
              itemId: line.itemId ?? null,
              imageFileId:
                (good.get(line.itemId ?? '')?.imageFileId as string | null) ??
                null,
              pieceId: piece!.id,
              /** The piece holds only this line. */
              alone: piece!.lineIds?.length === 1,
              status: piece!.status,
              assignee: piece!.assigneeId
                ? {
                    id: piece!.assigneeId,
                    name: people.get(piece!.assigneeId) ?? piece!.assigneeId,
                  }
                : null,
            }));
          }),
        });
      },
    );

    router.get(
      '/work/items',
      describeRoute({
        tags: ['Work'],
        summary: 'My work',
        description:
          '`view=mine` (default) open items assigned to me; `done` items I finished or that were cancelled; `queue` items waiting in the queues I work (`unitId` keeps one unit). Newest first; pass `nextCursor` back as `cursor`. `userId` with `view=mine` reads what another person holds (the "Đang giữ" tab of their profile) and requires `user` disable.',
        operationId: 'listWork',
        responses: {
          '200': dataResponse(
            z.object({
              items: z.array(Anything),
              nextCursor: z.string().nullable(),
              units: z.array(Anything),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('query', ItemsQuery),
      async (context) => {
        const query = context.req.valid('query');
        const { userId } = callerOf(context);
        const other =
          query.userId && query.userId !== userId ? query.userId : undefined;
        if (other)
          await authzOf(context).require({
            resource: { type: 'user', id: '*' },
            action: 'disable',
          });
        // With the roles' queues, which the organisation alone does not know.
        const snapshot = await service().snapshot();
        const page = await translate(() =>
          service().list(other ?? userId, {
            // Another person's work is only ever what they hold now.
            view: other ? 'mine' : (query.view ?? 'mine'),
            ...(query.unitId ? { unitId: query.unitId } : {}),
            ...(query.limit ? { limit: query.limit } : {}),
            ...(query.cursor ? { cursor: query.cursor } : {}),
          }),
        );
        const queues = service().queueUnits(snapshot, userId);
        return context.json({
          data: {
            items: await present(page.items, snapshot, callerOf(context)),
            nextCursor: page.nextCursor,
            // The units whose queue I work, for the unit filter of Hàng chờ.
            units: [
              ...queues.dispatch.map((unit) => ({
                id: unit,
                role: 'dispatch',
              })),
              ...queues.pool
                .filter((unit) => intakeOf(snapshot, unit).mode === 'pool')
                .map((unit) => ({ id: unit, role: 'pool' })),
            ].map((unit) => ({
              ...unit,
              title: snapshot.units.get(unit.id)?.title ?? unit.id,
            })),
          },
        });
      },
    );

    router.get(
      '/work/items/:itemId',
      describeRoute({
        tags: ['Work'],
        summary: 'One work item',
        description:
          'The item, what I may do with it now (`actions`: create, giveBack, dispatch, reassign, selfAssign, split, claim, takeBack), the source lines it covers and the source status (`sourceStatus`; paused means it cannot be created now). Someone else’s item is 404.',
        operationId: 'getWork',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('param', ItemParams),
      async (context) => {
        const { itemId } = context.req.valid('param');
        const caller = callerOf(context);
        const { userId } = caller;
        return context.json({
          data: await translate(async () => {
            const detail = await service().detail(userId, itemId);
            const snapshot = await service().snapshot();
            const [item] = await present([detail.item], snapshot, caller);
            return {
              ...item,
              sourceStatus: detail.sourceStatus,
              splitLines: detail.splitLines,
              lines: detail.lines,
              actions: detail.actions,
            };
          }),
        });
      },
    );

    router.get(
      '/work/units/:unitId/candidates',
      describeRoute({
        tags: ['Work'],
        summary: 'Who "Chia cho…" offers',
        description:
          "The unit's active members and dispatchers with their unfinished work (`open`), and its active sub-units with their intake mode. Only a dispatcher of the unit.",
        operationId: 'listWorkCandidates',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('param', UnitParams),
      async (context) => {
        const { unitId } = context.req.valid('param');
        const { userId } = callerOf(context);
        return context.json({
          data: await translate(() => service().candidates(userId, unitId)),
        });
      },
    );

    const act = <S extends z.ZodType>(
      path: string,
      summary: string,
      description: string,
      operationId: string,
      schema: S,
      run: (
        userId: string,
        input: z.infer<S>,
        itemId: string | undefined,
        receipt: OperationReceipt,
      ) => Promise<unknown>,
      perItem = true,
    ) =>
      router.post(
        perItem ? `/work/items/:itemId/${path}` : `/work/items/${path}`,
        describeRoute({
          tags: ['Work'],
          summary,
          description: description + RECEIPT_NOTE,
          operationId,
          responses: { '200': dataResponse(Anything), ...errors, ...conflict },
        }),
        apiValidator('json', schema),
        async (context) => {
          const input = context.req.valid('json' as never) as z.infer<S>;
          const itemId = perItem ? context.req.param('itemId') : undefined;
          const { userId } = callerOf(context);
          // The caller's operation key: the same click retried moves the work once (assignment.md, "Submission keys").
          const receipt = operationReceipt(context, app.appName, userId);
          const result = await translate(() =>
            run(userId, input, itemId, receipt),
          );
          markReplayed(context, receipt);
          return result === undefined
            ? ok(context)
            : context.json({ data: result });
        },
      );

    act(
      'dispatch',
      'Give work to a person or a sub-unit ("Chia cho…")',
      'Each item must wait in the queue of a unit I dispatch. `userId`: an active member or dispatcher of that unit; `unitId`: an active unit directly under it, which takes the work its own way. All or none; an item someone took meanwhile answers 409 `ITEM_TAKEN`.',
      'dispatchWork',
      DispatchInput,
      (userId, input, _itemId, receipt) =>
        service().dispatch(
          userId,
          input.itemIds,
          {
            ...(input.userId ? { userId: input.userId } : {}),
            ...(input.unitId ? { unitId: input.unitId } : {}),
          },
          receipt,
          input.reassign,
        ),
      false,
    );
    act(
      'selfAssign',
      'Do the work myself ("Tự làm")',
      'A dispatcher takes items waiting in their unit’s queue.',
      'selfAssignWork',
      ItemsInput,
      (userId, input, _itemId, receipt) =>
        service().selfAssign(userId, input.itemIds, receipt),
      false,
    );
    act(
      'claim',
      'Claim work from a shared queue ("Nhận")',
      'The first to claim gets it; anybody after answers 409 `ITEM_TAKEN` ("đã có người nhận").',
      'claimWork',
      z.object({}).strict(),
      (userId, _input, itemId, receipt) =>
        service().claim(userId, itemId!, receipt),
    );
    act(
      'return',
      'Give work back ("Trả lại")',
      'My item goes back to the queue of the unit that gave it, with the reason; its dispatchers give it again by hand.',
      'returnWork',
      ReasonInput,
      (userId, input, itemId, receipt) =>
        service().giveBack(userId, itemId!, input.reason, receipt),
    );
    act(
      'takeBack',
      'Take work back to give it again ("Chia lại")',
      'A dispatcher of a unit the item went through takes it back into that unit’s queue, from the person or sub-unit holding it. Not when done.',
      'takeBackWork',
      z.object({}).strict(),
      (userId, _input, itemId, receipt) =>
        service().takeBack(userId, itemId!, receipt),
    );
    act(
      'split',
      'Split work by lines ("Tách dòng")',
      'The lines picked become a new item in the same queue (`data.itemId`); the rest stay. Only for a step that splits by lines, and some lines, not all.',
      'splitWork',
      SplitInput,
      async (userId, input, itemId, receipt) => ({
        itemId: await service().split(userId, itemId!, input.lineIds, receipt),
      }),
    );

    router.get(
      '/work/documents/:type/:id',
      describeRoute({
        tags: ['Work'],
        summary: 'The work of one document',
        description:
          'Every item made from the document, unfinished first, for "Chứng từ liên quan" on its page ("Lập B: đã giao Hùng, hạn 25/11"). Needs the right to view the document.',
        operationId: 'listDocumentWork',
        responses: { '200': dataResponse(z.array(Anything)), ...errors },
      }),
      apiValidator('param', DocParams),
      async (context) => {
        const { type, id: recordId } = context.req.valid('param');
        const caller = callerOf(context);
        return context.json({
          data: await translate(async () => {
            await app.container
              .resolve(documentServiceToken)
              .get(caller, type, recordId);
            const items = await service().ofSource(type, recordId);
            const order = { queued: 0, assigned: 0, done: 1, cancelled: 2 };
            return present(
              [...items].sort((a, b) => order[a.status] - order[b.status]),
              await service().snapshot(),
              caller,
            );
          }),
        });
      },
    );

    // ---- Quy trình › Phân việc ------------------------------------------------------------------------------------

    router.get(
      '/work/steps',
      describeRoute({
        tags: ['Work'],
        summary: 'The work steps of the document types',
        description:
          'Every execution part a module declared able to make work, with what is set on it: on or off, where the work goes (`fixed` unit, a unit `field` of the source, or the `sourceUnit`), the dispatch and work deadlines in hours. `type` keeps one source type.',
        operationId: 'listWorkSteps',
        responses: { '200': dataResponse(z.array(Anything)), ...errors },
      }),
      require(PROCESS, 'read'),
      apiValidator('query', StepsQuery),
      async (context) => {
        const { type } = context.req.valid('query');
        return context.json({
          data: await translate(() => service().steps(type)),
        });
      },
    );

    router.put(
      '/work/steps/:stepId',
      describeRoute({
        tags: ['Work'],
        summary: 'Set a work step',
        description:
          'Saved as a new version; items already made keep theirs. Needs `settings:process` `assignment`. 409 `STEP_CONFLICT` when `expectedVersion` is not the current one.' +
          RECEIPT_NOTE,
        operationId: 'saveWorkStep',
        responses: {
          '200': dataResponse(Anything),
          ...errors,
          ...conflict,
        },
      }),
      require(PROCESS, 'assignment'),
      apiValidator('param', StepParams),
      apiValidator('json', StepInput),
      async (context) => {
        const { stepId: step } = context.req.valid('param');
        const { expectedVersion, ...input } = context.req.valid('json');
        const { userId } = callerOf(context);
        const receipt = operationReceipt(context, app.appName, userId);
        const saved = await translate(() =>
          service().saveStep(
            userId,
            step,
            {
              enabled: input.enabled,
              targetRule: input.targetRule,
              targetUnitId: input.targetUnitId ?? null,
              targetField: input.targetField ?? null,
              dispatchDueHours: input.dispatchDueHours ?? null,
              workDueHours: input.workDueHours ?? null,
            },
            expectedVersion,
            receipt,
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data: saved });
      },
    );

    // ---- Vai trò › "Nhận việc": which role receives each module ----------------------------------------------------

    router.get(
      '/work/receivers',
      describeRoute({
        tags: ['Work'],
        summary: 'Which role receives the work of each module',
        description:
          'Needs read on roles. `modules`: every document type a work step makes, its receiving role, way (`dispatch`, `pool`, `direct`), person and `warnings` (`noHolder`, `noHead`, `assigneeGone`, `cannotCreate`). With `role`, also who holds it, who would share its work out, and `mayCreate` per module.',
        operationId: 'listWorkReceivers',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      require(ROLES, 'read'),
      apiValidator('query', ReceiversQuery),
      async (context) => {
        const { role } = context.req.valid('query');
        return context.json({
          data: await translate(() => service().receiversView(role)),
        });
      },
    );

    router.put(
      '/work/receivers',
      describeRoute({
        tags: ['Work'],
        summary: 'Set who receives modules',
        description:
          'Needs update on roles. All changes are saved in one transaction. `roleKey` null: nobody. `version` as read (0 when nobody received it); 409 `STEP_CONFLICT` when it moved on. The role page saves these together with the levels instead (`PUT /erp/permissions/roles/:key/levels`, `receivers`).',
        operationId: 'saveWorkReceivers',
        responses: { '200': dataResponse(Anything), ...errors, ...conflict },
      }),
      require(ROLES, 'update'),
      apiValidator('json', ReceiversInput),
      async (context) => {
        const { changes } = context.req.valid('json');
        const { userId } = callerOf(context);
        await translate(() => service().saveReceivers(userId, changes));
        return ok(context);
      },
    );

    // ---- Tổ chức › a unit's "Nhận việc" ---------------------------------------------------------------------------

    router.get(
      '/work/units/:unitId/steps',
      describeRoute({
        tags: ['Work'],
        summary: 'The work steps that send their work to this unit',
        description:
          '"Các bước gửi việc về đây": the steps switched on whose receiver is this unit, fixed (`targetRule` `fixed`), each as `GET /work/steps` lists it (`sourceType`, `targetType`, `title`, `partKey`, deadlines). A step whose receiver is a field or the source\'s unit depends on each document and is not listed. Needs `settings:org.units` read; 404 for an unknown unit.',
        operationId: 'listUnitWorkSteps',
        responses: { '200': dataResponse(z.array(Anything)), ...errors },
      }),
      require(ORG, 'read'),
      apiValidator('param', UnitParams),
      async (context) => {
        const { unitId } = context.req.valid('param');
        return context.json({
          data: await translate(async () => {
            const snapshot = await organization().snapshot();
            if (!snapshot.units.has(unitId))
              throw new WorkError('ITEM_NOT_FOUND', `No unit ${unitId}.`);
            return service().stepsTo(unitId);
          }),
        });
      },
    );

    router.get(
      '/work/units/:unitId/intake',
      describeRoute({
        tags: ['Work'],
        summary: 'How a unit takes work',
        description:
          'Its mode (`dispatch`, `direct`, `auto`, `pool`), the person of Giao thẳng, the rule and people of Chia tự động (members only, with their unfinished work and who round robin gives the next item to), and the dispatchers: the head and deputies (`default`) and the people named. Needs `settings:org.units` read.',
        operationId: 'getUnitIntake',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      require(ORG, 'read'),
      apiValidator('param', UnitParams),
      async (context) => {
        const { unitId } = context.req.valid('param');
        return context.json({
          data: await translate(async () => {
            const snapshot = await organization().snapshot();
            const unit = snapshot.units.get(unitId);
            if (!unit)
              throw new WorkError('ITEM_NOT_FOUND', `No unit ${unitId}.`);
            const intake = intakeOf(snapshot, unitId);
            const named = snapshot.dispatchers.get(unitId) ?? [];
            const fixed = dispatchersOf(snapshot, unitId).filter(
              (user) => !named.includes(user),
            );
            const members = (snapshot.members.get(unitId) ?? []).map(
              (row) => row.userId,
            );
            // Members only: work is dealt to members, and `PUT` refuses anyone else, so a name left by someone who
            // has gone would only make the page's next save fail.
            const auto = (snapshot.autoAssignees.get(unitId) ?? []).filter(
              (user) => members.includes(user),
            );
            const people = await names([
              ...fixed,
              ...named,
              ...auto,
              ...members,
              ...(intake.assigneeId ? [intake.assigneeId] : []),
            ]);
            const counts = await service().openCounts(
              app.container.resolve(databaseManagerToken).connection(),
              [...new Set([...members, ...auto])],
            );
            const person = (user: string) => ({
              id: user,
              name: people.get(user) ?? user,
            });
            return {
              unitId,
              mode: intake.mode,
              assignee: intake.assigneeId ? person(intake.assigneeId) : null,
              autoMode: intake.autoMode,
              dispatchers: [
                ...fixed.map((user) => ({ ...person(user), default: true })),
                ...named.map((user) => ({ ...person(user), default: false })),
              ],
              autoAssignees: auto.map(person),
              members: members.map((user) => ({
                ...person(user),
                open: counts.get(user) ?? 0,
              })),
            };
          }),
        });
      },
    );

    router.put(
      '/work/units/:unitId/intake',
      describeRoute({
        tags: ['Work'],
        summary: 'Set how a unit takes work',
        description:
          'Applies to work arriving after it; items already waiting stay. Giao thẳng needs `assigneeId`; Chia tự động deals to `autoAssigneeIds` (members, in order; empty for every member). `dispatcherIds` are the dispatchers besides the head and deputies. Needs `settings:org.units` update.',
        operationId: 'saveUnitIntake',
        responses: { '200': Done, ...errors },
      }),
      require(ORG, 'update'),
      apiValidator('param', UnitParams),
      apiValidator('json', IntakeInput),
      async (context) => {
        const { unitId } = context.req.valid('param');
        const input = context.req.valid('json');
        await translate(() =>
          organization().setIntake(unitId, {
            mode: input.mode,
            assigneeId: input.assigneeId ?? null,
            autoMode: input.autoMode ?? null,
            ...(input.dispatcherIds
              ? { dispatcherIds: input.dispatcherIds }
              : {}),
            ...(input.autoAssigneeIds
              ? { autoAssigneeIds: input.autoAssigneeIds }
              : {}),
          }),
        );
        return ok(context);
      },
    );

    return router;
  });
