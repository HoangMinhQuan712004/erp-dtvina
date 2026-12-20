import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { loggingToken } from '@nocobase/app-server/logging';
import { databaseManagerToken } from '@nocobase/db';
import { Job, type JobExecutor } from '@nocobase/jobs';
import { ServiceProvider } from '@nocobase/service-provider';

import { documentServiceToken } from '../documents/service.js';
import { makeVariants } from '../stock/variant-make.js';
import {
  copyToVariants,
  useVariantJobs,
  type VariantJobPayload,
} from '../stock/variant-queue.js';

const JOB_NAME = 'erp2/stock-variants';

/** Lets other jobs and the event loop run between two variants. */
const yieldNow = (): Promise<void> =>
  new Promise((resolve) => setImmediate(resolve));

/**
 * Variants made or changed in the background (`server/stock/variant-queue.ts`): ten or more new ones, and a template's change that
 * reaches more than thirty. The run is the person's own (their identity is kept in the job and their grants are read again), and
 * running it twice changes nothing more, so a crashed process's job may be replayed by any process.
 */
export default class StockVariantsProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/stock-variants';
  private jobs?: JobExecutor;
  private job?: ReturnType<typeof createJob>;
  private started = false;
  private readonly pending: VariantJobPayload[] = [];

  private async run(payload: VariantJobPayload): Promise<void> {
    const container = this.app.container;
    const database = () =>
      container.resolve(databaseManagerToken).connection();
    if (payload.kind === 'update') {
      await copyToVariants(
        database(),
        payload.templateId,
        payload.changed,
        yieldNow,
      );
      return;
    }
    const authorization = container.has(authorizationToken)
      ? container.resolve(authorizationToken)
      : undefined;
    if (!authorization) throw new Error('The run has no identity to run with.');
    const caller = {
      authz: authorization.for({
        principal: { ...payload.identity.principal },
        ...(payload.identity.subjects
          ? { subjects: [...payload.identity.subjects] }
          : {}),
      }),
      userId: payload.userId,
    };
    const result = await makeVariants(
      {
        database,
        documents: () => container.resolve(documentServiceToken),
      },
      caller,
      payload.templateId,
      payload.combinations,
      yieldNow,
    );
    if (container.has(loggingToken))
      container
        .resolve(loggingToken)
        .getLogger('stock-variants')
        .info(
          {
            templateId: payload.templateId,
            created: result.created.length,
            existing: result.existing.length,
          },
          'Variants made',
        );
  }

  private async dispatch(payload: VariantJobPayload): Promise<void> {
    if (this.jobs && this.started) {
      await this.jobs.addJob(new this.job!(payload));
      return;
    }
    if (this.app.container.has(jobExecutorServiceToken) && !this.started) {
      this.pending.push(payload);
      return;
    }
    // No jobs service: the run goes on in this process, after the answer.
    void this.run(payload).catch((error: unknown) => {
      if (this.app.container.has(loggingToken))
        this.app.container
          .resolve(loggingToken)
          .getLogger('stock-variants')
          .error(
            { error: error instanceof Error ? error.message : String(error) },
            'Variants run failed',
          );
    });
  }

  override boot(): Promise<void> {
    useVariantJobs({ enqueue: (payload) => this.dispatch(payload) });
    return Promise.resolve();
  }

  override async start(): Promise<void> {
    const container = this.app.container;
    if (!container.has(jobExecutorServiceToken)) return;
    this.jobs = container
      .resolve(jobExecutorServiceToken)
      .getJobExecutor('erp2.stock-variants');
    this.job = createJob((payload) => this.run(payload));
    this.jobs.registerJob(this.job);
    await this.jobs.setup();
    this.started = true;
    for (const payload of this.pending.splice(0)) await this.dispatch(payload);
  }

  override async shutdown(): Promise<void> {
    useVariantJobs(undefined);
    await this.jobs?.shutdown();
  }
}

/** One run by its payload, the work captured by closure (a job is rebuilt from its payload on every attempt). */
function createJob(run: (payload: VariantJobPayload) => Promise<void>) {
  return class StockVariantsJob extends Job<VariantJobPayload> {
    public static readonly jobName: string = JOB_NAME;

    public async execute(): Promise<void> {
      await run(this.payload);
    }
  };
}
