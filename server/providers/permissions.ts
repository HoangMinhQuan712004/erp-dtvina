import { userAdministrationServiceToken } from '@nocobase/app-plugin-authentication/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { ServiceProvider } from '@nocobase/service-provider';

import { auditServiceToken } from '../audit/service.js';
import { DocumentChain } from '../documents/chain.js';
import { documentRegistryToken } from '../documents/registry.js';
import { roleUnitLimitsToken } from '../organization/role-units.js';
import { organizationServiceToken } from '../organization/service.js';
import {
  PermissionAdminService,
  permissionAdminServiceToken,
} from '../permissions/service.js';
import { userAdminServiceToken } from '../users/admin.js';
import { userDirectoryToken } from '../users/directory.js';
import { appText } from './audit.js';

/** "Nhật ký đổi quyền: xem" (permissions.md, mục 3). Roles and assignments use the plugin's own settings item. */
export const PERMISSION_LOG_SETTINGS = {
  id: 'erp.permissionLog',
  actions: ['read'],
} as const;

/** Role administration for the Phân quyền page (build-plan.md, phase 6c). */
export default class PermissionsProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/permissions';

  override register(): void {
    const container = this.app.container;
    container.singleton(
      permissionAdminServiceToken,
      () =>
        new PermissionAdminService(
          container.resolve(databaseManagerToken),
          container.resolve(documentRegistryToken),
          new DocumentChain(container.resolve(documentRegistryToken)),
          () => container.resolve(authorizationToken),
          () => container.resolve(organizationServiceToken),
          () =>
            container.has(auditServiceToken)
              ? container.resolve(auditServiceToken)
              : undefined,
          () =>
            container.has(userAdministrationServiceToken)
              ? container.resolve(userAdministrationServiceToken)
              : undefined,
          () =>
            container.has(userDirectoryToken)
              ? container.resolve(userDirectoryToken)
              : undefined,
          () =>
            container.has(roleUnitLimitsToken)
              ? container.resolve(roleUnitLimitsToken)
              : undefined,
          () =>
            container.has(userAdminServiceToken)
              ? container.resolve(userAdminServiceToken)
              : undefined,
        ),
    );
  }

  override async boot(): Promise<void> {
    if (!this.app.container.has(authorizationToken)) return;
    const authz = this.app.container.resolve(authorizationToken);
    authz.settings.add({
      id: PERMISSION_LOG_SETTINGS.id,
      title: appText('permissionAdmin.settings.log'),
      actions: PERMISSION_LOG_SETTINGS.actions.map((name) => ({
        name,
        title: appText(`permissionAdmin.settings.actions.${name}`),
      })),
    });
    authz.ui.place(
      { type: 'settings', id: PERMISSION_LOG_SETTINGS.id },
      { section: 'erp2.audit' },
    );
  }
}
