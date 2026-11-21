import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { idGeneratorToken } from '@nocobase/app-server/id-generator';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { databaseManagerToken } from '@nocobase/db';
import type { ScheduleExecutor } from '@nocobase/jobs';
import { ServiceProvider } from '@nocobase/service-provider';

import { AuditService, auditServiceToken } from '../audit/service.js';
import { organizationServiceToken } from '../organization/service.js';
import type { OrgSnapshot } from '../organization/tree.js';

/** The application's own namespace: titles registered here are translated by `client/locales`. */
export const APP_NAMESPACE = 'erp2';
export const appText = (key: string) => ({ key, ns: APP_NAMESPACE });

/** The settings items of docs/design/audit.md, "Quyền". No action edits or deletes an audit row. */
export const AUDIT_SETTINGS = {
  events: { id: 'audit.events', actions: ['read', 'export'] },
  retention: { id: 'audit.retention', actions: ['read', 'update'] },
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The person's active units, the primary one first, with their names as they read now. */
function unitsOf(snapshot: OrgSnapshot, userId: string) {
  return (snapshot.membershipsOf.get(userId) ?? [])
    .filter((row) => snapshot.effective.has(row.unitId))
    .map((row) => ({
      id: row.unitId,
      name: snapshot.units.get(row.unitId)?.title ?? row.unitId,
      primary: row.isPrimary,
    }))
    .sort((a, b) => Number(b.primary) - Number(a.primary));
}

/** The audit trail (docs/design/audit.md): its service, its settings items and the daily retention job. */
/** How often notes left in the audit outbox are moved to the trail. */
const OUTBOX_SWEEP_MS = 60_000;

export default class AuditProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/audit';
  private retentionJob?: ScheduleExecutor;

  override register(): void {
    this.app.container.singleton(auditServiceToken, (container) => {
      const ids = container.resolve(idGeneratorToken);
      return new AuditService(container.resolve(databaseManagerToken), () =>
        ids.generateString(),
      );
    });
  }

  override async boot(): Promise<void> {
    // The units of the person on each row (audit.md, "Ai làm, thuộc đơn vị nào"), from the organisation snapshot.
    if (this.app.container.has(organizationServiceToken)) {
      const organization = () =>
        this.app.container.resolve(organizationServiceToken);
      this.app.container.resolve(auditServiceToken).useActorUnits({
        peek: (userId) => {
          const snapshot = organization().peek();
          return snapshot ? unitsOf(snapshot, userId) : undefined;
        },
        warm: async () => {
          await organization().snapshot();
        },
      });
    }
    if (this.app.container.has(authorizationToken)) {
      const authz = this.app.container.resolve(authorizationToken);
      authz.ui.sections.add({
        name: 'erp2.audit',
        title: appText('audit.permissions.section'),
        parent: 'administration',
      });
      for (const item of Object.values(AUDIT_SETTINGS)) {
        authz.settings.add({
          id: item.id,
          title: appText(`audit.permissions.${item.id}`),
          actions: item.actions.map((name) => ({
            name,
            title: appText(`audit.permissions.actions.${name}`),
          })),
        });
        authz.ui.place(
          { type: 'settings', id: item.id },
          { section: 'erp2.audit' },
        );
      }
    }
    if (!this.app.container.has(jobExecutorServiceToken)) return;
    const audit = this.app.container.resolve(auditServiceToken);
    this.retentionJob = this.app.container
      .resolve(jobExecutorServiceToken)
      .getScheduleExecutor('erp2.audit-retention');
    await this.retentionJob.addJob({
      name: 'purge',
      options: { every: DAY_MS },
      payload: {},
      execute: async () => {
        await audit.purgeExpired();
      },
    });
    await this.retentionJob.setup();
    // The audit outbox (decisions-summary.md #1): notes of plugin-answered actions a crash or a failed write left.
    this.outboxJob = this.app.container
      .resolve(jobExecutorServiceToken)
      .getScheduleExecutor('erp2.audit-outbox');
    await this.outboxJob.addJob({
      name: 'sweep',
      options: { every: OUTBOX_SWEEP_MS },
      payload: {},
      execute: async () => {
        await audit.sweepOutbox();
      },
    });
    await this.outboxJob.setup();
  }

  private outboxJob?: ScheduleExecutor;

  override async shutdown(): Promise<void> {
    await this.retentionJob?.shutdown();
    await this.outboxJob?.shutdown();
  }
}
