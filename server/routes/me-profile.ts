import { authenticationToken } from '@nocobase/app-plugin-authentication';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { accountingMailerToken } from '../accounting/accounting-mail.js';
import { approvalServiceToken } from '../approval/service.js';
import { DATA_SCOPES } from '../documents/access.js';
import { documentRegistryToken } from '../documents/registry.js';
import { featuresServiceToken } from '../features/service.js';
import { canEditOwnEmail } from '../me/own-email.js';
import { organizationServiceToken } from '../organization/service.js';
import {
  primaryUnitOf,
  type OrgSnapshot,
} from '../organization/tree.js';
import { LEVEL_TABLE } from '../permissions/levels.js';
import {
  personLevels,
  type PersonSubsystem,
} from '../permissions/person-levels.js';
import { permissionAdminServiceToken } from '../permissions/service.js';
import { SUBSYSTEM_ITEM_KEYS } from '../permissions/role-items.js';
import { ORG_SETTINGS } from '../providers/organization.js';
import { renderQuotationMail } from '../sales/quotation-mail.js';

const Title = z.union([
  z.string(),
  z.object({ key: z.string(), ns: z.string().optional() }),
]);

const Profile = z.object({
  /** The person's own name, picture and the version `PATCH /me/profile` needs (the record's `updatedAt`). */
  self: z.object({
    name: z.string(),
    image: z.string().nullable(),
    version: z.string(),
  }),
  /** Whether an approval delegation of the person is running now (set in Hộp thư › Uỷ quyền), and until when. */
  absence: z.object({ active: z.boolean(), until: z.string().nullable() }),
  /** The unit the person belongs to first, or null when they belong to none. */
  unit: z.object({ id: z.string(), title: z.string() }).nullable(),
  /** The job title written on that membership, if any. */
  jobTitle: z.string().nullable(),
  /** `head`, `deputy` or `staff` in the primary unit; null without a unit. */
  position: z.enum(['head', 'deputy', 'staff']).nullable(),
  /** The roles the person holds now, hidden system roles left out. */
  roles: z.array(
    z.object({
      key: z.string(),
      title: Title.optional(),
      tone: z.string().nullable(),
    }),
  ),
  /** Whether the person is a system administrator. */
  unrestricted: z.boolean(),
  email: z.string(),
  username: z.string().nullable(),
  /** Whether the caller may change their own address: what `PATCH /erp/users/:userId` asks of them. */
  canEditEmail: z.boolean(),
  /** The units to choose from, for a caller in no unit who may change the organisation; null otherwise. */
  units: z.array(z.object({ id: z.string(), title: z.string() })).nullable(),
  /**
   * The last lines of the quotation letter the caller would sign, `\uE000` standing for their name; null when they
   * cannot send a quotation.
   */
  signature: z.array(z.string()).nullable(),
  /** The people around the caller in their first unit; null without one. */
  company: z
    .object({
      /** Who the caller reports to; null when they head the unit or nobody does. */
      boss: z
        .object({
          id: z.string(),
          name: z.string(),
          image: z.string().nullable(),
          jobTitle: z.string().nullable(),
          unit: z.string(),
          /** Whether an approval flow really sends a document of the caller to this person. */
          approves: z.boolean(),
        })
        .nullable(),
      colleagues: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          image: z.string().nullable(),
        }),
      ),
      more: z.number(),
    })
    .nullable(),
  /** The other units the person belongs to, besides the first. */
  alsoIn: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      jobTitle: z.string().nullable(),
    }),
  ),
  /** The document types and catalogs the caller holds anything on, closed ones left out. */
  held: z.array(z.string()),
  /** Those of them the caller may make a new one of. */
  creates: z.array(z.string()),
  /** Each subsystem the caller has a level in, then System settings (`settings`). */
  rights: z.array(
    z.object({
      subsystem: z.string(),
      level: z.enum(['view', 'work', 'manage']),
      /** The document types and catalogs of the subsystem the caller holds. */
      types: z.array(z.string()),
      /** For `settings`: the rows of the role page the caller holds. */
      items: z.array(z.string()),
      /** Every role that gives it sees only what the caller made. */
      own: z.boolean(),
    }),
  ),
});

const COLLEAGUES = 5;
/** Stands for the person's name in the signature: the page writes what is being typed there. */
const NAME_MARK = '\uE000';

/** The subsystem switch of each row; money has none, its type closes by itself. */
const FEATURE_OF = {
  sales: 'sales',
  purchasing: 'purchasing',
  stock: 'stock',
  manufacturing: 'manufacturing',
  assets: 'fixedAssets',
} as const;

const SETTINGS_OF_AN_ADMINISTRATOR = ['users', 'roles', 'company'];
/** Rows of the role page that are not System settings: a subsystem's own, and the two personal rights. */
const NOT_SETTINGS: ReadonlySet<string> = new Set([
  ...SUBSYSTEM_ITEM_KEYS,
  'personalKeys',
  'assistant',
]);

const typesOf = (subsystem: PersonSubsystem): readonly string[] => {
  const table =
    LEVEL_TABLE[
      subsystem === 'collect' || subsystem === 'pay' ? 'money' : subsystem
    ];
  return [...table.work, ...Object.keys(table.addEdit), ...table.viewOnly];
};

/** `unitId` and the units above it, nearest first. */
const upward = (snapshot: OrgSnapshot, unitId: string): string[] => {
  const found: string[] = [];
  let id: string | null | undefined = unitId;
  while (id && !found.includes(id)) {
    found.push(id);
    id = snapshot.units.get(id)?.parentId;
  }
  return found;
};

const userOf = (context: Context): string => {
  const id = (context.var as { auth?: { user?: { id?: unknown } } }).auth?.user
    ?.id;
  if (typeof id !== 'string')
    throw new ApiError({
      status: 'UNAUTHENTICATED',
      reason: 'SESSION_REQUIRED',
      domain: 'meProfile',
      message: 'Sign in to see your profile.',
    });
  return id;
};

/**
 * `GET /api/me/profile`: everything Personal settings › Hồ sơ shows about the person asking. No route takes a user id,
 * so it can only describe them and needs no organisation or permission grant (the data is their own). An administrator reads another person at `GET /api/org/users/:userId` and
 * `GET /api/erp/permissions/users/:userId/effective`, which check their own rights.
 */
export const meProfileRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const database = app.container.resolve(databaseManagerToken);
    const authz = app.container.resolve(authorizationToken);
    router.use('/me/profile', auth.required(), authz.middleware());

    router.get(
      '/me/profile',
      describeRoute({
        tags: ['Account'],
        summary:
          "The caller's own details, place in the company and what they may do",
        operationId: 'getMyProfile',
        responses: {
          '200': dataResponse(Profile),
          '401': apiErrorResponse(401),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        const me = userOf(context);
        const access = context.get('authz' as never) as AuthorizationContext;
        const connection = database.connection();
        const snapshot = await app.container
          .resolve(organizationServiceToken)
          .snapshot();
        const unitId = primaryUnitOf(snapshot, me) ?? null;
        const unit = unitId ? snapshot.units.get(unitId) : undefined;
        const membershipIn = (userId: string, id: string) =>
          (snapshot.membershipsOf.get(userId) ?? []).find(
            (row) => row.unitId === id,
          );
        const admin = app.container.resolve(permissionAdminServiceToken);
        const effective = await admin.effective(me);
        const off = await app.container.resolve(featuresServiceToken).closed();
        const registry = app.container.resolve(documentRegistryToken);
        const iso = (value: unknown): string =>
          (value instanceof Date
            ? value
            : new Date(value as string)
          ).toISOString();

        const self = await connection.query
          .selectFrom('user')
          .select(['name', 'image', 'email', 'username', 'updatedAt'])
          .where('id', '=', me)
          .executeTakeFirst<{
            name: string;
            image: string | null;
            email: string;
            username: string | null;
            updatedAt: unknown;
          }>();
        const now = new Date();
        const delegation = await connection.query
          .selectFrom('approvalDelegations')
          .select(['endsAt'])
          .where('fromUserId', '=', me)
          .where('cancelledAt', 'is', null)
          .where('startsAt', '<=', now)
          .where('endsAt', '>', now)
          .orderBy('endsAt', 'desc')
          .executeTakeFirst<{ endsAt: unknown }>();

        // --- "Trong công ty" ----------------------------------------------------------------------------------------
        // The nearest head up the tree who is not the person: of their unit, else of a unit above it.
        const bossUnit = unitId
          ? upward(snapshot, unitId).find((id) => {
              const head = snapshot.units.get(id)?.headId;
              return head && head !== me;
            })
          : undefined;
        const bossId = bossUnit
          ? (snapshot.units.get(bossUnit)?.headId ?? null)
          : null;
        const mates = unitId
          ? [
              ...new Set(
                (snapshot.members.get(unitId) ?? []).map((row) => row.userId),
              ),
            ].filter((id) => id !== me && id !== bossId)
          : [];
        const wanted = [...(bossId ? [bossId] : []), ...mates];
        const people = wanted.length
          ? await connection.query
              .selectFrom('user')
              .select(['id', 'name', 'image'])
              .where('id', 'in', wanted)
              .where('deletedAt', 'is', null)
              .where('disabledAt', 'is', null)
              .execute<{ id: string; name: string; image: string | null }>()
          : [];
        const boss = people.find((person) => person.id === bossId);
        const colleagues = people
          .filter((person) => person.id !== bossId)
          .sort((a, b) => a.name.localeCompare(b.name, 'vi'));

        // The types the person may send on; an administrator holds no list, so every one.
        const submits = (
          effective.unrestricted
            ? registry.list().map((type) => type.key)
            : effective.documents
                .filter((entry) =>
                  entry.actions.some((action) => action.name === 'submit'),
                )
                .map((entry) => entry.type)
        ).filter((type) => !off.types.has(type));
        // "Duyệt phiếu của bạn" is written only when a flow in force really sends one to this person.
        let approves = false;
        if (boss) {
          const approval = app.container.resolve(approvalServiceToken);
          for (const type of submits) {
            if (approves) break;
            if (registry.get(type)?.kind !== 'document') continue;
            const preview = await approval
              .previewApprovers({
                type,
                record: {},
                submitterId: me,
              })
              .catch(() => undefined);
            approves = Boolean(
              preview?.levels.some(
                (level) =>
                  level.status === 'waiting' &&
                  level.groups.some((group) =>
                    group.members.some((member) => member.id === boss.id),
                  ),
              ),
            );
          }
        }

        // --- "Bạn làm được gì" --------------------------------------------------------------------------------------
        const details = await admin.levelsOfRoles(
          effective.roles
            .filter((role) => !role.unrestricted)
            .map((role) => role.key),
          off.types,
          off.permissions,
        );
        const held = new Set(effective.documents.map((entry) => entry.type));
        const creates = effective.documents
          .filter((entry) =>
            entry.actions.some((action) => action.name === 'create'),
          )
          .map((entry) => entry.type)
          .filter((type) => !off.types.has(type));
        const rights = personLevels(
          [...details].map(
            ([key, levels]) => [key, levels.subsystems] as const,
          ),
          effective.unrestricted,
        ).flatMap((row): z.infer<typeof Profile>['rights'] => {
          const money = row.subsystem === 'collect' || row.subsystem === 'pay';
          const closed =
            row.subsystem === 'collect' || row.subsystem === 'pay'
              ? off.types.has('paymentEntry')
              : off.has(FEATURE_OF[row.subsystem]);
          if (row.level === 'none' || closed) return [];
          return [
            {
              subsystem: row.subsystem,
              level: row.level,
              types: typesOf(row.subsystem).filter(
                (type) =>
                  !off.types.has(type) &&
                  registry.get(type) !== undefined &&
                  (effective.unrestricted || held.has(type)),
              ),
              items: [] as string[],
              own:
                !money &&
                !effective.unrestricted &&
                row.from.every(
                  (key) =>
                    details.get(key)?.subsystems[
                      row.subsystem as keyof typeof FEATURE_OF
                    ]?.scope === DATA_SCOPES.personal,
                ),
            },
          ];
        });
        const items = new Map<string, boolean>();
        for (const levels of details.values())
          for (const [key, state] of Object.entries(levels.items))
            if (state && state.level !== 'none' && !NOT_SETTINGS.has(key))
              items.set(
                key,
                (items.get(key) ?? false) || state.level !== 'view',
              );
        if (effective.unrestricted || items.size)
          rights.push({
            subsystem: 'settings',
            level:
              effective.unrestricted || [...items.values()].some(Boolean)
                ? 'manage'
                : 'view',
            types: [],
            items: effective.unrestricted
              ? SETTINGS_OF_AN_ADMINISTRATOR
              : [...items.keys()],
            own: false,
          });

        // --- "Chữ ký cuối thư gửi khách" ----------------------------------------------------------------------------
        const sends = submits.includes('quotation');
        let signature: string[] | null = null;
        if (sends && app.container.has(accountingMailerToken)) {
          const company = await connection.query
            .selectFrom('companies')
            .select(['companyName'])
            .executeTakeFirst<{ companyName: string | null }>();
          // The letter itself, in the company's own wording when it changed it: its last three lines are the signature.
          const letter = renderQuotationMail(
            {
              number: '',
              company: company?.companyName ?? '',
              customer: '',
              date: '',
              total: '',
              taxed: false,
              validTill: '',
              sender: NAME_MARK,
            },
            await app.container.resolve(accountingMailerToken).translator(),
          );
          signature = letter.body
            .split('\n')
            .filter((line) => line.trim() !== '')
            .slice(-3);
        }

        const canChooseUnit =
          !unitId &&
          (await access
            .can({
              resource: { type: 'settings', id: ORG_SETTINGS.id },
              action: 'update',
            })
            .catch(() => false));

        return context.json({
          data: {
            self: {
              name: self?.name ?? '',
              image: self?.image ?? null,
              version: self ? iso(self.updatedAt) : '',
            },
            absence: {
              active: !!delegation,
              until: delegation ? iso(delegation.endsAt) : null,
            },
            unit: unitId ? { id: unitId, title: unit?.title ?? unitId } : null,
            jobTitle: unitId
              ? (membershipIn(me, unitId)?.title ?? null)
              : null,
            position: unitId ? effective.position : null,
            roles: effective.roles.map((role) => ({
              key: role.key,
              title: role.title,
              tone: role.tone,
            })),
            unrestricted: effective.unrestricted,
            email: self?.email ?? '',
            username: self?.username ?? null,
            canEditEmail: await canEditOwnEmail(app, access, me),
            units: canChooseUnit
              ? [...snapshot.effective]
                  .map((id) => ({
                    id,
                    title: snapshot.units.get(id)?.title ?? id,
                  }))
                  .sort((a, b) => a.title.localeCompare(b.title, 'vi'))
              : null,
            signature,
            company: unitId
              ? {
                  boss: boss
                    ? {
                        ...boss,
                        jobTitle:
                          membershipIn(boss.id, bossUnit!)?.title ?? null,
                        unit:
                          snapshot.units.get(bossUnit!)?.title ?? bossUnit!,
                        approves,
                      }
                    : null,
                  colleagues: colleagues.slice(0, COLLEAGUES),
                  more: Math.max(0, colleagues.length - COLLEAGUES),
                }
              : null,
            alsoIn: (snapshot.membershipsOf.get(me) ?? [])
              .filter(
                (row) =>
                  row.unitId !== unitId && snapshot.effective.has(row.unitId),
              )
              .map((row) => ({
                id: row.unitId,
                title: snapshot.units.get(row.unitId)?.title ?? row.unitId,
                jobTitle: row.title ?? null,
              })),
            rights,
            held: (effective.unrestricted
              ? registry.list().map((type) => type.key)
              : [...held]
            ).filter((type) => !off.types.has(type)),
            creates,
          },
        });
      },
    );

    return router;
  });
