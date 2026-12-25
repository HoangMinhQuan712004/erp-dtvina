import { join } from 'node:path';

import { statfs } from 'node:fs/promises';

import { jobsRedisInspectorToken } from '@erp2/app-plugin-jobs-redis/server';
import {
  describeNotificationTemplateChannel,
  notificationServiceToken,
  notificationTemplateRegistryToken,
  type NotificationConfigInput,
} from '@nocobase/app-plugin-notification/server';
import { webPushServiceToken } from '@nocobase/app-plugin-notification-web-push/server';
import type { Application } from '@nocobase/app-server/application';
import { driveManagerToken } from '@nocobase/app-server/drive';
import { i18nToken } from '@nocobase/app-server/i18n';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { loggingToken } from '@nocobase/app-server/logging';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import type { ScheduleExecutor } from '@nocobase/jobs';
import { ServiceProvider, type ServiceToken } from '@nocobase/service-provider';

import { channelsOf } from '../approval/notify.js';
import { noticeOutboxToken } from '../approval/outbox.js';
import { ATTACHMENT_DISK } from '../documents/attachments.js';
import { notificationSettingsToken } from '../notification-settings/service.js';
import {
  SystemNotifier,
  systemTemplateDefinitions,
  type SystemNotice,
} from '../system-status/notify.js';
import {
  CHECK_EVERY_MS,
  SystemStatusService,
  systemStatusServiceToken,
  type Alert,
} from '../system-status/service.js';
import {
  createErrorCounter,
  errorCounterToken,
  type ErrorCounter,
} from '../system-status/error-counter.js';
import {
  CpuMeter,
  readDatabaseFacts,
  readMemoryPercent,
  type DatabaseFacts,
} from '../system-status/metrics.js';
import { readOverview } from '../system-status/overview.js';
import { SampleRecorder, type Collectors } from '../system-status/recorder.js';
import { SampleStore } from '../system-status/samples.js';
import { SLOT_MS } from '../system-status/series.js';
import { createChecks, createReaders } from '../system-status/sources.js';
import { userAdminServiceToken } from '../users/admin.js';
import { closeApiKeyUsage } from '../security/api-key-usage.js';

/**
 * System settings › Tình trạng hệ thống (docs/design/cai-dat-gon.md, mục 5; `.agents/rules/system-status.md`): the six
 * checks, the ten minute job and its notices to the system administrators. Reading the page takes the permission of the
 * background jobs page (`settings:jobs.backend` read), so no role needs a new grant.
 */
export default class SystemStatusProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/system-status';
  private readonly releases: (() => void)[] = [];
  private schedule?: ScheduleExecutor;
  private notifier?: SystemNotifier;
  private counter?: ErrorCounter;
  private recorder?: SampleRecorder;

  private optional<T>(token: ServiceToken<T>): T | undefined {
    const container = this.app.container;
    return container.has(token) ? container.resolve(token) : undefined;
  }

  private logger() {
    const logger = this.optional(loggingToken)?.getLogger('system-status');
    return logger
      ? {
          warn: (bindings: object, message: string) =>
            logger.warn(bindings, message),
        }
      : undefined;
  }

  private systemNotifier(): SystemNotifier {
    const config = this.app.config;
    const logger = this.logger();
    const { inbox, push } = channelsOf(
      config.get<NotificationConfigInput>('notification'),
    );
    this.notifier ??= new SystemNotifier({
      notifications: () => this.optional(notificationServiceToken),
      i18n: () => this.optional(i18nToken),
      settings: () => this.optional(notificationSettingsToken),
      locale:
        config.get<{ defaultLocale?: string }>('i18n')?.defaultLocale ??
        'en-US',
      ...(inbox ? { inbox } : {}),
      ...(push ? { push } : {}),
      webPush: () => this.optional(webPushServiceToken),
      basePath:
        config.get<{ publicBasePath?: string }>('app')?.publicBasePath ?? '',
      ...(logger ? { logger } : {}),
    });
    return this.notifier;
  }

  /** One notice per system administrator, written with the change that raised it (the notice outbox). */
  private async announce(tx: DatabaseConnection, alert: Alert): Promise<void> {
    const people =
      (await this.optional(userAdminServiceToken)?.administratorRecipients(
        tx,
      )) ?? [];
    const notices: SystemNotice[] = people.map((person) => ({
      key: `system-status:${alert.check.key}:${alert.event}:${alert.version}:${person.id}`,
      userId: person.id,
      event: alert.event,
      check: alert.check.key,
    }));
    if (!notices.length) return;
    const outbox = this.optional(noticeOutboxToken);
    if (outbox)
      await outbox.write(
        tx,
        'systemStatus',
        `systemStatus:${alert.check.key}`,
        notices,
      );
    else
      tx.afterCommit(async () => {
        await this.systemNotifier().deliver(notices);
      });
  }

  /** One counter for the process: it is what the 5xx middleware adds to and the checks and the job read. */
  private errorCounter(): ErrorCounter {
    const logger = this.logger();
    this.counter ??= createErrorCounter(
      this.app.config.get('jobs'),
      process.env,
      (error) =>
        logger?.warn({ error: error.message }, 'system status error counter'),
      join(process.cwd(), 'storage', 'system-status-errors.json'),
    );
    return this.counter;
  }

  override register(): void {
    const container = this.app.container;
    const config = this.app.config;
    // The middleware (`serverErrorCountMiddleware`) asks for it on the first 5xx, the checks and the job when they run.
    container.singleton(errorCounterToken, () => this.errorCounter());
    container.singleton(systemStatusServiceToken, () => {
      const database = container.resolve(databaseManagerToken);
      const logger = this.logger();
      const store = new SampleStore(database);
      const cpu = new CpuMeter();
      const drive = () =>
        config.get<{
          default?: string;
          disks?: { local?: { location?: string } };
        }>('drive');
      const sources = {
        connection: () => database.connection(),
        notification: () => config.get('notification'),
        mailers: () => config.get('mailers'),
        jobs: () => config.get('jobs'),
        inspector: () => this.optional(jobsRedisInspectorToken),
        disk: () =>
          container
            .resolve(driveManagerToken)
            .use(drive()?.default || ATTACHMENT_DISK),
        // The file system disk's directory is the application's storage directory.
        storagePath: () => drive()?.disks?.local?.location ?? process.cwd(),
      };
      const metrics = {
        recent: (
          series: Parameters<SampleStore['recent']>[0],
          since: number,
          now: number,
        ) => store.recent(series, since, now),
        memory: () => readMemoryPercent(),
        cpu: () => cpu.read(),
        database: () => readDatabaseFacts(database.connection()),
        errors: this.errorCounter(),
      };
      this.recorder = new SampleRecorder({
        store,
        collectors: this.collectors(sources, metrics),
        ...(logger ? { logger } : {}),
      });
      return new SystemStatusService({
        database,
        checks: createChecks({ ...sources, metrics }),
        announce: (tx, alert) => this.announce(tx, alert),
        samples: store,
        errors: metrics.errors,
        overview: () => {
          const readers = createReaders(sources);
          return readOverview({
            connection: () => database.connection(),
            inspector: sources.inspector,
            storagePath: sources.storagePath,
            database: metrics.database,
            countMail: (status) =>
              readers.countDeliveries(status, 24 * 3_600_000),
            jobsFailed: async () => {
              const facts = await readers.jobsFacts();
              return facts.mode === 'redis' ? facts.failed : undefined;
            },
            recipients: async () =>
              (await this.optional(
                userAdminServiceToken,
              )?.administratorRecipients()) ?? [],
          });
        },
        ...(logger ? { logger } : {}),
      });
    });
  }

  /** What the five minute job reads for each row of the chart (docs/design/tinh-trang-2.md, mục 2). */
  private collectors(
    sources: Parameters<typeof createReaders>[0],
    metrics: {
      cpu: () => Promise<number | undefined>;
      database: () => Promise<DatabaseFacts>;
      errors: ErrorCounter;
    },
  ): Collectors {
    const readers = createReaders(sources);
    // One database read serves the two rows it feeds.
    let databaseOf: { slot: number; facts: Promise<DatabaseFacts> } | undefined;
    const databaseFacts = (slot: number) => {
      if (databaseOf?.slot !== slot)
        databaseOf = { slot, facts: metrics.database() };
      return databaseOf.facts;
    };
    return {
      disk: async () => {
        const stats = await statfs(sources.storagePath());
        return stats.blocks > 0
          ? (1 - stats.bavail / stats.blocks) * 100
          : undefined;
      },
      ram: () => readMemoryPercent(),
      cpu: () => metrics.cpu(),
      dbSize: async (slot) => (await databaseFacts(slot)).sizeMb,
      dbConnections: async (slot) =>
        (await databaseFacts(slot)).connectionsPercent,
      // The five minutes that ended at the slot.
      errors: (slot) => metrics.errors.count(slot - SLOT_MS, slot),
      jobsFailed: async () => {
        const facts = await readers.jobsFacts(SLOT_MS);
        return facts.mode === 'redis' ? facts.failed : undefined;
      },
      emailFailed: async () => await readers.countDeliveries('failed', SLOT_MS),
      // The probes of the two checks, as 1 (passed) or 0 (did not): the hourly strips of the page.
      storageOk: async () => {
        try {
          return (await createChecks(sources).storage()).level === 'ok' ? 1 : 0;
        } catch {
          return 0;
        }
      },
      aiOk: async () =>
        (await createChecks(sources).ai()).level === 'ok' ? 1 : 0,
      backup: async () => {
        const row = await sources
          .connection()
          .query.selectFrom('systemBackupRuns')
          .select(['finishedAt', 'ok', 'sizeBytes'])
          .where('id', '=', 'latest')
          .executeTakeFirst<Record<string, unknown>>();
        if (!row?.finishedAt) return undefined;
        const ok = row.ok === true || row.ok === 1 || row.ok === '1';
        return {
          at: new Date(row.finishedAt as string | number).getTime(),
          value: ok ? Number(row.sizeBytes ?? 0) / 1024 ** 2 : -1,
        };
      },
    };
  }

  override boot(): Promise<void> {
    const outbox = this.optional(noticeOutboxToken);
    if (outbox)
      this.releases.push(
        outbox.register('systemStatus', (notices) =>
          this.systemNotifier().deliver(
            notices as unknown as readonly SystemNotice[],
          ),
        ),
      );
    const registry = this.optional(notificationTemplateRegistryToken);
    if (registry) {
      const notification =
        this.app.config.get<NotificationConfigInput>('notification');
      const names = channelsOf(notification);
      const channels = () =>
        [names.inbox, names.push]
          .filter((name): name is string => !!name)
          .map((name) =>
            describeNotificationTemplateChannel(notification, name),
          );
      for (const definition of systemTemplateDefinitions(
        this.systemNotifier(),
        channels,
      ))
        this.releases.push(registry.register(definition));
    }
    return Promise.resolve();
  }

  override async start(): Promise<void> {
    const executors = this.optional(jobExecutorServiceToken);
    if (!executors) return;
    const service = this.app.container.resolve(systemStatusServiceToken);
    const schedule = executors.getScheduleExecutor('erp2.system-status');
    await schedule.addJob({
      name: 'system-status-check',
      options: { every: CHECK_EVERY_MS },
      payload: {},
      execute: async () => {
        await service.tick();
      },
    });
    // The numbers of the chart, one slot at a time. The schedule runs it in one process only; a second run of the same
    // slot writes nothing new (the primary key of the table).
    await schedule.addJob({
      name: 'system-status-samples',
      options: { every: SLOT_MS },
      payload: {},
      execute: async () => {
        await this.recorder?.run(Date.now());
      },
    });
    await schedule.setup();
    this.schedule = schedule;
  }

  override async shutdown(): Promise<void> {
    for (const release of this.releases.splice(0)) release();
    await this.schedule?.shutdown();
    this.schedule = undefined;
    await this.counter?.close();
    this.counter = undefined;
    // The per-key call counter of the API key pages shares the same Redis; closed with the other counter.
    await closeApiKeyUsage();
  }
}
