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

import { approvalServiceToken } from '../approval/service.js';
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

    router.use('/process/*', auth.required(), authz.middleware());

    router.get(
      '/process/types',
      allowed('read'),
      describeRoute({
        tags: ['Process'],
        summary: 'Document types and their processes',
        description:
          "Every registered document type: its process version, whether it has an execution part, its parts and how many parameters it declares, how many active approval flows it has (`flowCount`), how many approval steps those flows hold in all (`stepCount`), the titles of the default flow's steps (`approvers`) and how many of its documents are in a running approval (`waitingCount`, counted over all documents, not by the caller's view scope). Titles are translation keys.",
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
        // Steps in use per type (docs/design/lam-lai-5-module.md, "Quy trình duyệt"): the list shows "n bước" only for a
        // type that has some. Only types with an active flow are read, each through the approval service.
        const approvals = app.container.resolve(approvalServiceToken);
        const steps = new Map<string, number>();
        // Who approves, in the words of the default flow's steps: the list shows it so a type needs no click to be read.
        const approvers = new Map<string, string[]>();
        for (const key of flows.keys()) {
          const list = await approvals.listFlows(key);
          const main = list.find((flow) => flow.active && flow.isDefault);
          if (main?.definition.levels.length)
            approvers.set(
              key,
              main.definition.levels.map((level) => level.title),
            );
          steps.set(
            key,
            list
              .filter((flow) => flow.active)
              .reduce((sum, flow) => sum + flow.levelCount, 0),
          );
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
          "The diagram of its current version (`diagram.description` for the lifecycle diagram component, `diagram.mermaid` as text), the versions documents still run, the parts of its execution, each parameter with its bounds, default and current value, the parameter version new documents take, the follow-up actions with the step they run on, how it is created from each source, and the approval seam: Gửi duyệt's label and the flows (none before phase 9).",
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
        return context.json({
          data: {
            ...page,
            items: page.items.map((item) => ({
              ...item,
              failedFollowUps: failed.get(String(item.id)) ?? 0,
            })),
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
