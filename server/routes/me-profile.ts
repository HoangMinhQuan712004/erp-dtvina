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
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { organizationServiceToken } from '../organization/service.js';
import { headAtLevel, primaryUnitOf } from '../organization/tree.js';
import { permissionAdminServiceToken } from '../permissions/service.js';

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
  /** Who the person reports to: the head of their unit, or of the unit above when they head it; null without one. */
  reportsTo: z.object({ id: z.string(), name: z.string() }).nullable(),
  /** The other units the person belongs to, besides the first. */
  alsoIn: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      jobTitle: z.string().nullable(),
    }),
  ),
  /** How many different people sent a document to this person's approval in the last 30 days. */
  approvalSenders30d: z.number(),
});

const SENDER_DAYS = 30;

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
 * `GET /api/me/profile`: the caller's own unit, job title and roles for the personal "Tài khoản và bảo mật" page. No
 * route takes a user id, so it can only describe the person asking and needs no organisation or permission grant (the
 * data is their own). An administrator reads another person at `GET /api/org/users/:userId` and
 * `GET /api/erp/permissions/users/:userId/effective`, which check their own rights.
 */
export const meProfileRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const database = app.container.resolve(databaseManagerToken);
    router.use('/me/profile', auth.required());

    router.get(
      '/me/profile',
      describeRoute({
        tags: ['Account'],
        summary: "The caller's own unit, job title and roles",
        operationId: 'getMyProfile',
        responses: {
          '200': dataResponse(Profile),
          '401': apiErrorResponse(401),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        const me = userOf(context);
        const snapshot = await app.container
          .resolve(organizationServiceToken)
          .snapshot();
        const unitId = primaryUnitOf(snapshot, me) ?? null;
        const unit = unitId ? snapshot.units.get(unitId) : undefined;
        const membership = unitId
          ? (snapshot.membershipsOf.get(me) ?? []).find(
              (row) => row.unitId === unitId,
            )
          : undefined;
        const effective = await app.container
          .resolve(permissionAdminServiceToken)
          .effective(me);
        const bossId = unitId
          ? (headAtLevel(snapshot, unitId, 1, me)[0] ?? null)
          : null;
        const boss = bossId
          ? await database
              .connection()
              .query.selectFrom('user')
              .select(['id', 'name'])
              .where('id', '=', bossId)
              .executeTakeFirst<{ id: string; name: string }>()
          : undefined;
        const alsoIn = (snapshot.membershipsOf.get(me) ?? [])
          .filter(
            (row) =>
              row.unitId !== unitId && snapshot.effective.has(row.unitId),
          )
          .map((row) => ({
            id: row.unitId,
            title: snapshot.units.get(row.unitId)?.title ?? row.unitId,
            jobTitle: row.title ?? null,
          }));
        // Distinct submitters of the runs whose tasks were given to this person; one grouped read over the
        // (assigneeId, status) index plus the run's primary key.
        const since = new Date(Date.now() - SENDER_DAYS * 86_400_000);
        const tasks = await database
          .connection()
          .query.selectFrom('approvalTasks as t')
          .innerJoin('approvalRuns as r', 'r.id', 't.runId')
          .select('r.submitterId as submitterId')
          .where('t.assigneeId', '=', me)
          .where('t.createdAt', '>=', since)
          .where('r.submitterId', '<>', me)
          .groupBy('r.submitterId')
          .execute<{ submitterId: string }>();
        const self = await database
          .connection()
          .query.selectFrom('user')
          .select(['name', 'image', 'updatedAt'])
          .where('id', '=', me)
          .executeTakeFirst<{
            name: string;
            image: string | null;
            updatedAt: unknown;
          }>();
        const now = new Date();
        const delegation = await database
          .connection()
          .query.selectFrom('approvalDelegations')
          .select(['endsAt'])
          .where('fromUserId', '=', me)
          .where('cancelledAt', 'is', null)
          .where('startsAt', '<=', now)
          .where('endsAt', '>', now)
          .orderBy('endsAt', 'desc')
          .executeTakeFirst<{ endsAt: unknown }>();
        const iso = (value: unknown): string =>
          (value instanceof Date
            ? value
            : new Date(value as string)
          ).toISOString();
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
            reportsTo: boss ? { id: boss.id, name: boss.name } : null,
            alsoIn,
            approvalSenders30d: tasks.length,
            unit: unitId ? { id: unitId, title: unit?.title ?? unitId } : null,
            jobTitle: membership?.title ?? null,
            position: unitId ? effective.position : null,
            roles: effective.roles.map((role) => ({
              key: role.key,
              title: role.title,
              tone: role.tone,
            })),
          },
        });
      },
    );

    return router;
  });
