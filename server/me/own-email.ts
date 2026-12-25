import type { AuthorizationContext } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';

import { userAdminServiceToken } from '../users/admin.js';

/**
 * Whether a person may change their own email address: exactly what System settings › Người dùng asks of them for that
 * account (`PATCH /api/erp/users/:userId`): `user` update on it, and only a system administrator changes a system
 * administrator's account.
 */
export async function canEditOwnEmail(
  app: Application,
  access: AuthorizationContext,
  userId: string,
): Promise<boolean> {
  const allowed = await access
    .can({ resource: { type: 'user', id: userId }, action: 'update' })
    .catch(() => false);
  if (!allowed) return false;
  const reason = await app.container
    .resolve(userAdminServiceToken)
    .guardReason('update', userId, {
      id: userId,
      unrestricted: (await access.snapshot()).unrestricted,
    });
  return reason === undefined;
}
