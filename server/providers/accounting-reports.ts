import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { ServiceProvider } from '@nocobase/service-provider';

import {
  AccountingReportService,
  accountingReportServiceToken,
} from '../accounting/reports/service.js';
import { REPORT_ACCESS } from '../accounting/reports/shared.js';
import { appText } from './audit.js';

/**
 * The stage-1 accounting reports (accounting-plan.md, B9): the service the routes and the Excel export call, and the permission item
 * `accounting.reports` (`view`), placed on the roles' page next to the other accounting items. No role is given it.
 */
export default class AccountingReportsProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/accounting-reports';

  override register(): void {
    const container = this.app.container;
    container.singleton(
      accountingReportServiceToken,
      () =>
        new AccountingReportService(() =>
          container.resolve(databaseManagerToken).connection(),
        ),
    );
    if (!container.has(authorizationToken)) return;
    const authz = container.resolve(authorizationToken);
    authz.settings.add({
      id: REPORT_ACCESS.id,
      title: appText('accounting.permissions.reports'),
      actions: REPORT_ACCESS.actions.map((name) => ({
        name,
        title: appText(`accounting.permissions.reportActions.${name}`),
      })),
    });
    authz.ui.place(
      { type: 'settings', id: REPORT_ACCESS.id },
      { section: 'erp2.accounting' },
    );
  }
}
