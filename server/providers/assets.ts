import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { loggingToken } from '@nocobase/app-server/logging';
import { databaseManagerToken } from '@nocobase/db';
import type { ScheduleExecutor } from '@nocobase/jobs';
import { ServiceProvider } from '@nocobase/service-provider';

import {
  assetCategoryRules,
  assetShiftFactorRules,
} from '../accounting/asset-category-rules.js';
import { accountingMailerToken } from '../accounting/accounting-mail.js';
import { runDepreciationJob } from '../accounting/asset-depreciation.js';
import {
  assetShiftAllocationOnStep,
  assetShiftAllocationRules,
} from '../accounting/asset-shift-allocation.js';
import { accountingServiceToken } from '../accounting/service.js';
import { postDueAssets } from '../accounting/asset-posting.js';
import { assetPurchaseHooks } from '../accounting/asset-purchase.js';
import { assetSaleHooks, saleBeforeApproval } from '../accounting/asset-sale.js';
import { useInvoicePostingHooks } from '../accounting/invoice-build.js';
import { postingServiceToken } from '../accounting/posting.js';
import { assetMovementRules, movementOnStep } from '../accounting/asset-movement-rules.js';
import { assetOnStep, assetRules } from '../accounting/asset-rules.js';
import {
  ASSET,
  ASSET_AFTER_APPROVAL_FIELDS,
  ASSET_CATEGORY,
  ASSET_MOVEMENT,
  ASSET_SHIFT_ALLOCATION,
  ASSET_SHIFT_FACTOR,
  createAssetMovementType,
  createAssetShiftAllocationType,
  createAssetType,
} from '../accounting/asset-types.js';
import { JOURNAL_TYPE } from '../accounting/journal-types.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { NUMBERING_TIME_ZONE } from '../numbering/service.js';
import { processEngineToken } from '../process/engine.js';

/**
 * Registers the fixed assets (B20-1, docs/design/accounting-fields/gd3-tai-san.md): the card and the movement, and the
 * rules of the three catalogs the accounting provider declared (the category, the location is a plain tree, the shift factor). It comes
 * after the catalogs (the card names an item) and the deferred provider.
 */
export default class AssetsProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/assets';
  private readonly releases: (() => void)[] = [];
  private job: ScheduleExecutor | undefined;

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
    const movement = createAssetMovementType((tx, step) =>
      movementOnStep(tx, step),
    );
    const log = (message: string, error: unknown): void => {
      if (!container.has(loggingToken)) return;
      container
        .resolve(loggingToken)
        .getLogger('accounting-assets')
        .warn({ error: String(error) }, message);
    };
    const asset = createAssetType(
      assetOnStep({
        engine: () => container.resolve(processEngineToken),
        documents: () => container.resolve(documentServiceToken),
        movementType: () => movement,
        journalType: () => {
          const type = registry.get(JOURNAL_TYPE);
          if (!type) throw new Error('The journal entry type is not registered.');
          return type;
        },
        callerFor: (userId) => this.callerFor(userId),
        log,
      }),
      { fields: ASSET_AFTER_APPROVAL_FIELDS },
    );
    const allocation = createAssetShiftAllocationType(
      assetShiftAllocationOnStep(),
    );
    this.releases.push(
      registry.add(allocation),
      documents.useRules(ASSET_SHIFT_ALLOCATION, assetShiftAllocationRules()),
      registry.add(movement),
      registry.add(asset),
      documents.useRules(ASSET_CATEGORY, assetCategoryRules()),
      documents.useRules(ASSET_SHIFT_FACTOR, assetShiftFactorRules()),
      documents.useRules(ASSET, assetRules()),
      documents.useRules(ASSET_MOVEMENT, assetMovementRules()),
      // B20-3: the purchase invoice makes the cards, the sales invoice sells them (docs/design/accounting-fields/gd3-tai-san.md 2.3, 10.1).
      useInvoicePostingHooks(
        assetPurchaseHooks({
          database: () => container.resolve(databaseManagerToken).connection(),
          documents: () => container.resolve(documentServiceToken),
          callerFor: (userId) => this.callerFor(userId),
          log,
        }),
      ),
      useInvoicePostingHooks(
        assetSaleHooks({
          engine: () => container.resolve(processEngineToken),
          journalType: () => {
            const type = registry.get(JOURNAL_TYPE);
            if (!type) throw new Error('The journal entry type is not registered.');
            return type;
          },
        }),
      ),
      // B20-4 step 0: the part of a card that stays and the depreciation up to the sale are made before the invoice's approval step.
      documents.useBeforeApproval(
        'salesInvoice',
        saleBeforeApproval({
          database: () => container.resolve(databaseManagerToken).connection(),
          documents: () => container.resolve(documentServiceToken),
          posting: () => container.resolve(postingServiceToken),
          callerFor: (userId) => this.callerFor(userId),
          log,
        }),
      ),
    );
    return Promise.resolve();
  }

  override async start(): Promise<void> {
    const container = this.app.container;
    if (!container.has(jobExecutorServiceToken)) return;
    const executor = container.resolve(jobExecutorServiceToken);
    // B20-2 4.3 (`post_depreciation_entries`, daily): every row of every schedule that is due, one claim and one entry for each row, so
    // the job is right from two processes; a failed row marks the card and tells the role in Accounts Settings.
    this.job = executor.getScheduleExecutor('erp2.accounting-depreciation');
    await this.job.addJob({
      name: 'book',
      options: { cron: '20 1 * * *', tz: NUMBERING_TIME_ZONE },
      payload: {},
      execute: async () => {
        await runDepreciationJob({
          database: () => container.resolve(databaseManagerToken).connection(),
          documents: () => container.resolve(documentServiceToken),
          callerFor: (userId) => this.callerFor(userId),
          mailer: () =>
            container.has(accountingMailerToken)
              ? container.resolve(accountingMailerToken)
              : undefined,
          holdersOf: (role) =>
            container.resolve(accountingServiceToken).holdersOf(role),
          log: (message, error) => {
            if (!container.has(loggingToken)) return;
            container
              .resolve(loggingToken)
              .getLogger('accounting-assets')
              .warn({ error: String(error) }, message);
          },
        });
        await postDueAssets({
          database: () => container.resolve(databaseManagerToken).connection(),
          posting: () => container.resolve(postingServiceToken),
          log: (message, error) => {
            if (!container.has(loggingToken)) return;
            container
              .resolve(loggingToken)
              .getLogger('accounting-assets')
              .warn({ error: String(error) }, message);
          },
        });
      },
    });
    await this.job.setup();
  }

  override async shutdown(): Promise<void> {
    await this.job?.shutdown();
    for (const release of this.releases.splice(0).reverse()) release();
  }
}
