/**
 * Setting someone else's password or address is a way to sign in as them. A caller who is not a system administrator
 * may not do it to an account that holds rights of "Cài đặt hệ thống" they lack; and whoever does it, the person's
 * sessions end, the trail says so and the person is told in their Inbox.
 */
import { randomUUID } from 'node:crypto';

import {
  userAdministrationServiceToken,
  type UserAdministrationService,
} from '@nocobase/app-plugin-authentication/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { userManagementServiceToken } from '@nocobase/app-plugin-users/server';
import type { Application } from '@nocobase/app-server/application';

import { adminActionOf } from '../audit/http-middleware.js';
import { auditServiceToken } from '../audit/service.js';
import { organizationServiceToken } from '../organization/service.js';
import { ORG_SUBJECTS } from '../organization/subjects.js';
import {
  deputyUnits,
  headedUnits,
  memberUnitsWithAncestors,
} from '../organization/tree.js';
import {
  assertCanGrant,
  isSystemRight,
  refuseGrant,
  rightsOfRole,
} from '../permissions/escalation.js';
import { meNotifierToken } from '../providers/me-notices.js';

export interface CredentialChange {
  readonly userId: string;
  readonly kind: 'password' | 'email';
}

/** Every role the person receives, however. */
async function rolesOf(app: Application, userId: string) {
  const sets = app.container.resolve(authorizationToken).permissionSets;
  const snapshot = await app.container
    .resolve(organizationServiceToken)
    .snapshot();
  const subjects = new Set([
    `user:${userId}`,
    'authenticated:*',
    ...memberUnitsWithAncestors(snapshot, userId).map(
      (id) => `${ORG_SUBJECTS.unit}:${id}`,
    ),
    ...(headedUnits(snapshot, userId).length ? [`${ORG_SUBJECTS.head}:*`] : []),
    ...(deputyUnits(snapshot, userId).length
      ? [`${ORG_SUBJECTS.deputy}:*`]
      : []),
  ]);
  return [
    ...new Set(
      (await sets.listAssignments())
        .filter((row) =>
          subjects.has(`${row.subject.type}:${row.subject.id}`),
        )
        .map((row) => row.permissionSet),
    ),
  ];
}

/** Refuses the change when the account holds administration rights the caller does not. */
export async function assertMaySignInAs(
  app: Application,
  userId: string,
): Promise<void> {
  const sets = app.container.resolve(authorizationToken).permissionSets;
  for (const key of await rolesOf(app, userId)) {
    if (sets.protection(key)?.unrestricted)
      refuseGrant('Only a system administrator changes this account.', {
        missingLevel: 'administrator',
      });
    await assertCanGrant(
      rightsOfRole(await sets.get(key)).filter(isSystemRight),
    );
  }
}

/** What follows a password or an address set by someone else. */
export async function afterCredentialChange(
  app: Application,
  actorId: string,
  change: CredentialChange,
): Promise<void> {
  await app.container
    .resolve(userManagementServiceToken)
    .revokeSessions(change.userId, actorId);
  const accounts: UserAdministrationService = app.container.resolve(
    userAdministrationServiceToken,
  );
  const [person, actor] = await Promise.all([
    accounts.get(change.userId),
    accounts.get(actorId),
  ]);
  if (app.container.has(auditServiceToken))
    await app.container.resolve(auditServiceToken).recordStandalone({
      category: 'admin',
      action: adminActionOf(
        'user',
        'POST',
        '/api/users/:userId/revokeSessions',
      ),
      actor: { type: 'user', id: actorId },
      objectType: 'user',
      objectId: change.userId,
      objectLabel: person?.name ?? change.userId,
      changes: { details: { because: change.kind } },
    });
  if (app.container.has(meNotifierToken))
    await app.container.resolve(meNotifierToken).deliver([
      {
        key: `credentials:${change.userId}:${randomUUID()}`,
        userId: change.userId,
        event: change.kind === 'password' ? 'passwordReset' : 'emailChanged',
        variables: { person: actor?.name ?? actorId },
        path: '/me',
        reference: change.userId,
      },
    ]);
}
