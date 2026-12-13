import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { ServiceProvider } from '@nocobase/service-provider';

import { setJobRequester } from '@erp2/app-plugin-jobs-redis/server';
import { requestTelemetryStore } from '../telemetry/request-store.js';
import { auditServiceToken } from '../audit/service.js';
import { SETTINGS_SUBSYSTEM } from '../audit/modules.js';
import { appText } from './audit.js';

/**
 * The settings item of System settings › Việc nền (docs/design/redis-plugins.md, "Jobs trên Redis"): `read` shows the
 * queues, workers, schedules and failed jobs of the Redis jobs backend; `retry` puts a failed job back to waiting.
 */
export const JOBS_SETTINGS = {
  id: 'jobs.backend',
  actions: ['read', 'retry'],
} as const;

/** Registers the permission and the audit object type of the background jobs page; the route is `/api/backgroundJobs`. */
export default class BackgroundJobsProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/background-jobs';

  override boot(): Promise<void> {
    const container = this.app.container;
    // A job queued while a signed-in request runs remembers that person, so a failed job can say whose it was.
    // Work queued by a schedule or a sweep has no request, so it has no requester.
    setJobRequester(() => requestTelemetryStore.getStore()?.caller?.()?.userId);
    if (container.has(authorizationToken)) {
      const authz = container.resolve(authorizationToken);
      authz.ui.sections.add({
        name: 'erp2.jobs',
        title: appText('backgroundJobs.permissions.section'),
        parent: 'administration',
      });
      authz.settings.add({
        id: JOBS_SETTINGS.id,
        title: appText('backgroundJobs.permissions.settings'),
        actions: JOBS_SETTINGS.actions.map((name) => ({
          name,
          title: appText(`backgroundJobs.permissions.actions.${name}`),
        })),
      });
      authz.ui.place(
        { type: 'settings', id: JOBS_SETTINGS.id },
        { section: 'erp2.jobs' },
      );
    }
    if (container.has(auditServiceToken))
      container.resolve(auditServiceToken).registerObjectType({
        type: 'jobs.backend',
        subsystem: SETTINGS_SUBSYSTEM,
        module: 'jobs',
      });
    return Promise.resolve();
  }
}
