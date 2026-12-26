import { accountingServiceToken } from '../accounting/service.js';
import { readSettings } from '../accounting/settings.js';
import { controllers } from '../sales/credit-detail.js';
import { creditKey, orderOverLimit } from '../sales/credit-override.js';
import { userAdministrationServiceToken } from '@nocobase/app-plugin-authentication/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import {
  describeNotificationTemplateChannel,
  notificationServiceToken,
  notificationTemplateRegistryToken,
  type NotificationConfigInput,
} from '@nocobase/app-plugin-notification/server';
import { webPushServiceToken } from '@nocobase/app-plugin-notification-web-push/server';
import type { Application } from '@nocobase/app-server/application';
import type { AppIdentityConfig } from '@nocobase/app-server/config';
import { i18nToken } from '@nocobase/app-server/i18n';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { loggingToken } from '@nocobase/app-server/logging';
import { databaseManagerToken } from '@nocobase/db';
import { Job, type JobExecutor } from '@nocobase/jobs';
import { ServiceProvider } from '@nocobase/service-provider';

import { featuresServiceToken } from '../features/service.js';
import {
  ApprovalNotifier,
  channelsOf,
  PUSH_HOOK,
  templateDefinitions,
} from '../approval/notify.js';
import { NoticeOutbox, noticeOutboxToken } from '../approval/outbox.js';
import {
  ProcessDesignService,
  processDesignServiceToken,
} from '../approval/design.js';
import { ApprovalService, approvalServiceToken } from '../approval/service.js';
import { SETTINGS_SUBSYSTEM } from '../audit/modules.js';
import { auditServiceToken } from '../audit/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { organizationServiceToken } from '../organization/service.js';
import { notificationSettingsToken } from '../notification-settings/service.js';
import { approvalGateToken } from '../process/approval.js';
import { processEngineToken } from '../process/engine.js';

const SWEEP_MS = 60_000;
/** The job of one notice outbox row (perf-background.md, B1). */
const NOTICE_JOB = 'erp2/notice-fanout';

/**
 * The approval engine (build-plan.md, phase 9; docs/design/approval.md): the service behind the process's
 * `ApprovalGate`, its notices on the configured in-app, web push and email channels, their scenarios in the template
 * directory, and the sweep of reminders, deadlines, unsent notices and delegations starting, every minute.
 */
export default class ApprovalProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/approval';
  private readonly releases: (() => void)[] = [];
  private schedule?: { shutdown(): Promise<void> };
  private noticeJobs?: JobExecutor;
  private noticeSchedule?: { shutdown(): Promise<void> };

  override register(): void {
    const container = this.app.container;
    const config = this.app.config;
    // The notice outbox of approvals, work and comments; its jobs run on the notification jobs backend.
    container.singleton(noticeOutboxToken, () => {
      const logger = container.has(loggingToken)
        ? container.resolve(loggingToken).getLogger('notice-outbox')
        : undefined;
      return new NoticeOutbox({
        database: container.resolve(databaseManagerToken),
        ...(logger
          ? {
              logger: {
                info: (bindings: object, message: string) =>
                  logger.info(bindings, message),
                warn: (bindings: object, message: string) =>
                  logger.warn(bindings, message),
              },
            }
          : {}),
      });
    });
    container.singleton(approvalServiceToken, () => {
      const app = config.get<AppIdentityConfig>('app');
      const logger = container.has(loggingToken)
        ? container.resolve(loggingToken).getLogger('approval')
        : undefined;
      const notifier = new ApprovalNotifier({
        notifications: () =>
          container.has(notificationServiceToken)
            ? container.resolve(notificationServiceToken)
            : undefined,
        webPush: () =>
          container.has(webPushServiceToken)
            ? container.resolve(webPushServiceToken)
            : undefined,
        users: () =>
          container.has(userAdministrationServiceToken)
            ? container.resolve(userAdministrationServiceToken)
            : undefined,
        i18n: () =>
          container.has(i18nToken) ? container.resolve(i18nToken) : undefined,
        settings: () =>
          container.has(notificationSettingsToken)
            ? container.resolve(notificationSettingsToken)
            : undefined,
        channels: channelsOf(
          config.get<NotificationConfigInput>('notification'),
        ),
        basePath: app?.publicBasePath ?? '',
        ...(app?.publicOrigin ? { publicOrigin: app.publicOrigin } : {}),
        locale:
          config.get<{ defaultLocale?: string }>('i18n')?.defaultLocale ??
          'en-US',
        ...(logger
          ? {
              logger: {
                warn: (bindings: object, message: string) =>
                  logger.warn(bindings, message),
                info: (bindings: object, message: string) =>
                  logger.info(bindings, message),
              },
            }
          : {}),
      });
      return new ApprovalService({
        closedTypes: async () =>
          (await container.resolve(featuresServiceToken).closed()).types,
        database: container.resolve(databaseManagerToken),
        registry: container.resolve(documentRegistryToken),
        organization: () => container.resolve(organizationServiceToken),
        authz: () => container.resolve(authorizationToken),
        users: () =>
          container.has(userAdministrationServiceToken)
            ? container.resolve(userAdministrationServiceToken)
            : undefined,
        audit: () =>
          container.has(auditServiceToken)
            ? container.resolve(auditServiceToken)
            : undefined,
        engine: () => container.resolve(processEngineToken),
        beforeApproved: (tx, type, id, submitterId) =>
          container
            .resolve(documentServiceToken)
            .runBeforeFlowApproval(tx, type, id, submitterId),
        credit: {
          holders: async () => {
            const connection = container
              .resolve(databaseManagerToken)
              .connection();
            const ids = await container
              .resolve(accountingServiceToken)
              .holdersOf(
                creditKey((await readSettings(connection)).creditController),
              );
            return {
              ids: new Set(ids),
              people: await controllers(connection, ids),
            };
          },
          over: (orderId) =>
            orderOverLimit(
              container.resolve(databaseManagerToken).connection(),
              orderId,
            ),
        },
        notifier,
        outbox: container.resolve(noticeOutboxToken),
      });
    });
    container.singleton(
      processDesignServiceToken,
      () =>
        new ProcessDesignService({
          database: container.resolve(databaseManagerToken),
          registry: container.resolve(documentRegistryToken),
          approvals: () => container.resolve(approvalServiceToken),
          organization: () => container.resolve(organizationServiceToken),
          users: () =>
            container.has(userAdministrationServiceToken)
              ? container.resolve(userAdministrationServiceToken)
              : undefined,
        }),
    );
    container.singleton(approvalGateToken, () =>
      container.resolve(approvalServiceToken),
    );
  }

  override async boot(): Promise<void> {
    const container = this.app.container;
    const service = container.resolve(approvalServiceToken);
    const notifier = service.notifier;
    this.releases.push(
      container
        .resolve(noticeOutboxToken)
        .register('approval', (notices) => service.deliverQueued(notices)),
    );
    const notification =
      this.app.config.get<NotificationConfigInput>('notification');
    // A task notice is pushed only while it is still the recipient's to decide; other notices always.
    if (container.has(webPushServiceToken))
      this.releases.push(
        container
          .resolve(webPushServiceToken)
          .beforeSend(PUSH_HOOK, async (input) => {
            const context = input.message.beforeSend?.context as
              { taskId?: string; userId?: string } | undefined;
            if (!context?.taskId) return {};
            return (await service.stillPending(
              context.taskId,
              input.device.userId,
            ))
              ? {}
              : false;
          }),
      );
    if (container.has(notificationTemplateRegistryToken)) {
      const registry = container.resolve(notificationTemplateRegistryToken);
      const names = notifier.channels;
      // Only the channels a kind is built for, so the directory no longer lists email for "được duyệt".
      const channels = (built: readonly ('inbox' | 'push' | 'email')[]) =>
        built
          .map((channel) => names[channel])
          .filter((name): name is string => !!name)
          .map((name) =>
            describeNotificationTemplateChannel(notification, name),
          );
      for (const definition of templateDefinitions(notifier, channels))
        this.releases.push(registry.register(definition));
    }
    // Only a derived boolean reaches the browser (notification-management.ts does the same for invitations).
    this.app.config.mergeDefaults({
      client: {
        notificationTemplates: { approvalConfigured: notifier.configured },
      },
    });
    if (container.has(auditServiceToken)) {
      const audit = container.resolve(auditServiceToken);
      for (const type of ['approval.flow', 'approval.delegation'])
        audit.registerObjectType({
          type,
          subsystem: SETTINGS_SUBSYSTEM,
          module: 'process',
        });
    }
  }

  override async start(): Promise<void> {
    const container = this.app.container;
    if (!container.has(jobExecutorServiceToken)) return;
    const service = container.resolve(approvalServiceToken);
    const schedule = container
      .resolve(jobExecutorServiceToken)
      .getScheduleExecutor('erp2.approval');
    await schedule.addJob({
      name: 'approval-sweep',
      options: { every: SWEEP_MS },
      payload: {},
      execute: async () => {
        await service.sweep();
      },
    });
    await schedule.setup();
    this.schedule = schedule;
    await this.startOutbox();
  }

  /**
   * One job per outbox row, on the backend `notification.outboxJobs` names (a few at a time, so the rows' queries leave
   * room in the pool for requests and Deliveries), else the Deliveries' (`notification.jobs`), else `jobs.default`;
   * and a sweep every minute for rows whose job never ran. Every process registers the job, so any process may send
   * any row.
   */
  private async startOutbox(): Promise<void> {
    const container = this.app.container;
    const outbox = container.resolve(noticeOutboxToken);
    const executors = container.resolve(jobExecutorServiceToken);
    const backend = outboxJobsOf(
      this.app.config.get<OutboxJobsConfig>('notification'),
    );
    const jobs = executors.getJobExecutor('erp2.notices', backend);
    const NoticeFanoutJob = createNoticeJob(outbox);
    jobs.registerJob(NoticeFanoutJob);
    await jobs.setup();
    this.noticeJobs = jobs;
    outbox.useDispatcher(async (id) => {
      await jobs.addJob(new NoticeFanoutJob({ id }));
    }, backend);
    const schedule = executors.getScheduleExecutor('erp2.notices');
    await schedule.addJob({
      name: 'notice-outbox-sweep',
      options: { every: SWEEP_MS },
      payload: {},
      execute: async () => {
        await outbox.sweep();
      },
    });
    await schedule.setup();
    this.noticeSchedule = schedule;
  }

  override async shutdown(): Promise<void> {
    for (const release of this.releases.splice(0)) release();
    if (this.app.container.has(noticeOutboxToken))
      this.app.container.resolve(noticeOutboxToken).useDispatcher(undefined);
    await this.schedule?.shutdown();
    this.schedule = undefined;
    await this.noticeSchedule?.shutdown();
    this.noticeSchedule = undefined;
    await this.noticeJobs?.shutdown();
    this.noticeJobs = undefined;
  }
}

/** The application's keys in the `notification` section: where the Deliveries and the notice outbox jobs run. */
export interface OutboxJobsConfig {
  readonly jobs?: string;
  readonly outboxJobs?: string;
}

/** The jobs configuration of the notice outbox: its own when named, else the Deliveries', else `jobs.default`. */
export function outboxJobsOf(
  notification: OutboxJobsConfig | undefined,
): string | undefined {
  return notification?.outboxJobs ?? notification?.jobs;
}

/** One notice outbox row by id; the outbox is captured by closure (a job is rebuilt from its payload). */
function createNoticeJob(outbox: NoticeOutbox) {
  return class NoticeFanoutJob extends Job<{ id: string }> {
    public static readonly jobName: string = NOTICE_JOB;

    public async execute(): Promise<void> {
      await outbox.run(this.payload.id);
    }
  };
}
