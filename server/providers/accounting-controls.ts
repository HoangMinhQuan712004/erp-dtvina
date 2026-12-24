import { creditLimitApplies } from '../sales/invoice-chain.js';
import { isShortEntry } from '../features/short-entry.js';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { databaseManagerToken } from '@nocobase/db';
import {
  Job,
  type JobExecutionContext,
  type JobExecutor,
} from '@nocobase/jobs';
import { ServiceProvider } from '@nocobase/service-provider';

import {
  creditCrossing,
  creditLimitError,
  isCreditChecked,
  overdueCrossing,
  overdueLimitError,
} from '../accounting/credit-limit.js';
import { createBudgetGuards } from '../accounting/budget-check.js';
import { createAllocationGuards } from '../accounting/cost-center-allocation.js';
import { createDimensionGuards } from '../accounting/dimensions.js';
import { createFrozenGuards } from '../accounting/frozen.js';
import { createPeriodGuards } from '../accounting/period.js';
import { createPeriodClosingGuards } from '../accounting/period-closing.js';
import { useInvoicePostingHooks } from '../accounting/invoice-build.js';
import { todayOf } from '../accounting/invoice-build.js';
import {
  OPENING_ACCESS,
  OpeningInvoiceService,
  openingInvoiceServiceToken,
} from '../accounting/opening-invoices.js';
import { precisionOf } from '../accounting/posting-math.js';
import { postingServiceToken } from '../accounting/posting.js';
import { readCompany } from '../accounting/company.js';
import { text } from '../accounting/records.js';
import { readSettings } from '../accounting/settings.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { appText } from './audit.js';

const JOB_NAME = 'erp2/opening-invoices';

/**
 * The controls of B8 on the books: the frozen date (a guard of the posting path), the credit and overdue limits of a customer (a
 * hook after a sales invoice is approved) and the opening invoice tool (docs/design/accounting-plan.md, B8;
 * `.agents/rules/accounting.md`). It comes after the payments provider: it needs the posting service, the invoice types and the
 * document service, and runs after the invoice hooks of B7a.
 */
export default class AccountingControlsProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/accounting-controls';
  private readonly releases: (() => void)[] = [];
  private jobs?: JobExecutor;
  private runJob?: ReturnType<typeof createRunJob>;
  private started = false;
  /** Runs queued before the jobs service started: sent when it has. */
  private readonly pending: string[] = [];

  override register(): void {
    const container = this.app.container;
    container.singleton(
      openingInvoiceServiceToken,
      () =>
        new OpeningInvoiceService({
          database: () => container.resolve(databaseManagerToken).connection(),
          documents: () => container.resolve(documentServiceToken),
          callerFor: (identity, userId) => {
            if (!container.has(authorizationToken)) return undefined;
            return {
              authz: container.resolve(authorizationToken).for({
                principal: { ...identity.principal },
                ...(identity.subjects
                  ? { subjects: [...identity.subjects] }
                  : {}),
              }),
              userId,
            };
          },
          dispatch: (runId) => this.dispatch(runId),
        }),
    );
  }

  /** Queues the run on the jobs service; with none, or before it started, it is kept and sent, or run in this process. */
  private async dispatch(runId: string): Promise<void> {
    const container = this.app.container;
    if (this.jobs && this.started) {
      await this.jobs.addJob(new this.runJob!({ runId }));
      return;
    }
    if (container.has(jobExecutorServiceToken) && !this.started) {
      this.pending.push(runId);
      return;
    }
    void container
      .resolve(openingInvoiceServiceToken)
      .runQueued(runId)
      .catch(() => undefined);
  }

  override async boot(): Promise<void> {
    const container = this.app.container;
    const registry = container.resolve(documentRegistryToken);
    // The frozen date: a guard of the posting path, so it stops an approval and a cancellation of every type that posts.
    const posting = container.resolve(postingServiceToken);
    this.releases.push(
      posting.useGuards(
        // The frozen date, the closed accounting period (B10, `validate_accounting_period`) and the period closing voucher
        // (`validate_against_pcv`): one guard set, each slot filled by its own module.
        createPeriodGuards(
          createPeriodClosingGuards(
            createFrozenGuards(
              (type) =>
                registry.get(type)?.accounting?.postingDate ?? 'postingDate',
              // B11: the offsetting entries and the required dimensions (steps 2 and 9), the split by allocation (step 5a).
              // B18: the budget (step 1).
              createBudgetGuards(
                { registry: () => registry },
                createDimensionGuards(createAllocationGuards()),
              ),
            ),
          ),
        ),
      ),
    );
    // The credit limit and the overdue limit: after a sales invoice posted, in its transaction (sales_invoice.py:483-497).
    this.releases.push(
      useInvoicePostingHooks({
        afterPost: async (tx, invoice, spec, step) => {
          if (spec.kind !== 'sales' || !isCreditChecked(invoice)) return;
          const customer = text(invoice.customer);
          if (!customer) return;
          const name = text(invoice.customerName) ?? customer;
          const plan = step?.plan;
          const settings = plan?.settings ?? (await readSettings(tx));
          // sales_invoice.py `check_credit_limit`:718-737: an invoice billed in full from orders and notes is already inside what the customer
          // owes; the limit is checked at the invoice when a row has neither, or when the customer is let off at the order.
          if (
            !plan?.bypassCredit &&
            (await creditLimitApplies(
              tx,
              customer,
              await tx.query
                .selectFrom('salesInvoiceItems')
                .select(['salesOrder', 'deliveryNote'])
                .where('documentId', '=', String(invoice.id))
                .execute<Record<string, unknown>>(),
            ))
          ) {
            const company = await readCompany(tx);
            const crossing = await creditCrossing(
              tx,
              customer,
              precisionOf(company.defaultCurrency),
            );
            if (crossing)
              throw creditLimitError(name, crossing, await isShortEntry(tx));
          }
          if (!plan?.bypassOverdue) {
            const crossing = await overdueCrossing(
              tx,
              customer,
              todayOf(),
              settings.enableOverdueBillingThreshold,
            );
            if (crossing) throw overdueLimitError(name, customer, crossing);
          }
        },
      }),
    );
    if (container.has(authorizationToken)) {
      const authz = container.resolve(authorizationToken);
      authz.settings.add({
        id: OPENING_ACCESS.id,
        title: appText('accounting.permissions.openingInvoices'),
        actions: OPENING_ACCESS.actions.map((name) => ({
          name,
          title: appText(`accounting.permissions.actions.${name}`),
        })),
      });
      authz.ui.place(
        { type: 'settings', id: OPENING_ACCESS.id },
        { section: 'erp2.accounting' },
      );
    }
  }

  override async start(): Promise<void> {
    const container = this.app.container;
    if (!container.has(jobExecutorServiceToken)) {
      this.started = true;
      return;
    }
    const service = container.resolve(openingInvoiceServiceToken);
    // A run queued on the jobs service: any process may take it, and a run that is taken again carries on from the rows it
    // has a result for (`OpeningInvoiceService.runQueued`).
    this.jobs = container
      .resolve(jobExecutorServiceToken)
      .getJobExecutor('erp2.opening-invoices');
    this.runJob = createRunJob(service);
    this.jobs.registerJob(this.runJob);
    await this.jobs.setup();
    this.started = true;
    for (const runId of this.pending.splice(0)) await this.dispatch(runId);
  }

  override async shutdown(): Promise<void> {
    await this.jobs?.shutdown();
    // Newest first: the hook and the guard go before what they were installed on.
    for (const release of this.releases.splice(0).reverse()) release();
  }
}

/** One run, by id, with the service captured by closure (a job is rebuilt from its payload on every attempt). */
function createRunJob(service: OpeningInvoiceService) {
  return class OpeningInvoicesJob extends Job<{ runId: string }> {
    public static readonly jobName: string = JOB_NAME;

    public async execute({
      reportProgress,
    }: JobExecutionContext): Promise<void> {
      await service.runQueued(this.payload.runId, (percent) =>
        reportProgress(percent),
      );
    }
  };
}
