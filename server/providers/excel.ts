import type { Knex } from 'knex';
import { partyReach } from '../documents/party-reach.js';
import { booksOff, shortEntry } from '../features/company-access.js';
import { featuresServiceToken } from '../features/service.js';
import { withSizedStreams } from '../shared/sized-stream-disk.js';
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
import { driveManagerToken } from '@nocobase/app-server/drive';
import { i18nToken } from '@nocobase/app-server/i18n';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { loggingToken } from '@nocobase/app-server/logging';
import { databaseManagerToken } from '@nocobase/db';
import {
  Job,
  type JobExecutionContext,
  type JobExecutor,
  type ScheduleExecutor,
} from '@nocobase/jobs';
import { ServiceProvider } from '@nocobase/service-provider';

import { readCompany } from '../accounting/company.js';
import { todayOf } from '../accounting/invoice-build.js';

import { reportRunServiceToken } from '../accounting/financial/runs.js';
import { reportSourceRegistryToken } from '../accounting/financial/sources.js';
import { NoteService } from '../accounting/notes/note-service.js';
import { statutoryFor } from '../accounting/financial/statutory.js';
import { assetReportWorkbook } from '../assets/reports-excel.js';
import { stockReportWorkbook } from '../stock/reports-excel.js';
import { payablesWorkbook } from '../purchasing/payables-export.js';
import { purchaseReportWorkbook } from '../purchasing/buying-reports-export.js';
import {
  receivablesWorkbook,
  receivableVisibility,
} from '../sales/receivables-export.js';
import { returnsWorkbook } from '../purchasing/return-export.js';
import { salesReturnsWorkbook } from '../sales/return-export.js';
import { salesReturnAccess } from '../sales/return-list.js';
import { payableAccess, reportAccess } from '../purchasing/visibility.js';
import { AccountingReportExporter } from '../accounting/reports/export.js';
import { CarboneRenderer } from '../print/renderer.js';
import { accountingReportServiceToken } from '../accounting/reports/service.js';
import { channelsOf } from '../approval/notify.js';
import { SETTINGS_SUBSYSTEM } from '../audit/modules.js';
import { auditServiceToken } from '../audit/service.js';
import { notificationSettingsToken } from '../notification-settings/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { excelTemplateDefinitions, ExcelNotifier } from '../excel/notify.js';
import {
  EXCEL_SETTINGS,
  ExcelService,
  excelServiceToken,
  type Translate,
} from '../excel/service.js';
import { numberingServiceToken } from '../numbering/service.js';
import { organizationServiceToken } from '../organization/service.js';
import { APP_NAMESPACE, appText } from './audit.js';

/** The converter the report PDFs share: one conversion at a time in this process. */
let pdfRenderer: CarboneRenderer | undefined;

const JOB_NAME = 'erp2/excel-task';
const SWEEP_MS = 60 * 60 * 1000;

/**
 * Excel import and export (build-plan.md, phase 12; `.agents/rules/import-export.md`): the service, its background
 * task on the jobs service, the hourly sweep of old previews and files, the Inbox notices and the settings item
 * "Nhập và xuất Excel" (history of everyone, undo of anyone's import, the row limit).
 */
export default class ExcelProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/excel';
  private jobs?: JobExecutor;
  private taskJob?: ReturnType<typeof createExcelTaskJob>;
  private schedule?: ScheduleExecutor;
  private started = false;
  /** Tasks queued before the jobs service started (or without one): run in this process. */
  private readonly pending: string[] = [];
  private readonly releases: (() => void)[] = [];

  override register(): void {
    const container = this.app.container;
    container.singleton(excelServiceToken, () => {
      const config = this.app.config;
      const logger = container.has(loggingToken)
        ? container.resolve(loggingToken).getLogger('excel')
        : undefined;
      const locale =
        config.get<{ defaultLocale?: string }>('i18n')?.defaultLocale ??
        'vi-VN';
      const translator = async (wanted: string): Promise<Translate> => {
        if (!container.has(i18nToken)) return (key) => key;
        const i18n = container.resolve(i18nToken);
        await i18n.ensureLocaleLoaded(wanted);
        const t = i18n.i18n.getFixedT(wanted, APP_NAMESPACE);
        return (key, variables) =>
          String(
            t(key, {
              ...(variables ?? {}),
              interpolation: { escapeValue: false },
            }),
          );
      };
      const notifier = new ExcelNotifier({
        notifications: () =>
          container.has(notificationServiceToken)
            ? container.resolve(notificationServiceToken)
            : undefined,
        ...(channelsOf(config.get<NotificationConfigInput>('notification'))
          .inbox
          ? {
              inbox: channelsOf(
                config.get<NotificationConfigInput>('notification'),
              ).inbox,
            }
          : {}),
        ...(channelsOf(config.get<NotificationConfigInput>('notification')).push
          ? {
              push: channelsOf(
                config.get<NotificationConfigInput>('notification'),
              ).push,
            }
          : {}),
        webPush: () =>
          container.has(webPushServiceToken)
            ? container.resolve(webPushServiceToken)
            : undefined,
        basePath:
          config.get<{ publicBasePath?: string }>('app')?.publicBasePath ?? '',
        locale,
        translator,
        settings: () =>
          container.has(notificationSettingsToken)
            ? container.resolve(notificationSettingsToken)
            : undefined,
      });
      this.notifier = notifier;
      return new ExcelService({
        closed: async () => container.resolve(featuresServiceToken).closed(),
        database: container.resolve(databaseManagerToken),
        registry: container.resolve(documentRegistryToken),
        documents: () => container.resolve(documentServiceToken),
        authorization: () =>
          container.has(authorizationToken)
            ? container.resolve(authorizationToken)
            : undefined,
        audit: () =>
          container.has(auditServiceToken)
            ? container.resolve(auditServiceToken)
            : undefined,
        users: () =>
          container.has(userAdministrationServiceToken)
            ? container.resolve(userAdministrationServiceToken)
            : undefined,
        organization: () => container.resolve(organizationServiceToken),
        payables: async (request, caller) =>
          payablesWorkbook(
            container.resolve(databaseManagerToken).connection(),
            request,
            await payableAccess(
              container.resolve(documentServiceToken),
              container.resolve(documentRegistryToken),
              caller,
            ),
            await partyReach(
              container.resolve(databaseManagerToken).connection(),
              container.resolve(documentServiceToken),
              caller,
              'supplier',
            ),
          ),
        receivables: async (request, caller) =>
          receivablesWorkbook(
            container.resolve(databaseManagerToken).connection(),
            request,
            await receivableVisibility(
              container.resolve(documentServiceToken),
              container.resolve(documentRegistryToken),
              caller,
            ),
            await partyReach(
              container.resolve(databaseManagerToken).connection(),
              container.resolve(documentServiceToken),
              caller,
              'customer',
            ),
          ),
        returns: async (request, caller) =>
          returnsWorkbook(
            container.resolve(databaseManagerToken).connection(),
            request,
            await payableAccess(
              container.resolve(documentServiceToken),
              container.resolve(documentRegistryToken),
              caller,
            ),
          ),
        salesReturns: async (request, caller) =>
          salesReturnsWorkbook(
            container.resolve(databaseManagerToken).connection(),
            container.resolve(documentServiceToken),
            caller,
            await salesReturnAccess(
              container.resolve(documentServiceToken),
              container.resolve(documentRegistryToken),
              caller,
            ),
            request,
          ),
        purchaseReport: async (request, caller) => {
          const connection = container
            .resolve(databaseManagerToken)
            .connection();
          return purchaseReportWorkbook(
            connection,
            request,
            await reportAccess(
              container.resolve(documentServiceToken),
              container.resolve(documentRegistryToken),
              caller,
            ),
            {
              today: todayOf(),
              companyCurrency: (await readCompany(connection)).defaultCurrency,
            },
          );
        },
        stockReport: async (request, money) =>
          stockReportWorkbook(
            container.resolve(databaseManagerToken).connection(),
            request.report,
            request.filters,
            {
              items: request.reach.items ? new Set(request.reach.items) : null,
              warehouses: request.reach.warehouses
                ? new Set(request.reach.warehouses)
                : null,
            },
            request.language,
            await booksOff(this.app),
            money,
          ),
        assetReport: async (request) =>
          assetReportWorkbook(
            await container
              .resolve(databaseManagerToken)
              .connection()
              .client<Knex>(),
            request.report,
            request.filters,
            request.language,
            await shortEntry(this.app),
          ),
        reports: () =>
          container.has(accountingReportServiceToken) &&
          container.has(reportRunServiceToken)
            ? new AccountingReportExporter({
                service: () => container.resolve(accountingReportServiceToken),
                compute: (report, template, filters) =>
                  container
                    .resolve(reportRunServiceToken)
                    .compute(report, template, filters),
                // The set of the company's regime is added the first time one is asked for, as the statement routes do.
                statutory: (report, method, framework) =>
                  statutoryFor(
                    container.resolve(databaseManagerToken).connection(),
                    report,
                    method,
                    framework,
                  ),
                connection: () =>
                  container.resolve(databaseManagerToken).connection(),
                registry: () => container.resolve(documentRegistryToken),
                note: (id) =>
                  new NoteService({
                    connection: () =>
                      container.resolve(databaseManagerToken).connection(),
                    registry: () =>
                      container.resolve(reportSourceRegistryToken),
                    audit: () =>
                      container.has(auditServiceToken)
                        ? container.resolve(auditServiceToken)
                        : undefined,
                  }).view(id),
                ledgerTypes: () =>
                  container
                    .resolve(documentRegistryToken)
                    .list()
                    .filter((type) => type.accounting)
                    .map((type) => ({
                      key: type.key,
                      collection: type.collection,
                    })),
              })
            : undefined,
        toPdf: async (bytes) => {
          // One converter for the process: one conversion at a time (the 8 GB dev machine, print.md).
          pdfRenderer ??= new CarboneRenderer({
            concurrency: 1,
            timeoutMs: Number(process.env.PRINT_CONVERT_TIMEOUT_MS) || 60_000,
          });
          return pdfRenderer.toPdf(bytes, 'xlsx');
        },
        numbering: () =>
          container.has(numberingServiceToken)
            ? container.resolve(numberingServiceToken)
            : undefined,
        // An object store needs a body's length up front: a stream is spooled to a file first (sized-stream-disk.ts).
        disk: () =>
          withSizedStreams(container.resolve(driveManagerToken).use()),
        translator,
        dispatch: (taskId) => this.dispatch(taskId),
        notify: (notice) => notifier.send(notice),
        defaultLocale: locale,
        ...(logger
          ? {
              logger: {
                warn: (bindings: object, message: string) =>
                  logger.warn(bindings, message),
                error: (bindings: object, message: string) =>
                  logger.error(bindings, message),
              },
            }
          : {}),
      });
    });
  }

  private notifier?: ExcelNotifier;

  /** Queues the task on the jobs service; before it started, or without it, runs it in this process. */
  private async dispatch(taskId: string): Promise<void> {
    if (this.jobs && this.started) {
      await this.jobs.addJob(new this.taskJob!({ taskId }));
      return;
    }
    if (this.app.container.has(jobExecutorServiceToken) && !this.started) {
      this.pending.push(taskId);
      return;
    }
    void this.app.container.resolve(excelServiceToken).run(taskId);
  }

  override async boot(): Promise<void> {
    const container = this.app.container;
    const service = container.resolve(excelServiceToken);
    if (container.has(authorizationToken)) {
      const authz = container.resolve(authorizationToken);
      authz.ui.sections.add({
        name: 'erp2.excel',
        title: appText('excel.permissions.section'),
        parent: 'administration',
      });
      authz.settings.add({
        id: EXCEL_SETTINGS.id,
        title: appText('excel.permissions.settings'),
        actions: EXCEL_SETTINGS.actions.map((name) => ({
          name,
          title: appText(`excel.permissions.actions.${name}`),
        })),
      });
      authz.ui.place(
        { type: 'settings', id: EXCEL_SETTINGS.id },
        { section: 'erp2.excel' },
      );
    }
    if (container.has(auditServiceToken))
      container.resolve(auditServiceToken).registerObjectType({
        type: 'excel.settings',
        subsystem: SETTINGS_SUBSYSTEM,
        module: 'excel',
      });
    if (container.has(notificationTemplateRegistryToken) && this.notifier) {
      const notifier = this.notifier;
      const notification =
        this.app.config.get<NotificationConfigInput>('notification');
      const names = channelsOf(notification);
      const registry = container.resolve(notificationTemplateRegistryToken);
      for (const definition of excelTemplateDefinitions(notifier, () =>
        [names.inbox, names.push]
          .filter((name): name is string => !!name)
          .map((name) =>
            describeNotificationTemplateChannel(notification, name),
          ),
      ))
        this.releases.push(registry.register(definition));
    }
    void service;
  }

  override async start(): Promise<void> {
    const container = this.app.container;
    if (!container.has(jobExecutorServiceToken)) {
      this.started = true;
      return;
    }
    const service = container.resolve(excelServiceToken);
    const executors = container.resolve(jobExecutorServiceToken);
    this.jobs = executors.getJobExecutor('erp2.excel');
    this.taskJob = createExcelTaskJob(service);
    this.jobs.registerJob(this.taskJob);
    await this.jobs.setup();
    this.schedule = executors.getScheduleExecutor('erp2.excel');
    await this.schedule.addJob({
      name: 'sweep',
      options: { every: SWEEP_MS },
      payload: {},
      execute: async () => {
        await service.sweep();
      },
    });
    await this.schedule.setup();
    this.started = true;
    for (const taskId of this.pending.splice(0)) await this.dispatch(taskId);
  }

  override async shutdown(): Promise<void> {
    for (const release of this.releases.splice(0)) release();
    await this.schedule?.shutdown();
    await this.jobs?.shutdown();
  }
}

/**
 * One export, import or undo, by task id, with the service captured by closure (a job is rebuilt from its payload on
 * every attempt). Running a task again is harmless (`ExcelService.run`).
 */
function createExcelTaskJob(service: ExcelService) {
  return class ExcelTaskJob extends Job<{ taskId: string }> {
    public static readonly jobName: string = JOB_NAME;

    public async execute({
      reportProgress,
    }: JobExecutionContext): Promise<void> {
      await service.run(this.payload.taskId, (percent) =>
        reportProgress(percent),
      );
    }
  };
}
