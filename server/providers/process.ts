import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { loggingToken } from '@nocobase/app-server/logging';
import { databaseManagerToken } from '@nocobase/db';
import type { LifecycleLogger } from '@nocobase/lifecycle';
import {
  createLifecycleJobs,
  type LifecycleJobs,
} from '@nocobase/lifecycle/jobs';
import { ServiceProvider } from '@nocobase/service-provider';

import { SETTINGS_SUBSYSTEM } from '../audit/modules.js';
import { auditServiceToken } from '../audit/service.js';
import { DocumentChain } from '../documents/chain.js';
import { documentRegistryToken } from '../documents/registry.js';
import { approvalGateToken, NO_APPROVAL } from '../process/approval.js';
import { ProcessEngine, processEngineToken } from '../process/engine.js';
import { postingGateToken } from '../process/posting.js';
import { workGateToken } from '../process/work.js';
import { appText } from './audit.js';

/**
 * The System settings item "Quy trình" (process.md, "Thao tác và quyền", "Quyền quản trị quy trình"): five actions,
 * each its own tick. `parameters` includes "Chạy lại" of the run history; `approvalFlows`, `delegations` and
 * `assignment` are declared now for phase 9 and 10, so the role page already shows them.
 */
export const PROCESS_SETTINGS = {
  id: 'process',
  actions: ['read', 'parameters', 'approvalFlows', 'delegations', 'assignment'],
} as const;

/** Created by `202611211800_create_process` with the rest of the lifecycle tables; recovery reads it first. */
const LIFECYCLE_EFFECT_RUNS = 'lifecycleEffectRuns';
const DAY_MS = 24 * 60 * 60 * 1000;
const SWEEP_MS = 60_000;

/**
 * The document process (build-plan.md, phase 8): the engine over `@nocobase/lifecycle`, one lifecycle per document type
 * and process version as types register, follow-up actions on the jobs service with retries, and the settings item.
 */
export default class ProcessProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/process';
  private jobs?: LifecycleJobs;
  private jobsStarted = false;
  private readonly releases: (() => void)[] = [];

  override register(): void {
    const container = this.app.container;
    container.singleton(processEngineToken, () => {
      const database = container.resolve(databaseManagerToken);
      const registry = container.resolve(documentRegistryToken);
      const audit = () =>
        container.has(auditServiceToken)
          ? container.resolve(auditServiceToken)
          : undefined;
      const logger: LifecycleLogger | undefined = container.has(loggingToken)
        ? container.resolve(loggingToken).getLogger('process')
        : undefined;
      // The sweep prunes through the engine built below; it runs only once jobs have started.
      const built: { engine?: ProcessEngine } = {};
      if (container.has(jobExecutorServiceToken)) {
        const executors = container.resolve(jobExecutorServiceToken);
        this.jobs = createLifecycleJobs({
          jobs: executors.getJobExecutor('erp2.process'),
          schedule: executors.getScheduleExecutor('erp2.process'),
          jobName: 'erp2/process-effect',
          sweepEveryMs: SWEEP_MS,
          ...(logger ? { logger } : {}),
          // Finished runs leave with the audit trail's data retention (process.md, "Lịch sử chạy"); kept forever when
          // that retention is "Lâu dài". Failed runs stay until someone runs them again.
          onSweep: async () => {
            const days = (await audit()?.retention())?.find(
              (row) => row.category === 'data',
            )?.days;
            if (!built.engine || days === null || days === undefined) return;
            await built.engine.runtime.prune({
              olderThan: new Date(Date.now() - days * DAY_MS),
            });
          },
        });
      }
      const engine = new ProcessEngine(
        database,
        registry,
        new DocumentChain(registry),
        audit,
        () =>
          container.has(approvalGateToken)
            ? container.resolve(approvalGateToken)
            : NO_APPROVAL,
        (token) => container.resolve(token),
        {
          ...(this.jobs ? { dispatcher: this.jobs } : {}),
          ...(logger ? { logger } : {}),
          work: () =>
            container.has(workGateToken)
              ? container.resolve(workGateToken)
              : undefined,
          posting: () =>
            container.has(postingGateToken)
              ? container.resolve(postingGateToken)
              : undefined,
        },
      );
      built.engine = engine;
      return engine;
    });
  }

  override async boot(): Promise<void> {
    const container = this.app.container;
    const engine = container.resolve(processEngineToken);
    this.releases.push(
      container
        .resolve(documentRegistryToken)
        .subscribe((type) => engine.register(type)),
    );
    if (container.has(authorizationToken)) {
      const authz = container.resolve(authorizationToken);
      authz.ui.sections.add({
        name: 'erp2.process',
        title: appText('process.permissions.section'),
        parent: 'administration',
      });
      authz.settings.add({
        id: PROCESS_SETTINGS.id,
        title: appText('process.permissions.process'),
        actions: PROCESS_SETTINGS.actions.map((name) => ({
          name,
          title: appText(`process.permissions.actions.${name}`),
        })),
      });
      authz.ui.place(
        { type: 'settings', id: PROCESS_SETTINGS.id },
        { section: 'erp2.process' },
      );
    }
    if (container.has(auditServiceToken))
      container.resolve(auditServiceToken).registerObjectType({
        type: 'process.parameters',
        subsystem: SETTINGS_SUBSYSTEM,
        module: 'process',
      });
  }

  override async start(): Promise<void> {
    if (!this.jobs) return;
    const container = this.app.container;
    // Starting the jobs takes back the runs an earlier process left queued, which reads the lifecycle tables at once —
    // unlike the other providers, whose start only schedules work. On a database `202611211800_create_process` has
    // not reached yet (a first start before `db apply`, an application root without this application's migrations)
    // there are no runs to take back and nothing could queue one, so the jobs stay closed instead of failing the start;
    // the next start after the migration recovers as usual.
    if (
      !(await container
        .resolve(databaseManagerToken)
        .collections()
        .get(LIFECYCLE_EFFECT_RUNS))
    ) {
      if (container.has(loggingToken))
        container
          .resolve(loggingToken)
          .getLogger('process')
          .warn(
            `Collection "${LIFECYCLE_EFFECT_RUNS}" does not exist; the process jobs are not started until the database is migrated.`,
          );
      return;
    }
    // After every provider booted: the types registered so far have their lifecycles, and runs an earlier process
    // left queued are taken back.
    // Set before: a start that fails part-way still has its executors shut down, as it always had.
    this.jobsStarted = true;
    await this.jobs.start(container.resolve(processEngineToken).runtime);
  }

  override async shutdown(): Promise<void> {
    for (const release of this.releases.splice(0)) release();
    if (this.jobsStarted) await this.jobs?.shutdown();
    this.jobsStarted = false;
  }
}
