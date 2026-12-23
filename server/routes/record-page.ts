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
  emptyResponse,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { Hono, type MiddlewareHandler } from 'hono';
import { z } from 'zod';

import { AuditCursorError } from '../audit/service.js';
import { DOCUMENT_TONES } from '../documents/tone.js';
import {
  MAX_COMMENT_LENGTH,
  MAX_COMMENT_PAGE,
  MAX_MENTIONS,
  MENTION_CANDIDATES,
  MENTION_SCAN,
  MENTION_SUGGESTIONS,
  RecordCommentError,
  recordCommentServiceToken,
  type RecordCommentErrorReason,
} from '../record-page/comments.js';
import { MAX_COMMENT_FILES } from '../record-page/comment-files.js';
import {
  ACTIVITY_KINDS,
  MAX_ACTIVITY_ACTORS,
  MAX_ACTIVITY_PAGE,
  recordPageServiceToken,
} from '../record-page/service.js';
import { groupVisibility } from './audit.js';
import { CommentFileSchema } from './comment-files.js';
import { callerOf, translate as translateDocuments } from './documents.js';
import { TodoSchema } from './todo.js';

const STATUS: Record<
  RecordCommentErrorReason,
  'NOT_FOUND' | 'PERMISSION_DENIED' | 'INVALID_ARGUMENT'
> = {
  COMMENT_NOT_FOUND: 'NOT_FOUND',
  NOT_COMMENT_AUTHOR: 'PERMISSION_DENIED',
  MENTION_NOT_FOUND: 'INVALID_ARGUMENT',
  INVALID_CURSOR: 'INVALID_ARGUMENT',
  EMPTY_COMMENT: 'INVALID_ARGUMENT',
  FILE_NOT_PENDING: 'INVALID_ARGUMENT',
  TOO_MANY_FILES: 'INVALID_ARGUMENT',
  REPLY_NOT_FOUND: 'INVALID_ARGUMENT',
};

/** The documents service's refusals as the record routes answer them, then the comments' own. */
async function translate<T>(work: () => Promise<T>): Promise<T> {
  return translateDocuments(async () => {
    try {
      return await work();
    } catch (caught) {
      if (caught instanceof RecordCommentError)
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
      if (caught instanceof AuditCursorError)
        throw new ApiError({
          status: 'INVALID_ARGUMENT',
          reason: 'INVALID_CURSOR',
          domain: 'documents',
          message: caught.message,
          fieldViolations: [{ field: 'cursor', description: caught.message }],
        });
      throw caught;
    }
  });
}

const typeKey = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,47}$/u);
const recordId = z.string().min(1).max(64);
const RecordParams = z.object({ type: typeKey, id: recordId }).strict();
const CommentParams = z
  .object({ type: typeKey, id: recordId, commentId: z.string().min(1).max(64) })
  .strict();
const pageQuery = (max: number) =>
  z.object({
    /** `nextCursor` of the page before. */
    cursor: z.string().max(1000).optional(),
    limit: z.coerce.number().int().min(1).max(max).optional(),
  });
/** The Nhật ký tab's filters on top of a page: the first part of the action, who did it, and a time range (ISO). */
const ActivityQuery = pageQuery(MAX_ACTIVITY_PAGE).extend({
  kind: z.enum(ACTIVITY_KINDS).optional(),
  actorId: z.string().min(1).max(100).optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
});
const commentText = z
  .string()
  .trim()
  .max(MAX_COMMENT_LENGTH)
  .meta({ description: 'Plain text, trimmed; at most 4 000 characters.' });
const mentionIds = z
  .array(z.string().min(1).max(64))
  .max(MAX_MENTIONS)
  .optional()
  .meta({ description: 'Ids of the enabled people named with @.' });
const fileIds = z.array(z.uuid()).max(MAX_COMMENT_FILES).optional();
const CommentInput = z
  .object({
    body: commentText,
    mentions: mentionIds,
    fileIds: fileIds.meta({
      description:
        'Files uploaded to `commentFiles` and not sent yet; the body may then be empty.',
    }),
    replyToId: z.string().min(1).max(64).optional(),
  })
  .strict();
const CommentEdit = z
  .object({
    body: commentText,
    mentions: mentionIds,
    keepFileIds: fileIds.meta({
      description:
        'The files of the comment that stay; leave out to keep them all.',
    }),
  })
  .strict();
const CommentsQuery = pageQuery(MAX_COMMENT_PAGE).extend({
  through: z.string().min(1).max(64).optional(),
});

const Person = z.object({ id: z.string(), name: z.string() });
const CommentSchema = z
  .object({
    id: z.string(),
    author: Person,
    body: z.string(),
    mentions: z.array(Person),
    createdAt: z.string(),
    updatedAt: z.string(),
    editedAt: z.string().nullable(),
    mine: z.boolean(),
    files: z.array(CommentFileSchema),
    replyTo: z
      .object({
        id: z.string(),
        author: z.string(),
        excerpt: z.string(),
        deleted: z.boolean(),
      })
      .nullable(),
  })
  .meta({ ref: 'RecordComment' });
const RelatedItem = z
  .object({
    type: z.string(),
    typeTitle: z.string(),
    tone: z.enum(DOCUMENT_TONES).nullable(),
    depth: z.number(),
    id: z.string().nullable(),
    number: z.string().nullable(),
    status: z.string().nullable(),
    date: z.string().nullable(),
    amount: z.string().nullable(),
    forbidden: z.boolean(),
  })
  .meta({ ref: 'RecordRelatedItem' });
const PendingWork = z.object({
  key: z.string(),
  type: z.string(),
  typeTitle: z.string(),
  tone: z.enum(DOCUMENT_TONES).nullable(),
  title: z.string(),
  percent: z.number(),
});
const RecordPageSchema = z.object({
  record: z.record(z.string(), z.unknown()),
  refs: z.object({
    users: z.record(z.string(), z.string()),
    units: z.record(z.string(), z.string()),
  }),
  type: z.object({
    key: z.string(),
    kind: z.enum(['document', 'catalog']),
    title: z.string(),
    tone: z.enum(DOCUMENT_TONES),
    subsystem: z.string(),
  }),
  permissions: z.object({
    update: z.boolean(),
    delete: z.boolean(),
    duplicate: z.boolean(),
    changeOwner: z.boolean(),
    cancel: z.boolean(),
    comment: z.boolean(),
  }),
  /** `GET …/process` of the same record; null for a catalog. */
  process: z.record(z.string(), z.unknown()).nullable(),
  related: z.object({
    ancestors: z.array(RelatedItem),
    descendants: z.array(RelatedItem),
    truncated: z.boolean(),
    pending: z.array(PendingWork),
  }),
  approval: z.object({ taskId: z.string().nullable(), hasRuns: z.boolean() }),
  commentCount: z.number(),
  assignments: z.array(TodoSchema),
});
const ActivityDocument = z.object({
  type: z.string(),
  id: z.string().nullable(),
  number: z.string().nullable(),
  forbidden: z.boolean(),
});
const ActivitySchema = z
  .object({
    id: z.string(),
    occurredAt: z.string(),
    action: z.string(),
    category: z.string(),
    actor: z.object({
      type: z.enum(['user', 'system']),
      id: z.string().nullable(),
      name: z.string().nullable(),
    }),
    onBehalfOf: z
      .object({ id: z.string(), name: z.string().nullable() })
      .nullable(),
    reason: z.string().nullable(),
    changes: z
      .object({
        fields: z
          .record(
            z.string(),
            z.union([
              z.literal('hidden'),
              // The values as the audit trail kept them: any JSON a field can hold.
              z.object({ from: z.unknown(), to: z.unknown() }),
            ]),
          )
          .optional(),
        // Line rows added, removed and changed, as the audit trail kept them.
        rows: z.record(z.string(), z.unknown()).optional(),
        // What the action kept besides fields, such as the step's name or a comment's id.
        details: z.record(z.string(), z.unknown()).optional(),
      })
      .nullable(),
    cause: ActivityDocument.optional(),
    object: ActivityDocument.optional(),
    // Names of the people a change of owner names (by id), so the row reads "từ Lan sang Minh" without a directory read.
    people: z.record(z.string(), z.string()).optional(),
    // Names of the catalog records the changes name, by id.
    names: z.record(z.string(), z.string()).optional(),
    work: z
      .object({
        tag: z.string(),
        typeTitle: z.string(),
        amount: z
          .object({ value: z.number(), currency: z.string().nullable() })
          .optional(),
        quantity: z
          .object({
            qty: z.number(),
            uom: z.string().nullable(),
            item: z.string(),
          })
          .optional(),
        more: z.number().optional(),
        rest: z.number().optional(),
        direction: z.string().optional(),
        purpose: z.string().optional(),
        operation: z.string().optional(),
      })
      .optional(),
  })
  .meta({ ref: 'RecordActivity' });

const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '500': apiErrorResponse(500),
};

const BASE = '/documents/:type/records/:id';

/**
 * The record page's endpoints (build-plan.md, phase 11; docs/design/record-page.md): the one call that opens a
 * record, its comments and its activity. Each needs the right to view the record (404 outside the view scope, with
 * the denied row of the audit trail, exactly as reading it); deleting a comment is the author's alone.
 */
export const recordPageRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const pages = () => app.container.resolve(recordPageServiceToken);
    const comments = () => app.container.resolve(recordCommentServiceToken);
    const identity = authz.middleware();
    // The documents routes resolve the same context on `/documents/*` when they run first; resolve it only once.
    const authorization: MiddlewareHandler = async (context, next) =>
      (context.var as { authz?: unknown }).authz
        ? next()
        : identity(context as Parameters<typeof identity>[0], next);
    for (const path of [
      `${BASE}/page`,
      `${BASE}/comments`,
      `${BASE}/comments/*`,
      `${BASE}/mentionOptions`,
      `${BASE}/ownerOptions`,
      '/documents/:type/ownerOptions',
      `${BASE}/activity`,
      `${BASE}/activity/actors`,
    ])
      router.use(path, auth.required(), authorization);

    router.get(
      `${BASE}/page`,
      describeRoute({
        tags: ['Documents'],
        summary: 'Open a record with the blocks of its page',
        description:
          "One call for the record page: the record as `GET …/records/:id` reads it and the names its id fields hold; the type's key, kind, title key, tone and subsystem; which of update, delete, duplicate, changeOwner and cancel the caller may do on it now (the role's grant on this record and its status; cancel also needs nothing effective below); the process as `GET …/process` (null for a catalog); the documents above and below (at most 100 each way, nearest first), one the caller may not open with `forbidden` and no id, number or status; the parts still to be done with their progress while the document is approved, in progress or paused; the caller's pending approval task on it, whether it went through approval, and the number of comments. 404 outside the view scope.",
        operationId: 'getRecordPage',
        responses: { '200': dataResponse(RecordPageSchema), ...errors },
      }),
      apiValidator('param', RecordParams),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const bundle = await translate(() =>
          pages().bundle(callerOf(context), type, id),
        );
        return context.json({ data: bundle });
      },
    );

    router.get(
      `${BASE}/comments`,
      describeRoute({
        tags: ['Documents'],
        summary: "List a record's comments",
        description: `Newest first, \`limit\` at a time (default 20, at most ${MAX_COMMENT_PAGE}); pass \`nextCursor\` back as \`cursor\`, null on the last page. \`through\` answers from the newest down to that comment (a quoted comment, a notice's link). The first page carries \`counts\`: comments, pictures and videos, other files. Deleted comments are left out. \`mine\` marks the caller's own. Needs the right to view the record (404 outside it). Changes are announced on the realtime topic \`record-comments:<type>:<id>\`.`,
        operationId: 'listRecordComments',
        responses: {
          '200': dataResponse(
            z.object({
              items: z.array(CommentSchema),
              nextCursor: z.string().nullable(),
              counts: z
                .object({
                  all: z.number(),
                  media: z.number(),
                  files: z.number(),
                })
                .optional(),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', RecordParams),
      apiValidator('query', CommentsQuery),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const query = context.req.valid('query');
        const page = await translate(() =>
          comments().list(callerOf(context), type, id, query),
        );
        return context.json({ data: page });
      },
    );

    router.post(
      `${BASE}/comments`,
      describeRoute({
        tags: ['Documents'],
        summary: 'Comment on a record',
        description: `Anyone who may view the record may comment on it (404 outside the view scope). The comment takes the waiting files named by \`fileIds\` (at most 10; 400 \`FILE_NOT_PENDING\`) and may then have an empty body (400 \`EMPTY_COMMENT\` with neither). \`replyToId\` answers a comment: its author is told once, also when named. \`mentions\` names at most ${MAX_MENTIONS} enabled people (400 \`MENTION_NOT_FOUND\` otherwise); each one but the author who may view the record is told in the Inbox (and by browser push), with who wrote and on which record, never the text. Requires an \`Idempotency-Key\` header (400 \`OPERATION_KEY_REQUIRED\`): the same key answers the first comment again with \`Idempotency-Replayed: true\`.`,
        operationId: 'createRecordComment',
        responses: {
          '201': dataResponse(CommentSchema, 'The comment.'),
          '409': apiErrorResponse(
            409,
            'The operation key belongs to another request (`OPERATION_CONFLICT`).',
          ),
          ...errors,
        },
      }),
      apiValidator('param', RecordParams),
      apiValidator('json', CommentInput),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const input = context.req.valid('json');
        const key = context.req.header('Idempotency-Key');
        if (!key)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'OPERATION_KEY_REQUIRED',
            domain: 'app',
            message: 'A comment requires an Idempotency-Key header.',
          });
        const result = await translate(() =>
          comments().create(callerOf(context), type, id, input, key),
        );
        if (result.replayed) context.header('Idempotency-Replayed', 'true');
        return context.json({ data: result.comment }, 201);
      },
    );

    router.get(
      `${BASE}/mentionOptions`,
      describeRoute({
        tags: ['Documents'],
        summary: 'People the @ box may offer on a record',
        description: `Enabled people matching \`search\` (accents and case ignored) who may view this very record, judged with their own roles by the same check that decides who a mention notice reaches: at most ${MENTION_SUGGESTIONS}, found by checking the matches in batches of ${MENTION_CANDIDATES} (at most ${MENTION_SCAN} matches), by name. \`hiddenMatches\` is true when someone matched but was left out because they cannot view the record. Needs the right to view the record (404 outside it).`,
        operationId: 'listRecordMentionOptions',
        responses: {
          '200': dataResponse(
            z.object({ people: z.array(Person), hiddenMatches: z.boolean() }),
          ),
          ...errors,
        },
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
          comments().mentionSuggestions(
            callerOf(context),
            type,
            id,
            search ?? '',
          ),
        );
        return context.json({ data: found });
      },
    );

    router.get(
      `${BASE}/ownerOptions`,
      describeRoute({
        tags: ['Documents'],
        summary: 'People who may be named the owner of a record',
        description: `Enabled people matching \`search\` who would see the record once they own it: they view it now, or one of their roles views the type. \`data\` is the people by name (at most ${MENTION_SUGGESTIONS}); \`meta.hiddenMatches\` is true when someone matched but was left out. \`PUT …/owner\` refuses the others (400 \`OWNER_CANNOT_VIEW\`). Needs the right to view the record (404 outside it).`,
        operationId: 'listRecordOwnerOptions',
        responses: {
          '200': dataResponse(z.array(Person)),
          ...errors,
        },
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
          comments().ownerSuggestions(
            callerOf(context),
            type,
            id,
            search ?? '',
          ),
        );
        return context.json({
          data: found.people,
          meta: { hiddenMatches: found.hiddenMatches },
        });
      },
    );

    router.get(
      '/documents/:type/ownerOptions',
      describeRoute({
        tags: ['Documents'],
        summary: 'People who may be named the owner of many records of a type',
        description: `For "Đổi người phụ trách" on a list: enabled people matching \`search\` with a role that views the type, so that every record handed to them stays open to them. \`data\` is the people by name (at most ${MENTION_SUGGESTIONS}); \`meta.hiddenMatches\` is true when someone matched but was left out. \`PUT /documents/:type/owner\` refuses the others (400 \`OWNER_CANNOT_VIEW\`). Needs \`changeOwner\` on the type (403 otherwise).`,
        operationId: 'listTypeOwnerOptions',
        responses: {
          '200': dataResponse(z.array(Person)),
          ...errors,
        },
      }),
      apiValidator('param', z.object({ type: z.string().min(1).max(48) })),
      apiValidator(
        'query',
        z.object({ search: z.string().max(100).optional() }),
      ),
      async (context) => {
        const { type } = context.req.valid('param');
        const { search } = context.req.valid('query');
        const found = await translate(() =>
          comments().ownerSuggestionsForType(
            callerOf(context),
            type,
            search ?? '',
          ),
        );
        return context.json({
          data: found.people,
          meta: { hiddenMatches: found.hiddenMatches },
        });
      },
    );

    router.patch(
      `${BASE}/comments/:commentId`,
      describeRoute({
        tags: ['Documents'],
        summary: 'Change one of your comments',
        description:
          'Only the author (403 `NOT_COMMENT_AUTHOR`). The words, the people named, and which of its files stay. Only people newly named are told. The audit trail records that it was edited, never its text.',
        operationId: 'editRecordComment',
        responses: { '200': dataResponse(CommentSchema), ...errors },
      }),
      apiValidator('param', CommentParams),
      apiValidator('json', CommentEdit),
      async (context) => {
        const { type, id, commentId } = context.req.valid('param');
        const input = context.req.valid('json');
        const comment = await translate(() =>
          comments().edit(callerOf(context), type, id, commentId, input),
        );
        return context.json({ data: comment });
      },
    );

    router.delete(
      `${BASE}/comments/:commentId`,
      describeRoute({
        tags: ['Documents'],
        summary: 'Delete one of your comments',
        description:
          'Only the author deletes a comment (403 `NOT_COMMENT_AUTHOR`); it disappears from the list with its files, and the audit trail keeps its id. 404 outside the view scope or for a comment that is not there.',
        operationId: 'deleteRecordComment',
        responses: { '204': emptyResponse('Deleted.'), ...errors },
      }),
      apiValidator('param', CommentParams),
      async (context) => {
        const { type, id, commentId } = context.req.valid('param');
        await translate(() =>
          comments().remove(callerOf(context), type, id, commentId),
        );
        return context.body(null, 204);
      },
    );

    router.get(
      `${BASE}/activity`,
      describeRoute({
        tags: ['Documents'],
        summary: "A record's activity",
        description: `The audit rows of the record and of the documents below it or whose automatic step it caused, successful ones only and without comments, newest first, \`limit\` at a time (default 20, at most ${MAX_ACTIVITY_PAGE}); pass \`nextCursor\` back as \`cursor\` with the same filters. Filters of the Nhật ký tab: \`kind\` (${ACTIVITY_KINDS.join(', ')}), \`actorId\`, and \`from\`/\`to\` (ISO date-times, inclusive); \`counts\` are the rows of each kind under the last three. An edit lists the fields the person sent and the lines added, removed and changed (\`changes.rows\`). A field of an information group the caller lacks reads \`hidden\`. \`cause\` is the document that caused an automatic step; \`object\` the other document a row is about; \`work\` what that step did. A document the caller may not open is \`forbidden\`, without id or number, and a row about one is left out. Needs the right to view the record only (404 outside it).`,
        operationId: 'listRecordActivity',
        responses: {
          '200': dataResponse(
            z.object({
              items: z.array(ActivitySchema),
              nextCursor: z.string().nullable(),
              counts: z.object({
                all: z.number(),
                edit: z.number(),
                document: z.number(),
                status: z.number(),
              }),
              titles: z
                .object({
                  types: z.record(z.string(), z.string()),
                  fields: z.record(z.string(), z.string()),
                  lines: z.record(z.string(), z.record(z.string(), z.string())),
                })
                .optional(),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', RecordParams),
      apiValidator('query', ActivityQuery),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const { from, to, ...query } = context.req.valid('query');
        const caller = callerOf(context);
        const page = await translate(() =>
          pages().activity(caller, type, id, groupVisibility(caller.authz), {
            ...query,
            ...(from ? { from: new Date(from) } : {}),
            ...(to ? { to: new Date(to) } : {}),
          }),
        );
        return context.json({ data: page });
      },
    );

    router.get(
      `${BASE}/activity/actors`,
      describeRoute({
        tags: ['Documents'],
        summary: 'Who changed a record',
        description: `The people of the record's own successful audit rows, by name, at most ${MAX_ACTIVITY_ACTORS}: the choices of the Người làm filter of its Nhật ký tab. Rows of linked documents are not read, so a document the caller may not open never names its actor. Needs the right to view the record only (404 outside it).`,
        operationId: 'listRecordActivityActors',
        responses: {
          '200': dataResponse(
            z.array(z.object({ id: z.string(), name: z.string().nullable() })),
          ),
          ...errors,
        },
      }),
      apiValidator('param', RecordParams),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const actors = await translate(() =>
          pages().activityActors(callerOf(context), type, id),
        );
        return context.json({ data: actors });
      },
    );

    return router;
  });
