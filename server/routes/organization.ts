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
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import { assignmentServiceToken } from '../assignment/service.js';
import {
  AUDIT_MAX_OBJECT_IDS,
  AuditCursorError,
  auditServiceToken,
  type AuditEventRow,
} from '../audit/service.js';
import { normalizeSearch, searchWords } from '../documents/search.js';
import { DOCUMENT_IDENTITY_TONES } from '../documents/tone.js';
import {
  archiveImpact,
  findPeople,
  MEMBER_FILTERS,
  memberPage,
  OVERVIEW_ISSUES,
  resolveLines,
  unitOverview,
  type OrgPerson,
  type PeopleIndex,
  type PersonResult,
  type TextMatch,
  UNIT_FLAGS,
  unitFlags,
  branchReach,
} from '../organization/queries.js';
import {
  LOG_KINDS,
  LOG_PEOPLE,
  recentLines,
  type LogKind,
} from '../organization/recent.js';
import {
  OrgError,
  organizationServiceToken,
  UNIT_CODE_PATTERN,
  type OrgErrorReason,
  type OrgWriteResult,
} from '../organization/service.js';
import {
  ancestorsOf,
  descendantsOf,
  deputyUnits,
  namedDispatcherUnits,
  headedUnits,
  intakeOf,
  positionOf,
  primaryUnitOf,
  type OrgSnapshot,
} from '../organization/tree.js';
import { ORG_SETTINGS } from '../providers/organization.js';
import { CODE_RULE, codeProblem } from '../shared/codes.js';
import { userDirectoryToken } from '../users/directory.js';

interface RequestAuthorization {
  require(request: {
    resource: { type: string; id: string };
    action: string;
  }): Promise<void>;
  can(request: {
    resource: { type: string; id: string };
    action: string;
  }): Promise<boolean>;
}
const authzOf = (context: Context) =>
  (context.var as unknown as { authz: RequestAuthorization }).authz;
const SETTINGS = { type: 'settings', id: ORG_SETTINGS.id };

const userId = z.string().min(1).max(64);
const unitCode = z.string().regex(UNIT_CODE_PATTERN);
const title = z.string().trim().min(1).max(200);
const UnitParams = z.object({ unitId: unitCode }).strict();
const MemberParams = z.object({ unitId: unitCode, userId }).strict();
const memberTitle = z.string().trim().max(100).nullable();
/**
 * A unit's identity tone: one of the ten identity tones (the same list documents use, written out as on the client), or
 * null to hash it from the code (visual-language.md step 5).
 */
const unitTone = z.enum(DOCUMENT_IDENTITY_TONES).nullable();
const CreateUnitInput = z
  .object({
    // The shared code rule is checked by the handler, so the answer names the characters it does not accept (F9).
    id: z.string().max(200),
    title,
    parentId: unitCode.nullable().optional(),
    headId: userId.nullable().optional(),
    deputyIds: z.array(userId).max(50).optional(),
    sortOrder: z.number().int().min(0).max(100000).optional(),
    tone: unitTone.optional(),
  })
  .strict();
const UpdateUnitInput = z
  .object({
    title: title.optional(),
    parentId: unitCode.nullable().optional(),
    headId: userId.nullable().optional(),
    deputyIds: z.array(userId).max(50).optional(),
    sortOrder: z.number().int().min(0).max(100000).optional(),
    tone: unitTone.optional(),
  })
  .strict();
const MembersQuery = z
  .object({
    // `subtree`: the unit's members and those of every unit below it, one row per membership.
    scope: z.enum(['direct', 'subtree']).optional(),
    // A page (organization-ui.md, "Phiên T-S" 1): `limit` 50 and `offset` 0 when left out.
    limit: z.coerce.number().int().min(1).max(100).optional(),
    offset: z.coerce.number().int().min(0).max(1_000_000).optional(),
    q: z.string().max(100).optional(),
    position: z.enum(MEMBER_FILTERS).optional(),
    counts: z.enum(['true', 'false']).optional(),
  })
  .strict();
const TransferInput = z
  .object({
    userIds: z.array(userId).min(1).max(200),
    targetId: unitCode,
  })
  .strict();
/** The move of "Xếp vào đơn vị": the same, with the seat, the job title in the target and the primary flag. */
const TransferMoveInput = z
  .object({
    userIds: z.array(userId).min(1).max(200),
    targetId: unitCode,
    position: z.enum(['member', 'head', 'deputy', 'dispatcher']).optional(),
    title: memberTitle.optional(),
    primary: z.boolean().optional(),
  })
  .strict();
const ResolveInput = z
  .object({
    lines: z.array(z.string().max(320)).min(1).max(200),
    /** The unit people are being added to: lines naming its members are reported as `alreadyMember`. */
    unitId: unitCode.optional(),
  })
  .strict();
const PeopleQuery = z
  .object({
    q: z.string().max(100).optional(),
    /** Only enabled people in no unit at all. */
    noUnit: z
      .enum(['true', 'false'])
      .optional()
      .transform((value) => value === 'true'),
    limit: z.coerce.number().int().min(1).max(50).optional(),
    offset: z.coerce.number().int().min(0).max(1_000_000).optional(),
  })
  .strict();
const ActiveInput = z.object({ active: z.boolean() }).strict();
const AddMembersInput = z
  .object({
    userIds: z.array(userId).min(1).max(200),
    primary: z.boolean().optional(),
    title: memberTitle.optional(),
  })
  .strict();
const RemoveMembersInput = z
  .object({ userIds: z.array(userId).min(1).max(200) })
  .strict();
const MemberTitleInput = z.object({ title: memberTitle }).strict();
const MoveInput = z
  .object({
    targetId: unitCode.nullable(),
    position: z.enum(['into', 'before', 'after']),
  })
  .strict();
const UnitIdsInput = z
  .object({ unitIds: z.array(unitCode).min(1).max(200) })
  .strict();
const UserUnitsInput = z
  .object({
    units: z
      .array(
        z
          .object({
            unitId: unitCode,
            primary: z.boolean().optional(),
            title: memberTitle.optional(),
          })
          .strict(),
      )
      .max(100),
  })
  .strict();
const flag = z
  .enum(['true', 'false'])
  .optional()
  .transform((value) => value === 'true');
const idList = z
  .string()
  .max(10_000)
  .optional()
  .transform((value) =>
    (value ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 200),
  );
const UserOptionsQuery = z
  .object({
    search: z.string().max(100).optional(),
    page: z.coerce.number().int().min(1).optional(),
    /** With `purpose`: leave out who cannot take that place in this unit. */
    unitId: unitCode.optional(),
    purpose: z.enum(['head', 'deputy', 'member']).optional(),
    includeDisabled: flag,
    exclude: idList,
  })
  .strict();
const UnitOptionsQuery = z
  .object({
    search: z.string().max(100).optional(),
    page: z.coerce.number().int().min(1).optional(),
    includeArchived: flag,
    /** Leave out this unit and every unit below it (the choices for a new parent). */
    excludeSubtreeOf: unitCode.optional(),
  })
  .strict();
const PrimaryUnitsQuery = z.object({ userIds: idList }).strict();
const Replaced = z.array(
  z.object({
    userId: z.string(),
    unitId: z.string().nullable(),
    title: z.string().nullable(),
  }),
);
const WriteSchema = z.object({ replacedPrimary: Replaced });
const UnitDeletionSchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  deletable: z.boolean(),
  reasons: z.array(z.string()),
  archivable: z.boolean(),
  deleted: z.boolean().optional(),
});

const person = z.object({ id: z.string(), name: z.string() });
const UnitSchema = z.object({
  id: z.string(),
  title: z.string(),
  parentId: z.string().nullable(),
  head: person.nullable(),
  deputies: z.array(person),
  sortOrder: z.number(),
  active: z.boolean(),
  effective: z.boolean(),
  memberCount: z.number(),
  /** People in the unit and every unit below it, each counted once however many of them they belong to. */
  subtreeMemberCount: z.number(),
  tone: z.string().nullable(),
  /** How it takes work (Nhận việc); `dispatch` for a unit that never chose. */
  intake: z.object({
    mode: z.enum(['dispatch', 'direct', 'auto', 'pool']),
    assigneeId: z.string().nullable(),
    autoMode: z.enum(['roundRobin', 'leastOpen']).nullable(),
  }),
  /** With `issues=true` only: what to fix that only the server can tell (rules of the overview's issues). */
  issues: z.array(z.enum(UNIT_FLAGS)).optional(),
});
const UnitsQuery = z
  .object({
    issues: z
      .enum(['true', 'false'])
      .optional()
      .transform((value) => value === 'true'),
  })
  .strict();
const SummarySchema = z.object({
  /** People in at least one unit in effect, each counted once. */
  people: z.number(),
  /** Memberships in units in effect: someone in two units counts twice. */
  memberships: z.number(),
});
const unitRefSchema = z.object({ id: z.string(), title: z.string() });
const heldPosition = z.enum(['head', 'deputy', 'dispatcher']);
const MemberRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  username: z.string().nullable(),
  /** Null for a caller who may only read Tổ chức (decision 4). */
  email: z.string().nullable(),
  disabled: z.boolean(),
  unitId: z.string(),
  unitTitle: z.string(),
  isMember: z.boolean(),
  isPrimary: z.boolean(),
  title: z.string().nullable(),
  positions: z.array(heldPosition),
  primaryUnit: unitRefSchema.nullable(),
});
const PersonSchema = z.object({
  id: z.string(),
  name: z.string(),
  username: z.string().nullable(),
  email: z.string().nullable(),
  disabled: z.boolean(),
  createdAt: z.string().nullable().optional(),
  roles: z
    .array(
      z.object({
        key: z.string(),
        title: z
          .union([
            z.string(),
            z.object({ key: z.string(), ns: z.string().optional() }),
          ])
          .optional(),
      }),
    )
    .optional(),
  primaryUnit: unitRefSchema.nullable(),
  units: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      isPrimary: z.boolean(),
      effective: z.boolean(),
      jobTitle: z.string().nullable(),
    }),
  ),
  positions: z.array(
    z.object({
      unitId: z.string(),
      unitTitle: z.string(),
      position: heldPosition,
      effective: z.boolean(),
    }),
  ),
});
const resolvedLine = z.object({
  line: z.string(),
  id: z.string(),
  name: z.string(),
  username: z.string().nullable(),
  email: z.string(),
});
const ResolutionSchema = z.object({
  matched: z.array(resolvedLine),
  unknown: z.array(z.string()),
  duplicate: z.array(resolvedLine),
  alreadyMember: z.array(resolvedLine),
  disabled: z.array(resolvedLine),
});
const ArchiveImpactSchema = z.object({
  unitId: z.string(),
  archived: z.boolean(),
  units: z.number(),
  people: z.number(),
  noUnit: z.number(),
  roleLosses: z.object({
    people: z.number(),
    roles: z.array(z.object({ key: z.string(), people: z.number() })),
  }),
  steps: z.object({
    count: z.number(),
    units: z.number(),
    items: z.array(
      z.object({ id: z.string(), title: z.string(), typeTitle: z.string() }),
    ),
    more: z.number(),
  }),
  roleUnitLimits: z.object({
    assignments: z.number(),
    people: z.number(),
    roles: z.number(),
  }),
});
const overviewPerson = z.object({
  id: z.string(),
  name: z.string(),
  disabled: z.boolean(),
});
const OverviewSchema = z.object({
  unitId: z.string(),
  counts: z.object({
    people: z.number(),
    direct: z.number(),
    secondary: z.number(),
    units: z.number(),
    depth: z.number(),
    archived: z.number(),
  }),
  issues: z.array(
    z.object({
      key: z.enum(OVERVIEW_ISSUES),
      count: z.number(),
      samples: z.array(
        z.union([
          z.object({ id: z.string(), title: z.string() }),
          z.object({ userId: z.string(), name: z.string() }),
        ]),
      ),
    }),
  ),
  lead: z.object({
    head: overviewPerson
      .extend({ isMember: z.boolean(), jobTitle: z.string().nullable() })
      .nullable(),
    deputies: z.array(overviewPerson.extend({ isMember: z.boolean() })),
    dispatchers: z.array(overviewPerson),
    intake: z.object({
      mode: z.enum(['dispatch', 'direct', 'auto', 'pool']),
      assignee: overviewPerson.nullable(),
      autoMode: z.enum(['roundRobin', 'leastOpen']).nullable(),
    }),
    steps: z.number(),
  }),
  children: z.object({
    total: z.number(),
    items: z.array(
      z.object({
        id: z.string(),
        title: z.string(),
        tone: z.string().nullable(),
        active: z.boolean(),
        effective: z.boolean(),
        head: overviewPerson.nullable(),
        subtreeMemberCount: z.number(),
        childCount: z.number(),
      }),
    ),
  }),
  recent: z.array(
    z.object({
      id: z.string(),
      occurredAt: z.string(),
      actorId: z.string().nullable(),
      actorName: z.string().nullable(),
      action: z.string(),
      objectType: z.string().nullable(),
      objectId: z.string().nullable(),
      objectLabel: z.string().nullable(),
      move: z
        .object({
          from: z.object({ id: z.string(), title: z.string().nullable() }),
          to: z.object({ id: z.string(), title: z.string().nullable() }),
        })
        .nullable(),
      people: z.array(z.object({ id: z.string(), name: z.string() })),
      peopleCount: z.number(),
      fields: z.array(z.string()),
      count: z.number(),
      unit: z
        .object({ id: z.string(), title: z.string().nullable() })
        .nullable(),
    }),
  ),
});
const LogLineSchema = OverviewSchema.shape.recent.element;
const LogQuery = z
  .object({
    subtree: z.enum(['true', 'false']).optional(),
    kind: z.enum(Object.keys(LOG_KINDS) as [LogKind, ...LogKind[]]).optional(),
    actorId: z.string().min(1).max(64).optional(),
    from: z.iso.datetime({ offset: true }).optional(),
    to: z.iso.datetime({ offset: true }).optional(),
    cursor: z.string().min(1).max(512).optional(),
  })
  .strict();
const byName = new Intl.Collator('vi', { sensitivity: 'base' });
/** Rows of "Thay đổi gần đây" on Tổng quan. */
const RECENT_ROWS = 3;
/** Trail rows read for them: consecutive rows of one change group into one line (`recentLines`). */
const RECENT_READ = 30;
/** Trail rows a page of a unit's Nhật ký reads. */
const LOG_ROWS = 30;

/**
 * Where a person went, for a row of `org.memberTransfer` or `org.memberTransferUndo` (the unit ids of
 * `changes.fields.unitId` and the titles the row kept); null for any other row.
 */
/** The accent-insensitive search of `q` as a predicate over a text; undefined without words. */
function matcherOf(q: string | undefined): TextMatch | undefined {
  const words = searchWords(q);
  if (!words.length) return undefined;
  return (text) => {
    const normalized = normalizeSearch(text);
    return words.every((word) => normalized.includes(word));
  };
}

const STATUS: Record<
  OrgErrorReason,
  'NOT_FOUND' | 'ALREADY_EXISTS' | 'INVALID_ARGUMENT' | 'FAILED_PRECONDITION'
> = {
  UNIT_NOT_FOUND: 'NOT_FOUND',
  INTAKE_INVALID: 'INVALID_ARGUMENT',
  MEMBER_NOT_FOUND: 'NOT_FOUND',
  UNIT_EXISTS: 'ALREADY_EXISTS',
  UNIT_NAME_EXISTS: 'ALREADY_EXISTS',
  INVALID_UNIT_CODE: 'INVALID_ARGUMENT',
  PARENT_NOT_FOUND: 'INVALID_ARGUMENT',
  USER_NOT_FOUND: 'INVALID_ARGUMENT',
  PARENT_CYCLE: 'FAILED_PRECONDITION',
  HEAD_IS_DEPUTY: 'FAILED_PRECONDITION',
  MOVE_TARGET_INVALID: 'INVALID_ARGUMENT',
  PRIMARY_NOT_UNIQUE: 'INVALID_ARGUMENT',
  TRANSFER_TARGET_INVALID: 'INVALID_ARGUMENT',
  TRANSFER_SEAT_INVALID: 'INVALID_ARGUMENT',
  TRANSFER_UNDO_STALE: 'FAILED_PRECONDITION',
};

/** The service's refusals as API errors whose `reason` the page translates; anything else propagates. */
async function translate<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof OrgError)
      throw new ApiError({
        status: STATUS[error.reason],
        reason: error.reason,
        domain: 'organization',
        message: error.message,
        ...(error.field
          ? {
              fieldViolations: [
                {
                  field: error.field,
                  reason: error.reason,
                  description: error.message,
                },
              ],
            }
          : {}),
      });
    throw error;
  }
}

/** A new code that breaks the shared rule (F9): 400 naming the problem and each character it does not accept. */
export function assertCode(
  code: string,
  field: string,
  domain: string,
  reason: string,
): void {
  const problem = codeProblem(code);
  if (!problem) return;
  throw new ApiError({
    status: 'INVALID_ARGUMENT',
    reason,
    domain,
    message: `The code breaks the rule: ${CODE_RULE}`,
    fieldViolations: [
      {
        field,
        reason: problem.problem,
        description: problem.characters.length
          ? `Not accepted: ${problem.characters.map((c) => JSON.stringify(c)).join(' ')}. ${CODE_RULE}`
          : CODE_RULE,
      },
    ],
    metadata: { problem: problem.problem, characters: problem.characters },
  });
}

const replacedOf = (result: OrgWriteResult) => ({
  replacedPrimary: result.replacedPrimary ?? [],
});

/** "Công ty / Khối Kinh doanh / Phòng KD1": the unit's place in the tree, for pickers. */
function pathOf(snapshot: OrgSnapshot, id: string): string {
  return [...ancestorsOf(snapshot, id)]
    .reverse()
    .map((unit) => snapshot.units.get(unit)?.title ?? unit)
    .concat(snapshot.units.get(id)?.title ?? id)
    .join(' / ');
}

const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '500': apiErrorResponse(500),
};

/**
 * `/api/org/...`: the organisation tree, its members and a person's units (docs/design/organization.md). Reading needs
 * `settings:org.units` read, writing its update; a person's units are also readable by whoever may read that user.
 */
export const organizationRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const organization = () => app.container.resolve(organizationServiceToken);
    const directory = () => app.container.resolve(userDirectoryToken);

    // Permission runs ahead of the validators, so a caller without it learns nothing about the input.
    const allowed = (action: 'read' | 'update') =>
      createMiddleware(async (context, next) => {
        await authzOf(context).require({ resource: SETTINGS, action });
        await next();
      });

    /** Whether the caller may change Tổ chức: only they receive addresses (organization-ui.md, decision 4). */
    const mayEdit = (context: Context) =>
      authzOf(context).can({ resource: SETTINGS, action: 'update' });

    /** Everyone the Users directory lists, by id: in memory, checked against the `user` table once per request. */
    async function peopleIndex(): Promise<Map<string, OrgPerson>> {
      return new Map(
        (await directory().people()).map((person) => [person.id, person]),
      );
    }

    /** Steps sent to each unit as fixed receiver, through the assignment service when it is registered. */
    async function stepCounts(
      unitIds: readonly string[],
    ): Promise<ReadonlyMap<string, number>> {
      return app.container.has(assignmentServiceToken)
        ? app.container.resolve(assignmentServiceToken).stepCountsTo(unitIds)
        : new Map();
    }

    /** The steps sent to these units as fixed receiver, by name, for "Lưu trữ…". */
    async function stepList(unitIds: readonly string[]) {
      return app.container.has(assignmentServiceToken)
        ? app.container.resolve(assignmentServiceToken).stepListTo(unitIds)
        : [];
    }

    /**
     * The last `org.*` trail rows on these units or linking them (a person moved between them), newest first. A branch
     * larger than `AUDIT_MAX_OBJECT_IDS` is read in chunks, each through the (objectType, objectId, occurredAt) index.
     */
    async function recentChanges(
      unitIds: readonly string[],
      people: PeopleIndex,
    ) {
      if (!app.container.has(auditServiceToken)) return [];
      const rows: AuditEventRow[] = [];
      for (let at = 0; at < unitIds.length; at += AUDIT_MAX_OBJECT_IDS) {
        const page = await app.container.resolve(auditServiceToken).list(
          {
            objectType: 'orgUnit',
            objectIds: unitIds.slice(at, at + AUDIT_MAX_OBJECT_IDS),
            includeLinked: true,
            actionPrefix: 'org.',
            // Room for the rows that group into one line.
            limit: RECENT_READ,
          },
          () => true,
        );
        rows.push(...page.data);
      }
      return recentLines(
        rows.sort(
          (a, b) =>
            b.occurredAt.localeCompare(a.occurredAt) ||
            b.id.localeCompare(a.id),
        ),
        people,
        RECENT_ROWS,
      );
    }

    router.use('/org/*', auth.required(), authz.middleware());

    router.get(
      '/org/units',
      allowed('read'),
      describeRoute({
        tags: ['Organization'],
        summary: 'List every unit of the organisation tree',
        description:
          "`effective` is false when the unit or a unit above it is turned off. `intake` is how the unit takes work (`dispatch` when never chosen). With `issues=true` each unit also carries `issues`, by the rules of the overview's: `noDisp` (in effect, Điều phối with no enabled head, deputy or named dispatcher), `noRecv` (in effect, a fixed step sends work there and nobody enabled can take it), `archSteps` (not in effect, a fixed step still sends work there); it costs one read of the work steps, whatever the number of units. Requires `settings:org.units` read.",
        operationId: 'listOrgUnits',
        responses: { '200': dataResponse(z.array(UnitSchema)), ...errors },
      }),
      apiValidator('query', UnitsQuery),
      async (context) => {
        const snapshot = await organization().snapshot();
        // Names from the Users directory (in memory, one stamp read): the queries do not grow with the units.
        const names = await peopleIndex();
        const withIssues = context.req.valid('query').issues;
        const steps = withIssues
          ? await stepCounts([...snapshot.units.keys()])
          : new Map<string, number>();
        const enabled = (id: string) => names.get(id)?.disabled === false;
        const named = (id: string) => ({
          id,
          name: names.get(id)?.name ?? id,
        });
        // The overview's rule: below a unit in effect, only the units in effect count.
        const reach = branchReach(snapshot);
        return context.json({
          data: [...snapshot.units.values()].map((unit) => ({
            id: unit.id,
            title: unit.title,
            parentId: unit.parentId,
            head: unit.headId ? named(unit.headId) : null,
            deputies: (snapshot.deputies.get(unit.id) ?? []).map(named),
            sortOrder: unit.sortOrder,
            active: unit.active,
            effective: snapshot.effective.has(unit.id),
            memberCount: (snapshot.members.get(unit.id) ?? []).length,
            subtreeMemberCount: reach(unit.id).size,
            tone: unit.tone ?? null,
            intake: intakeOf(snapshot, unit.id),
            ...(withIssues
              ? { issues: unitFlags(snapshot, unit.id, enabled, steps) }
              : {}),
          })),
        });
      },
    );

    router.get(
      '/org/summary',
      allowed('read'),
      describeRoute({
        tags: ['Organization'],
        summary: 'Count the people in the organisation',
        description:
          'Over units in effect: `people` counts each person once, `memberships` counts each membership. Requires `settings:org.units` read.',
        operationId: 'orgSummary',
        responses: { '200': dataResponse(SummarySchema), ...errors },
      }),
      async (context) => {
        const snapshot = await organization().snapshot();
        const everyone = new Set<string>();
        let memberships = 0;
        for (const [unitId, members] of snapshot.members) {
          if (!snapshot.effective.has(unitId)) continue;
          memberships += members.length;
          for (const member of members) everyone.add(member.userId);
        }
        return context.json({ data: { people: everyone.size, memberships } });
      },
    );

    router.post(
      '/org/units',
      allowed('update'),
      describeRoute({
        tags: ['Organization'],
        summary: 'Create a unit',
        description: `The code is permanent: role assignments store it. It follows the shared rule (${CODE_RULE}); a code that breaks it answers 400 \`INVALID_UNIT_CODE\` naming each character not accepted. \`parentId\` places it under that unit (null: a root). A head cannot also be a deputy (\`HEAD_IS_DEPUTY\`). Requires \`settings:org.units\` update.`,
        operationId: 'createOrgUnit',
        responses: {
          '201': emptyResponse('Created.'),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('json', CreateUnitInput),
      async (context) => {
        const input = context.req.valid('json');
        assertCode(input.id, 'id', 'organization', 'INVALID_UNIT_CODE');
        await translate(() => organization().createUnit(input));
        return context.body(null, 201);
      },
    );

    router.patch(
      '/org/units/:unitId',
      allowed('update'),
      describeRoute({
        tags: ['Organization'],
        summary: 'Change a unit: title, parent, head, deputies or order',
        description:
          'A parent below the unit itself is refused (`PARENT_CYCLE`), and so is a head who is also a deputy (`HEAD_IS_DEPUTY`). The code never changes. Requires `settings:org.units` update.',
        operationId: 'updateOrgUnit',
        responses: {
          '204': emptyResponse('Saved.'),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', UnitParams),
      apiValidator('json', UpdateUnitInput),
      async (context) => {
        await translate(() =>
          organization().updateUnit(
            context.req.valid('param').unitId,
            context.req.valid('json'),
          ),
        );
        return context.body(null, 204);
      },
    );

    router.put(
      '/org/units/:unitId/active',
      allowed('update'),
      describeRoute({
        tags: ['Organization'],
        summary: 'Turn a unit on or off',
        description:
          'Turning a unit off (archiving it) ends the effect of it and every unit below it without changing their data; pickers then leave it out. A unit never used can be deleted instead (`DELETE /org/units/:unitId`).',
        operationId: 'setOrgUnitActive',
        responses: {
          '204': emptyResponse('Saved.'),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', UnitParams),
      apiValidator('json', ActiveInput),
      async (context) => {
        await translate(() =>
          organization().setActive(
            context.req.valid('param').unitId,
            context.req.valid('json').active,
          ),
        );
        return context.body(null, 204);
      },
    );

    router.get(
      '/org/units/:unitId/members',
      allowed('read'),
      describeRoute({
        tags: ['Organization'],
        summary: "List a unit's members, by page",
        description:
          'Direct members by default; `scope=subtree` adds every unit below it, one row per person and unit. One page, `limit` 1-100 (default 50) from `offset` (default 0): the members and the people holding a seat there without being members (head, deputies, named dispatchers; `isMember` false), seat holders first (Trưởng, Phó, Điều phối) then by name; `q` matches name, username and job title without accents; `position` is one of `head`, `deputy`, `dispatcher`, `lead` (any seat), `secondary` (kiêm nhiệm: a member whose primary unit is another), `nonMember`, `disabled`; `meta.hasMore` tells whether another page follows; `meta.counts` (on the first page, or with `counts=true`) counts every `position` value and `all` over the rows `q` keeps. `email` is only sent to callers with `settings:org.units` update, null otherwise. Requires `settings:org.units` read.',
        operationId: 'listOrgUnitMembers',
        responses: {
          '200': dataResponse(z.array(MemberRowSchema)),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', UnitParams),
      apiValidator('query', MembersQuery),
      async (context) => {
        const { unitId } = context.req.valid('param');
        const query = context.req.valid('query');
        const subtree = query.scope === 'subtree';
        const snapshot = await organization().snapshot();
        if (!snapshot.units.has(unitId))
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'UNIT_NOT_FOUND',
            domain: 'organization',
            message: `Unit ${unitId} not found.`,
          });
        const showEmail = await mayEdit(context);
        const limit = query.limit ?? 50;
        const offset = query.offset ?? 0;
        const page = memberPage(snapshot, await peopleIndex(), {
          unitId,
          subtree,
          match: matcherOf(query.q),
          position: query.position,
          limit,
          offset,
          counts:
            query.counts === undefined ? offset === 0 : query.counts === 'true',
          showEmail,
        });
        return context.json({
          data: page.rows,
          meta: {
            limit,
            offset,
            hasMore: page.hasMore,
            ...(page.counts ? { counts: page.counts } : {}),
          },
        });
      },
    );

    router.post(
      '/org/units/:unitId/members',
      allowed('update'),
      describeRoute({
        tags: ['Organization'],
        summary: 'Add members to a unit',
        description:
          "`primary` makes this unit each person's primary one; a person's first unit becomes primary by itself. `title` sets their job title here, also for people already in the unit. `replacedPrimary` names, per person, the primary unit this replaced.",
        operationId: 'addOrgUnitMembers',
        responses: {
          '200': dataResponse(WriteSchema),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', UnitParams),
      apiValidator('json', AddMembersInput),
      async (context) => {
        const { userIds, primary, title: jobTitle } = context.req.valid('json');
        const result = await translate(() =>
          organization().addMembers(
            context.req.valid('param').unitId,
            userIds,
            primary,
            jobTitle,
          ),
        );
        return context.json({ data: replacedOf(result) });
      },
    );

    router.delete(
      '/org/units/:unitId/members/:userId',
      allowed('update'),
      describeRoute({
        tags: ['Organization'],
        summary: 'Remove a member from a unit',
        operationId: 'removeOrgUnitMember',
        responses: {
          '204': emptyResponse('Removed.'),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', MemberParams),
      async (context) => {
        const { unitId, userId: member } = context.req.valid('param');
        await translate(() => organization().removeMember(unitId, member));
        return context.body(null, 204);
      },
    );

    router.put(
      '/org/units/:unitId/members/:userId/primary',
      allowed('update'),
      describeRoute({
        tags: ['Organization'],
        summary: "Make the unit a member's primary unit",
        description:
          '`replacedPrimary` names the primary unit this replaced (F22).',
        operationId: 'setOrgPrimaryUnit',
        responses: {
          '200': dataResponse(WriteSchema),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', MemberParams),
      async (context) => {
        const { unitId, userId: member } = context.req.valid('param');
        const result = await translate(() =>
          organization().setPrimary(unitId, member),
        );
        return context.json({ data: replacedOf(result) });
      },
    );

    router.post(
      '/org/units/:unitId/members/remove',
      allowed('update'),
      describeRoute({
        tags: ['Organization'],
        summary: 'Remove several members from a unit at once',
        description:
          'Each person who was not a member is ignored. A person whose primary unit this was gets another of their units as primary, if they have one.',
        operationId: 'removeOrgUnitMembers',
        responses: {
          '204': emptyResponse('Removed.'),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', UnitParams),
      apiValidator('json', RemoveMembersInput),
      async (context) => {
        await translate(() =>
          organization().removeMembers(
            context.req.valid('param').unitId,
            context.req.valid('json').userIds,
          ),
        );
        return context.body(null, 204);
      },
    );

    router.patch(
      '/org/units/:unitId/members/:userId',
      allowed('update'),
      describeRoute({
        tags: ['Organization'],
        summary: "Change a member's job title in the unit",
        description: 'Null clears it. For display only; no access changes.',
        operationId: 'updateOrgUnitMember',
        responses: {
          '204': emptyResponse('Saved.'),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', MemberParams),
      apiValidator('json', MemberTitleInput),
      async (context) => {
        const { unitId, userId: member } = context.req.valid('param');
        const value = context.req.valid('json').title;
        await translate(() =>
          organization().setMemberTitle(unitId, member, value || null),
        );
        return context.body(null, 204);
      },
    );

    router.post(
      '/org/units/:unitId/move',
      allowed('update'),
      describeRoute({
        tags: ['Organization'],
        summary: 'Move a unit: into another unit, or before or after one',
        description:
          '`into` makes it the last child of `targetId` (null: the last top-level unit); `before` and `after` place it next to `targetId` among that unit’s siblings, which are renumbered. A unit cannot go into itself or below itself (`PARENT_CYCLE`, `MOVE_TARGET_INVALID`).',
        operationId: 'moveOrgUnit',
        responses: {
          '204': emptyResponse('Moved.'),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', UnitParams),
      apiValidator('json', MoveInput),
      async (context) => {
        const { targetId, position } = context.req.valid('json');
        await translate(() =>
          organization().moveUnit(
            context.req.valid('param').unitId,
            targetId,
            position,
          ),
        );
        return context.body(null, 204);
      },
    );

    router.post(
      '/org/units/deletionCheck',
      allowed('update'),
      describeRoute({
        tags: ['Organization'],
        summary: 'Whether each unit could be deleted, and why not',
        description:
          'A unit never used is deleted for real; a used one can only be turned off (`archivable`). Reasons: `HAS_CHILDREN` (sub-units not deleted with it), `HAS_PEOPLE` (members, head or deputies now), `HAD_PEOPLE` (on the trail), `HAS_ROLE_ASSIGNMENTS`, `HAS_DOCUMENTS`, `HAS_NUMBER_COUNTERS`, `UNIT_NOT_FOUND`.',
        operationId: 'checkOrgUnitDeletion',
        responses: {
          '200': dataResponse(z.array(UnitDeletionSchema)),
          ...errors,
        },
      }),
      apiValidator('json', UnitIdsInput),
      async (context) =>
        context.json({
          data: await organization().unitDeletions(
            context.req.valid('json').unitIds,
          ),
        }),
    );

    router.post(
      '/org/units/delete',
      allowed('update'),
      describeRoute({
        tags: ['Organization'],
        summary: 'Delete the units that were never used',
        description:
          'In one transaction, sub-units before their parent; the others stay, reported with their reasons as in `deletionCheck`. Each deleted unit leaves an `org.unitDelete` row on the trail.',
        operationId: 'deleteOrgUnits',
        responses: {
          '200': dataResponse(z.array(UnitDeletionSchema)),
          ...errors,
        },
      }),
      apiValidator('json', UnitIdsInput),
      async (context) =>
        context.json({
          data: await organization().deleteUnits(
            context.req.valid('json').unitIds,
          ),
        }),
    );

    router.delete(
      '/org/units/:unitId',
      allowed('update'),
      describeRoute({
        tags: ['Organization'],
        summary: 'Delete one unit that was never used',
        description:
          '400 `UNIT_IN_USE` with `metadata.reasons` when it is or was used; turn it off instead.',
        operationId: 'deleteOrgUnit',
        responses: {
          '204': emptyResponse('Deleted.'),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', UnitParams),
      async (context) => {
        const { unitId } = context.req.valid('param');
        const [result] = await organization().deleteUnits([unitId]);
        if (!result.deleted) {
          if (result.reasons.includes('UNIT_NOT_FOUND'))
            throw new ApiError({
              status: 'NOT_FOUND',
              reason: 'UNIT_NOT_FOUND',
              domain: 'organization',
              message: `Unit ${unitId} not found.`,
            });
          throw new ApiError({
            status: 'FAILED_PRECONDITION',
            reason: 'UNIT_IN_USE',
            domain: 'organization',
            message: `Unit ${unitId} is in use: ${result.reasons.join(', ')}.`,
            metadata: { reasons: result.reasons },
          });
        }
        return context.body(null, 204);
      },
    );

    router.get(
      '/org/userOptions',
      allowed('update'),
      describeRoute({
        tags: ['Organization'],
        summary: 'People to pick as a head, deputy or member',
        description:
          'Twenty per page, by name. The search ignores accents and case ("tran thi" finds "Trần Thị", "d" finds "đ") over name, username and email. Disabled accounts are left out unless `includeDisabled=true`. With `unitId` and `purpose`, who cannot take that place is left out: for `deputy` the head, for `head` the deputies, for `member` the members. `exclude` is a comma-separated list of ids to leave out. Requires `settings:org.units` update, not the Users permission.',
        operationId: 'listOrgUserOptions',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                id: z.string(),
                name: z.string(),
                email: z.string(),
                disabled: z.boolean(),
              }),
            ),
          ),
          ...errors,
        },
      }),
      apiValidator('query', UserOptionsQuery),
      async (context) => {
        const query = context.req.valid('query');
        const page = query.page ?? 1;
        const exclude = new Set(query.exclude);
        if (query.unitId && query.purpose) {
          const snapshot = await organization().snapshot();
          const unit = snapshot.units.get(query.unitId);
          if (unit) {
            if (query.purpose === 'deputy' && unit.headId)
              exclude.add(unit.headId);
            if (query.purpose === 'head')
              for (const id of snapshot.deputies.get(unit.id) ?? [])
                exclude.add(id);
            if (query.purpose === 'member')
              for (const row of snapshot.members.get(unit.id) ?? [])
                exclude.add(row.userId);
          }
        }
        const result = await directory().options({
          search: query.search,
          includeDisabled: query.includeDisabled,
          exclude,
          page,
          pageSize: 20,
        });
        return context.json({
          data: result.items.map((user) => ({
            id: user.id,
            name: user.name,
            email: user.email,
            disabled: user.disabled,
          })),
          meta: { total: result.total, page, pageSize: 20 },
        });
      },
    );

    router.get(
      '/org/unitOptions',
      allowed('read'),
      describeRoute({
        tags: ['Organization'],
        summary: 'Units to pick, searched without accents',
        description:
          'Fifty per page in tree order, each with its path ("Công ty / Khối KD / Phòng KD1"). The search ignores accents and case over the code, the title and the titles above it. Units turned off, or under one turned off, are left out unless `includeArchived=true`. `excludeSubtreeOf` leaves out a unit and every unit below it, for choosing a new parent. Requires `settings:org.units` read.',
        operationId: 'listOrgUnitOptions',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                id: z.string(),
                title: z.string(),
                parentId: z.string().nullable(),
                path: z.string(),
                active: z.boolean(),
                effective: z.boolean(),
              }),
            ),
          ),
          ...errors,
        },
      }),
      apiValidator('query', UnitOptionsQuery),
      async (context) => {
        const query = context.req.valid('query');
        const page = query.page ?? 1;
        const snapshot = await organization().snapshot();
        const left = new Set<string>();
        if (query.excludeSubtreeOf) {
          left.add(query.excludeSubtreeOf);
          for (const id of descendantsOf(snapshot, query.excludeSubtreeOf))
            left.add(id);
        }
        const words = searchWords(query.search);
        const ordered = [
          ...(snapshot.children.get('') ?? []).flatMap((root) => [
            root,
            ...descendantsOf(snapshot, root),
          ]),
        ];
        const matched = ordered
          .filter(
            (id) =>
              !left.has(id) &&
              (query.includeArchived || snapshot.effective.has(id)),
          )
          .map((id) => ({ id, path: pathOf(snapshot, id) }))
          .filter(
            ({ id, path }) =>
              !words.length ||
              words.every((word) =>
                normalizeSearch(`${id} ${path}`).includes(word),
              ),
          );
        const from = (page - 1) * 50;
        return context.json({
          data: matched.slice(from, from + 50).map(({ id, path }) => {
            const unit = snapshot.units.get(id)!;
            return {
              id,
              title: unit.title,
              parentId: unit.parentId,
              path,
              active: unit.active,
              effective: snapshot.effective.has(id),
            };
          }),
          meta: { total: matched.length, page, pageSize: 50 },
        });
      },
    );

    router.get(
      '/org/primaryUnits',
      allowed('read'),
      describeRoute({
        tags: ['Organization'],
        summary: 'The primary unit of each of several people',
        description:
          'Before giving many people a new primary unit, the page can say which one each loses. `userIds` is comma-separated, at most 200.',
        operationId: 'listOrgPrimaryUnits',
        responses: { '200': dataResponse(Replaced), ...errors },
      }),
      apiValidator('query', PrimaryUnitsQuery),
      async (context) => {
        const snapshot = await organization().snapshot();
        return context.json({
          data: context.req.valid('query').userIds.map((id) => {
            const unitId = primaryUnitOf(snapshot, id) ?? null;
            return {
              userId: id,
              unitId,
              title: unitId
                ? (snapshot.units.get(unitId)?.title ?? null)
                : null,
            };
          }),
        });
      },
    );

    router.put(
      '/org/users/:userId/units',
      allowed('update'),
      describeRoute({
        tags: ['Organization'],
        summary: "Replace a person's units, primary unit and titles",
        description:
          'From the Users page: units added, removed and retitled and the primary one, in one transaction, each change on the trail as the Organization page records it. At most one unit is `primary`; with none marked, the current primary unit stays when kept, else the first listed becomes primary. An empty list takes the person out of every unit (head and deputy seats are unchanged). `replacedPrimary` names the primary unit replaced.',
        operationId: 'replaceOrgUserUnits',
        responses: {
          '200': dataResponse(WriteSchema),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', z.object({ userId }).strict()),
      apiValidator('json', UserUnitsInput),
      async (context) => {
        const result = await translate(() =>
          organization().setUserUnits(
            context.req.valid('param').userId,
            context.req.valid('json').units,
          ),
        );
        return context.json({ data: replacedOf(result) });
      },
    );

    router.get(
      '/org/users/:userId',
      describeRoute({
        tags: ['Organization'],
        summary: "A person's units, primary unit and position",
        description:
          'For the user drawer: readable with `settings:org.units` read or with read access to that user. `headOf`, `deputyOf` and `dispatcherOf` (named a dispatcher of the unit, besides its head and deputies) list effective units only.',
        operationId: 'getOrgUserUnits',
        responses: {
          '200': dataResponse(
            z.object({
              position: z.enum(['head', 'deputy', 'staff']).nullable(),
              primaryUnitId: z.string().nullable(),
              units: z.array(
                z.object({
                  id: z.string(),
                  title: z.string(),
                  isPrimary: z.boolean(),
                  effective: z.boolean(),
                  jobTitle: z.string().nullable(),
                }),
              ),
              headOf: z.array(z.object({ id: z.string(), title: z.string() })),
              deputyOf: z.array(
                z.object({ id: z.string(), title: z.string() }),
              ),
              dispatcherOf: z.array(
                z.object({ id: z.string(), title: z.string() }),
              ),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', z.object({ userId }).strict()),
      async (context) => {
        const { userId: target } = context.req.valid('param');
        const access = authzOf(context);
        const permitted =
          (await access.can({ resource: SETTINGS, action: 'read' })) ||
          (await access.can({
            resource: { type: 'user', id: target },
            action: 'read',
          }));
        if (!permitted)
          await access.require({ resource: SETTINGS, action: 'read' });
        const snapshot = await organization().snapshot();
        const unit = (id: string) => ({
          id,
          title: snapshot.units.get(id)?.title ?? id,
        });
        return context.json({
          data: {
            position: positionOf(snapshot, target) ?? null,
            primaryUnitId: primaryUnitOf(snapshot, target) ?? null,
            // The primary unit first, then the others by join date (the snapshot's order): stable across a move undone.
            units: [...(snapshot.membershipsOf.get(target) ?? [])]
              .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
              .map((row) => ({
                ...unit(row.unitId),
                isPrimary: row.isPrimary,
                effective: snapshot.effective.has(row.unitId),
                jobTitle: row.title ?? null,
              })),
            headOf: headedUnits(snapshot, target).map(unit),
            deputyOf: deputyUnits(snapshot, target).map(unit),
            dispatcherOf: namedDispatcherUnits(snapshot, target).map(unit),
          },
        });
      },
    );

    router.post(
      '/org/units/:unitId/members/transfer',
      allowed('update'),
      describeRoute({
        tags: ['Organization'],
        summary: 'Move members to another unit',
        description:
          'In one transaction each person leaves this unit for `targetId`, keeping their job title (one already set in the target stays); when this was their primary unit the target becomes it, and `replacedPrimary` names this unit for them. Someone already moved (not here, already in the target) is skipped, so a retry changes nothing; someone in neither unit: 404 `MEMBER_NOT_FOUND`, and nothing moves. The target must exist, be in effect and be another unit: 400 `TRANSFER_TARGET_INVALID` (field `targetId`). Seats in this unit are not moved. Optional `position` (`member` default, `head` for one person, `deputy`, `dispatcher`) also seats them in the target (400 `TRANSFER_SEAT_INVALID`, field `position`, for several heads; 400 `HEAD_IS_DEPUTY` for naming the head of the target deputy); `title` sets the job title there (null clears it, left out keeps theirs); `primary: true` makes the target their primary unit. The undo gives back all three. One `org.memberTransfer` row per person on the trail, linked to both units. `moved` lists who moved. Requires `settings:org.units` update.',
        operationId: 'transferOrgUnitMembers',
        responses: {
          '200': dataResponse(
            z.object({ moved: z.array(z.string()), replacedPrimary: Replaced }),
          ),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', UnitParams),
      apiValidator('json', TransferMoveInput),
      async (context) => {
        const { userIds, targetId, position, title, primary } =
          context.req.valid('json');
        const result = await translate(() =>
          organization().transferMembers(
            context.req.valid('param').unitId,
            userIds,
            targetId,
            {
              ...(position !== undefined ? { position } : {}),
              ...(title !== undefined ? { title } : {}),
              ...(primary !== undefined ? { primary } : {}),
            },
          ),
        );
        return context.json({
          data: {
            moved: result.moved,
            replacedPrimary: result.replacedPrimary ?? [],
          },
        });
      },
    );

    router.post(
      '/org/units/:unitId/members/transfer/undo',
      allowed('update'),
      describeRoute({
        tags: ['Organization'],
        summary: 'Undo a move of members to another unit',
        description:
          "Hoàn tác of `POST /org/units/:unitId/members/transfer` with the same `unitId`, `userIds` and `targetId`: each person gets back exactly what the move changed, read from its trail row: the membership here with its job title, primary flag and join date (so `GET /org/users/:userId` lists the units as before), and the one in the target removed or returned to its title and primary flag. 400 `TRANSFER_UNDO_STALE` (field `userIds`), and nothing is put back, when a person's latest move is not that one or their memberships changed since. Someone already put back is skipped, so a retry changes nothing; `restored` lists who was put back. Recorded as `org.memberTransferUndo` with `details.undoOf`; the Chia tự động place the move took is put back. Requires `settings:org.units` update.",
        operationId: 'undoOrgUnitMembersTransfer',
        responses: {
          '200': dataResponse(z.object({ restored: z.array(z.string()) })),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', UnitParams),
      apiValidator('json', TransferInput),
      async (context) => {
        const { userIds, targetId } = context.req.valid('json');
        const result = await translate(() =>
          organization().undoTransfer(
            context.req.valid('param').unitId,
            userIds,
            targetId,
          ),
        );
        return context.json({ data: { restored: result.restored } });
      },
    );

    router.post(
      '/org/members/resolve',
      allowed('update'),
      describeRoute({
        tags: ['Organization'],
        summary: 'Match a pasted list of usernames or addresses to people',
        description:
          '"Dán danh sách" of the Add people dialog: at most 200 lines, each trimmed and compared without case with usernames and addresses; empty lines are ignored. Each person is reported once, under the first line naming them: `matched` (enabled, not in `unitId`: the ones to add), `alreadyMember` (in `unitId`), `disabled` (a disabled account, which cannot be added), `duplicate` (named by an earlier line); lines matching nobody are in `unknown`. Changes nothing. Requires `settings:org.units` update.',
        operationId: 'resolveOrgMembers',
        responses: { '200': dataResponse(ResolutionSchema), ...errors },
      }),
      apiValidator('json', ResolveInput),
      async (context) => {
        const { lines, unitId } = context.req.valid('json');
        const snapshot = await organization().snapshot();
        if (unitId && !snapshot.units.has(unitId))
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'UNIT_NOT_FOUND',
            domain: 'organization',
            message: `Unit ${unitId} not found.`,
            fieldViolations: [
              {
                field: 'unitId',
                reason: 'UNIT_NOT_FOUND',
                description: `Unit ${unitId} not found.`,
              },
            ],
          });
        return context.json({
          data: resolveLines(
            snapshot,
            await directory().people(),
            lines,
            unitId,
          ),
        });
      },
    );

    router.get(
      '/org/people',
      allowed('read'),
      describeRoute({
        tags: ['Organization'],
        summary: 'Find people and where they work',
        description:
          'The person search of Tổ chức, open to a reader: `q` matches name and username without accents (and the address, for a caller who may see it); `noUnit=true` keeps the enabled people in no unit. By name, `limit` 1-50 (default 20) from `offset`; `meta.hasMore` tells whether more follow. Each person comes with their units (job title, primary, in effect), the seats they hold (head, deputy, dispatcher, member there or not) and their primary unit. `email` is null unless the caller has `settings:org.units` update. Requires `settings:org.units` read.',
        operationId: 'findOrgPeople',
        responses: { '200': dataResponse(z.array(PersonSchema)), ...errors },
      }),
      apiValidator('query', PeopleQuery),
      async (context) => {
        const query = context.req.valid('query');
        const limit = query.limit ?? 20;
        const offset = query.offset ?? 0;
        const snapshot = await organization().snapshot();
        const result = findPeople(snapshot, await directory().people(), {
          match: matcherOf(query.q),
          noUnit: query.noUnit,
          limit,
          offset,
          showEmail: await mayEdit(context),
        });
        // "Người chưa có đơn vị" also shows each person's roles and when they were made: two reads for the whole page
        // (the assignments and the role list), whatever its size; the creation time came with the directory.
        let rows: readonly PersonResult[] = result.rows;
        if (query.noUnit && rows.length) {
          const ids = new Set(rows.map((row) => row.id));
          const titles = new Map(
            (await authz.permissionSets.list())
              .filter(
                (set) => !authz.permissionSets.protection(set.key)?.hidden,
              )
              .map((set) => [set.key, set.title] as const),
          );
          const byUser = new Map<
            string,
            { key: string; title?: string | { key: string; ns?: string } }[]
          >();
          for (const row of await authz.permissionSets.listAssignments())
            if (
              row.subject.type === 'user' &&
              ids.has(row.subject.id) &&
              titles.has(row.permissionSet)
            ) {
              const list = byUser.get(row.subject.id) ?? [];
              if (!list.some((item) => item.key === row.permissionSet))
                list.push({
                  key: row.permissionSet,
                  ...(titles.get(row.permissionSet) !== undefined
                    ? { title: titles.get(row.permissionSet) }
                    : {}),
                });
              byUser.set(row.subject.id, list);
            }
          rows = rows.map((row) => ({
            ...row,
            roles: byUser.get(row.id) ?? [],
          }));
        }
        return context.json({
          data: rows,
          meta: { limit, offset, hasMore: result.hasMore },
        });
      },
    );

    router.get(
      '/org/units/:unitId/archiveImpact',
      allowed('update'),
      describeRoute({
        tags: ['Organization'],
        summary: 'What archiving a unit would do',
        description:
          'Told before "Lưu trữ…", never a refusal: `units` below it now in effect that would stop with it, `people` in the branch, `noUnit` (of them, people left in no unit in effect at all), `roleLosses` (people who would stop holding at least one role, compared role by role so someone keeping it another way is not counted, and per role how many), `steps` switched on that send work to the branch (`count`, how many `units` they reach, the first five by name in `items` — `title` of the step and `typeTitle` of its document type, both translation keys — and `more` still unnamed), and `roleUnitLimits` (roles held "tại đơn vị" naming the branch: they stay given but stop covering these units). `archived` is true when the unit is already off. Requires `settings:org.units` update.',
        operationId: 'getOrgUnitArchiveImpact',
        responses: {
          '200': dataResponse(ArchiveImpactSchema),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', UnitParams),
      async (context) => {
        const { unitId } = context.req.valid('param');
        const snapshot = await organization().snapshot();
        if (!snapshot.units.has(unitId))
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'UNIT_NOT_FOUND',
            domain: 'organization',
            message: `Unit ${unitId} not found.`,
          });
        const branch = [unitId, ...descendantsOf(snapshot, unitId)];
        return context.json({
          data: archiveImpact(snapshot, {
            unitId,
            assignments: await authz.permissionSets.listAssignments(),
            steps: await stepList(branch),
            limits: await organization().roleUnitLimitsIn(branch),
          }),
        });
      },
    );

    router.get(
      '/org/units/:unitId/overview',
      allowed('read'),
      describeRoute({
        tags: ['Organization'],
        summary: "A branch's overview: numbers, what to fix, who leads it",
        description:
          'Tổng quan in one call, over the unit and every unit below it in effect (all of them when the unit itself is off). `counts`: `people` in the branch each once, `direct` members, `secondary` of them (primary unit elsewhere), `units` below in effect, `depth`, `archived` units below turned off. `issues`: always in the order `noHead`, `empty` (nobody in it or below), `noDispatcher` (Điều phối with no enabled head, deputy or named dispatcher), `noReceiver` (a step sends work there and nobody enabled can take it, as routing decides), `archivedSteps` (a unit of the branch not in effect still receives a step), `disabledMembers` (people of the branch whose account is disabled), and for a top-level unit `noUnit` (enabled people in no unit); each with `count` (0 included) and three `samples` (`{id, title}` units in tree order, `{userId, name}` people by name). `lead`: head (member or not, job title), deputies, named dispatchers, intake and the steps sent to this unit. `children`: the first 12 direct sub-units (in effect, unless the unit is off) and `total`. `recent`: the last 3 changes from the `org.*` trail rows on the units of the branch or linking them; consecutive rows by one actor doing the same to one unit within a minute are one line with `count`, `people` names the first 3 of `peopleCount` people a line is about (added, removed, job title changed), `fields` what part of the unit changed (field names, `deputies`, `memberTitle`, `autoAssignees`), `move` where a move of members went. Requires `settings:org.units` read.',
        operationId: 'getOrgUnitOverview',
        responses: {
          '200': dataResponse(OverviewSchema),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', UnitParams),
      async (context) => {
        const { unitId } = context.req.valid('param');
        const snapshot = await organization().snapshot();
        if (!snapshot.units.has(unitId))
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'UNIT_NOT_FOUND',
            domain: 'organization',
            message: `Unit ${unitId} not found.`,
          });
        const branch = [unitId, ...descendantsOf(snapshot, unitId)];
        const everyone = await directory().people();
        const people = new Map(everyone.map((person) => [person.id, person]));
        const overview = unitOverview(snapshot, {
          unitId,
          people,
          everyone: [...everyone].sort(
            (a, b) =>
              byName.compare(a.name, b.name) || a.id.localeCompare(b.id),
          ),
          stepsByUnit: await stepCounts(branch),
        });
        return context.json({
          data: { ...overview, recent: await recentChanges(branch, people) },
        });
      },
    );

    router.get(
      '/org/units/:unitId/log',
      allowed('read'),
      describeRoute({
        tags: ['Organization'],
        summary: "A unit's Nhật ký: every change to it, newest first",
        description:
          "The unit's own `org.*` trail rows and those linking it (a move of a person between units is on the person, linked to both), with `subtree=true` also those of every unit below it (at most the first 500 units of the branch; `meta.partial` says when it was cut). Only `org.*` rows: what Tổng quan's `recent` already shows a reader of the organisation, so `settings:org.units` read is enough and no audit permission is needed. Lines are shaped as `recent` (`people` naming up to 50, `fields`, `move`, `unit`, and consecutive rows of one change grouped into `count`, within the page). `kind` is one of `members`, `transfers`, `units`, `intake`; `actorId`, `from` and `to` narrow further. 30 lines a page from `cursor` (`meta.nextCursor`). Requires `settings:org.units` read.",
        operationId: 'getOrgUnitLog',
        responses: {
          '200': dataResponse(z.array(LogLineSchema)),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', UnitParams),
      apiValidator('query', LogQuery),
      async (context) => {
        const { unitId } = context.req.valid('param');
        const query = context.req.valid('query');
        const snapshot = await organization().snapshot();
        if (!snapshot.units.has(unitId))
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'UNIT_NOT_FOUND',
            domain: 'organization',
            message: `Unit ${unitId} not found.`,
          });
        if (!app.container.has(auditServiceToken))
          return context.json({
            data: [],
            meta: { nextCursor: null, partial: false },
          });
        const branch =
          query.subtree === 'true'
            ? [unitId, ...descendantsOf(snapshot, unitId)]
            : [unitId];
        const people = await peopleIndex();
        try {
          const page = await app.container.resolve(auditServiceToken).list(
            {
              objectType: 'orgUnit',
              objectIds: branch.slice(0, AUDIT_MAX_OBJECT_IDS),
              includeLinked: true,
              actionPrefix: 'org.',
              ...(query.kind ? { actions: [...LOG_KINDS[query.kind]] } : {}),
              ...(query.actorId ? { actorId: query.actorId } : {}),
              ...(query.from ? { from: new Date(query.from) } : {}),
              ...(query.to ? { to: new Date(query.to) } : {}),
              ...(query.cursor ? { cursor: query.cursor } : {}),
              limit: LOG_ROWS,
            },
            () => true,
          );
          return context.json({
            data: recentLines(page.data, people, LOG_ROWS, LOG_PEOPLE),
            meta: {
              nextCursor: page.nextCursor,
              partial: branch.length > AUDIT_MAX_OBJECT_IDS,
            },
          });
        } catch (error) {
          if (error instanceof AuditCursorError)
            throw new ApiError({
              status: 'INVALID_ARGUMENT',
              reason: 'INVALID_CURSOR',
              domain: 'organization',
              message: error.message,
              fieldViolations: [
                { field: 'cursor', description: error.message },
              ],
            });
          throw error;
        }
      },
    );

    return router;
  });
