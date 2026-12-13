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
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { lifecycleDescriptionView } from '@nocobase/lifecycle';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import {
  FlowDefinitionError,
  normalizeFlow,
  type FlowDefinition,
} from '../approval/flow.js';
import { MEMBER_KINDS } from '../approval/state.js';
import { approvalServiceToken } from '../approval/service.js';
import { DesignError, processDesignServiceToken } from '../approval/design.js';
import { agentsToken } from '@nocobase/app-plugin-agents/server/tokens';
import { ASSISTANT_ACCESS } from '../agents/chat-access.js';
import { auditServiceToken } from '../audit/service.js';
import {
  documentRegistryToken,
  type DocumentType,
} from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import {
  bounds,
  diagramParameterConfiguration,
} from '../process/declaration.js';
import { processEngineToken } from '../process/engine.js';
import { lifecycleNameOf } from '../process/lifecycle.js';
import { ParameterError } from '../process/parameters.js';
import { PROCESS_SETTINGS } from '../providers/process.js';
import { callerOf, translate as translateDocuments } from './documents.js';

const SETTINGS = { type: 'settings', id: PROCESS_SETTINGS.id } as const;
type ProcessAction = (typeof PROCESS_SETTINGS.actions)[number];
const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const PARAMETER_STATUS = {
  DOC_TYPE_NOT_FOUND: 'NOT_FOUND',
  PARAMETER_NOT_FOUND: 'INVALID_ARGUMENT',
  INVALID_VALUE: 'INVALID_ARGUMENT',
  CONFLICT: 'ABORTED',
} as const;

async function translate<T>(work: () => Promise<T> | T): Promise<T> {
  try {
    return await translateDocuments(async () => await work());
  } catch (error) {
    if (error instanceof ParameterError)
      throw new ApiError({
        status: PARAMETER_STATUS[error.reason],
        reason: error.reason,
        domain: 'process',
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

const notFound = (message: string) =>
  new ApiError({
    status: 'NOT_FOUND',
    reason: 'DOC_TYPE_NOT_FOUND',
    domain: 'process',
    message,
  });

const typeKey = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,47}$/u);
const TypeParams = z.object({ type: typeKey }).strict();
const RunParams = z
  .object({ type: typeKey, id: z.string().min(1).max(64) })
  .strict();
const EffectParams = z
  .object({ runId: z.string().regex(/^\d{1,20}$/u) })
  .strict();
const RunsQuery = z
  .object({
    /** One step (status). */
    status: z
      .string()
      .regex(/^[a-z]{1,32}$/u)
      .optional(),
    /** Only documents waiting for approval (Đang duyệt). */
    pendingApproval: z.enum(['true', 'false']).optional(),
    /** Only documents with a follow-up action that failed every attempt. */
    failed: z.enum(['true', 'false']).optional(),
    q: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional(),
    offset: z.coerce.number().int().min(0).max(1_000_000).optional(),
  })
  .strict();
/** A stored value as text: strings as they are, anything else as nothing (never "[object Object]"). */
const text = (value: unknown): string =>
  typeof value === 'string' ? value : '';
const DraftFlows = z
  /** The type's flows as designed, in the order they are tried: lanes, each with the saved flow it comes from. */
  .array(
    z
      .object({
        key: z.string().min(1).max(64),
        id: z.string().min(1).max(64).optional(),
        title: z.string().max(200).optional(),
        isDefault: z.boolean(),
        definition: z.unknown(),
      })
      .strict(),
  )
  .min(1)
  .max(30);
const ResolveInput = z
  .object({
    /** An existing document the approvers are worked out for; without it, `values` stand for the document. */
    documentId: z.string().min(1).max(64).optional(),
    /** Field values typed in "Thử luồng"; they override those of `documentId` when both are given. */
    values: z.record(z.string().min(1).max(64), z.unknown()).optional(),
    /** Who submits (the person the flow's "submitter's unit" steps start from); the caller by default. */
    submitterId: z.string().min(1).max(64).optional(),
    /** Pin the flow instead of letting the document's values choose it. */
    flowId: z.string().min(1).max(64).optional(),
    /** The flow's levels as being edited (an unsaved step), in place of the saved ones. */
    definition: z.unknown().optional(),
    /** The lanes as being designed (see `impact`): the document takes the first whose conditions hold. */
    flows: DraftFlows.optional(),
  })
  .strict();
const SamplesQuery = z
  .object({ limit: z.coerce.number().int().min(1).max(20).optional() })
  .strict();
const ParametersInput = z
  .object({
    values: z.record(
      z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,31}$/u),
      z.union([z.number(), z.boolean()]),
    ),
    /** The version the page showed, 0 before the first save; a newer one answers 409. */
    expectedVersion: z.number().int().min(0),
  })
  .strict();

const ValueCountsQuery = z
  .object({ field: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/u) })
  .strict();
const StepStatsParams = TypeParams;
const ImpactInput = z.object({ flows: DraftFlows }).strict();
const RoleSuggestionsQuery = z
  .object({
    type: typeKey,
    after: z.string().min(1).max(64),
  })
  .strict();
const SuggestionsQuery = z.object({ type: typeKey }).strict();
const DraftInput = z
  .object({
    /** The flow in the person's own words. */
    text: z.string().trim().min(3).max(1000),
    /** The roles the draft may name (key and display name); the model is told no others. */
    roles: z
      .array(
        z
          .object({
            key: z.string().min(1).max(64),
            title: z.string().min(1).max(200),
          })
          .strict(),
      )
      .min(1)
      .max(300),
  })
  .strict();

const DESIGN_STATUS = {
  DOC_TYPE_NOT_FOUND: 'NOT_FOUND',
  FIELD_NOT_FOUND: 'INVALID_ARGUMENT',
  FLOW_INVALID: 'INVALID_ARGUMENT',
  DRAFT_INVALID: 'INVALID_ARGUMENT',
} as const;
/** The design service's refusals as the standard error body. */
async function design<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof DesignError)
      throw new ApiError({
        status: DESIGN_STATUS[error.reason],
        reason: error.reason,
        domain: 'process',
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

/** The cases in the order they are tried, the default flow last. */
const orderedLanes = <T extends { readonly isDefault: boolean }>(
  list: readonly T[],
): T[] => [
  ...list.filter((lane) => !lane.isDefault),
  ...list.filter((lane) => lane.isDefault),
];

const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '500': apiErrorResponse(500),
};
const Anything = z.record(z.string(), z.unknown());

/**
 * `/api/process`: System settings › Quy trình (process.md, "Màn quản lý quy trình"; build-plan.md, phase 8). Reading
 * needs `settings:process` read; saving parameters and running a follow-up again need its `parameters` action. The run
 * history lists only the documents the caller may view, through the same scopes as the document lists.
 */
export const processRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const engine = () => app.container.resolve(processEngineToken);
    const documents = () => app.container.resolve(documentServiceToken);
    /** Display names by user id; empty without the user administration service. */
    const namesOf = async (
      ids: readonly string[],
    ): Promise<Record<string, string>> => {
      const unique = [...new Set(ids.filter(Boolean))].slice(0, 200);
      if (!unique.length || !app.container.has(userAdministrationServiceToken))
        return {};
      const users = app.container.resolve(userAdministrationServiceToken);
      const names: Record<string, string> = {};
      for (let at = 0; at < unique.length; at += 100) {
        const page = await users.list({
          userIds: unique.slice(at, at + 100),
          pageSize: 100,
          kind: 'all',
        });
        for (const user of page.items) names[user.id] = user.name;
      }
      return names;
    };
    const allowed = (action: ProcessAction) =>
      createMiddleware(async (context, next) => {
        await authzOf(context).require({ resource: SETTINGS, action });
        await next();
      });
    const documentType = (key: string): DocumentType => {
      const type = app.container.resolve(documentRegistryToken).get(key);
      if (!type || type.kind !== 'document')
        throw notFound(`There is no document type ${key}.`);
      return type;
    };

    const DAY = 86_400_000;
    /**
     * The figures of one type (docs/design/vong-3-quy-trinh-danh-so.md): documents waiting and the oldest wait, and in
     * the last 30 days how many were approved or returned and how long approving took on average. Counts are grouped
     * in SQL; the average reads at most the 2000 newest approvals, so it is bounded however many runs exist.
     */
    const runStats = async (key: string) => {
      const query = app.container
        .resolve(databaseManagerToken)
        .connection().query;
      const since = new Date(Date.now() - 30 * DAY);
      const waiting = await query
        .selectFrom('approvalRuns')
        .select((eb) => [
          eb.fn.countAll().as('count'),
          eb.fn.min('submittedAt').as('oldest'),
        ])
        .where('type', '=', key)
        .where('status', '=', 'running')
        .executeTakeFirst<{
          count: number | string;
          oldest: Date | string | null;
        }>();
      const ended = await query
        .selectFrom('approvalRuns')
        .select((eb) => ['status', eb.fn.countAll().as('count')])
        .where('type', '=', key)
        .where('status', 'in', ['approved', 'returned'])
        .where('endedAt', '>=', since)
        .groupBy('status')
        .execute<{ status: string; count: number | string }>();
      const durations = await query
        .selectFrom('approvalRuns')
        .select(['submittedAt', 'endedAt'])
        .where('type', '=', key)
        .where('status', '=', 'approved')
        .where('endedAt', '>=', since)
        .orderBy('endedAt', 'desc')
        .limit(2000)
        .execute<{
          submittedAt: Date | string;
          endedAt: Date | string | null;
        }>();
      const spans = durations
        .filter((row) => row.endedAt)
        .map(
          (row) =>
            new Date(row.endedAt!).getTime() -
            new Date(row.submittedAt).getTime(),
        )
        .filter((span) => span >= 0);
      const count = (status: string) =>
        Number(ended.find((row) => row.status === status)?.count ?? 0);
      return {
        waitingCount: Number(waiting?.count ?? 0),
        oldestWaitingAt: waiting?.oldest
          ? new Date(waiting.oldest).toISOString()
          : null,
        approvedCount30d: count('approved'),
        returnedCount30d: count('returned'),
        averageApprovalSeconds30d: spans.length
          ? Math.round(
              spans.reduce((sum, span) => sum + span, 0) / spans.length / 1000,
            )
          : null,
      };
    };
    /** Documents of the type by status (all of them, not by the caller's view scope): the numbers of the diagram. */
    const statusCounts = async (type: DocumentType) => {
      const rows = await app.container
        .resolve(databaseManagerToken)
        .connection()
        .query.selectFrom(type.collection)
        .select((eb) => ['status', eb.fn.countAll().as('count')])
        .groupBy('status')
        .execute<{ status: string; count: number | string }>();
      return Object.fromEntries(
        rows.map((row) => [row.status, Number(row.count)]),
      );
    };

    const designs = () => app.container.resolve(processDesignServiceToken);

    router.use('/process/*', auth.required(), authz.middleware());

    router.get(
      '/process/types',
      allowed('read'),
      describeRoute({
        tags: ['Process'],
        summary: 'Document types and their processes',
        description:
          "Every registered document type: its process version, whether it has an execution part, its parts and how many parameters it declares, how many active approval flows it has (`flowCount`), how many approval steps those flows hold in all (`stepCount`), the titles of the default flow's steps (`approvers`), every active flow as a lane in the order tried, the default last, with its title and the titles of its steps (`flows`), and how many of its documents are in a running approval (`waitingCount`, counted over all documents, not by the caller's view scope). Titles are translation keys.",
        operationId: 'listProcessTypes',
        responses: { '200': dataResponse(z.array(Anything)), ...errors },
      }),
      async (context) => {
        // How many approval flows each type has and how many of its documents wait for approval: two grouped queries
        // over all types (never one call per type), for the list's second line (docs/design/lam-lai-chung-tu.md, 2.1).
        const query = app.container
          .resolve(databaseManagerToken)
          .connection().query;
        const toMap = (
          rows: readonly { type: string; count: number | string }[],
        ) => new Map(rows.map((row) => [row.type, Number(row.count)]));
        const flows = toMap(
          await query
            .selectFrom('approvalFlows')
            .select((eb) => ['type', eb.fn.countAll().as('count')])
            .where('active', '=', true)
            .groupBy('type')
            .execute<{ type: string; count: number | string }>(),
        );
        const waiting = toMap(
          await query
            .selectFrom('approvalRuns')
            .select((eb) => ['type', eb.fn.countAll().as('count')])
            .where('status', '=', 'running')
            .groupBy('type')
            .execute<{ type: string; count: number | string }>(),
        );
        // Steps and lanes in use per type (docs/design/vong-3-quy-trinh-danh-so.md): the flows of every type that has an
        // active one, read in two statements however many types there are.
        const steps = new Map<string, number>();
        // Who approves, in the words of each flow's steps: the list shows the default flow and every case under it.
        const approvers = new Map<string, string[]>();
        const lanes = new Map<
          string,
          {
            id: string;
            title: string;
            isDefault: boolean;
            approvers: string[];
          }[]
        >();
        const definitions = await app.container
          .resolve(approvalServiceToken)
          .activeDefinitions([...flows.keys()]);
        for (const item of definitions) {
          const titles = item.definition.levels.map((level) => level.title);
          steps.set(item.type, (steps.get(item.type) ?? 0) + titles.length);
          if (item.isDefault && titles.length) approvers.set(item.type, titles);
          lanes.set(item.type, [
            ...(lanes.get(item.type) ?? []),
            {
              id: item.flowId,
              title: item.title,
              isDefault: item.isDefault,
              approvers: titles,
            },
          ]);
        }
        return context.json({
          data: app.container
            .resolve(documentRegistryToken)
            .list()
            .filter((type) => type.kind === 'document')
            .map((type) => ({
              type: type.key,
              title: type.title,
              subsystem: type.subsystem,
              processVersion: type.processModel.version,
              hasExecution: type.processModel.hasExecution,
              parts: type.processModel.parts.map((part) => ({
                key: part.key,
                type: part.type,
                title: part.title,
              })),
              parameterCount: Object.keys(type.processModel.parameters).length,
              flowCount: flows.get(type.key) ?? 0,
              stepCount: steps.get(type.key) ?? 0,
              approvers: approvers.get(type.key) ?? [],
              flows: orderedLanes(lanes.get(type.key) ?? []),
              waitingCount: waiting.get(type.key) ?? 0,
            })),
        });
      },
    );

    router.get(
      '/process/types/:type',
      allowed('read'),
      describeRoute({
        tags: ['Process'],
        summary: 'The process of one document type',
        description:
          "The diagram of its current version (`diagram.description` for the lifecycle diagram component, `diagram.mermaid` as text), the versions documents still run, the parts of its execution, each parameter with its bounds, default and current value, the parameter version new documents take, the follow-up actions with the step they run on, how it is created from each source, and the approval seam: Gửi duyệt's label and the flows (none before phase 9), `stats` (waiting now, the oldest wait, approved and returned in 30 days, the average approval time) and `statusCounts` (documents by status, all of them, not by the caller's view scope).",
        operationId: 'getProcessType',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('param', TypeParams),
      async (context) => {
        const { type: key } = context.req.valid('param');
        const type = documentType(key);
        const process = engine();
        const connection = app.container
          .resolve(databaseManagerToken)
          .connection();
        const current = await process.parameters.current(connection, type.key);
        const values = await process.parameters.valuesFor(
          connection,
          type,
          current?.id,
        );
        const view = lifecycleDescriptionView(
          process.runtime,
          lifecycleNameOf(type.key, type.processModel.version),
        );
        const gate = process.approvalGate();
        return context.json({
          data: {
            type: type.key,
            title: type.title,
            subsystem: type.subsystem,
            processVersion: type.processModel.version,
            versions: type.processModel.versions.map((item) => item.version),
            diagram: {
              // The type's parameter bindings, so the diagram offers the parameter editor on the steps they govern.
              description: {
                ...view.description,
                parameterConfiguration: diagramParameterConfiguration(
                  type.processModel,
                ),
              },
              mermaid: view.diagram,
            },
            parts: type.processModel.parts.map((part) => ({
              key: part.key,
              type: part.type,
              title: part.title,
              overrun: part.overrun ?? null,
            })),
            parameters: Object.entries(type.processModel.parameters).map(
              ([name, parameter]) => ({
                name,
                type: parameter.type,
                title: parameter.title,
                description: parameter.description ?? null,
                default: parameter.default,
                ...(parameter.type === 'boolean' ? {} : bounds(parameter)),
                value: values[name],
              }),
            ),
            parameterVersion: current
              ? {
                  id: current.id,
                  version: current.version,
                  savedById: current.savedById,
                  savedAt: current.savedAt,
                }
              : null,
            followUps: type.processModel.versions
              .flatMap((version) =>
                (version.followUps ?? []).map((item) => ({
                  name: item.name,
                  title: item.title,
                  on: item.on,
                  attempts: item.retry?.attempts ?? 3,
                  version: version.version,
                })),
              )
              .filter(
                (item, index, all) =>
                  all.findIndex((other) => other.name === item.name) === index,
              ),
            sources: type.sources.map((source) => ({
              type: source,
              copies: type.processModel.from[source] ?? null,
            })),
            approval: {
              submitLabel: await gate.submitLabel(type.key),
              flows: await gate.flowsOf(type.key),
            },
            stats: await runStats(type.key),
            statusCounts: await statusCounts(type),
          },
        });
      },
    );

    router.get(
      '/process/types/:type/parameters',
      allowed('read'),
      describeRoute({
        tags: ['Process'],
        summary: 'Saved versions of the parameters of a type',
        description:
          'Newest first. A document keeps the version it was created under; documents created before the first save run on the declared defaults.',
        operationId: 'listProcessParameterVersions',
        responses: { '200': dataResponse(z.array(Anything)), ...errors },
      }),
      apiValidator('param', TypeParams),
      async (context) => {
        const { type } = context.req.valid('param');
        documentType(type);
        const versions = await translate(() => engine().parameters.list(type));
        const names = await namesOf(
          versions.flatMap((version) =>
            version.savedById ? [version.savedById] : [],
          ),
        );
        return context.json({
          data: versions.map((version) => ({
            ...version,
            savedByName: version.savedById
              ? (names[version.savedById] ?? null)
              : null,
          })),
        });
      },
    );

    router.put(
      '/process/types/:type/parameters',
      allowed('parameters'),
      describeRoute({
        tags: ['Process'],
        summary: 'Save a new version of the parameters of a type',
        description:
          'Only new documents take it. Values left out keep their current value; each must fit its declaration (400 `INVALID_VALUE`). `expectedVersion` is the version the page showed; a newer one answers 409 `CONFLICT`. Written to the audit trail with each change, old → new.',
        operationId: 'saveProcessParameters',
        responses: {
          '200': dataResponse(Anything),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('param', TypeParams),
      apiValidator('json', ParametersInput),
      async (context) => {
        const { type } = context.req.valid('param');
        const { values, expectedVersion } = context.req.valid('json');
        const caller = callerOf(context);
        documentType(type);
        return context.json({
          data: await translate(() =>
            engine().parameters.save(
              type,
              values,
              expectedVersion,
              caller.userId,
            ),
          ),
        });
      },
    );

    router.get(
      '/process/types/:type/runs',
      allowed('read'),
      describeRoute({
        tags: ['Process'],
        summary: 'Run history of a type',
        description:
          "The documents of the type the caller may view (the same scopes as the type's list; 403 without view), newest first, each with its step, when it entered it and how many follow-up actions failed every attempt (`failedFollowUps`). `status` keeps one step, `pendingApproval=true` the documents in Đang duyệt, `failed=true` those with a failed follow-up action, `q` searches as the list does.",
        operationId: 'listProcessRuns',
        responses: {
          '200': dataResponse(
            z.object({
              items: z.array(Anything),
              hasMore: z.boolean(),
              total: z.number(),
              totalCapped: z.boolean(),
              refs: Anything,
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', TypeParams),
      apiValidator('query', RunsQuery),
      async (context) => {
        const { type: key } = context.req.valid('param');
        const query = context.req.valid('query');
        const type = documentType(key);
        const runs = engine().effectRuns;
        const ids =
          query.failed === 'true' ? await runs.stuckRecordIds(type) : undefined;
        const status =
          query.pendingApproval === 'true' ? 'review' : query.status;
        const page = await translate(() =>
          documents().list(callerOf(context), type.key, {
            filter: status
              ? [{ field: 'status', op: 'eq', value: status }]
              : [],
            sort: ['-createdAt'],
            ...(query.q ? { q: query.q } : {}),
            ...(ids ? { ids } : {}),
            limit: query.limit ?? 50,
            offset: query.offset ?? 0,
            // The run history shows how many there are and loads more by a growing limit: it always counts.
            count: true,
          }),
        );
        const failed = await runs.stuckCounts(
          type,
          page.items.map((item) => String(item.id)),
        );
        // Who the documents in Đang duyệt wait for: one query over the page's documents, never one per row.
        const connection = app.container
          .resolve(databaseManagerToken)
          .connection();
        const reviewing = page.items
          .filter((item) => item.status === 'review')
          .map((item) => String(item.id));
        const tasks = reviewing.length
          ? await connection.query
              .selectFrom('approvalTasks')
              .select([
                'recordId',
                'assigneeId',
                'delegatedFromId',
                'createdAt',
              ])
              .where('type', '=', type.key)
              .where('recordId', 'in', reviewing)
              .where('status', '=', 'pending')
              .where('kind', 'in', [...MEMBER_KINDS])
              .orderBy('createdAt')
              .execute<{
                recordId: string;
                assigneeId: string;
                delegatedFromId: string | null;
                createdAt: Date | string;
              }>()
          : [];
        const waitingOn = new Map<string, typeof tasks>();
        for (const task of tasks)
          waitingOn.set(task.recordId, [
            ...(waitingOn.get(task.recordId) ?? []),
            task,
          ]);
        const names = await namesOf([
          ...tasks.flatMap((task) => [
            task.assigneeId,
            ...(task.delegatedFromId ? [task.delegatedFromId] : []),
          ]),
        ]);
        const person = (id: string) => ({ id, name: names[id] ?? null });
        // The numbers of the filter buttons: how many wait, how many have a follow-up that failed (bounded: ids only).
        const waitingTotal = await connection.query
          .selectFrom('approvalRuns')
          .select((eb) => [eb.fn.countAll().as('count')])
          .where('type', '=', type.key)
          .where('status', '=', 'running')
          .executeTakeFirst<{ count: number | string }>();
        const stuck = await runs.stuckRecordIds(type);
        return context.json({
          data: {
            ...page,
            counts: {
              waiting: Number(waitingTotal?.count ?? 0),
              failed: stuck.length,
            },
            items: page.items.map((item) => {
              const open = waitingOn.get(String(item.id)) ?? [];
              const first = open[0];
              return {
                ...item,
                failedFollowUps: failed.get(String(item.id)) ?? 0,
                currentApprover: first
                  ? {
                      ...person(first.assigneeId),
                      ...(first.delegatedFromId
                        ? { delegatedFrom: person(first.delegatedFromId) }
                        : {}),
                    }
                  : null,
                approverCount: open.length,
                waitingSince: first
                  ? new Date(first.createdAt).toISOString()
                  : null,
              };
            }),
          },
        });
      },
    );

    router.get(
      '/process/types/:type/runs/:id',
      allowed('read'),
      describeRoute({
        tags: ['Process'],
        summary: 'The run of one document',
        description:
          'Its process as the document page reads it: every step with who and when, the follow-up actions with their attempts and errors, the progress and the parameters of its own version. 404 outside the view scope.',
        operationId: 'getProcessRun',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('param', RunParams),
      async (context) => {
        const { type, id } = context.req.valid('param');
        documentType(type);
        const view = await translate(() =>
          documents().processView(callerOf(context), type, id),
        );
        // Who took each step, by name, for the run history's timeline.
        return context.json({
          data: {
            ...view,
            actors: await namesOf(view.history.map((entry) => entry.actorId)),
          },
        });
      },
    );

    router.get(
      '/process/types/:type/sampleDocuments',
      allowed('read'),
      describeRoute({
        tags: ['Process'],
        summary: 'Sample documents to work the approvers out for',
        description:
          'The newest documents of the type the caller may view (the same scopes as the type’s list), a few at most, each with its number, who made it, when, and its plain field values (`values`): the choices of "Người duyệt tính theo".',
        operationId: 'listProcessSampleDocuments',
        responses: { '200': dataResponse(z.array(Anything)), ...errors },
      }),
      apiValidator('param', TypeParams),
      apiValidator('query', SamplesQuery),
      async (context) => {
        const { type: key } = context.req.valid('param');
        const { limit } = context.req.valid('query');
        const type = documentType(key);
        const page = await translate(() =>
          documents().list(callerOf(context), type.key, {
            filter: [],
            sort: ['-createdAt'],
            limit: limit ?? 10,
            offset: 0,
          }),
        );
        const names = await namesOf(
          page.items.map((item) => text(item.createdById)),
        );
        return context.json({
          data: page.items.map((item) => ({
            id: String(item.id),
            number: (item.number as string | null | undefined) ?? null,
            status: text(item.status),
            createdAt: (item.createdAt as string | null | undefined) ?? null,
            createdById:
              (item.createdById as string | null | undefined) ?? null,
            createdByName: names[text(item.createdById)] ?? null,
            // What the document holds in each plain field: the sample "Thử luồng" starts from.
            values: Object.fromEntries(
              Object.entries(item).filter(
                ([, value]) =>
                  typeof value === 'string' ||
                  typeof value === 'number' ||
                  typeof value === 'boolean',
              ),
            ),
          })),
        });
      },
    );

    router.post(
      '/process/types/:type/resolve',
      allowed('read'),
      describeRoute({
        tags: ['Process'],
        summary: 'Who would approve a sample document, step by step',
        description:
          'Read-only: the flow the document would take (or `flowId`), and at each level the people who approve it today, with a delegate shown when one is in force, a level skipped by its conditions, and a level nobody can take (`status: error`). `definition` replaces the flow’s saved levels, so a step being edited answers before it is saved. Give `documentId` (one the caller may view, 404 otherwise), or only `values` (what "Thử luồng" typed: field values, with `submitterId` for who submits); `values` override the document’s. Nothing is written or sent.',
        operationId: 'resolveProcessApprovers',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('param', TypeParams),
      apiValidator('json', ResolveInput),
      async (context) => {
        const { type: key } = context.req.valid('param');
        const input = context.req.valid('json');
        const type = documentType(key);
        if (!input.documentId && !input.values)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'RESOLVE_INPUT_MISSING',
            domain: 'process',
            message: 'Give a documentId or the values of the document.',
          });
        let record: Record<string, unknown> = {};
        if (input.documentId) {
          // The view scope first: a document the caller cannot see answers 404.
          await translate(() =>
            documents().get(callerOf(context), type.key, input.documentId!),
          );
          const row = await app.container
            .resolve(databaseManagerToken)
            .connection()
            .query.selectFrom(type.collection)
            .selectAll()
            .where('id', '=', input.documentId)
            .executeTakeFirst<Record<string, unknown>>();
          if (!row) throw notFound(`There is no document ${input.documentId}.`);
          record = row;
        }
        record = { ...record, ...(input.values ?? {}) };
        let definition: FlowDefinition | undefined;
        if (input.definition !== undefined) {
          try {
            // Checked and filled in as saving would, so a level without `conditions` reads as "always".
            definition = normalizeFlow(input.definition, type, {
              isDefault: false,
            });
          } catch (error) {
            if (error instanceof FlowDefinitionError)
              throw new ApiError({
                status: 'INVALID_ARGUMENT',
                reason: 'FLOW_INVALID',
                domain: 'process',
                message: error.message,
              });
            throw error;
          }
        }
        const lanes = input.flows
          ? await design(async () =>
              designs().normalizeDraft(key, input.flows!),
            )
          : undefined;
        const submitterId =
          (input.submitterId ?? text(record.createdById)) ||
          callerOf(context).userId;
        const preview = await translate(() =>
          app.container.resolve(approvalServiceToken).previewApprovers({
            type: type.key,
            record,
            submitterId,
            ...(input.flowId ? { flowId: input.flowId } : {}),
            ...(definition ? { definition } : {}),
            ...(lanes
              ? {
                  draft: lanes.map((lane) => ({
                    key: lane.key,
                    id: lane.id,
                    title: lane.title,
                    isDefault: lane.isDefault,
                    definition: lane.definition,
                  })),
                }
              : {}),
          }),
        );
        return context.json({
          data: {
            ...preview,
            sample: input.documentId
              ? {
                  id: input.documentId,
                  number: (record.number as string | null | undefined) ?? null,
                }
              : null,
          },
        });
      },
    );

    router.get(
      '/process/types/:type/valueCounts',
      allowed('read'),
      describeRoute({
        tags: ['Process'],
        summary: 'How the last 30 days of a type are spread over one field',
        description:
          "Documents created in the last 30 days counted by the value of `field` (one of the fields a flow may split on, `GET /approvals/types/:type/fields`). A number or date field answers `buckets` (20 equal cells between `min` and `max`) for the distribution chart; any other answers `values`, most frequent first. `topShare` is the most frequent value's share and `lowEffect` is true from 90% (or a single value): splitting on it changes nothing. Bounded: at most 20 000 rows or 200 values are read.",
        operationId: 'getProcessValueCounts',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('param', TypeParams),
      apiValidator('query', ValueCountsQuery),
      async (context) => {
        const { type } = context.req.valid('param');
        const { field } = context.req.valid('query');
        return context.json({
          data: await design(() => designs().valueCounts(type, field)),
        });
      },
    );

    router.get(
      '/process/types/:type/stepStats',
      allowed('read'),
      describeRoute({
        tags: ['Process'],
        summary: 'How long each approval step and each approver really take',
        description:
          'From the approval tasks of the type created in the last 30 days (5 000 newest at most): per flow, level and person the number of tasks and the average seconds to decide (`steps`), and per person across the type (`people`).',
        operationId: 'getProcessStepStats',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('param', StepStatsParams),
      async (context) => {
        const { type } = context.req.valid('param');
        return context.json({
          data: await design(() => designs().stepStats(type)),
        });
      },
    );

    router.post(
      '/process/types/:type/impact',
      allowed('approvalFlows'),
      describeRoute({
        tags: ['Process'],
        summary: 'What saving a drafted flow would change',
        description:
          "Read-only. Runs the type's documents of the last 30 days (500 newest) through the saved flows and through `flows` (the draft, in the order tried; each lane names the saved flow `id` it comes from). Answers how many documents each draft lane takes (`lanes`), and, when flows are saved, how many change lane, gain or lose a step or keep their steps with other approvers (`changes`) with the first 20 affected (`examples`). With no saved flow only `lanes` is filled. Needs the `approvalFlows` action: examples name documents.",
        operationId: 'previewProcessImpact',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('param', TypeParams),
      apiValidator('json', ImpactInput),
      async (context) => {
        const { type } = context.req.valid('param');
        const { flows } = context.req.valid('json');
        return context.json({
          data: await design(() => designs().impact(type, flows)),
        });
      },
    );

    router.post(
      '/process/types/:type/draft',
      allowed('approvalFlows'),
      describeRoute({
        tags: ['Process'],
        summary: 'Draft a flow from a sentence',
        description:
          "Read-only: nothing is saved. The sentence (`text`) and the roles the draft may name go to the AI area's model as a background job with a fixed JSON Schema; the answer is built into lanes and checked by the same normalisation as any draft, so a field the type lacks or a role not in `roles` never comes back. Answers `{ flows }` in the shape `impact` and `resolve` take. Needs `approvalFlows` and the permission to use the assistant (`erp.assistant`); 412 `AI_NOT_CONFIGURED` when no chat model is set, 502 `AI_FAILED` when the model fails or answers something unusable.",
        operationId: 'draftProcessFlow',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('param', TypeParams),
      apiValidator('json', DraftInput),
      async (context) => {
        const { type } = context.req.valid('param');
        const { text, roles } = context.req.valid('json');
        const access = (
          context.var as unknown as { authz: AuthorizationContext }
        ).authz;
        await access.require({
          resource: { type: 'settings', id: ASSISTANT_ACCESS.id },
          action: 'use',
        });
        const credentials = (
          context.var as unknown as { auth?: { user: { id: string } } }
        ).auth;
        if (!app.container.has(agentsToken) || !credentials)
          throw new ApiError({
            status: 'FAILED_PRECONDITION',
            reason: 'AI_NOT_CONFIGURED',
            domain: 'process',
            message: 'The AI area is not set up.',
          });
        const online = app.container.resolve(agentsToken).onlineAgent;
        const ask = async (
          prompt: string,
          schema: object,
        ): Promise<unknown> => {
          try {
            const job = await online.background({
              user: { id: credentials.user.id },
              authorization: access,
              credentials,
            });
            await job.run([{ role: 'user', content: prompt }], schema);
            return await job.get();
          } catch (error) {
            throw new ApiError({
              status: 'UNAVAILABLE',
              reason: 'AI_FAILED',
              domain: 'process',
              message:
                error instanceof Error
                  ? error.message.slice(0, 300)
                  : 'The model did not answer.',
            });
          }
        };
        const flows = await design(() =>
          designs().draftFromWords(type, text, roles, ask),
        );
        return context.json({ data: { flows } });
      },
    );

    router.get(
      '/process/roleSuggestions',
      allowed('read'),
      describeRoute({
        tags: ['Process'],
        summary: 'Which roles follow a role in the flows of the same subsystem',
        description:
          'For the "+" between steps: among the active flows of the other types of the type\'s subsystem, the roles that come right after `after` (a role key), by how many types do it (`types`, of `ofTypes` that use `after` at all).',
        operationId: 'listProcessRoleSuggestions',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('query', RoleSuggestionsQuery),
      async (context) => {
        const { type, after } = context.req.valid('query');
        return context.json({
          data: await design(() => designs().roleSuggestions(type, after)),
        });
      },
    );

    router.get(
      '/process/suggestions',
      allowed('read'),
      describeRoute({
        tags: ['Process'],
        summary: 'Flows to start a type from, with the reasons',
        description:
          'Templates for "Bắt đầu từ một mẫu": the flows other types of the subsystem share (`chain`), a split on one of the type\'s own yes/no or choice fields (`split`) and the head of the submitter\'s unit (`head`), best first. Each carries `flows` (the lanes with their levels, ready to edit), `usage` (N of M types of the subsystem) and `reasons` (codes with figures from the last 30 days). `lowEffect` marks a split where one value holds 90% or more. `fields` lists the distribution summary of every field a split could use.',
        operationId: 'listProcessSuggestions',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('query', SuggestionsQuery),
      async (context) => {
        const { type } = context.req.valid('query');
        return context.json({
          data: await design(() => designs().suggestions(type)),
        });
      },
    );

    router.post(
      '/process/effectRuns/:runId/retry',
      allowed('parameters'),
      describeRoute({
        tags: ['Process'],
        summary: 'Run a failed follow-up action again',
        description:
          '"Chạy lại" of the run history: a follow-up action that failed every attempt is queued once more, with the same idempotency key, and runs in the background. Needs the `parameters` action of the process settings and view on the document (404 otherwise); a run that did not fail answers 400 `RUN_NOT_FAILED`. Written to the audit trail.',
        operationId: 'retryProcessEffectRun',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('param', EffectParams),
      async (context) => {
        const { runId } = context.req.valid('param');
        const caller = callerOf(context);
        const process = engine();
        const run = await process.effectRuns.get(runId);
        const owner = run
          ? process.documentOf({
              lifecycle: run.lifecycle,
              recordId: run.recordId,
            })
          : undefined;
        if (!run || !owner)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'RUN_NOT_FOUND',
            domain: 'process',
            message: `There is no follow-up run ${runId}.`,
          });
        // Only on a document the person may see; outside their scope it does not exist for them.
        const record = await translate(() =>
          documents().get(caller, owner.type.key, owner.id),
        );
        if (!process.effectRuns.isStuck(run.status))
          throw new ApiError({
            status: 'FAILED_PRECONDITION',
            reason: 'RUN_NOT_FAILED',
            domain: 'process',
            message: 'Only a follow-up action that failed runs again.',
          });
        const retried = await process.runtime.retryRun(run.id);
        await app.container.resolve(auditServiceToken).recordStandalone({
          category: 'admin',
          action: 'process.runRetry',
          objectType: owner.type.key,
          objectId: owner.id,
          ...(typeof record.number === 'string'
            ? { objectLabel: record.number }
            : {}),
          changes: {
            details: { runId: run.id, effect: run.effect },
          },
        });
        return context.json({
          data: {
            id: run.id,
            effect: run.effect,
            status: retried?.status ?? 'queued',
            attempts: retried?.attempts ?? null,
          },
        });
      },
    );

    return router;
  });
