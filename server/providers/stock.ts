import { DocumentChain } from '../documents/chain.js';
import { syncRequestChain } from '../purchasing/request-chain.js';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { databaseManagerToken } from '@nocobase/db';
import type { ScheduleExecutor } from '@nocobase/jobs';
import { ServiceProvider } from '@nocobase/service-provider';

import { postingServiceToken } from '../accounting/posting.js';
import { accountingServiceToken } from '../accounting/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { unlessOff } from '../features/jobs.js';
import {
  afterCountStep,
  reconciliationVoucher,
  stockReconciliationComposer,
  stockReconciliationRules,
} from '../stock/count.js';
import {
  stockVoucherTypes,
  STOCK_ENTRY,
  STOCK_ENTRY_TYPE,
  STOCK_RECONCILIATION,
} from '../stock/documents.js';
import { stockEntryTypeRules } from '../stock/entry-types.js';
import {
  INSPECTED_KEYS,
  QUALITY_INSPECTION,
  qualityInspectionType,
} from '../stock/quality-documents.js';
import { assertInspected } from '../stock/quality-gate.js';
import { qualityInspectionRules, qualityStep } from '../stock/quality-rules.js';
import { serialNoRules } from '../stock/serial-rules.js';
import { itemAttributeRules } from '../stock/variants.js';
import {
  afterEntryStep,
  assertNoReceipts,
  entryVoucher,
  stockEntryComposer,
  stockEntryRules,
} from '../stock/entry.js';
import { registerStockVoucherType, useStockGlComposer } from '../stock/gl.js';
import { StockClosingService } from '../stock/closing.js';
import {
  StockLedgerService,
  onRepostQueued,
  stockLedgerServiceToken,
} from '../stock/ledger.js';
import { StockPeriodService } from '../stock/period.js';
import {
  registerClosingStep,
  STOCK_PERIOD_CLOSING,
  stockPeriodClosingRules,
  stockPeriodClosingType,
  StockPeriodClosingService,
} from '../stock/period-closing.js';
import { StockRatesService } from '../stock/rates.js';
import { RepostService } from '../stock/repost.js';
import {
  stockPeriodClosingServiceToken,
  stockPeriodServiceToken,
  stockRatesServiceToken,
} from '../stock/services.js';
import { auditServiceToken } from '../audit/service.js';
import { NUMBERING_TIME_ZONE } from '../numbering/service.js';
import { appText } from './audit.js';
import { processEngineToken } from '../process/engine.js';
import { entryRequestStep } from '../purchasing/request-links.js';
import { purchasingDeps } from '../purchasing/deps.js';

/**
 * The stock core (docs/design/kho-fields/k1-loi.md, .agents/rules/stock.md): the ledger service, the closing voucher, the job that values
 * the ledger again and a sweep that takes up what a dead process left. The permission items are read for the ledger and the orders,
 * create/update for the closing vouchers; none is given to a role here (the administrator gives them in the role editor).
 */
export const STOCK_SETTINGS = [
  { id: 'stock.ledger', title: 'stockLedger', actions: ['read'] },
  { id: 'stock.comparison', title: 'stockComparison', actions: ['read'] },
  { id: 'stock.repost', title: 'stockRepost', actions: ['read', 'update'] },
  {
    id: 'stock.closing',
    title: 'stockClosing',
    actions: ['read', 'create', 'update'],
  },
  {
    id: 'stock.warehouseTypes',
    title: 'warehouseTypes',
    actions: ['read', 'create', 'update'],
  },
  {
    id: 'stock.valuationPeriods',
    title: 'stockValuationPeriods',
    actions: ['read', 'update'],
  },
  {
    id: 'stock.retailMargins',
    title: 'stockRetailMargins',
    actions: ['read', 'create', 'update', 'delete'],
  },
  {
    id: 'stock.standardCosts',
    title: 'stockStandardCosts',
    actions: ['read', 'create', 'update', 'delete'],
  },
  {
    id: 'stock.periodClosing',
    title: 'stockPeriodClosing',
    actions: ['read', 'update'],
  },
  // Stock Settings; `accounting.settings` still works for it (server/routes/erp-settings.ts).
  { id: 'stock.settings', title: 'stockSettings', actions: ['read', 'update'] },
] as const;

export default class StockProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/stock';
  private sweep: ScheduleExecutor | undefined;
  private repost: RepostService | undefined;
  private readonly releases: (() => void)[] = [];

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
    const audit = () =>
      container.has(auditServiceToken)
        ? container.resolve(auditServiceToken)
        : undefined;
    const database = () => this.database();
    container.singleton(
      stockRatesServiceToken,
      () => new StockRatesService({ database, audit }),
    );
    container.singleton(
      stockPeriodClosingServiceToken,
      () =>
        new StockPeriodClosingService({
          database,
          onQueued: (tx) => {
            tx.afterCommit(() => {
              void container
                .resolve(stockPeriodClosingServiceToken)
                .runPending()
                .catch(() => undefined);
            });
          },
        }),
    );
    container.singleton(
      stockPeriodServiceToken,
      () =>
        new StockPeriodService({
          database,
          audit,
          repost: () => {
            if (!this.repost)
              throw new Error('The repost service is not started.');
            return this.repost;
          },
          onQueued: (tx) => {
            tx.afterCommit(() => {
              void container
                .resolve(stockPeriodServiceToken)
                .runPending()
                .catch(() => undefined);
            });
          },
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
    this.registerVouchers();
    if (container.has(authorizationToken)) {
      const authz = container.resolve(authorizationToken);
      // The stock items are under Kho on the role page, so switching Kế toán off leaves them there.
      authz.ui.sections.add({
        name: 'erp2.stock',
        title: appText('accounting.permissions.stockSection'),
        parent: 'administration',
      });
      for (const item of STOCK_SETTINGS) {
        authz.settings.add({
          id: item.id,
          title: appText(`accounting.permissions.${item.title}`),
          actions: item.actions.map((name) => ({
            name,
            title: appText(`accounting.permissions.actions.${name}`),
          })),
        });
        authz.ui.place(
          { type: 'settings', id: item.id },
          { section: 'erp2.stock' },
        );
      }
    }
    return Promise.resolve();
  }

  /** The stock entry, the count and the type of entry (K2s): their types, rules, the entries facing their stock accounts, their steps. */
  private registerVouchers(): void {
    const container = this.app.container;
    const registry = container.resolve(documentRegistryToken);
    const documents = container.resolve(documentServiceToken);
    const posting = container.resolve(postingServiceToken);
    const stock = container.resolve(stockLedgerServiceToken);
    const chain = new DocumentChain(registry);
    for (const type of stockVoucherTypes())
      this.releases.push(registry.add(type));
    this.releases.push(registry.add(stockPeriodClosingType()));
    // K57c: the quality inspection (closed with the `qualityInspection` switch) and the gate that holds a purchase receipt, a purchase
    // invoice that moves stock and a stock entry until their rows are inspected (quality-gate.ts). The gate is open while the switch is off.
    this.releases.push(registry.add(qualityInspectionType(qualityStep)));
    const gate =
      (type: string) =>
      async (_caller: unknown, step: { readonly id: string }) => {
        const db = this.database();
        if (
          (await purchasingDeps(container).closed(db)).has('qualityInspection')
        )
          return;
        await assertInspected(db, type, step.id);
      };
    for (const type of INSPECTED_KEYS)
      this.releases.push(
        documents.useBeforeApproval(type, gate(type)),
        documents.useBeforeFlowApproval(type, gate(type)),
      );
    this.releases.push(
      documents.useRules(QUALITY_INSPECTION, qualityInspectionRules()),
      documents.useRules(STOCK_ENTRY_TYPE, stockEntryTypeRules()),
      // K57a: the attributes of item variants (a catalog of the stock part).
      documents.useRules('itemAttribute', itemAttributeRules()),
      // K57b: the serial numbers are made by the vouchers (the list reads them).
      documents.useRules('serialNo', serialNoRules()),
      documents.useRules(
        STOCK_ENTRY,
        stockEntryRules(
          () => this.database(),
          (context, id) =>
            syncRequestChain(context, { chain, documents }, id, 'stockEntry'),
        ),
      ),
      documents.useRules(STOCK_RECONCILIATION, stockReconciliationRules()),
      documents.useRules(STOCK_PERIOD_CLOSING, stockPeriodClosingRules()),
      registerClosingStep(posting),
      useStockGlComposer(STOCK_ENTRY, stockEntryComposer()),
      useStockGlComposer(STOCK_RECONCILIATION, stockReconciliationComposer()),
      registerStockVoucherType(posting, stock, {
        type: STOCK_ENTRY,
        load: entryVoucher,
        beforeCancel: assertNoReceipts,
        after: async (tx, step) => {
          await afterEntryStep(tx, step);
          // What the entry issued or moved counts on the request it was made from.
          await entryRequestStep(
            tx,
            container.resolve(processEngineToken),
            step,
            !(await purchasingDeps(container).closed(tx)).has(
              'materialRequests',
            ),
          );
        },
      }),
      registerStockVoucherType(posting, stock, {
        type: STOCK_RECONCILIATION,
        load: reconciliationVoucher,
        after: afterCountStep,
      }),
    );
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
    await this.sweep.addJob({
      name: 'period',
      options: { cron: '* * * * *', tz: NUMBERING_TIME_ZONE },
      payload: {},
      // `periodValuation` off: no period is closed any more (an order queued before stays queued until it is switched on again).
      execute: unlessOff(container, 'stockPeriod', async () => {
        const period = container.resolve(stockPeriodServiceToken);
        await period.recoverStuck();
        await period.runPending();
        const closing = container.resolve(stockPeriodClosingServiceToken);
        await closing.recoverStuck();
        await closing.runPending();
      }),
    });
    await this.sweep.setup();
  }

  override async shutdown(): Promise<void> {
    for (const release of this.releases.splice(0).reverse()) release();
    onRepostQueued(undefined);
    await this.sweep?.shutdown();
  }
}
