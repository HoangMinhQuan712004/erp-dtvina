import type { Application } from '@nocobase/app-server/application';
import {
  authenticationToken,
  type AuthEnv,
} from '@nocobase/app-plugin-authentication';
import {
  repositoryIdempotencyToken,
  pruneMutationReceipts,
} from '@nocobase/app-server/router';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { databaseManagerToken } from '@nocobase/db';
import { ServiceProvider } from '@nocobase/service-provider';
import type { Context } from 'hono';
import type { ScheduleExecutor } from '@nocobase/jobs';
import type { DatabaseConnection } from '@nocobase/db';

/** Expired receipts removed per statement, and the longest one hourly pass may run before it leaves the rest. */
const PRUNE_BATCH = 1000;
const PRUNE_BUDGET_MS = 20_000;

/**
 * Removes expired receipts in batches until a batch comes back short (none left) or the pass has run `budgetMs`; the
 * next hour goes on from there. The event loop is given back between batches, so requests are not held behind it.
 * One batch of 500 an hour fell behind as soon as an hour wrote more than 500 receipts.
 */
export async function pruneExpiredReceipts(
  connection: DatabaseConnection,
  options: { readonly batch?: number; readonly budgetMs?: number } = {},
): Promise<number> {
  const batch = options.batch ?? PRUNE_BATCH;
  const deadline = Date.now() + (options.budgetMs ?? PRUNE_BUDGET_MS);
  let removed = 0;
  for (;;) {
    const count = await pruneMutationReceipts(connection, batch);
    removed += count;
    if (count < batch || Date.now() >= deadline) return removed;
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

/** Standard data writes require an operation key; custom HTTP actions opt in explicitly. */
export default class SubmissionProvider extends ServiceProvider<Application> {
  readonly name = 'app/submission';
  private cleanup?: ScheduleExecutor;
  override register(): void {
    this.app.container.singleton(repositoryIdempotencyToken, () => ({
      required: true,
      principal: async (context) => {
        const auth =
          (context as Context<AuthEnv>).get('auth') ??
          (await this.app.container
            .resolve(authenticationToken)
            .getSession(context.req.raw.headers, {
              disableRefresh: true,
              disableCookieCache: true,
            }));
        return auth && !auth.credential
          ? `${this.app.appName}:${auth.user.id}`
          : undefined;
      },
    }));
  }
  override async boot(): Promise<void> {
    if (
      !this.app.container.has(databaseManagerToken) ||
      !this.app.container.has(jobExecutorServiceToken)
    )
      return;
    const database = this.app.container.resolve(databaseManagerToken);
    this.cleanup = this.app.container
      .resolve(jobExecutorServiceToken)
      .getScheduleExecutor('app.mutation-receipts');
    await this.cleanup.addJob({
      name: 'prune',
      options: { every: 60 * 60 * 1000 },
      payload: {},
      execute: async () => {
        await pruneExpiredReceipts(database.connection());
      },
    });
    await this.cleanup.setup();
  }
  override async shutdown(): Promise<void> {
    await this.cleanup?.shutdown();
  }
}
