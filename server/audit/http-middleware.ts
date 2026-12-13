import { authenticationToken } from '@nocobase/app-plugin-authentication';
import type { Application } from '@nocobase/app-server/application';
import { loggingToken } from '@nocobase/app-server/logging';
import { userManagementServiceToken } from '@nocobase/app-plugin-users/server';
import { databaseManagerToken } from '@nocobase/db';
import {
  ApiError,
  apiErrorHandler,
  defineHttpMiddleware,
} from '@nocobase/app-server/router';
import type { Context, Next } from 'hono';

import { routeTemplate } from '../telemetry/middleware.js';
import {
  auditServiceToken,
  type AuditEventInput,
  type AuditPending,
  type AuditService,
} from './service.js';

const SIGN_IN = new Set([
  '/api/auth/sign-in/username',
  '/api/auth/sign-in/email',
]);

/** Better Auth endpoints that change a secret or end sessions: recorded as "changed", never with values. */
const ACCOUNT_SECURITY: Record<string, { action: string; secrets?: string[] }> =
  {
    '/api/auth/sign-out': { action: 'auth.signOut' },
    '/api/auth/change-password': {
      action: 'auth.passwordChange',
      secrets: ['password'],
    },
    '/api/auth/reset-password': {
      action: 'auth.passwordReset',
      secrets: ['password'],
    },
    '/api/auth/set-password': {
      action: 'auth.passwordSet',
      secrets: ['password'],
    },
    '/api/auth/revoke-session': { action: 'auth.sessionRevoke' },
    '/api/auth/revoke-sessions': { action: 'auth.sessionsRevoke' },
    '/api/auth/revoke-other-sessions': { action: 'auth.otherSessionsRevoke' },
  };

/** Administration writes the plugins answer themselves; recorded after they succeed (see build-decisions.md, phase 3). */
const ADMIN_WRITES: { prefix: string; objectType: string; param?: string }[] = [
  { prefix: '/api/auth/api-key/', objectType: 'apiKey' },
  { prefix: '/api/users', objectType: 'user', param: 'userId' },
  { prefix: '/api/authorization/', objectType: 'authorization' },
];

/** `/api/authorization/permissionSets/:key/assignments[/:id]`: the plugin's own assignment routes. */
const ROLE_ASSIGNMENT =
  /^\/api\/authorization\/permissionSets\/([^/]+)\/assignments(?:\/([^/]+))?$/u;
/** `/api/users/:userId/roleScopes/:scope`: the user form's roles. */
const ROLE_SCOPE = /^\/api\/users\/([^/]+)\/roleScopes\/([^/]+)$/u;

async function readJson(
  source: Request | Response,
): Promise<Record<string, unknown> | undefined> {
  try {
    const value: unknown = await source.clone().json();
    return value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The session a successful sign-in has just created, read back through its own cookie, so the sign-in opens the group
 * of actions of that session (audit.md, "Phiên"). One session read per sign-in.
 */
function sessionReader(app: Application) {
  return async (response: Response): Promise<string | undefined> => {
    const cookie = response.headers
      .getSetCookie()
      .map((header) => header.split(';')[0])
      .join('; ');
    if (!cookie) return undefined;
    const session = await app.container
      .resolve(authenticationToken)
      .getSession(new Headers({ cookie }), { disableRefresh: true })
      .catch(() => null);
    return typeof session?.session?.id === 'string'
      ? session.session.id
      : undefined;
  };
}

/** `user.create`, `user.update`, `user.delete`, or `user.<last path segment>` for a named action such as `ban`. */
export function adminActionOf(
  objectType: string,
  method: string,
  template: string,
): string {
  const segments = template.split('/').filter(Boolean);
  const last = segments.at(-1) ?? '';
  if (
    !last.startsWith(':') &&
    segments.length > 2 &&
    method === 'POST' &&
    !['users', 'permissionSets'].includes(last)
  )
    return `${objectType}.${last}`;
  return `${objectType}.${method === 'POST' ? 'create' : method === 'DELETE' ? 'delete' : 'update'}`;
}

/**
 * Records what the authentication and administration plugins do on their own routes (docs/design/audit.md, "Ghi những
 * gì"): sign-in success and failure (with the name typed, never the password), sign-out, password and session changes,
 * administration writes, and every refusal (`403`) on any API route. The plugins own their transactions, so the row of
 * an action they answer cannot share it; instead it goes through the audit outbox (decisions-summary.md #1): a note is
 * written before the plugin runs and settled into the trail after it answers, and the sweep moves any note left by a
 * crash or a failed write. An administration or password change whose note cannot be written is refused (503
 * `AUDIT_UNAVAILABLE`) before the plugin runs; a sign-in or sign-out goes ahead with its row written afterwards.
 * Refusals change nothing and are written once, after the answer.
 */
export const auditHttpMiddleware = defineHttpMiddleware<Application>({
  name: 'erp2/audit/http',
  register(router, app) {
    let audit: AuditService | undefined;
    const service = () => (audit ??= app.container.resolve(auditServiceToken));
    const logger = app.container.resolve(loggingToken).getLogger('audit');
    const createdSessionId = sessionReader(app);
    /** The person a row is about, by name (UX review F17: the trail names who was affected). Deleted ones too. */
    const nameOf = async (userId: string | undefined) => {
      if (!userId) return undefined;
      try {
        const row = await app.container
          .resolve(databaseManagerToken)
          .connection()
          .query.selectFrom('user')
          .select(['name'])
          .where('id', '=', userId)
          .executeTakeFirst<{ name: string }>();
        return row?.name?.slice(0, 255);
      } catch {
        return undefined;
      }
    };
    /** A person's roles in one scope, read before the plugin replaces them, to record what changed. */
    const rolesOf = async (userId: string, scope: string) => {
      try {
        const user = await app.container
          .resolve(userManagementServiceToken)
          .get(userId);
        const value = user.roleScopes[scope];
        return value === undefined
          ? []
          : typeof value === 'string'
            ? [value]
            : [...value];
      } catch {
        return [];
      }
    };
    const listOf = (value: unknown): string[] =>
      typeof value === 'string'
        ? [value]
        : Array.isArray(value)
          ? value.filter((item): item is string => typeof item === 'string')
          : [];
    const write = async (input: AuditEventInput) => {
      try {
        await service().recordStandalone(input);
      } catch (error) {
        // A row that cannot be written must not turn the plugin's answer into a failure; it is logged for operators.
        logger.error(
          { err: error, action: input.action },
          'audit write failed',
        );
      }
    };

    router.use('/api/*', async (context: Context, next: Next) => {
      const method = context.req.method;
      const path = context.req.path;
      const signIn = method === 'POST' && SIGN_IN.has(path);
      const typed = signIn ? await readJson(context.req.raw) : undefined;
      const security = method === 'POST' ? ACCOUNT_SECURITY[path] : undefined;
      // Sign-out ends the session, so who signed out is read before.
      const before =
        security?.action === 'auth.signOut'
          ? await app.container
              .resolve(authenticationToken)
              .getSession(context.req.raw.headers, { disableRefresh: true })
              .catch(() => null)
          : undefined;

      // Role assignments made outside /api/erp/permissions (the user form's roles, the plugin's own assignment routes)
      // also reach the permission trail (permissions.md, mục 7): read what was asked before the handler consumes it.
      const assignment = ROLE_ASSIGNMENT.exec(path);
      const roleScope = ROLE_SCOPE.exec(path);
      const userCreate = method === 'POST' && path === '/api/users';
      const asked =
        (method === 'POST' && assignment && !assignment[2]) ||
        (method === 'PUT' && roleScope) ||
        userCreate
          ? await readJson(context.req.raw)
          : undefined;
      const rolesBefore =
        method === 'PUT' && roleScope
          ? await rolesOf(
              decodeURIComponent(roleScope[1]),
              decodeURIComponent(roleScope[2]),
            )
          : undefined;

      // The row this request will be recorded as, known before the plugin runs (decisions-summary.md #1).
      const admin =
        method !== 'GET' && method !== 'HEAD'
          ? ADMIN_WRITES.find((entry) => path.startsWith(entry.prefix))
          : undefined;
      const typedLabel = (() => {
        const typedName = typed?.username ?? typed?.email;
        return typeof typedName === 'string' ? typedName.slice(0, 255) : '';
      })();
      const provisional: AuditEventInput | undefined = signIn
        ? {
            category: 'security',
            action: 'auth.signIn',
            actor: { type: 'user' },
            objectType: 'user',
            objectLabel: typedLabel,
          }
        : security
          ? {
              category: 'security',
              action: security.action,
              ...(before?.user
                ? {
                    actor: {
                      type: 'user',
                      id: before.user.id,
                      name: before.user.name,
                    },
                  }
                : {}),
              objectType: 'user',
              ...(security.secrets
                ? { changes: { secrets: security.secrets } }
                : {}),
            }
          : assignment && (method === 'POST' || method === 'DELETE')
            ? {
                category: 'admin',
                action:
                  method === 'POST'
                    ? 'permission.assign'
                    : 'permission.unassign',
                objectType: 'role',
                objectId: decodeURIComponent(assignment[1]).slice(0, 64),
              }
            : roleScope && method === 'PUT'
              ? {
                  category: 'admin',
                  action: 'permission.userRoles',
                  objectType: 'user',
                  objectId: decodeURIComponent(roleScope[1]).slice(0, 64),
                }
              : admin
                ? {
                    category: 'admin',
                    action: adminActionOf(admin.objectType, method, path).slice(
                      0,
                      64,
                    ),
                    objectType: admin.objectType,
                    changes: { details: { route: `${method} ${path}` } },
                  }
                : undefined;
      let pending: AuditPending | undefined;
      if (provisional) {
        try {
          pending = await service().prepare(provisional);
        } catch (error) {
          logger.error(
            { err: error, action: provisional.action },
            'audit outbox write failed',
          );
          // A change the trail cannot note does not happen; a sign-in or sign-out still goes ahead.
          if (!signIn && security?.action !== 'auth.signOut')
            return apiErrorHandler(
              new ApiError({
                status: 'UNAVAILABLE',
                reason: 'AUDIT_UNAVAILABLE',
                domain: 'app',
                message:
                  'The audit trail cannot be written right now, so this change was not made. Try again shortly.',
              }),
              context,
            );
        }
      }
      const rows: AuditEventInput[] = [];
      const emit = async (input: AuditEventInput) => {
        if (pending) rows.push(input);
        else await write(input);
      };

      let thrown = false;
      try {
        await next();
      } catch (error) {
        thrown = true;
        throw error;
      } finally {
        if (pending) {
          if (!thrown)
            await answered().catch((error: unknown) =>
              logger.error({ err: error }, 'audit row could not be built'),
            );
          // A server failure may come after the plugin's commit: the attempt is recorded as an error, not dropped.
          const status = thrown ? 500 : context.res.status;
          if (!rows.length && status >= 500 && provisional)
            rows.push({
              ...provisional,
              result: 'error',
              reason: thrown ? 'EXCEPTION' : `HTTP ${status}`,
            });
          await service().settle(pending, rows, (error) =>
            logger.error(
              { err: error, action: provisional?.action },
              'audit write failed; the outbox keeps it for the sweep',
            ),
          );
        }
      }
      if (!pending) await answered();

      async function answered(): Promise<void> {
        const status = context.res.status;

        if (
          status < 300 &&
          assignment &&
          (method === 'POST' || method === 'DELETE')
        ) {
          const key = decodeURIComponent(assignment[1]);
          const subject = asked?.subject as
            { type?: string; id?: string } | undefined;
          await emit({
            category: 'admin',
            action:
              method === 'POST' ? 'permission.assign' : 'permission.unassign',
            ...(subject?.type === 'user' && subject.id
              ? {
                  objectType: 'user',
                  objectId: subject.id.slice(0, 64),
                  ...(await nameOf(subject.id).then((name) =>
                    name ? { objectLabel: name } : {},
                  )),
                  links: [{ type: 'role', id: key.slice(0, 128) }],
                }
              : { objectType: 'role', objectId: key.slice(0, 64) }),
            changes: {
              details: {
                role: key,
                ...(subject ? { subject } : { assignmentId: assignment[2] }),
              },
            },
          });
        }
        const scopes =
          status < 300 && roleScope && method === 'PUT'
            ? { [decodeURIComponent(roleScope[2])]: asked?.value }
            : status < 300 && userCreate && asked?.roleScopes
              ? (asked.roleScopes as Record<string, unknown>)
              : undefined;
        if (scopes) {
          const created = userCreate ? await readJson(context.res) : undefined;
          const userId = roleScope
            ? decodeURIComponent(roleScope[1])
            : (created?.data as { id?: string } | undefined)?.id;
          // What changed, so the person's history and each role's history (auditLinks) show it.
          const after = Object.values(scopes).flatMap(listOf);
          const before = rolesBefore ?? [];
          const added = after.filter((key) => !before.includes(key));
          const removed = before.filter((key) => !after.includes(key));
          const name = await nameOf(userId);
          await emit({
            category: 'admin',
            action: 'permission.userRoles',
            objectType: 'user',
            ...(userId ? { objectId: userId.slice(0, 64) } : {}),
            ...(name ? { objectLabel: name } : {}),
            changes: { details: { roleScopes: scopes, added, removed } },
            links: [...added, ...removed].map((key) => ({
              type: 'role',
              id: key.slice(0, 128),
            })),
          });
        }

        if (signIn) {
          const typedName = typed?.username ?? typed?.email;
          const name =
            typeof typedName === 'string' ? typedName.slice(0, 255) : '';
          if (status < 300) {
            const body = await readJson(context.res);
            const user = body?.user as
              | {
                  id?: string;
                  name?: string;
                  username?: string;
                  email?: string;
                }
              | undefined;
            await emit({
              category: 'security',
              action: 'auth.signIn',
              actor: {
                type: 'user',
                id: user?.id,
                name: user?.name,
                account: user?.username || user?.email,
              },
              objectType: 'user',
              objectId: user?.id,
              objectLabel: name,
              sessionId: await createdSessionId(context.res),
            });
          } else {
            const body = await readJson(context.res);
            const error =
              body?.code ??
              (body?.error as { reason?: string } | undefined)?.reason;
            await emit({
              category: 'security',
              action: 'auth.signIn',
              result: 'denied',
              reason: typeof error === 'string' ? error : `HTTP ${status}`,
              actor: { type: 'user' },
              objectType: 'user',
              objectLabel: name,
            });
          }
          return;
        }

        if (security && status < 300) {
          await emit({
            category: 'security',
            action: security.action,
            ...(before?.user
              ? {
                  actor: {
                    type: 'user',
                    id: before.user.id,
                    name: before.user.name,
                    account:
                      (before.user as { username?: string | null }).username ||
                      before.user.email,
                  },
                }
              : {}),
            objectType: 'user',
            ...(security.secrets
              ? { changes: { secrets: security.secrets } }
              : {}),
          });
          return;
        }

        if (status === 403) {
          const body = await readJson(context.res);
          const reason = (body?.error as { reason?: string } | undefined)
            ?.reason;
          await write({
            category: 'security',
            action: 'access.denied',
            result: 'denied',
            reason: reason ?? 'PERMISSION_DENIED',
            objectType: 'route',
            objectId: `${method} ${routeTemplate(context)}`.slice(0, 64),
            // The real path, so a denial made with an API key can name the permission it lacked (/me/apiKeyDenials).
            changes: { details: { path: context.req.path.slice(0, 200) } },
          });
          return;
        }

        if (method !== 'GET' && method !== 'HEAD' && status < 300) {
          if (!admin) return;
          const template = routeTemplate(context);
          const objectId = admin.param
            ? context.req.param(admin.param)
            : undefined;
          const created =
            admin.objectType === 'user' && method === 'POST' && !objectId
              ? ((await readJson(context.res))?.data as
                  { id?: string; name?: string } | undefined)
              : undefined;
          const label =
            admin.objectType === 'user'
              ? (created?.name ??
                (typeof objectId === 'string'
                  ? await nameOf(objectId)
                  : undefined))
              : undefined;
          await emit({
            category: 'admin',
            action: adminActionOf(admin.objectType, method, template).slice(
              0,
              64,
            ),
            objectType: admin.objectType,
            objectId:
              typeof objectId === 'string'
                ? objectId
                : created?.id
                  ? created.id.slice(0, 64)
                  : undefined,
            ...(label ? { objectLabel: label.slice(0, 255) } : {}),
            changes: { details: { route: `${method} ${template}` } },
          });
        }
      }
    });
  },
});
