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
import { Hono, type MiddlewareHandler } from 'hono';
import { z } from 'zod';

import {
  MAX_ASSIGNEES,
  MAX_DESCRIPTION,
  MAX_TODO_PAGE,
  TODO_PRIORITIES,
  TODO_STATUSES,
  TodoError,
  todoServiceToken,
  type TodoErrorReason,
} from '../todo/service.js';
import { callerOf, translate as translateDocuments } from './documents.js';

const STATUS: Record<
  TodoErrorReason,
  'NOT_FOUND' | 'PERMISSION_DENIED' | 'INVALID_ARGUMENT'
> = {
  ASSIGNEE_NOT_FOUND: 'INVALID_ARGUMENT',
  ASSIGNEE_CANNOT_VIEW: 'INVALID_ARGUMENT',
  ONLY_ASSIGNEE_CLOSES: 'PERMISSION_DENIED',
  TODO_NOT_FOUND: 'NOT_FOUND',
  INVALID_CURSOR: 'INVALID_ARGUMENT',
};

/** The documents service's refusals as the record routes answer them, then the ToDo's own. */
async function translate<T>(work: () => Promise<T>): Promise<T> {
  return translateDocuments(async () => {
    try {
      return await work();
    } catch (caught) {
      if (caught instanceof TodoError)
        throw new ApiError({
          status: STATUS[caught.reason],
          reason: caught.reason,
          domain: 'documents',
          message: caught.message,
          ...(caught.field
            ? {
                fieldViolations: [
                  { field: caught.field, description: caught.message },
                ],
              }
            : {}),
        });
      throw caught;
    }
  });
}

const typeKey = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,47}$/u);
const recordId = z.string().min(1).max(64);
const RecordParams = z.object({ type: typeKey, id: recordId }).strict();
const AssigneeParams = z
  .object({ type: typeKey, id: recordId, userId: z.string().min(1).max(64) })
  .strict();

const Person = z.object({ id: z.string(), name: z.string() });
export const TodoSchema = z
  .object({
    id: z.string(),
    assignee: Person,
    assignedBy: Person.nullable(),
    description: z.string(),
    priority: z.enum(TODO_PRIORITIES),
    dueDate: z.string().nullable(),
    createdAt: z.string(),
    mine: z.boolean(),
  })
  .meta({ ref: 'RecordTodo' });
const MyTodoSchema = TodoSchema.extend({
  status: z.enum(TODO_STATUSES),
  record: z.object({
    type: z.string(),
    typeTitle: z.string(),
    titleKey: z.string(),
    id: z.string(),
    number: z.string().nullable(),
  }),
}).meta({ ref: 'MyTodo' });

const AssignInput = z
  .object({
    assignTo: z.array(z.string().min(1).max(64)).min(1).max(MAX_ASSIGNEES),
    description: z.string().max(MAX_DESCRIPTION).optional(),
    date: z.iso.date().optional(),
    priority: z.enum(TODO_PRIORITIES).optional(),
  })
  .strict();

const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '500': apiErrorResponse(500),
};

const BASE = '/documents/:type/records/:id';

/**
 * Assign To (frappe/desk/form/assign_to.py; docs/design/assign-to.md): the ToDo of a record and a person's own list. Every route needs
 * the right to view the record (404 outside it); closing is the assignee's alone.
 */
export const todoRoutes: AppApiRouteContribution<Application> = defineApiRoutes(
  (app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const todos = () => app.container.resolve(todoServiceToken);
    const identity = authz.middleware();
    const authorization: MiddlewareHandler = async (context, next) =>
      (context.var as { authz?: unknown }).authz
        ? next()
        : identity(context as Parameters<typeof identity>[0], next);
    for (const path of [
      `${BASE}/assignments`,
      `${BASE}/assignments/*`,
      `${BASE}/assignOptions`,
      '/todos',
    ])
      router.use(path, auth.required(), authorization);

    router.get(
      `${BASE}/assignments`,
      describeRoute({
        tags: ['Documents'],
        summary: "A record's open ToDo",
        description:
          '`assign_to.get`: the ToDo of the record that are neither closed nor cancelled, oldest first. Needs the right to view the record (404 outside it).',
        operationId: 'listRecordAssignments',
        responses: { '200': dataResponse(z.array(TodoSchema)), ...errors },
      }),
      apiValidator('param', RecordParams),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const found = await translate(() =>
          todos().list(callerOf(context), type, id),
        );
        return context.json({ data: found });
      },
    );

    router.post(
      `${BASE}/assignments`,
      describeRoute({
        tags: ['Documents'],
        summary: 'Assign a record to people',
        description: `\`assign_to.add\`: one open ToDo for each person named (at most ${MAX_ASSIGNEES}), with a note (empty becomes "Assignment for <type> <number>"), a Complete By date (today by default) and a priority (medium by default). A person who already has an open ToDo here is listed in \`alreadyAssigned\`. Each person must be an enabled user (400 \`ASSIGNEE_NOT_FOUND\`); a person who cannot open a document is shared it, a catalog record they cannot view is refused (400 \`ASSIGNEE_CANNOT_VIEW\`). Each person but the assigner is told. Needs the right to view the record, and an \`Idempotency-Key\` header: the same key answers the first call again with \`Idempotency-Replayed: true\`.`,
        operationId: 'assignRecord',
        responses: {
          '201': dataResponse(
            z.object({
              assignments: z.array(TodoSchema),
              alreadyAssigned: z.array(Person),
            }),
          ),
          '409': apiErrorResponse(
            409,
            'The operation key belongs to another request (`OPERATION_CONFLICT`).',
          ),
          ...errors,
        },
      }),
      apiValidator('param', RecordParams),
      apiValidator('json', AssignInput),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const input = context.req.valid('json');
        const key = context.req.header('Idempotency-Key');
        if (!key)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'OPERATION_KEY_REQUIRED',
            domain: 'app',
            message: 'An assignment requires an Idempotency-Key header.',
          });
        const made = await translate(() =>
          todos().assign(callerOf(context), type, id, input, key),
        );
        if (made.replayed) context.header('Idempotency-Replayed', 'true');
        return context.json({ data: made.result }, 201);
      },
    );

    router.post(
      `${BASE}/assignments/:userId/close`,
      describeRoute({
        tags: ['Documents'],
        summary: 'Complete my ToDo on a record',
        description:
          "`assign_to.close`: the ToDo of `userId` becomes Closed. Only that person completes it (403 `ONLY_ASSIGNEE_CLOSES`). Setting a status, so it needs no operation key. Answers the record's open ToDo.",
        operationId: 'closeRecordAssignment',
        responses: { '200': dataResponse(z.array(TodoSchema)), ...errors },
      }),
      apiValidator('param', AssigneeParams),
      async (context) => {
        const { type, id, userId } = context.req.valid('param');
        const found = await translate(() =>
          todos().close(callerOf(context), type, id, userId),
        );
        return context.json({ data: found });
      },
    );

    router.delete(
      `${BASE}/assignments/:userId`,
      describeRoute({
        tags: ['Documents'],
        summary: 'Remove a person from a record',
        description:
          "`assign_to.remove`: the person's ToDo becomes Cancelled and they are told. Needs the right to view the record. Setting a status, so it needs no operation key. Answers the record's open ToDo.",
        operationId: 'removeRecordAssignment',
        responses: { '200': dataResponse(z.array(TodoSchema)), ...errors },
      }),
      apiValidator('param', AssigneeParams),
      async (context) => {
        const { type, id, userId } = context.req.valid('param');
        const found = await translate(() =>
          todos().remove(callerOf(context), type, id, userId),
        );
        return context.json({ data: found });
      },
    );

    router.get(
      `${BASE}/assignOptions`,
      describeRoute({
        tags: ['Documents'],
        summary: 'People who may be assigned a record',
        description:
          'Enabled people matching `search` (accents and case ignored), at most 20. For a catalog record only people who can already open it. Needs the right to view the record.',
        operationId: 'listRecordAssignOptions',
        responses: { '200': dataResponse(z.array(Person)), ...errors },
      }),
      apiValidator('param', RecordParams),
      apiValidator(
        'query',
        z.object({ search: z.string().max(100).optional() }),
      ),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const { search } = context.req.valid('query');
        const found = await translate(() =>
          todos().options(callerOf(context), type, id, search ?? ''),
        );
        return context.json({ data: found });
      },
    );

    router.get(
      '/todos',
      describeRoute({
        tags: ['Documents'],
        summary: 'My ToDo list',
        description: `The ToDo the caller holds or gave, newest first, \`limit\` at a time (default 20, at most ${MAX_TODO_PAGE}); filter by \`status\`; pass \`nextCursor\` back as \`cursor\`. A record the caller cannot open keeps its type and no number.`,
        operationId: 'listMyTodos',
        responses: {
          '200': dataResponse(
            z.object({
              items: z.array(MyTodoSchema),
              nextCursor: z.string().nullable(),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator(
        'query',
        z.object({
          status: z.enum(TODO_STATUSES).optional(),
          cursor: z.string().max(1000).optional(),
          limit: z.coerce.number().int().min(1).max(MAX_TODO_PAGE).optional(),
        }),
      ),
      async (context) => {
        const query = context.req.valid('query');
        const page = await translate(() =>
          todos().mine(callerOf(context), query),
        );
        return context.json({ data: page });
      },
    );

    return router;
  },
);
