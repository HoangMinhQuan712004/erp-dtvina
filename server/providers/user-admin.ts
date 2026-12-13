import { userAdministrationServiceToken } from '@nocobase/app-plugin-authentication/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { userManagementServiceToken } from '@nocobase/app-plugin-users/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { ServiceProvider } from '@nocobase/service-provider';

import { auditServiceToken } from '../audit/service.js';
import { organizationServiceToken } from '../organization/service.js';
import { UserAdminService, userAdminServiceToken } from '../users/admin.js';
import {
  LOGIN_LOCK_DEFAULTS,
  type LoginLockConfig,
} from '../config/login-lock.js';
import {
  LoginLockService,
  loginLockRuntime,
  loginLockServiceToken,
} from '../users/login-lock.js';
import { UserDirectory, userDirectoryToken } from '../users/directory.js';

/**
 * Account administration owned by the application (UX review 2026-11-21): the accent-insensitive people index
 * (`server/users/directory.ts`) and deletion, bulk actions and guards (`server/users/admin.ts`). The Users plugin keeps
 * the accounts; this provider only adds what its API does not do.
 */
export default class UserAdminProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/user-admin';

  override register(): void {
    const container = this.app.container;
    container.singleton(
      userDirectoryToken,
      () => new UserDirectory(container.resolve(databaseManagerToken)),
    );
    container.singleton(
      userAdminServiceToken,
      () =>
        new UserAdminService(
          container.resolve(databaseManagerToken),
          () => container.resolve(authorizationToken),
          () => container.resolve(userManagementServiceToken),
          () => container.resolve(userAdministrationServiceToken),
          () => container.resolve(organizationServiceToken),
          () =>
            container.has(auditServiceToken)
              ? container.resolve(auditServiceToken)
              : undefined,
        ),
    );
    // The sign-in lock (xac-thuc/brief-dung.md, đợt 1). The Better Auth hooks of `server/config/auth.ts` reach it through
    // `loginLockRuntime`, since that file is read before any service exists.
    container.singleton(loginLockServiceToken, () => {
      const configured =
        this.app.config.get<Partial<LoginLockConfig>>('loginLock');
      return new LoginLockService(container.resolve(databaseManagerToken), {
        ...LOGIN_LOCK_DEFAULTS,
        ...configured,
      });
    });
  }

  override async boot(): Promise<void> {
    loginLockRuntime.service = this.app.container.resolve(
      loginLockServiceToken,
    );
  }
}
