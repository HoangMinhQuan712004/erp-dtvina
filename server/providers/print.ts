import { booksOff } from '../features/company-access.js';
import { withoutBookAccounts } from '../features/stock-views.js';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { driveManagerToken } from '@nocobase/app-server/drive';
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

import { featuresServiceToken } from '../features/service.js';
import { reportRunServiceToken } from '../accounting/financial/runs.js';
import {
  companyFramework,
  ensureFrameworkSeeded,
} from '../accounting/financial/statutory.js';
import { reportSourceRegistryToken } from '../accounting/financial/sources.js';
import { statutoryTemplateName } from '../accounting/financial/template.js';
import { accountingReportServiceToken } from '../accounting/reports/service.js';
import { SETTINGS_SUBSYSTEM } from '../audit/modules.js';
import { auditServiceToken } from '../audit/service.js';
import { NoteService } from '../accounting/notes/note-service.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { CarboneRenderer, printWarmAlways } from '../print/renderer.js';
import {
  PRINT_ACCESS,
  PrintService,
  printServiceToken,
  type PrintActor,
  type ReportEngine,
  type StockBookReader,
} from '../print/service.js';
import { buyingJournal } from '../accounting/reports/buying-journal.js';
import {
  fxBookContext,
  fxBookKeys,
  readFxBook,
  type FxBookFilters,
} from '../accounting/reports/fx-books.js';
import { bookDetail, bookSummary } from '../stock/reports-books.js';
import { reachFor } from '../stock/reports-reach.js';
import { APP_NAMESPACE, appText } from './audit.js';

const JOB_NAME = 'erp2/print-run';
const SWEEP_MS = 60 * 60 * 1000;

void APP_NAMESPACE;

/**
 * Printing by template (`.agents/rules/print.md`): the service, the jobs that run a print of many records or of a big report
 * in the background, the hourly sweep of old runs, the settings item "Mẫu in" with its two actions (`manage`, `print`,
 * granted to nobody by default) and the audit place of the settings.
 */
export default class PrintProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/print';
  private jobs?: JobExecutor;
  private runJob?: ReturnType<typeof createRunJob>;
  private schedule?: ScheduleExecutor;
  private started = false;
  private readonly pending: string[] = [];

  override register(): void {
    const container = this.app.container;
    container.singleton(printServiceToken, () => {
      const logger = container.has(loggingToken)
        ? container.resolve(loggingToken).getLogger('print')
        : undefined;
      const reports = (): ReportEngine | undefined => {
        if (!container.has(reportRunServiceToken)) return undefined;
        const runs = container.resolve(reportRunServiceToken);
        const database = container.resolve(databaseManagerToken);
        return {
          compute: (report, template, filters) =>
            runs.compute(report, template, filters),
          templateName: statutoryTemplateName,
          ensureSeeded: (framework = 'tt99') =>
            ensureFrameworkSeeded(database.connection(), framework),
          // The Thuyết minh (B09) to print: the same service as the screen's, so the figures are the screen's.
          noteView: (id: string) =>
            new NoteService({
              connection: () => database.connection(),
              registry: () => container.resolve(reportSourceRegistryToken),
              audit: () =>
                container.has(auditServiceToken)
                  ? container.resolve(auditServiceToken)
                  : undefined,
            }).view(id),
          ...(container.has(accountingReportServiceToken)
            ? {
                buyingJournal: async (filters: {
                  from: string;
                  to: string;
                  supplier?: string | undefined;
                }) =>
                  buyingJournal(
                    await container
                      .resolve(accountingReportServiceToken)
                      .context(),
                    filters,
                    1,
                    { allPages: true },
                  ),
                foreignBooks: async (
                  kind: 'party' | 'payment',
                  filters: FxBookFilters,
                ) => {
                  const ctx = await container
                    .resolve(accountingReportServiceToken)
                    .context();
                  const { companyCurrency } = await fxBookContext(ctx);
                  const keys = await fxBookKeys(ctx, kind, filters);
                  const books = [];
                  for (const key of keys)
                    books.push(await readFxBook(ctx, key, filters));
                  return { books, companyCurrency };
                },
                trialBalance: (filters: Record<string, unknown>) =>
                  container.resolve(accountingReportServiceToken).trialBalance({
                    ...(typeof filters.fromFiscalYear === 'string'
                      ? { fiscalYear: filters.fromFiscalYear }
                      : {}),
                    ...(typeof filters.periodStartDate === 'string'
                      ? { from: filters.periodStartDate }
                      : {}),
                    ...(typeof filters.periodEndDate === 'string'
                      ? { to: filters.periodEndDate }
                      : {}),
                  }),
              }
            : {}),
        };
      };
      // The stock books (K3): read as the person, with the items and warehouses their view scope reaches, the way the screens read them.
      const stockBooks = (): StockBookReader => {
        const database = container.resolve(databaseManagerToken);
        const readerOf = async (actor: PrintActor) =>
          reachFor(container.resolve(documentServiceToken), {
            authz: actor.authz,
            userId: actor.userId,
          });
        const text = (value: unknown): string =>
          typeof value === 'string' ? value : '';
        return {
          book: async (actor, filters) => {
            const reach = await readerOf(actor);
            if (!reach) return undefined;
            const book = await bookDetail(database.connection(), {
              item: text(filters.item),
              warehouse: text(filters.warehouse),
              from: text(filters.from),
              to: text(filters.to),
              reach,
            });
            // The printed form keeps its columns and leaves the account numbers empty.
            return (await booksOff(this.app))
              ? withoutBookAccounts(book)
              : book;
          },
          summary: async (actor, filters) => {
            const reach = await readerOf(actor);
            if (!reach) return undefined;
            return bookSummary(database.connection(), {
              account: text(filters.account) || undefined,
              warehouse: text(filters.warehouse) || undefined,
              from: text(filters.from),
              to: text(filters.to),
              everyAccount: await booksOff(this.app),
              reach,
            });
          },
        };
      };
      return new PrintService({
        stockBooks,
        closed: async () => container.resolve(featuresServiceToken).closed(),
        database: container.resolve(databaseManagerToken),
        registry: container.resolve(documentRegistryToken),
        documents: () => container.resolve(documentServiceToken),
        audit: () =>
          container.has(auditServiceToken)
            ? container.resolve(auditServiceToken)
            : undefined,
        renderer: new CarboneRenderer({
          concurrency: 1,
          timeoutMs: Number(process.env.PRINT_CONVERT_TIMEOUT_MS) || 60_000,
        }),
        disk: () => container.resolve(driveManagerToken).use(),
        reports,
        framework: () =>
          companyFramework(
            container.resolve(databaseManagerToken).connection(),
          ),
        authorization: () =>
          container.has(authorizationToken)
            ? container.resolve(authorizationToken)
            : undefined,
        dispatch: (runId) => this.dispatch(runId),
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

  /** Queues the run on the jobs service; before it started, or without it, runs it in this process. */
  private async dispatch(runId: string): Promise<void> {
    if (this.jobs && this.started) {
      await this.jobs.addJob(new this.runJob!({ runId }));
      return;
    }
    if (this.app.container.has(jobExecutorServiceToken) && !this.started) {
      this.pending.push(runId);
      return;
    }
    void this.app.container.resolve(printServiceToken).runNow(runId);
  }

  override async boot(): Promise<void> {
    const container = this.app.container;
    if (container.has(authorizationToken)) {
      const authz = container.resolve(authorizationToken);
      authz.ui.sections.add({
        name: 'erp2.print',
        title: appText('print.permissions.section'),
        parent: 'administration',
      });
      authz.settings.add({
        id: PRINT_ACCESS.id,
        title: appText('print.permissions.settings'),
        actions: PRINT_ACCESS.actions.map((name) => ({
          name,
          title: appText(`print.permissions.actions.${name}`),
        })),
      });
      authz.ui.place(
        { type: 'settings', id: PRINT_ACCESS.id },
        { section: 'erp2.print' },
      );
    }
    if (container.has(auditServiceToken)) {
      const audit = container.resolve(auditServiceToken);
      for (const type of ['print.template', 'print.settings', 'print.report'])
        audit.registerObjectType({
          type,
          subsystem: SETTINGS_SUBSYSTEM,
          module: 'print',
        });
    }
  }

  override async start(): Promise<void> {
    const container = this.app.container;
    const service = container.resolve(printServiceToken);
    // The templates the application ships are added at once, so the first screen already lists them.
    void service.seed();
    // The built application starts LibreOffice now and keeps it (renderer.ts, `printWarmAlways`): the first print is quick.
    if (printWarmAlways()) service.prime();
    if (!container.has(jobExecutorServiceToken)) {
      this.started = true;
      return;
    }
    const executors = container.resolve(jobExecutorServiceToken);
    this.jobs = executors.getJobExecutor('erp2.print');
    this.runJob = createRunJob(service);
    this.jobs.registerJob(this.runJob);
    await this.jobs.setup();
    this.schedule = executors.getScheduleExecutor('erp2.print');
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
    for (const runId of this.pending.splice(0)) await this.dispatch(runId);
  }

  override async shutdown(): Promise<void> {
    // LibreOffice, oosplash and the Python bridge are detached children kept warm in production; left running they hold
    // the process open after the application stopped, so `docker stop` waited for SIGKILL.
    if (this.app.container.has(printServiceToken))
      this.app.container.resolve(printServiceToken).stop();
    await this.schedule?.shutdown();
    await this.jobs?.shutdown();
  }
}

/** One print run, by id, with the service captured by closure; running it again is harmless (`PrintService.runNow`). */
function createRunJob(service: PrintService) {
  return class PrintRunJob extends Job<{ runId: string }> {
    public static readonly jobName: string = JOB_NAME;

    public async execute({
      reportProgress,
    }: JobExecutionContext): Promise<void> {
      await service.runNow(this.payload.runId, (percent) => {
        void reportProgress(percent);
      });
    }
  };
}
