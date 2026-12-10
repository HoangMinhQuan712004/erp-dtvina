import type { Application } from '@nocobase/app-server/application';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { databaseManagerToken } from '@nocobase/db';
import type { ScheduleExecutor } from '@nocobase/jobs';
import { ServiceProvider } from '@nocobase/service-provider';

import {
  reportRunServiceToken,
  ReportRunService,
} from '../accounting/financial/runs.js';
import {
  createSourceRegistry,
  reportSourceRegistryToken,
  type CustomSource,
} from '../accounting/financial/sources.js';
import {
  ACCOUNT_CATEGORY_DECLARED,
  ACCOUNT_CATEGORY_TYPE,
  categoryRules,
  TEMPLATE_DECLARED,
  TEMPLATE_TYPE,
  templateRules,
} from '../accounting/financial/template.js';
import {
  FS_SOURCES,
  TT99_SOURCES,
} from '../accounting/financial/tt99-sources.js';
import { noteMovement, noteRelatedLoan } from '../accounting/notes/note-source.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * B16 part 1: the report source register with the nine TT99 sources, the catalogs of account categories and report templates with
 * their rules, and the service of saved runs with its sweep (a run that waits or whose process died is taken by whichever process
 * sweeps next) and its yearly purge. Comes after the accounting provider: the categories are named by the accounts.
 */
export default class AccountingFinancialProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/accounting-financial';
  private readonly releases: (() => void)[] = [];
  private job: ScheduleExecutor | undefined;

  override register(): void {
    const container = this.app.container;
    container.singleton(reportSourceRegistryToken, () => {
      const registry = createSourceRegistry();
      for (const source of TT99_SOURCES) registry.add(source);
      // The neutral names of the same nine sources (Circular 133 and every later regime use these).
      for (const source of FS_SOURCES) registry.add(source);
      // The movement of accounts by number, for the figures of the Thuyết minh (B09).
      registry.add(noteMovement as unknown as CustomSource<never>);
      registry.add(noteRelatedLoan as unknown as CustomSource<never>);
      return registry;
    });
    container.singleton(
      reportRunServiceToken,
      () =>
        new ReportRunService(
          () => container.resolve(databaseManagerToken).connection(),
          () => container.resolve(reportSourceRegistryToken),
          () => container.resolve(documentRegistryToken),
        ),
    );
  }

  override async boot(): Promise<void> {
    const container = this.app.container;
    const registry = container.resolve(documentRegistryToken);
    const documents = container.resolve(documentServiceToken);
    this.releases.push(
      registry.add(ACCOUNT_CATEGORY_DECLARED),
      registry.add(TEMPLATE_DECLARED),
      documents.useRules(ACCOUNT_CATEGORY_TYPE, categoryRules()),
      documents.useRules(
        TEMPLATE_TYPE,
        templateRules(container.resolve(reportSourceRegistryToken)),
      ),
    );
    const runs = container.resolve(reportRunServiceToken);
    this.job = container
      .resolve(jobExecutorServiceToken)
      .getScheduleExecutor('erp2.accounting-financial-runs');
    await this.job.addJob({
      name: 'sweep',
      options: { every: 60_000 },
      payload: {},
      execute: async () => {
        await runs.sweep();
      },
    });
    await this.job.addJob({
      name: 'purge',
      options: { every: DAY_MS },
      payload: {},
      execute: async () => {
        await runs.purge();
      },
    });
    await this.job.setup();
  }

  override async shutdown(): Promise<void> {
    await this.job?.shutdown();
    for (const release of this.releases.splice(0).reverse()) release();
  }
}
