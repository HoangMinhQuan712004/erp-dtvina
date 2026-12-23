import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  scopedApiKeysToken,
  systemApiKeysToken,
} from '@nocobase/app-plugin-api-keys/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  apiErrorHandler,
  defineHttpMiddleware,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import type { Context, Next } from 'hono';

import { organizationServiceToken } from '../organization/service.js';
import { invitationRoleScopes } from '../users/invitations.js';
import {
  addedRights,
  assertCanGiveRole,
  assertCanGrant,
  grantorStore,
  type Grantor,
  type GrantorAccess,
} from './escalation.js';
import type { StoredGrant } from './matrix.js';

type Middleware = (context: Context, next: Next) => Promise<Response | void>;

const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
/** Where a request can write rights or give roles, by the application's routes and the plugins'. */
const AREAS =
  /^\/api\/(org|erp\/permissions|erp\/users|users|authorization|systemApiKeys)(\/|$)/u;

const SETS = /^\/api\/authorization\/permissionSets$/u;
const SET = /^\/api\/authorization\/permissionSets\/([^/]+)$/u;
const ASSIGN = /^\/api\/authorization\/permissionSets\/([^/]+)\/assignments$/u;
const USER = /^\/api\/(?:erp\/)?users(?:\/([^/]+))?$/u;
const SCOPES = /^\/api\/users\/([^/]+)\/roleScopes\/[^/]+$/u;
const INVITATIONS = /^\/api\/users\/invitations$/u;
const RESEND = /^\/api\/users\/invitations\/([^/]+)\/resend$/u;
const ROTATE = /^\/api\/systemApiKeys\/([^/]+)\/rotate$/u;

async function passes(
  middleware: Middleware,
  context: Context,
): Promise<boolean> {
  let passed = false;
  await middleware(context, async () => {
    passed = true;
  });
  return passed;
}

const rolesIn = (scopes: unknown): string[] =>
  scopes && typeof scopes === 'object'
    ? Object.values(scopes as Record<string, unknown>).flatMap(rolesOf)
    : [];

const rolesOf = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).filter(
    (item): item is string => typeof item === 'string' && item !== '',
  );

/**
 * The plugins' routes write roles with no place to check inside them, so what they are asked to do is read here; the
 * application's own services check the same rule where they write (escalation.ts).
 */
async function checkPluginWrite(
  app: Application,
  context: Context,
): Promise<void> {
  const path = context.req.path;
  const method = context.req.method;
  const body = async () => {
    try {
      return (await context.req.raw.clone().json()) as Record<string, unknown>;
    } catch {
      return {};
    }
  };
  const sets = app.container.resolve(authorizationToken).permissionSets;
  const give = async (keys: readonly string[], userId?: string) => {
    for (const key of new Set(keys)) {
      const set = await sets.get(key);
      if (!set) continue;
      if (
        userId &&
        (await sets.listAssignments(key)).some(
          (row) => row.subject.type === 'user' && row.subject.id === userId,
        )
      )
        continue;
      await assertCanGiveRole(
        key,
        set,
        Boolean(sets.protection(key)?.unrestricted),
      );
    }
  };
  let match: RegExpExecArray | null;
  if (method === 'POST' && SETS.test(path)) {
    const { grants } = await body();
    if (Array.isArray(grants))
      await assertCanGrant(addedRights([], grants as StoredGrant[]));
  } else if (method === 'PATCH' && (match = SET.exec(path))) {
    const { grants } = await body();
    const set = await sets.get(decodeURIComponent(match[1]));
    if (set && Array.isArray(grants))
      await assertCanGrant(
        addedRights(
          (set.grants ?? []) as unknown as StoredGrant[],
          grants as StoredGrant[],
        ),
      );
  } else if (method === 'POST' && (match = ASSIGN.exec(path))) {
    await give([decodeURIComponent(match[1])]);
  } else if (method === 'PUT' && (match = SCOPES.exec(path))) {
    await give(rolesOf((await body()).value), decodeURIComponent(match[1]));
  } else if (method === 'POST' && INVITATIONS.test(path)) {
    await give(rolesIn((await body()).roleScopes));
  } else if (method === 'POST' && (match = RESEND.exec(path))) {
    // The answer can carry the invitation's link, so sending it again hands out its roles again.
    const scopes = await invitationRoleScopes(
      app.container.resolve(databaseManagerToken).connection(),
      decodeURIComponent(match[1]),
    );
    await give(rolesIn(scopes));
  } else if (
    (method === 'POST' || method === 'PATCH') &&
    (match = USER.exec(path))
  ) {
    await give(rolesIn((await body()).roleScopes), match[1]);
  } else if (method === 'POST' && (match = ROTATE.exec(path))) {
    // A new secret of a key is that key's rights in the caller's hands.
    const grantor = grantorStore.getStore();
    if (!grantor || grantor.unrestricted) return;
    const keys = app.container.resolve(scopedApiKeysToken);
    const key = await app.container
      .resolve(systemApiKeysToken)
      .get(decodeURIComponent(match[1]))
      .catch(() => undefined);
    if (key?.permissions?.grants.length)
      await keys.checkPermissions(
        key.permissions,
        await keys.identityOf(grantor.userId),
      );
  }
}

/**
 * Application change (2026-12-23): nobody gives a right they do not hold, on whatever route they ask. Only writing
 * requests of the areas that can give rights pass through here; a caller who is not signed in is left to the route.
 */
export const grantGuardMiddleware = defineHttpMiddleware<Application>({
  name: 'erp2/permissions/grant-guard',
  register(router, app) {
    router.use('/api/*', async (context: Context, next: Next) => {
      const path = context.req.path;
      if (!WRITES.has(context.req.method) || !AREAS.test(path)) return next();
      if (
        !(await passes(
          app.container.resolve(authenticationToken).required() as Middleware,
          context,
        )) ||
        !(await passes(
          app.container.resolve(authorizationToken).middleware() as Middleware,
          context,
        ))
      )
        return next();
      const access = (
        context.var as unknown as {
          authz: GrantorAccess & {
            identity: { principal: { id: string } };
            snapshot(): Promise<{ unrestricted?: unknown }>;
          };
        }
      ).authz;
      const unrestricted = Boolean((await access.snapshot()).unrestricted);
      const organization = app.container.resolve(organizationServiceToken);
      const grantor: Grantor = {
        userId: access.identity.principal.id,
        unrestricted,
        access,
        // Read without the request's cache, so a route still reads the organisation as it is after its own write.
        ...(!unrestricted && /^\/api\/(org|erp\/users)(\/|$)/u.test(path)
          ? {
              orgBefore: await organization.snapshotIn(
                app.container.resolve(databaseManagerToken).connection(),
              ),
            }
          : {}),
      };
      return grantorStore.run(grantor, async () => {
        try {
          await checkPluginWrite(app, context);
        } catch (error) {
          return apiErrorHandler(error as Error, context);
        }
        return next();
      });
    });
  },
});
