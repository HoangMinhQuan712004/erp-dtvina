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
import { isGraph, type FlowGraph } from '@erp2/approval-graph';
import { z } from 'zod';

import { featuresServiceToken } from '../features/service.js';
import { shownSubsystem } from '../features/subsystem.js';
import { draftFlow, rolesOf } from '../approval/ai-flow.js';
import {
  decodeLogCursor,
  flowLog,
  LOG_KINDS,
  type LogKind,
} from '../approval/log.js';
import { normalizeDiagram } from '../approval/graph.js';
import { moneyFieldOf } from '../approval/money.js';
import {
  listRuns,
  runCounts,
  runDetail,
  type RunsContext,
} from '../approval/runs.js';
import { userDirectoryToken } from '../users/directory.js';
import {
  FlowDefinitionError,
  normalizeFlow,
  type FlowDefinition,
} from '../approval/flow.js';
import { MEMBER_KINDS } from '../approval/state.js';
import { approvalServiceToken } from '../approval/service.js';
import { DesignError, processDesignServiceToken } from '../approval/design.js';
import { organizationServiceToken } from '../organization/service.js';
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
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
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
    /** For a diagram: the id of a step; the answer says where a rejection there goes (`rejected`). */
    rejectAt: z.string().min(1).max(64).optional(),
  })
  .strict();
const RunListQuery = z
  .object({
    view: z.enum(['waiting', 'stuck', 'failed', 'done', 'all']).optional(),
    type: typeKey.optional(),
    search: z.string().trim().max(100).optional(),
    cursor: z.string().max(400).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();
const ApprovalRunParams = z.object({ id: z.string().min(1).max(64) }).strict();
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

/** `kinds` is a comma list of `flow`, `active`, `parameters`; anything else is 400. */
const LogQuery = z
  .object({
    cursor: z.string().min(1).max(512).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    kinds: z
      .string()
      .max(64)
      .refine((value) =>
        value
          .split(',')
          .every((kind) => (LOG_KINDS as readonly string[]).includes(kind)),
      )
      .transform((value) => [...new Set(value.split(','))] as LogKind[])
      .optional(),
    actorId: z.string().min(1).max(64).optional(),
    from: z.iso.datetime({ offset: true }).optional(),
    to: z.iso.datetime({ offset: true }).optional(),
  })
  .strict();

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
    /** Where on the diagram to add ("cuối nhánh Từ 1 đến dưới 20 triệu"), from the "Tả bằng lời…" item of a "+". */
    at: z.string().trim().min(1).max(300).optional(),
    /** The diagram on the page (unsaved edits included), so a sentence can change it; the empty one when left out. */
    graph: z.unknown().optional(),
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
    const approval = () => app.container.resolve(approvalServiceToken);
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

    const designs = () => app.container.resolve(processDesignServiceToken);

    router.use('/process/*', auth.required(), authz.middleware());

    router.get(
      '/process/types',
      allowed('read'),
      describeRoute({
        tags: ['Process'],
        summary: 'Document types and their processes',
        description:
          'Every registered document type: its process version, whether it has an execution part, its parts and how many parameters it declares, and its approval flow in one line (`flow`): `active` (Cần duyệt), `version`, `steps`, `summary` (`kind` none, chain or branched, the step `titles` before the first fork, the `field` and `branches` of that fork) and `issues` (`errors`, `warnings` the checker finds). No figure about documents: the page that configures a flow carries none. Titles are translation keys.',
        operationId: 'listProcessTypes',
        responses: { '200': dataResponse(z.array(Anything)), ...errors },
      }),
      async (context) => {
        const off = await app.container.resolve(featuresServiceToken).closed();
        const types = app.container
          .resolve(documentRegistryToken)
          .list()
          .filter(
            (type) => type.kind === 'document' && !off.types.has(type.key),
          );
        // One read of every type's flow (three statements however many types there are).
        const flows = await app.container
          .resolve(approvalServiceToken)
          .flowSummaries(types.map((type) => type.key));
        return context.json({
          data: types.map((type) => {
            const flow = flows.get(type.key);
            return {
              type: type.key,
              title: type.title,
              subsystem: shownSubsystem(type.key, type.subsystem, off),
              processVersion: type.processModel.version,
              hasExecution: type.processModel.hasExecution,
              parts: type.processModel.parts.map((part) => ({
                key: part.key,
                type: part.type,
                title: part.title,
              })),
              parameterCount: Object.keys(type.processModel.parameters).length,
              flow: flow
                ? {
                    ...flow,
                    summary: {
                      ...flow.summary,
                      // The page says the field by its name, never its code.
                      fieldTitle: flow.summary.field
                        ? (type.fields[flow.summary.field]?.title ?? null)
                        : null,
                    },
                  }
                : null,
            };
          }),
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
          "The diagram of its current version (`diagram.description` for the lifecycle diagram component, `diagram.mermaid` as text), the versions documents still run, the parts of its execution, each parameter with its bounds, default and current value, the parameter version new documents take (`parameterVersion`: `id`, `version`, `savedById`, `savedByName` (null for a person who is gone or a system save), `savedAt`), the follow-up actions with the steps they run on, how it is created from each source, and the approval seam: Gửi duyệt's label and the flows. Each parameter carries `binding` (the `state` or `transition` it governs, `null` when it names none) so the Trạng thái tab can put it in the block of its state. No figure about documents: the page that configures a process carries none (the Lượt chạy tab has them).",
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
        // Who saved the parameters in force, for "lưu 05/12/2026 bởi …" on the Trạng thái tab.
        const savedBy = await namesOf(
          current?.savedById ? [current.savedById] : [],
        );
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
        const configuration = diagramParameterConfiguration(type.processModel);
        const bound = configuration?.groups[0]?.fields ?? {};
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
                parameterConfiguration: configuration,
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
                binding: bound[name]?.bindings[0] ?? null,
                value: values[name],
              }),
            ),
            parameterVersion: current
              ? {
                  id: current.id,
                  version: current.version,
                  savedById: current.savedById,
                  savedByName: current.savedById
                    ? (savedBy[current.savedById] ?? null)
                    : null,
                  savedAt: current.savedAt,
                }
              : null,
            followUps: type.processModel.versions
              .flatMap((version) =>
                (version.followUps ?? []).map((item) => ({
                  name: item.name,
                  title: item.title,
                  on: Array.isArray(item.on) ? item.on : [item.on],
                  attempts: item.retry?.attempts ?? 3,
                  retry: { attempts: item.retry?.attempts ?? 3 },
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
          'Only new documents take it. Values left out keep their current value; each must fit its declaration (400 `INVALID_VALUE`). `expectedVersion` is the version the page showed; a newer one answers 409 `CONFLICT` with `error.metadata` = `{ version, savedByName, savedAt, values }`, the version in force now, so the page can show it without asking again. Written to the audit trail with each change, old → new.' +
          RECEIPT_NOTE,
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
        const receipt = operationReceipt(context, app.appName, caller.userId);
        documentType(type);
        try {
          const saved = await translate(() =>
            engine().parameters.save(
              type,
              values,
              expectedVersion,
              caller.userId,
              receipt,
            ),
          );
          markReplayed(context, receipt);
          return context.json({ data: saved });
        } catch (error) {
          const newer =
            error instanceof ApiError && error.reason === 'CONFLICT'
              ? await engine().parameters.current(
                  app.container.resolve(databaseManagerToken).connection(),
                  type,
                )
              : undefined;
          if (!newer || !(error instanceof ApiError)) throw error;
          const names = await namesOf(newer.savedById ? [newer.savedById] : []);
          throw new ApiError({
            status: 'ABORTED',
            reason: 'CONFLICT',
            domain: 'process',
            message: error.message,
            metadata: {
              version: newer.version,
              savedByName: newer.savedById
                ? (names[newer.savedById] ?? null)
                : null,
              savedAt: newer.savedAt,
              values: newer.values,
            },
          });
        }
      },
    );

    router.get(
      '/process/types/:type/log',
      allowed('read'),
      describeRoute({
        tags: ['Process'],
        summary:
          'Nhật ký of a document type: every change to how it is approved',
        description:
          'Newest first, 30 lines a page from `cursor` (`meta.nextCursor`), three sources merged by `(at, id)`: `flowVersion` (a saved version of any flow of the type, `version`, `schema` 1 or 2, `current`, `steps`, `first`, `previousSchema`, `auto` for the migration\'s, and `changes`: at most three of what changed since the version before, each `{ op: add|remove|change, what, node, … }` as `diffFlows` words them, `more` counting the rest), `flowActive` (Cần duyệt switched on or off: `active`, `eventId`) and `parameters` (a saved version of the parameters: `parameterVersion`, `parameters` each `{ name, from, to }`, `eventId`). `eventId` is the audit row that opens "Chi tiết thao tác" for a reader of the trail. `kinds` (comma list of `flow`, `active`, `parameters`), `actorId`, `from` and `to` narrow it; a wrong `kinds` is 400. Titles and sentences are the browser\'s: no text here. Requires `settings:process` read; it names only this type.',
        operationId: 'listProcessTypeLog',
        responses: { '200': dataResponse(z.array(Anything)), ...errors },
      }),
      apiValidator('param', TypeParams),
      apiValidator('query', LogQuery),
      async (context) => {
        const { type: key } = context.req.valid('param');
        const query = context.req.valid('query');
        const type = documentType(key);
        if (query.cursor && !decodeLogCursor(query.cursor))
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'INVALID_CURSOR',
            domain: 'process',
            message: 'This cursor does not belong to the log.',
          });
        const page = await flowLog(
          {
            connection: app.container
              .resolve(databaseManagerToken)
              .connection(),
            type,
            names: namesOf,
          },
          {
            limit: query.limit ?? 30,
            kinds: query.kinds ?? [...LOG_KINDS],
            ...(query.cursor ? { cursor: query.cursor } : {}),
            ...(query.actorId ? { actorId: query.actorId } : {}),
            ...(query.from ? { from: new Date(query.from) } : {}),
            ...(query.to ? { to: new Date(query.to) } : {}),
          },
        );
        return context.json(page);
      },
    );

    /** What the run readers need from the application, for the caller (their view scopes decide which documents show). */
    const runsContext = (context: Context): RunsContext => {
      const caller = callerOf(context);
      const registry = app.container.resolve(documentRegistryToken);
      return {
        connection: app.container.resolve(databaseManagerToken).connection(),
        now: new Date(),
        people: async () => {
          const people = await app.container
            .resolve(userDirectoryToken)
            .people();
          // "Không còn trong đơn vị" (design 6.6): no seat of any kind in an active unit. An application whose
          // organisation has no active unit yet has nobody to judge by, so nobody counts as out of it.
          const org = await app.container
            .resolve(organizationServiceToken)
            .snapshot();
          const inUnit = (id: string): boolean =>
            [
              ...(org.membershipsOf.get(id)?.map((row) => row.unitId) ?? []),
              ...(org.headOf.get(id) ?? []),
              ...(org.deputyOf.get(id) ?? []),
            ].some((unitId) => org.effective.has(unitId));
          return new Map(
            people.map((person) => [
              person.id,
              {
                name: person.name,
                disabled: person.disabled,
                noUnit: org.effective.size > 0 && !inUnit(person.id),
              },
            ]),
          );
        },
        viewable: (type, ids) => documents().viewable(caller, type, ids),
        failedRecords: async () => {
          const out: { type: string; recordIds: readonly string[] }[] = [];
          for (const type of registry.list()) {
            if (type.kind !== 'document') continue;
            const recordIds = await engine().effectRuns.stuckRecordIds(type);
            if (recordIds.length) out.push({ type: type.key, recordIds });
          }
          return out;
        },
        typeOf: (key) => {
          const type = registry.get(key);
          return type?.kind === 'document' ? type : undefined;
        },
        graphOf: async (flowId, version) =>
          (
            await approval()
              .getFlowVersion(flowId, version)
              .catch(() => undefined)
          )?.graph,
      };
    };

    router.get(
      '/process/runs/counts',
      allowed('read'),
      describeRoute({
        tags: ['Process'],
        summary: 'The numbers of the Lượt chạy filters',
        description:
          'How many runs wait (`waiting`), are stuck (`stuck`, read from at most 1000 running runs: `stuckCapped` says when that bound was reached) and how many documents have a follow-up action that failed every attempt (`failed`), plus `hint`: the one reason several stuck runs share, or null. Counted over every run, not by the caller’s document scopes (a number only; the list applies the scopes).',
        operationId: 'countApprovalRuns',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      async (context) => {
        return context.json({ data: await runCounts(runsContext(context)) });
      },
    );

    router.get(
      '/process/runs',
      allowed('read'),
      describeRoute({
        tags: ['Process'],
        summary: 'Lượt chạy of every type',
        description:
          'The approval runs of all types, newest sent first, only for documents the caller may view. `view` is `waiting` (default), `stuck` (6.6 of the design: overdue with nothing set for it, a step nobody can take, or a wait far over the usual), `failed` (a follow-up action failed every attempt), `done` or `all`; `type` keeps one type, `search` a number or the sender’s name. Each row has `active` (the steps waiting now, several under a Song song, each with who it waits for), `waitingSince`, `overdueSince` and `stuck` (`code`, step, since). Pass `nextCursor` back as `cursor`.',
        operationId: 'listApprovalRuns',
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
      apiValidator('query', RunListQuery),
      async (context) => {
        const query = context.req.valid('query');
        const ctx = runsContext(context);
        let submitterIds: string[] | undefined;
        if (query.search) {
          const matched = await app.container
            .resolve(userDirectoryToken)
            .match(query.search, { nameOnly: true });
          submitterIds = (matched ?? [])
            .slice(0, 50)
            .map((person) => person.id);
        }
        const page = await translate(() =>
          listRuns(ctx, {
            view: query.view ?? 'waiting',
            ...(query.type ? { type: query.type } : {}),
            ...(query.search ? { search: query.search } : {}),
            ...(submitterIds ? { submitterIds } : {}),
            ...(query.cursor ? { cursor: query.cursor } : {}),
            ...(query.limit ? { limit: query.limit } : {}),
          }),
        );
        return context.json({ data: page });
      },
    );

    router.get(
      '/process/runs/:id',
      allowed('read'),
      describeRoute({
        tags: ['Process'],
        summary: 'One run in full',
        description:
          'The run of one Gửi duyệt: its row (as in the list), the diagram it took with the path the document went through, every step with who it waits for or who decided and when, the amount, and why it is stuck (`run.stuck`). 404 when the run does not exist or its document is outside the caller’s view scope. The follow-up actions and the history are read from `GET /process/types/:type/runs/:recordId`.',
        operationId: 'getApprovalRun',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('param', ApprovalRunParams),
      async (context) => {
        const { id } = context.req.valid('param');
        const detail = await runDetail(runsContext(context), id);
        if (!detail)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'RUN_NOT_FOUND',
            domain: 'process',
            message: 'This run does not exist.',
          });
        // The amount is for who may see that money, and for who is being asked to approve this very document.
        const caller = callerOf(context);
        const asked =
          detail.amount &&
          (await runsContext(context)
            .connection.query.selectFrom('approvalTasks')
            .select(['id'])
            .where('runId', '=', id)
            .where('assigneeId', '=', caller.userId)
            .where('status', '=', 'pending')
            .executeTakeFirst());
        return context.json({
          data:
            asked || (await documents().seesTotal(caller, detail.run.type))
              ? detail
              : { ...detail, amount: null },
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

    router.get(
      '/process/types/:type/roleHolders',
      allowed('read'),
      describeRoute({
        tags: ['Process'],
        summary: 'How many people hold each role the type’s flow names',
        description:
          'Read-only: for every role a step of the saved diagram names, `total`, the people who hold it now. A role nobody holds makes its step unable to run (the checker’s `roleNobody`).',
        operationId: 'getProcessRoleHolders',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('param', TypeParams),
      async (context) => {
        const { type } = context.req.valid('param');
        return context.json({
          data: await translate(() =>
            app.container.resolve(approvalServiceToken).roleHoldersOf(type),
          ),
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
        const submitter =
          (input.submitterId ?? text(record.createdById)) ||
          callerOf(context).userId;
        // A diagram (sent in `definition`, or the type's saved flow when nothing pins another): the new model.
        const approvals = app.container.resolve(approvalServiceToken);
        if (
          !input.flowId &&
          !input.flows &&
          (isGraph(input.definition) ||
            (input.definition === undefined &&
              !(await translate(() => approvals.getTypeFlow(type.key))).legacy))
        ) {
          let graph: FlowGraph | undefined;
          if (input.definition !== undefined)
            try {
              graph = normalizeDiagram(input.definition, type);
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
          const resolved = await translate(() =>
            approvals.resolve({
              type: type.key,
              record,
              submitterId: submitter,
              ...(graph ? { graph } : {}),
              ...(input.rejectAt ? { rejectAt: input.rejectAt } : {}),
            }),
          );
          return context.json({
            data: {
              ...resolved,
              sample: input.documentId
                ? {
                    id: input.documentId,
                    number:
                      (record.number as string | null | undefined) ?? null,
                  }
                : null,
            },
          });
        }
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

    router.post(
      '/process/types/:type/draft',
      allowed('approvalFlows'),
      describeRoute({
        tags: ['Process'],
        summary: 'Draft a flow from a sentence',
        description:
          'Read-only: nothing is saved. The sentence (`text`), where to add it (`at`, from a "+"), the diagram on the page (`graph`, the saved flow when left out) and the company\'s roles go to the AI area\'s model as a background job with a fixed JSON Schema; the answer is built into a diagram (schema 2) and checked by `normalizeGraph` and `checkFlow` as a save would, so a field the type lacks or a role the company does not have never comes back. Answers `{ graph, issues, changes }`, or `{ issues, changes, question }` when the sentence leaves something out (the person is asked, nothing is drawn). Needs `approvalFlows` and the permission to use the assistant (`erp.assistant`); 412 `AI_NOT_CONFIGURED` when no chat model is set, 503 `AI_FAILED` when the model fails or answers something unusable twice.',
        operationId: 'draftProcessFlow',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('param', TypeParams),
      apiValidator('json', DraftInput),
      async (context) => {
        const { type } = context.req.valid('param');
        const { text, at, graph } = context.req.valid('json');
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
        const flowType = documentType(type);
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
        const approvals = app.container.resolve(approvalServiceToken);
        const result = await draftFlow({
          type: flowType,
          text,
          where: at,
          graph:
            graph === undefined
              ? (await translate(() => approvals.getTypeFlow(type))).graph
              : graph,
          roles: await rolesOf(
            app.container.resolve(authorizationToken).permissionSets,
          ),
          ask,
          check: (candidate) =>
            translate(() => approvals.checkProposal(type, candidate)),
        });
        if (!result.ok)
          throw new ApiError({
            status: 'UNAVAILABLE',
            reason: 'AI_FAILED',
            domain: 'process',
            message: result.message.slice(0, 300),
          });
        return context.json({
          data: {
            ...(result.draft.graph ? { graph: result.draft.graph } : {}),
            issues: result.draft.issues,
            changes: result.draft.changes,
            ...(result.draft.question
              ? { question: result.draft.question }
              : {}),
          },
        });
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
        summary: 'The four ways to start the flow of an empty type',
        description:
          'Fixed, with no figure about documents: `one` (one person approves), `two` (two steps), `ranges` (a split by ranges of the type’s money field: `field` names it and is null when the type has none, so the client offers it dimmed; `bound` is the first bound) and `copy` (`types`: the other types whose flow has at least one step, to copy from). The client builds the first three as diagrams (`templateGraph` of `@erp2/approval-graph`) and puts them on the diagram unsaved.',
        operationId: 'listProcessSuggestions',
        responses: { '200': dataResponse(Anything), ...errors },
      }),
      apiValidator('query', SuggestionsQuery),
      async (context) => {
        const { type: key } = context.req.valid('query');
        const type = documentType(key);
        const types = app.container
          .resolve(documentRegistryToken)
          .list()
          .filter((item) => item.kind === 'document' && item.key !== type.key);
        const flows = await app.container
          .resolve(approvalServiceToken)
          .flowSummaries(types.map((item) => item.key));
        return context.json({
          data: [
            { id: 'one' },
            { id: 'two' },
            { id: 'ranges', field: moneyFieldOf(type), bound: 20_000_000 },
            {
              id: 'copy',
              types: types
                .filter((item) => (flows.get(item.key)?.steps ?? 0) > 0)
                .map((item) => ({ type: item.key, title: item.title })),
            },
          ],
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
