import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { userAdministrationServiceToken } from '@nocobase/app-plugin-authentication/server';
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

import { normalizeSearch, searchWords } from '../documents/search.js';
import { DOCUMENT_IDENTITY_TONES } from '../documents/tone.js';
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
});
const SummarySchema = z.object({
  /** People in at least one unit in effect, each counted once. */
  people: z.number(),
  /** Memberships in units in effect: someone in two units counts twice. */
  memberships: z.number(),
});
const MemberSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  isPrimary: z.boolean(),
  title: z.string().nullable(),
  disabled: z.boolean(),
  /** The unit this membership is in: the unit asked for, or one below it with `scope=subtree`. */
  unitId: z.string(),
  unitTitle: z.string(),
});

const STATUS: Record<
  OrgErrorReason,
  'NOT_FOUND' | 'ALREADY_EXISTS' | 'INVALID_ARGUMENT' | 'FAILED_PRECONDITION'
> = {
  UNIT_NOT_FOUND: 'NOT_FOUND',
  INTAKE_INVALID: 'INVALID_ARGUMENT',
  MEMBER_NOT_FOUND: 'NOT_FOUND',
  UNIT_EXISTS: 'ALREADY_EXISTS',
  INVALID_UNIT_CODE: 'INVALID_ARGUMENT',
  PARENT_NOT_FOUND: 'INVALID_ARGUMENT',
  USER_NOT_FOUND: 'INVALID_ARGUMENT',
  PARENT_CYCLE: 'FAILED_PRECONDITION',
  HEAD_IS_DEPUTY: 'FAILED_PRECONDITION',
  MOVE_TARGET_INVALID: 'INVALID_ARGUMENT',
  PRIMARY_NOT_UNIQUE: 'INVALID_ARGUMENT',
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
    const users = () => app.container.resolve(userAdministrationServiceToken);
    const directory = () => app.container.resolve(userDirectoryToken);

    /** Display names of users, read in pages of 100 through the Users service. */
    async function people(ids: Iterable<string>) {
      const wanted = [...new Set(ids)];
      const found = new Map<
        string,
        { id: string; name: string; email: string; disabled: boolean }
      >();
      for (let at = 0; at < wanted.length; at += 100) {
        const page = await users().list({
          userIds: wanted.slice(at, at + 100),
          kind: 'all',
          pageSize: 100,
        });
        for (const user of page.items)
          found.set(user.id, {
            id: user.id,
            name: user.name,
            email: user.email,
            disabled: user.disabledAt !== null,
          });
      }
      return found;
    }

    // Permission runs ahead of the validators, so a caller without it learns nothing about the input.
    const allowed = (action: 'read' | 'update') =>
      createMiddleware(async (context, next) => {
        await authzOf(context).require({ resource: SETTINGS, action });
        await next();
      });

    router.use('/org/*', auth.required(), authz.middleware());

    router.get(
      '/org/units',
      allowed('read'),
      describeRoute({
        tags: ['Organization'],
        summary: 'List every unit of the organisation tree',
        description:
          '`effective` is false when the unit or a unit above it is turned off. Requires `settings:org.units` read.',
        operationId: 'listOrgUnits',
        responses: { '200': dataResponse(z.array(UnitSchema)), ...errors },
      }),
      async (context) => {
        const snapshot = await organization().snapshot();
        const names = await people(
          [...snapshot.units.values()].flatMap((unit) => [
            ...(unit.headId ? [unit.headId] : []),
            ...(snapshot.deputies.get(unit.id) ?? []),
          ]),
        );
        const named = (id: string) => ({
          id,
          name: names.get(id)?.name ?? id,
        });
        // Each person is added to their unit and every unit above it, so a branch counts them once.
        const reach = new Map<string, Set<string>>();
        for (const [unitId, members] of snapshot.members)
          for (const unit of [unitId, ...ancestorsOf(snapshot, unitId)]) {
            let set = reach.get(unit);
            if (!set) reach.set(unit, (set = new Set()));
            for (const member of members) set.add(member.userId);
          }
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
            subtreeMemberCount: reach.get(unit.id)?.size ?? 0,
            tone: unit.tone ?? null,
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
        summary: "List a unit's members",
        description:
          'Direct members by default; `scope=subtree` adds the members of every unit below it, one row per membership, each naming its unit. Requires `settings:org.units` read.',
        operationId: 'listOrgUnitMembers',
        responses: {
          '200': dataResponse(z.array(MemberSchema)),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', UnitParams),
      apiValidator('query', MembersQuery),
      async (context) => {
        const { unitId } = context.req.valid('param');
        const subtree = context.req.valid('query').scope === 'subtree';
        const snapshot = await organization().snapshot();
        if (!snapshot.units.has(unitId))
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'UNIT_NOT_FOUND',
            domain: 'organization',
            message: `Unit ${unitId} not found.`,
          });
        const units = subtree
          ? [unitId, ...descendantsOf(snapshot, unitId)]
          : [unitId];
        const members = units.flatMap(
          (unit) => snapshot.members.get(unit) ?? [],
        );
        const names = await people(members.map((row) => row.userId));
        return context.json({
          data: members
            .map((row) => {
              const user = names.get(row.userId);
              return {
                id: row.userId,
                name: user?.name ?? row.userId,
                email: user?.email ?? '',
                isPrimary: row.isPrimary,
                title: row.title ?? null,
                disabled: user?.disabled ?? true,
                unitId: row.unitId,
                unitTitle: snapshot.units.get(row.unitId)?.title ?? row.unitId,
              };
            })
            .sort(
              (a, b) =>
                a.name.localeCompare(b.name, 'vi') ||
                a.unitTitle.localeCompare(b.unitTitle, 'vi'),
            ),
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
            units: (snapshot.membershipsOf.get(target) ?? []).map((row) => ({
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

    return router;
  });
