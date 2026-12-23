import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import { webPushServiceToken } from '@nocobase/app-plugin-notification-web-push/server';
import type { Application } from '@nocobase/app-server/application';
import {
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { accountingServiceToken } from '../accounting/service.js';
import { approvalServiceToken } from '../approval/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import { companySettingsItem } from '../features/company-access.js';
import { featuresServiceToken } from '../features/service.js';
import { organizationServiceToken } from '../organization/service.js';
import { NOTIFICATION_SETTINGS } from '../notification-settings/service.js';
import { NUMBERING_SETTINGS } from '../providers/documents.js';
import { FEATURE_SETTINGS } from '../providers/features.js';
import { ORG_SETTINGS } from '../providers/organization.js';
import { PROCESS_SETTINGS } from '../providers/process.js';
import { numberingServiceToken } from '../numbering/service.js';
import { pushCoverage, stuckFigures } from '../settings-figures/figures.js';
import {
  expiredInvitations,
  JOB_KEYS,
  part,
  readPostponed,
  unitFigures,
  writePostponed,
} from '../settings-front/front.js';
import { userDirectoryToken } from '../users/directory.js';

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const BASE = '/erp/settingsFront';
const errors = {
  '401': apiErrorResponse(401),
  '500': apiErrorResponse(500),
};

const failed = z.object({ failed: z.literal(true) });
const orFailed = <T extends z.ZodType>(schema: T) =>
  z.union([schema, failed]).optional();

const FrontSchema = z
  .object({
    modules: z.array(z.object({ key: z.string(), enabled: z.boolean() })).meta({
      description:
        'The subsystems this installation has (what its project left out is not listed), and whether each is on.',
    }),
    features: orFailed(z.object({ on: z.number(), total: z.number() })),
    company: orFailed(
      z.object({
        name: z.string(),
        taxId: z.string(),
        address: z.string(),
        phone: z.string(),
        hasLogo: z.boolean(),
        mayEdit: z.boolean(),
      }),
    ),
    people: orFailed(
      z.object({
        total: z.number(),
        withoutUnit: z.number(),
        expiredInvitations: z.number(),
      }),
    ),
    organization: orFailed(
      z.object({
        units: z.number(),
        withoutHead: z.number(),
        withPeople: z.number(),
        stuckDocuments: z.number(),
        stuckUnitId: z.string().nullable(),
      }),
    ),
    roles: orFailed(z.object({ custom: z.number() })),
    push: orFailed(
      z.object({ withoutDevice: z.number(), configured: z.boolean() }),
    ),
    approvals: orFailed(z.object({ types: z.number() })),
    numbering: orFailed(
      z.object({ type: z.string(), next: z.string().nullable() }),
    ),
    postponed: z.array(z.enum(JOB_KEYS)),
  })
  .meta({ ref: 'SettingsFront' });

const PostponeInput = z
  .object({
    keys: z.array(z.enum(JOB_KEYS)).min(1).max(JOB_KEYS.length),
    postponed: z.boolean(),
  })
  .strict();

const userIdOf = (context: Context): string => {
  const id = (context.var as { auth?: { user?: { id?: unknown } } }).auth?.user
    ?.id;
  return typeof id === 'string' ? id : '';
};

/**
 * `/api/erp/settingsFront`: everything the front page of System settings shows, in one read. Any signed-in person may
 * ask; each part is there only for whoever holds the permission of its module, checked here part by part.
 */
export const settingsFrontRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    router.use(BASE, auth.required(), authz.middleware());
    router.use(`${BASE}/*`, auth.required(), authz.middleware());

    router.get(
      BASE,
      describeRoute({
        tags: ['SettingsFront'],
        summary: 'The front page of System settings in one read',
        description:
          'Each part (company, features, people, organisation, roles, push, approvals, numbering) is left out for a viewer without the permission of its module, and is `{ failed: true }` when it could not be read. `postponed` is the caller own list of jobs put off.',
        operationId: 'settingsFrontGet',
        responses: { '200': dataResponse(FrontSchema), ...errors },
      }),
      async (context) => {
        const can = (type: string, id: string, action: string) =>
          authzOf(context).can({ resource: { type, id }, action });
        const report = (error: unknown) =>
          console.error('settingsFront: a part could not be read', error);
        const features = app.container.resolve(featuresServiceToken);
        const off = await features.closed();
        const settings = await features.settings();
        const companyItem = await companySettingsItem(app);
        const [
          readFeatures,
          readCompany,
          editCompany,
          readUsers,
          readOrg,
          readRoles,
          readPush,
          readProcess,
          readNumbering,
        ] = await Promise.all([
          can('settings', FEATURE_SETTINGS.id, 'read'),
          can('settings', companyItem, 'read'),
          can('settings', companyItem, 'update'),
          can('user', '*', 'read'),
          can('settings', ORG_SETTINGS.id, 'read'),
          can('settings', 'authorization.permission-sets', 'read'),
          can('settings', NOTIFICATION_SETTINGS.id, 'read'),
          can('settings', PROCESS_SETTINGS.id, 'read'),
          can('settings', NUMBERING_SETTINGS.id, 'read'),
        ]);
        const people = () => app.container.resolve(userDirectoryToken).people();
        const snapshot = () =>
          app.container.resolve(organizationServiceToken).snapshot();
        const installed = settings.items.filter(
          (item) => !item.lockedByCeiling,
        );

        const [
          company,
          users,
          organization,
          roles,
          push,
          approvals,
          numbering,
        ] = await Promise.all([
          part(
            readCompany,
            async () => {
              const row = await app.container
                .resolve(accountingServiceToken)
                .company();
              return {
                name: row.companyName ?? '',
                taxId: row.taxId ?? '',
                address: row.address ?? '',
                phone: row.phoneNo ?? '',
                hasLogo: Boolean(row.companyLogo),
                mayEdit: editCompany,
              };
            },
            report,
          ),
          part(
            readUsers,
            async () => {
              const everyone = (await people()).filter(
                (person) => !person.disabled,
              );
              const tree = await snapshot();
              return {
                total: everyone.length,
                withoutUnit: everyone.filter(
                  (person) =>
                    !(tree.membershipsOf.get(person.id) ?? []).some((row) =>
                      tree.effective.has(row.unitId),
                    ),
                ).length,
                expiredInvitations: await expiredInvitations(
                  connection(),
                  new Date(),
                ),
              };
            },
            report,
          ),
          part(
            readOrg,
            async () => {
              const tree = await snapshot();
              const stuck = await stuckFigures({
                connection: connection(),
                snapshot: tree,
                people: (await people()).map((person) => ({
                  id: person.id,
                  name: person.name,
                  disabled: person.disabled,
                })),
              });
              const top = [...stuck.items].sort(
                (a, b) => b.documents - a.documents,
              )[0];
              return {
                ...unitFigures(tree),
                stuckDocuments: stuck.documents,
                stuckUnitId: top?.unitId ?? null,
              };
            },
            report,
          ),
          part(
            readRoles,
            async () => ({
              custom: (await authz.permissionSets.list()).filter(
                (set) => !authz.permissionSets.protection(set.key),
              ).length,
            }),
            report,
          ),
          part(
            readPush,
            async () => {
              const service = app.container.has(webPushServiceToken)
                ? app.container.resolve(webPushServiceToken)
                : undefined;
              const devices = service?.subscriptions.ready
                ? await service.subscriptions.enabled()
                : null;
              const figures = pushCoverage(
                await people(),
                devices ? devices.map((device) => device.userId) : null,
              );
              return {
                withoutDevice: figures.withoutDevice,
                configured: figures.configured,
              };
            },
            report,
          ),
          part(
            readProcess,
            async () => {
              const types = app.container
                .resolve(documentRegistryToken)
                .list()
                .filter(
                  (type) =>
                    type.kind === 'document' && !off.types.has(type.key),
                )
                .map((type) => type.key);
              const flows = await app.container
                .resolve(approvalServiceToken)
                .flowSummaries(types);
              return {
                types: [...flows.values()].filter((flow) => flow.active).length,
              };
            },
            report,
          ),
          part(
            readNumbering &&
              ['salesOrder', 'purchaseOrder'].some(
                (key) => !off.types.has(key),
              ),
            async () => {
              const type = off.types.has('salesOrder')
                ? 'purchaseOrder'
                : 'salesOrder';
              const state = await app.container
                .resolve(numberingServiceToken)
                .state(type, { at: new Date() });
              return { type, next: state.series.at(-1)?.next ?? null };
            },
            report,
          ),
        ]);

        return context.json({
          data: {
            modules: installed
              .filter((item) => item.kind === 'subsystem')
              .map((item) => ({ key: item.key, enabled: item.enabled })),
            ...(readFeatures
              ? {
                  features: {
                    on: installed.filter((item) => item.enabled).length,
                    total: installed.length,
                  },
                }
              : {}),
            company,
            people: users,
            organization,
            roles,
            push,
            approvals,
            numbering,
            postponed: await readPostponed(connection(), userIdOf(context)),
          },
        });
      },
    );

    router.put(
      `${BASE}/postponed`,
      describeRoute({
        tags: ['SettingsFront'],
        summary: 'Put a job off, or bring it back, for the caller alone',
        description:
          'Any signed-in person; the list is kept with their own account and nobody else sees it.',
        operationId: 'settingsFrontPostpone',
        responses: {
          '200': dataResponse(
            z.object({ postponed: z.array(z.enum(JOB_KEYS)) }),
          ),
          '400': apiErrorResponse(400),
          ...errors,
        },
      }),
      apiValidator('json', PostponeInput),
      async (context) => {
        const { keys, postponed } = context.req.valid('json');
        return context.json({
          data: {
            postponed: await writePostponed(
              connection(),
              userIdOf(context),
              keys,
              postponed,
            ),
          },
        });
      },
    );

    return router;
  });
