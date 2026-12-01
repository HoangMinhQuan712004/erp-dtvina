import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import {
  describeNotificationTemplateChannel,
  notificationServiceToken,
  notificationTemplateRegistryToken,
  type NotificationConfigInput,
} from '@nocobase/app-plugin-notification/server';
import type { Application } from '@nocobase/app-server/application';
import { i18nToken } from '@nocobase/app-server/i18n';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import {
  realtimeServiceToken,
  type RealtimeUserTopic,
} from '@nocobase/app-server/realtime';
import { loggingToken } from '@nocobase/app-server/logging';
import { databaseManagerToken } from '@nocobase/db';
import { Job, type JobExecutor, type ScheduleExecutor } from '@nocobase/jobs';
import { ServiceProvider } from '@nocobase/service-provider';

import { JOURNAL_QUEUEABLE } from '../accounting/journal-types.js';
import { channelsOf } from '../approval/notify.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import {
  SubmissionNotifier,
  SUBMISSION_ENDED_TOPIC,
  SubmissionQueueService,
  submissionQueueServiceToken,
  type SubmissionRealtimeNotice,
  submissionTemplateDefinitions,
} from '../documents/submission-queue.js';
import { notificationSettingsToken } from '../notification-settings/service.js';
import { NUMBERING_TIME_ZONE } from '../numbering/service.js';
import { APP_NAMESPACE } from './audit.js';

const JOB_NAME = 'erp2/submission-queue';

/**
 * Frappe's Submission Queue for the documents ERPNext submits and cancels in the background (`submission_queue.py`;
 * `server/documents/submission-queue.ts`): the service, its job on the jobs service and the Inbox notices of how a request ended.
 * Before the jobs service started, or without one, the request runs in this process.
 */
export default class SubmissionQueueProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/submission-queue';
  private jobs?: JobExecutor;
  private job?: ReturnType<typeof createJob>;
  private started = false;
  private notifier?: SubmissionNotifier;
  private clearJob?: ScheduleExecutor;
  private ended?: RealtimeUserTopic<SubmissionRealtimeNotice>;
  private readonly pending: string[] = [];
  private readonly releases: (() => void)[] = [];

  override register(): void {
    const container = this.app.container;
    container.singleton(submissionQueueServiceToken, () => {
      const config = this.app.config;
      const logger = container.has(loggingToken)
        ? container.resolve(loggingToken).getLogger('submission-queue')
        : undefined;
      const locale =
        config.get<{ defaultLocale?: string }>('i18n')?.defaultLocale ??
        'vi-VN';
      const translator = async (wanted: string) => {
        if (!container.has(i18nToken)) return (key: string) => key;
        const i18n = container.resolve(i18nToken);
        await i18n.ensureLocaleLoaded(wanted);
        const t = i18n.i18n.getFixedT(wanted, APP_NAMESPACE);
        return (key: string, variables?: Record<string, string>) =>
          String(
            t(key, {
              ...(variables ?? {}),
              interpolation: { escapeValue: false },
            }),
          );
      };
      const inbox = channelsOf(
        config.get<NotificationConfigInput>('notification'),
      ).inbox;
      this.notifier = new SubmissionNotifier({
        notifications: () =>
          container.has(notificationServiceToken)
            ? container.resolve(notificationServiceToken)
            : undefined,
        ...(inbox ? { inbox } : {}),
        locale,
        translator,
        settings: () =>
          container.has(notificationSettingsToken)
            ? container.resolve(notificationSettingsToken)
            : undefined,
      });
      const notifier = this.notifier;
      return new SubmissionQueueService({
        database: container.resolve(databaseManagerToken),
        registry: () => container.resolve(documentRegistryToken),
        documents: () => container.resolve(documentServiceToken),
        authorization: () =>
          container.has(authorizationToken)
            ? container.resolve(authorizationToken)
            : undefined,
        dispatch: (queueId) => this.dispatch(queueId),
        notify: (notice) => notifier.send(notice),
        publish: async (userId, notice) => {
          if (!this.ended) return false;
          await this.ended.publishFor(userId, notice);
          return true;
        },
        translator,
        locale,
        ...(logger
          ? {
              logger: {
                error: (bindings: object, message: string) =>
                  logger.error(bindings, message),
              },
            }
          : {}),
      });
    });
  }

  /** Queues the request on the jobs service; before it started, or without one, runs it in this process. */
  private async dispatch(queueId: string): Promise<void> {
    if (this.jobs && this.started) {
      await this.jobs.addJob(new this.job!({ queueId }));
      return;
    }
    if (this.app.container.has(jobExecutorServiceToken) && !this.started) {
      this.pending.push(queueId);
      return;
    }
    void this.app.container.resolve(submissionQueueServiceToken).run(queueId);
  }

  override async boot(): Promise<void> {
    const container = this.app.container;
    const service = container.resolve(submissionQueueServiceToken);
    service.register(JOURNAL_QUEUEABLE);
    // `check_if_locked`: a document whose request waits in the queue is not changed by anyone but the job.
    this.releases.push(
      container
        .resolve(documentServiceToken)
        .useLockGuard((typeKey, id) => service.assertUnlocked(typeKey, id)),
    );
    // `frappe.publish_realtime('msgprint', ..., user=enqueued_by)`: the topic of the person who clicked.
    if (container.has(realtimeServiceToken)) {
      const realtime = container.resolve(realtimeServiceToken);
      this.ended = realtime.defineTopic<SubmissionRealtimeNotice, 'user'>(
        SUBMISSION_ENDED_TOPIC,
        { audience: 'user' },
      );
    }
    if (container.has(notificationTemplateRegistryToken) && this.notifier) {
      const notification =
        this.app.config.get<NotificationConfigInput>('notification');
      const inbox = channelsOf(notification).inbox;
      const registry = container.resolve(notificationTemplateRegistryToken);
      for (const definition of submissionTemplateDefinitions(
        this.notifier,
        () =>
          inbox
            ? [describeNotificationTemplateChannel(notification, inbox)]
            : [],
      ))
        this.releases.push(registry.register(definition));
    }
  }

  override async start(): Promise<void> {
    const container = this.app.container;
    if (!container.has(jobExecutorServiceToken)) {
      this.started = true;
      return;
    }
    const service = container.resolve(submissionQueueServiceToken);
    // `clear_old_logs` with seven days (`hooks.py:647`): one run for the whole deployment (the job executor), once a day; a run that
    // finds nothing old deletes nothing, so a second one is harmless.
    this.clearJob = container
      .resolve(jobExecutorServiceToken)
      .getScheduleExecutor('erp2.submission-queue-clear');
    await this.clearJob.addJob({
      name: 'clear',
      options: { cron: '30 3 * * *', tz: NUMBERING_TIME_ZONE },
      payload: {},
      execute: async () => {
        await service.clearOld();
      },
    });
    await this.clearJob.setup();
    this.jobs = container
      .resolve(jobExecutorServiceToken)
      .getJobExecutor('erp2.submission-queue');
    this.job = createJob(service);
    this.jobs.registerJob(this.job);
    await this.jobs.setup();
    this.started = true;
    for (const queueId of this.pending.splice(0)) await this.dispatch(queueId);
  }

  override async shutdown(): Promise<void> {
    for (const release of this.releases.splice(0)) release();
    this.ended?.close();
    this.ended = undefined;
    await this.jobs?.shutdown();
    await this.clearJob?.shutdown();
  }
}

/** One request by its id, the service captured by closure (a job is rebuilt from its payload on every attempt); running it again is harmless. */
function createJob(service: SubmissionQueueService) {
  return class SubmissionQueueJob extends Job<{ queueId: string }> {
    public static readonly jobName: string = JOB_NAME;

    public async execute(): Promise<void> {
      await service.run(this.payload.queueId);
    }
  };
}
