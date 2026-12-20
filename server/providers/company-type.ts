import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { ServiceProvider } from '@nocobase/service-provider';

import { auditServiceToken } from '../audit/service.js';
import {
  CompanyTypeService,
  companyTypeServiceToken,
} from '../company-type/service.js';
import { appText } from './audit.js';

/** The System settings item of "Loại công ty": who may read and change the company's type. */
export const COMPANY_TYPE_SETTINGS = {
  id: 'erp.companyType',
  actions: ['read', 'update'],
} as const;

/** The company's type: industries, scale and books (docs/design/loai-cong-ty-plan.md, đợt 2). */
export default class CompanyTypeProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/company-type';

  override register(): void {
    const container = this.app.container;
    container.singleton(
      companyTypeServiceToken,
      () =>
        new CompanyTypeService({
          database: container.resolve(databaseManagerToken),
          audit: () =>
            container.has(auditServiceToken)
              ? container.resolve(auditServiceToken)
              : undefined,
        }),
    );
  }

  override boot(): Promise<void> {
    const container = this.app.container;
    if (!container.has(authorizationToken)) return Promise.resolve();
    const authz = container.resolve(authorizationToken);
    // Same section as "Phân hệ và tính năng": the company type is what presets the parts that are on.
    authz.settings.add({
      id: COMPANY_TYPE_SETTINGS.id,
      title: appText('features.permissions.companyType'),
      actions: COMPANY_TYPE_SETTINGS.actions.map((name) => ({
        name,
        title: appText(`features.permissions.actions.${name}`),
      })),
    });
    authz.ui.place(
      { type: 'settings', id: COMPANY_TYPE_SETTINGS.id },
      { section: 'erp2.features' },
    );
    return Promise.resolve();
  }
}
