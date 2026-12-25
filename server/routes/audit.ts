import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { databaseManagerToken } from '@nocobase/db';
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
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { booksOff, withoutBooks } from '../features/company-access.js';
import {
  documentModule,
  SETTINGS_MODULES,
  SETTINGS_SUBSYSTEM,
} from '../audit/modules.js';
import { featuresServiceToken } from '../features/service.js';
import {
  AUDIT_CATEGORIES,
  AUDIT_MAX_VALUES,
  AUDIT_RESULTS,
  AUDIT_SORTS,
  AUDIT_SOURCES,
  AuditCursorError,
  auditServiceToken,
  type AuditCategory,
  type AuditGroupVisibility,
  type AuditQuery,
  type AuditResult,
  type AuditSort,
  type AuditSource,
  type AuditEventRow,
} from '../audit/service.js';
import { recordNames } from '../documents/record-names.js';
import { documentRegistryToken } from '../documents/registry.js';
import { excelServiceToken, type ExcelActor } from '../excel/service.js';
import { organizationServiceToken } from '../organization/service.js';
import { descendantsOf } from '../organization/tree.js';
import { AUDIT_SETTINGS } from '../providers/audit.js';
import { WORK_STEPS } from '../assignment/steps.js';
import { fieldValues } from '../audit/field-values.js';
import { auditRefs } from '../audit/refs.js';
import { approvalServiceToken } from '../approval/service.js';
import { normalizeSearch, searchWords } from '../documents/search.js';
import { userDirectoryToken } from '../users/directory.js';

/** The audit filters' pickers: twenty choices a search. */
const OPTIONS_PAGE = 20;
const OptionQuery = z
  .object({ search: z.string().trim().max(100).optional() })
  .strict();
const OptionSchema = z.object({ id: z.string(), name: z.string() });

interface RequestAuthorization {
  require(request: {
    resource: { type: string; id: string };
    action: string;
  }): Promise<void>;
  can(request: {
    resource: { type: string; id: string };
    action: string;
  }): Promise<boolean>;
  authorize(request: {
    resource: { type: string; id: string };
    action: string;
  }): Promise<{ effect: 'permit' | 'deny' | 'conditional' }>;
}
const authzOf = (context: Context) =>
  (context.var as unknown as { authz: RequestAuthorization }).authz;

/**
 * Whether the viewer may read values of an information group. Information groups are composite actions of each
 * document type (`group.<g>.view` and `group.<g>.edit`, server/documents/access.ts); a type without the action denies,
 * so values stay hidden. A group grant is a database grant, so its decision is conditional: `can()` would count it as
 * false, which is why this asks `authorize()` and accepts anything but a denial.
 */
export function groupVisibility(
  authz: RequestAuthorization,
): AuditGroupVisibility {
  const granted = (objectType: string, action: string) =>
    authz
      .authorize({
        resource: { type: 'composite', id: `doc.${objectType}` },
        action,
      })
      .then((decision) => decision.effect !== 'deny')
      .catch(() => false);
  return async (objectType, group) =>
    (await granted(objectType, `group.${group}.view`)) ||
    (await granted(objectType, `group.${group}.edit`));
}

/** A comma-separated list of at most `AUDIT_MAX_VALUES` ids or codes. */
const list = z
  .string()
  .max(AUDIT_MAX_VALUES * 70)
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  )
  .refine((items) => items.length <= AUDIT_MAX_VALUES, {
    message: `At most ${AUDIT_MAX_VALUES} values.`,
  })
  .optional();

const EventQuery = z
  .object({
    category: z.enum(AUDIT_CATEGORIES).optional(),
    categories: list,
    subsystem: z.string().max(32).optional(),
    module: z.string().max(64).optional(),
    actorIds: list,
    actions: list,
    unitIds: list,
    /** Include the units below each chosen one; on unless `false`. */
    unitDescendants: z.enum(['true', 'false']).optional(),
    q: z.string().max(200).optional(),
    sort: z
      .enum(Object.keys(AUDIT_SORTS) as [AuditSort, ...AuditSort[]])
      .optional(),
    order: z.enum(['asc', 'desc']).optional(),
    direction: z.enum(['next', 'prev', 'last']).optional(),
    preset: z.enum(['failedSignIn', 'denied']).optional(),
    /** `true` leaves out successful sign-ins and sign-outs (the list's "Thay đổi" view). */
    hideRoutine: z.enum(['true', 'false']).optional(),
    actorId: z.string().max(64).optional(),
    action: z.string().max(64).optional(),
    objectType: z.string().max(64).optional(),
    objectId: z.string().max(64).optional(),
    ip: z.string().max(64).optional(),
    result: z.enum(AUDIT_RESULTS).optional(),
    results: list,
    source: z.enum(AUDIT_SOURCES).optional(),
    sources: list,
    sessionId: z.string().max(64).optional(),
    from: z.iso.datetime({ offset: true }).optional(),
    to: z.iso.datetime({ offset: true }).optional(),
    cursor: z.string().max(1000).optional(),
    pageSize: z.coerce.number().int().min(1).max(100).optional(),
    /** Count the matches up to 1 000; by default only when the request has no cursor. */
    count: z.enum(['true', 'false']).optional(),
  })
  .strict();

/** The columns and words of an audit export, as the page shows them (server/excel/service.ts, `startAuditExport`). */
const AuditExportInput = z
  .object({
    columns: z
      .array(
        z
          .object({
            field: z.string().min(1).max(64),
            title: z.string().max(200),
          })
          .strict(),
      )
      .min(1)
      .max(40),
    labels: z
      .record(z.string().max(120), z.string().max(200))
      .refine((value) => Object.keys(value).length <= 600, {
        message: 'At most 600 words.',
      })
      .optional(),
    locale: z.enum(['vi-VN', 'en-US', 'zh-CN']).optional(),
  })
  .strict();

const days = z.number().int().min(1).max(36500).nullable();
const RetentionInput = z
  .object(
    Object.fromEntries(
      AUDIT_CATEGORIES.map((category) => [category, days.optional()]),
    ) as Record<(typeof AUDIT_CATEGORIES)[number], z.ZodOptional<typeof days>>,
  )
  .strict();

const eventSchema = z.looseObject({});
const MODULES_TTL_MS = 60_000;
interface ModuleEntry {
  subsystem: string;
  module: string;
  title: string;
}

/** A cursor of another sort or filter: 400, and the page goes back to the first one. */
async function translate<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof AuditCursorError)
      throw new ApiError({
        status: 'INVALID_ARGUMENT',
        reason: 'AUDIT_CURSOR_MISMATCH',
        domain: 'audit',
        message: error.message,
      });
    throw error;
  }
}

/** The boxes a deleted record's copy holds, those of its tables' rows included. */
function snapshotNames(snapshot: unknown): string[] {
  if (!snapshot || typeof snapshot !== 'object') return [];
  const lines = (snapshot as { lines?: Record<string, unknown> }).lines ?? {};
  return [
    ...Object.keys(snapshot),
    ...Object.entries(lines).flatMap(([relation, rows]) => [
      relation,
      ...(Array.isArray(rows)
        ? rows.flatMap((row) => Object.keys((row ?? {}) as object))
        : []),
    ]),
  ];
}

export const auditRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const audit = () => app.container.resolve(auditServiceToken);
    const events = { type: 'settings', id: AUDIT_SETTINGS.events.id };
    const retention = { type: 'settings', id: AUDIT_SETTINGS.retention.id };

    const registry = () => app.container.resolve(documentRegistryToken);
    /**
     * The names of a record's own boxes a row speaks of (a field changed, one edited after approval), as the record's page
     * names them: `fieldTitles` is box name → translation key, so no reader of the trail meets `validTill`.
     */
    const withFieldTitles = <T extends AuditEventRow>(row: T) => {
      // A work step is filed under its id (`purchaseReceipt.invoice`): read as the step is named on its own page.
      if (row.objectType === 'work.step') {
        const step = WORK_STEPS.find(
          (item) => `${item.sourceType}.${item.partKey}` === row.objectLabel,
        );
        return step ? { ...row, objectTitle: step.title } : row;
      }
      // Filed with an English label of its own.
      if (row.objectType === 'companyType')
        return { ...row, objectTitle: 'audit.codes.companyType' };
      if (!row.objectType || !app.container.has(documentRegistryToken))
        return row;
      const type = registry().get(row.objectType);
      if (!type) return row;
      const afterApproval: unknown = row.changes?.details?.afterApproval;
      const names = [
        ...Object.keys(row.changes?.fields ?? {}),
        ...snapshotNames(row.changes?.snapshot),
        ...(Array.isArray(afterApproval) ? afterApproval.map(String) : []),
      ];
      const fieldTitles = Object.fromEntries(
        names.flatMap((name) => {
          const title =
            type.fields[name]?.title ??
            type.lines?.find((line) => line.key === name)?.title ??
            type.lines?.find((line) => line.fields[name])?.fields[name]?.title;
          return title ? [[name, title]] : [];
        }),
      );
      return Object.keys(fieldTitles).length ? { ...row, fieldTitles } : row;
    };
    /** Declared modules with at least one row; recomputed at most once a minute. */
    let known: { at: number; value: Promise<ModuleEntry[]> } | undefined;
    const modules = () => {
      if (known && Date.now() - known.at < MODULES_TTL_MS) return known.value;
      const candidates: ModuleEntry[] = [
        ...SETTINGS_MODULES.map((module) => ({
          subsystem: SETTINGS_SUBSYSTEM,
          module,
          title: `audit.modules.${module}`,
        })),
        ...(app.container.has(documentRegistryToken)
          ? registry()
              .list()
              .map((type) => ({
                subsystem: type.subsystem,
                module: documentModule(type.key),
                title: type.title,
              }))
          : []),
      ];
      const value = Promise.all(
        candidates.map(async (entry) =>
          (await audit().hasModule(entry.module)) ? entry : undefined,
        ),
      ).then((found) => found.filter((entry) => entry !== undefined));
      value.catch(() => {
        known = undefined;
      });
      known = { at: Date.now(), value };
      return value;
    };

    /** The list's query from the URL, shared by the list and its Excel export. */
    const queryOf = async (
      context: Context,
      query: z.infer<typeof EventQuery>,
    ): Promise<AuditQuery> => {
      const preset =
        query.preset === 'failedSignIn'
          ? { action: 'auth.signIn', result: 'denied' as const }
          : query.preset === 'denied'
            ? { action: 'access.denied', result: 'denied' as const }
            : {};
      const {
        unitDescendants,
        hideRoutine,
        pageSize: _pageSize,
        count: _count,
        ...rest
      } = query;
      // `@me` in `actorIds` is the signed-in person, so a saved link means "what I did" for whoever opens it.
      const me = (context.var as { auth?: { user?: { id?: string } } }).auth
        ?.user?.id;
      const actorIds = query.actorIds?.flatMap((id) =>
        id === '@me' ? (me ? [me] : []) : [id],
      );
      let unitIds = query.unitIds;
      if (unitIds?.length && unitDescendants !== 'false') {
        // The tree of the organisation snapshot, in memory: the units below each chosen one.
        const snapshot = app.container.has(organizationServiceToken)
          ? await app.container.resolve(organizationServiceToken).snapshot()
          : undefined;
        if (snapshot)
          unitIds = [
            ...new Set(
              unitIds.flatMap((id) => [id, ...descendantsOf(snapshot, id)]),
            ),
          ];
      }
      // Document modules of the subsystem, so rows written before version 2 (module only) are found too.
      const subsystemModules =
        query.subsystem &&
        query.subsystem !== SETTINGS_SUBSYSTEM &&
        app.container.has(documentRegistryToken)
          ? registry()
              .list()
              .filter((type) => type.subsystem === query.subsystem)
              .map((type) => documentModule(type.key))
          : undefined;
      return {
        ...rest,
        ...preset,
        // Kế toán off: the chart the machine loads by itself is nobody's doing to read about.
        ...((await booksOff(app))
          ? { withoutActions: ['accounting.chartLoad'] }
          : {}),
        ...(hideRoutine === 'true' ? { hideRoutine: true } : {}),
        categories: rest.categories?.filter((item): item is AuditCategory =>
          (AUDIT_CATEGORIES as readonly string[]).includes(item),
        ),
        results: rest.results?.filter((item): item is AuditResult =>
          (AUDIT_RESULTS as readonly string[]).includes(item),
        ),
        sources: rest.sources?.filter((item): item is AuditSource =>
          (AUDIT_SOURCES as readonly string[]).includes(item),
        ),
        actorIds,
        unitIds,
        subsystemModules,
        from: query.from ? new Date(query.from) : undefined,
        to: query.to ? new Date(query.to) : undefined,
      };
    };

    router.use('/audit/*', auth.required(), authz.middleware());

    router.get(
      '/audit/events',
      describeRoute({
        tags: ['Audit'],
        summary: 'List audit events, newest first',
        description:
          'Keyset-paged: `sort` (time, module, actor, unit, action, object, result, source, ip, device, category) with `order`, then time and id; rows without a value in the sort column come last. `meta.nextCursor` with `direction=next`, `meta.prevCursor` with `direction=prev`, or `direction=last` for the last page; a cursor read under another sort or filter is refused (400 `AUDIT_CURSOR_MISMATCH`). `meta.total` counts up to 1 000 (`totalCapped`), only when `count=true` or, with `count` left out, on a request without a cursor; a list keeps it while it turns pages. Lists (`categories`, `actorIds`, `actions`, `unitIds`, `results`, `sources`) are comma-separated, at most 100 values; `actorIds` may hold `@me`, the signed-in person; `unitIds` include sub-units unless `unitDescendants=false`; `subsystem` and `module` are the keys of `GET /api/audit/modules`; `q` searches names, accounts, API keys, object labels and IP without accents. Values of sensitive information groups the viewer lacks are replaced by `{ hidden: group }`. Requires `settings:audit.events` read.',
        operationId: 'listAuditEvents',
        responses: {
          '200': dataResponse(
            z.array(eventSchema),
            'One page of events; `meta.nextCursor` continues it.',
          ),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
          '500': apiErrorResponse(500),
        },
      }),
      apiValidator('query', EventQuery),
      async (context) => {
        const access = authzOf(context);
        await access.require({ resource: events, action: 'read' });
        const query = context.req.valid('query');
        const page = await translate(async () =>
          audit().list(
            {
              ...(await queryOf(context, query)),
              limit: query.pageSize,
              // The first page counts (it has no cursor); a later page only when asked (perf-database.md 6).
              count: query.count ? query.count === 'true' : !query.cursor,
            },
            groupVisibility(access),
          ),
        );
        const off = await booksOff(app);
        return context.json({
          data: (off ? page.data.map(withoutBooks) : page.data).map(
            withFieldTitles,
          ),
          meta: {
            nextCursor: page.nextCursor,
            prevCursor: page.prevCursor,
            total: page.total,
            totalCapped: page.totalCapped,
          },
        });
      },
    );

    router.post(
      '/audit/events/export',
      describeRoute({
        tags: ['Audit'],
        summary: 'Export the audit trail to Excel',
        description:
          "Every event matching the list's query (the same parameters as `GET /api/audit/events`, without paging), written in the background; answers 202 with the task of `GET /api/excel/tasks/:id`. The body gives the columns in the page's order with their titles, and the words of codes (actions, modules, categories, results, sources) as the page shows them. Values of information groups the caller lacks stay hidden. Requires `settings:audit.events` export; the export itself is an `audit.export` row.",
        operationId: 'exportAuditEvents',
        responses: {
          '202': dataResponse(z.record(z.string(), z.unknown())),
          '400': apiErrorResponse(400),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
          '500': apiErrorResponse(500),
        },
      }),
      apiValidator('query', EventQuery),
      apiValidator('json', AuditExportInput),
      async (context) => {
        const access = authzOf(context);
        await access.require({ resource: events, action: 'export' });
        const query = context.req.valid('query');
        const input = context.req.valid('json');
        const user = (
          context.var as {
            auth?: {
              user?: {
                name?: string;
                username?: string | null;
                email?: string;
              };
            };
          }
        ).auth?.user;
        const task = await app.container
          .resolve(excelServiceToken)
          .startAuditExport(
            {
              authz: access as unknown as ExcelActor['authz'],
              userId: (access as unknown as ExcelActor['authz']).identity
                .principal.id,
              ...(user?.name ? { userName: user.name } : {}),
              ...(user?.username || user?.email
                ? { account: (user.username || user.email)! }
                : {}),
            },
            {
              query: await queryOf(context, query),
              columns: input.columns,
              ...(input.labels ? { labels: input.labels } : {}),
              ...(input.locale ? { locale: input.locale } : {}),
            },
          );
        return context.json({ data: task }, 202);
      },
    );

    router.get(
      '/audit/modules',
      describeRoute({
        tags: ['Audit'],
        summary: 'The subsystems and modules that have audit rows',
        description:
          "For the Phân hệ / module picker: System settings modules and document types, in the picker's order, each listed only when at least one row belongs to it (one index probe per module, kept for a minute); document types switched off are left out. `title` is a translation key. Requires `settings:audit.events` read.",
        operationId: 'listAuditModules',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                subsystem: z.string(),
                module: z.string(),
                title: z.string(),
              }),
            ),
          ),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        await authzOf(context).require({ resource: events, action: 'read' });
        // Rows of a switched-off type stay readable; the picker no longer offers its module.
        const off = await app.container.resolve(featuresServiceToken).closed();
        const data = (await modules()).filter(
          (entry) => !off.types.has(entry.module.replace(/^doc\./u, '')),
        );
        return context.json({ data });
      },
    );

    // The person and unit pickers of the audit filters, on the audit permission alone: borrowing the Users list or the
    // organisation tree left a viewer with only the audit permission unable to pick anyone (build-decisions.md, 6k).
    // Id and name only, never an email; disabled people and archived units included, because their rows stay.
    router.get(
      '/audit/options/people',
      describeRoute({
        tags: ['Audit'],
        summary: 'People to filter audit events by',
        description:
          'Twenty by name, matching every word of `search` in the name, account or email without accents or case; disabled people included. Id and name only. Requires `settings:audit.events` read.',
        operationId: 'listAuditPeopleOptions',
        responses: {
          '200': dataResponse(z.array(OptionSchema)),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
          '500': apiErrorResponse(500),
        },
      }),
      apiValidator('query', OptionQuery),
      async (context) => {
        await authzOf(context).require({ resource: events, action: 'read' });
        const { search } = context.req.valid('query');
        const { items } = await app.container
          .resolve(userDirectoryToken)
          .options({
            search,
            includeDisabled: true,
            page: 1,
            pageSize: OPTIONS_PAGE,
          });
        return context.json({
          data: items.map((person) => ({ id: person.id, name: person.name })),
        });
      },
    );

    router.get(
      '/audit/options/units',
      describeRoute({
        tags: ['Audit'],
        summary: 'Units to filter audit events by',
        description:
          'Twenty by their sort order, matching every word of `search` in the title or code without accents or case; archived units included. `parentId` gives the chip its tone. Requires `settings:audit.events` read.',
        operationId: 'listAuditUnitOptions',
        responses: {
          '200': dataResponse(
            z.array(OptionSchema.extend({ parentId: z.string().nullable() })),
          ),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
          '500': apiErrorResponse(500),
        },
      }),
      apiValidator('query', OptionQuery),
      async (context) => {
        await authzOf(context).require({ resource: events, action: 'read' });
        const words = searchWords(context.req.valid('query').search);
        const snapshot = await app.container
          .resolve(organizationServiceToken)
          .snapshot();
        return context.json({
          data: [...snapshot.units.values()]
            .filter((unit) =>
              words.every((word) =>
                normalizeSearch(`${unit.title} ${unit.id}`).includes(word),
              ),
            )
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .slice(0, OPTIONS_PAGE)
            .map((unit) => ({
              id: unit.id,
              name: unit.title,
              parentId: unit.parentId,
            })),
        });
      },
    );

    router.get(
      '/audit/events/:eventId',
      describeRoute({
        tags: ['Audit'],
        summary: 'Read one audit event',
        description:
          "`meta.refs` names the people, units, roles and document types the row's `changes` points to by id or key (`people`, `units`, `roles`, `types`: id → name), so the detail reads in names. Requires `settings:audit.events` read.",
        operationId: 'getAuditEvent',
        responses: {
          '200': dataResponse(eventSchema),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
          '404': apiErrorResponse(404),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        const access = authzOf(context);
        await access.require({ resource: events, action: 'read' });
        const event = await audit().get(
          context.req.param('eventId'),
          groupVisibility(access),
        );
        if (!event)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'AUDIT_EVENT_NOT_FOUND',
            domain: 'audit',
            message: 'The audit event was not found.',
          });
        const delegation =
          event.action === 'approval.delegationCancel' && !event.changes
            ? await app.container
                .resolve(approvalServiceToken)
                .delegation(event.objectId ?? '')
            : undefined;
        const details = delegation && {
          fromUserId: delegation.fromUserId,
          toUserId: delegation.toUserId,
          startsAt: new Date(delegation.startsAt as string).toISOString(),
          endsAt: new Date(delegation.endsAt as string).toISOString(),
          types:
            typeof delegation.types === 'string'
              ? (JSON.parse(delegation.types) as unknown)
              : (delegation.types ?? null),
        };
        const refs = await auditRefs(event.changes ?? { details }, {
          people: () => app.container.resolve(userDirectoryToken).people(),
          units: async () =>
            app.container.has(organizationServiceToken)
              ? (
                  await app.container
                    .resolve(organizationServiceToken)
                    .snapshot()
                ).units
              : new Map(),
          roles: () => authz.permissionSets.list(),
          types: () =>
            app.container.has(documentRegistryToken) ? registry().list() : [],
          records: async (ids) =>
            app.container.has(documentRegistryToken)
              ? recordNames(
                  app.container.resolve(databaseManagerToken).connection(),
                  registry(),
                  ids,
                )
              : new Map(),
        });
        // A record's boxes that name a catalog record or a choice, whether or not the record's page shows them.
        const values = app.container.has(documentRegistryToken)
          ? await fieldValues(
              app.container.resolve(databaseManagerToken).connection(),
              registry(),
              event.objectType,
              event.changes,
            )
          : undefined;
        return context.json({
          data: withFieldTitles(event),
          meta: {
            refs: {
              ...refs,
              records: { ...refs.records, ...values?.records },
              options: values?.options ?? {},
            },
            details,
          },
        });
      },
    );

    router.get(
      '/audit/retention',
      describeRoute({
        tags: ['Audit'],
        summary: 'Read the retention of each audit group',
        description:
          '`days: null` keeps the group indefinitely. Requires `settings:audit.retention` read.',
        operationId: 'getAuditRetention',
        responses: {
          '200': dataResponse(z.array(eventSchema)),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        await authzOf(context).require({ resource: retention, action: 'read' });
        return context.json({ data: await audit().retention() });
      },
    );

    router.put(
      '/audit/retention',
      describeRoute({
        tags: ['Audit'],
        summary: 'Set the retention of audit groups',
        description:
          'Days from 1 to 36500, or `null` for indefinitely, per group. The change is itself audited, in the same transaction. Requires `settings:audit.retention` update.',
        operationId: 'setAuditRetention',
        responses: {
          '204': emptyResponse('Saved.'),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
          '500': apiErrorResponse(500),
        },
      }),
      apiValidator('json', RetentionInput),
      async (context) => {
        await authzOf(context).require({
          resource: retention,
          action: 'update',
        });
        const session = (context.var as { auth?: { user?: { id?: string } } })
          .auth;
        await audit().setRetention(
          context.req.valid('json'),
          session?.user?.id,
        );
        return context.body(null, 204);
      },
    );

    return router;
  });
