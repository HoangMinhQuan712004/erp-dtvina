import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { databaseManagerToken } from '@nocobase/db';
import type { ScheduleExecutor } from '@nocobase/jobs';
import { ServiceProvider } from '@nocobase/service-provider';

import { accountingServiceToken } from '../accounting/service.js';
import { StockClosingService } from '../stock/closing.js';
import {
  StockLedgerService,
  onRepostQueued,
  stockLedgerServiceToken,
} from '../stock/ledger.js';
import { RepostService } from '../stock/repost.js';
import { NUMBERING_TIME_ZONE } from '../numbering/service.js';
import { appText } from './audit.js';

/**
 * The stock core (docs/design/kho-fields/k1-loi.md, .agents/rules/stock.md): the ledger service, the closing voucher, the job that values
 * the ledger again and a sweep that takes up what a dead process left. The permission items are read for the ledger and the orders,
 * create/update for the closing vouchers; none is given to a role here (the administrator gives them in the role editor).
 */
export const STOCK_SETTINGS = [
  { id: 'stock.ledger', title: 'stockLedger', actions: ['read'] },
  { id: 'stock.repost', title: 'stockRepost', actions: ['read', 'update'] },
  { id: 'stock.closing', title: 'stockClosing', actions: ['read', 'create', 'update'] },
  { id: 'stock.warehouseTypes', title: 'warehouseTypes', actions: ['read', 'create', 'update'] },
] as const;

export default class StockProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/stock';
  private sweep: ScheduleExecutor | undefined;
  private repost: RepostService | undefined;

  private database() {
    return this.app.container.resolve(databaseManagerToken).connection();
  }

  override register(): void {
    const container = this.app.container;
    container.singleton(
      stockLedgerServiceToken,
      () =>
        new StockLedgerService({
          holdsRole: (userId, role) =>
            container.resolve(accountingServiceToken).holdsRole(userId, role),
        }),
    );
  }

  override boot(): Promise<void> {
    const container = this.app.container;
    this.repost = new RepostService({ database: () => this.database() });
    // An order queued in a transaction is run after it commits, by this process or any other that sweeps.
    onRepostQueued((tx) => {
      tx.afterCommit(() => {
        void this.repost?.runPending().catch(() => undefined);
      });
    });
    if (container.has(authorizationToken)) {
      const authz = container.resolve(authorizationToken);
      for (const item of STOCK_SETTINGS) {
        authz.settings.add({
          id: item.id,
          title: appText(`accounting.permissions.${item.title}`),
          actions: item.actions.map((name) => ({
            name,
            title: appText(`accounting.permissions.actions.${name}`),
          })),
        });
        authz.ui.place({ type: 'settings', id: item.id }, { section: 'erp2.accounting' });
      }
    }
    return Promise.resolve();
  }

  /** The service of the closing vouchers, made on demand; it holds no state. */
  closing(): StockClosingService {
    return new StockClosingService();
  }

  override async start(): Promise<void> {
    const container = this.app.container;
    if (!container.has(jobExecutorServiceToken)) return;
    const executor = container.resolve(jobExecutorServiceToken);
    // Every minute: orders still `Queued` (queued by a process that died, or outside the time slot) are run; the claim is one UPDATE,
    // so with two processes an order runs once.
    this.sweep = executor.getScheduleExecutor('erp2.stock-repost');
    await this.sweep.addJob({
      name: 'sweep',
      options: { cron: '* * * * *', tz: NUMBERING_TIME_ZONE },
      payload: {},
      execute: async () => {
        await this.repost?.runPending();
      },
    });
    await this.sweep.setup();
  }

  override async shutdown(): Promise<void> {
    onRepostQueued(undefined);
    await this.sweep?.shutdown();
  }
}
