import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { databaseManagerToken } from '@nocobase/db';
import type { ScheduleExecutor } from '@nocobase/jobs';
import { ServiceProvider } from '@nocobase/service-provider';

import { unlessOff } from '../features/jobs.js';
import { accountingMailerToken } from '../accounting/accounting-mail.js';
import { runDeferredJob } from '../accounting/deferred-auto.js';
import {
  DeferredBooking,
  deferredBookingToken,
} from '../accounting/deferred-booking.js';
import {
  processDeferredOnStep,
  processDeferredRules,
} from '../accounting/deferred-rules.js';
import {
  PROCESS_DEFERRED,
  createProcessDeferredType,
} from '../accounting/deferred-types.js';
import { postingServiceToken } from '../accounting/posting.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { userAdminServiceToken } from '../users/admin.js';
import { NUMBERING_TIME_ZONE } from '../numbering/service.js';

/**
 * Registers deferred revenue and expense (B19, docs/design/accounting-fields/gd3-ngan-sach-phan-bo.md 3): the document type Process
 * Deferred Accounting with its rules and its approval and cancellation, the booking service, and the hourly job that makes the runs of the
 * months that have ended. It comes after the budget provider (the booking goes through the budget check of the posting path).
 */
export default class AccountingDeferredProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/accounting-deferred';
  private readonly releases: (() => void)[] = [];
  private job: ScheduleExecutor | undefined;

  override register(): void {
    const container = this.app.container;
    container.singleton(
      deferredBookingToken,
      () =>
        new DeferredBooking({
          posting: () => container.resolve(postingServiceToken),
          documents: () => container.resolve(documentServiceToken),
          callerFor: (userId) => this.callerFor(userId),
        }),
    );
  }

  private callerFor(userId: string) {
    const container = this.app.container;
    return userId && container.has(authorizationToken)
      ? {
          authz: container
            .resolve(authorizationToken)
            .for({ principal: { type: 'user' as const, id: userId } }),
          userId,
        }
      : undefined;
  }

  override boot(): Promise<void> {
    const container = this.app.container;
    const registry = container.resolve(documentRegistryToken);
    const documents = container.resolve(documentServiceToken);
    const deps = {
      booking: () => container.resolve(deferredBookingToken),
      connection: () => container.resolve(databaseManagerToken).connection(),
      mailer: () => container.resolve(accountingMailerToken),
      administrators: () => container.resolve(userAdminServiceToken).administratorRecipients(),
    };
    this.releases.push(
      registry.add(createProcessDeferredType(processDeferredOnStep(deps))),
      documents.useRules(PROCESS_DEFERRED, processDeferredRules()),
    );
    return Promise.resolve();
  }

  override async start(): Promise<void> {
    const container = this.app.container;
    if (!container.has(jobExecutorServiceToken)) return;
    const executor = container.resolve(jobExecutorServiceToken);
    // B19 3.5: every hour of the 1st of the month (`monthly_long`), the run of the month that ended; the document of the month is the claim.
    this.job = executor.getScheduleExecutor('erp2.accounting-deferred');
    await this.job.addJob({
      name: 'book',
      options: { cron: '35 * * * *', tz: NUMBERING_TIME_ZONE },
      payload: {},
      execute: unlessOff(this.app.container, 'deferred', async () => {
        await runDeferredJob({
          database: () => container.resolve(databaseManagerToken).connection(),
          documents: () => container.resolve(documentServiceToken),
          callerFor: (userId) => this.callerFor(userId),
        });
      }),
    });
    await this.job.setup();
  }

  override async shutdown(): Promise<void> {
    await this.job?.shutdown();
    for (const release of this.releases.splice(0).reverse()) release();
  }
}
