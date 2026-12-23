import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { loggingToken } from '@nocobase/app-server/logging';
import { databaseManagerToken } from '@nocobase/db';
import type { ScheduleExecutor } from '@nocobase/jobs';
import { ServiceProvider } from '@nocobase/service-provider';

import { unlessOff } from '../features/jobs.js';
import {
  assetCategoryRules,
  assetShiftFactorRules,
} from '../accounting/asset-category-rules.js';
import { accountingMailerToken } from '../accounting/accounting-mail.js';
import { runDepreciationJob } from '../accounting/asset-depreciation.js';
import {
  assetMaintenanceLogOnStep,
  assetMaintenanceLogRules,
  runMaintenanceStatusJob,
} from '../accounting/maintenance-log.js';
import {
  assetMaintenanceRules,
  maintenanceTeamRules,
  type MaintenanceDeps,
} from '../accounting/maintenance-rules.js';
import {
  ASSET_MAINTENANCE,
  ASSET_MAINTENANCE_LOG,
  ASSET_MAINTENANCE_LOG_AFTER_APPROVAL_FIELDS,
  MAINTENANCE_TEAM,
  createAssetMaintenanceLogType,
} from '../accounting/maintenance-types.js';
import { todoServiceToken } from '../todo/service.js';
import {
  assetShiftAllocationOnStep,
  assetShiftAllocationRules,
} from '../accounting/asset-shift-allocation.js';
import { accountingServiceToken } from '../accounting/service.js';
import { postDueAssets } from '../accounting/asset-posting.js';
import { assetPurchaseHooks } from '../accounting/asset-purchase.js';
import {
  assetSaleHooks,
  saleBeforeApproval,
} from '../accounting/asset-sale.js';
import {
  assetCapitalizationBefore,
  assetCapitalizationOnStep,
  assetCapitalizationRules,
  assetRepairBefore,
  assetRepairOnStep,
  assetRepairRules,
  assetValueAdjustmentBefore,
  assetValueAdjustmentOnStep,
  assetValueAdjustmentRules,
} from '../accounting/asset-adjust.js';
import {
  createAssetCapitalizationType,
  createAssetRepairType,
  createAssetValueAdjustmentType,
} from '../accounting/asset-adjust-types.js';
import {
  ASSET_CAPITALIZATION,
  ASSET_REPAIR,
  ASSET_REPAIR_COLLECTION,
  ASSET_VALUE_ADJUSTMENT,
  ASSET_VALUE_ADJUSTMENT_COLLECTION,
} from '../accounting/asset-adjust-names.js';
import {
  adjustmentCard,
  assetAdjustmentsRelated,
  capitalizationCards,
} from '../accounting/asset-adjust-related.js';
import { refreshAsset } from '../accounting/asset-schedule.js';
import {
  assetRelated,
  purchaseInvoiceCards,
  salesInvoiceCards,
} from '../accounting/asset-related.js';
import { useInvoicePostingHooks } from '../accounting/invoice-build.js';
import { postingServiceToken } from '../accounting/posting.js';
import {
  assetMovementRules,
  movementOnStep,
} from '../accounting/asset-movement-rules.js';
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
import { ASSETS_ITEMS } from '../assets/access.js';
import { appText } from './audit.js';
import { booksSwitch } from '../features/books.js';
import { featuresServiceToken } from '../features/service.js';
import { stockLedgerServiceToken } from '../stock/ledger.js';
import {
  CAPITALIZATION_ACCOUNTING,
  REPAIR_ACCOUNTING,
} from '../accounting/asset-adjust-posting.js';
import {
  buildCapitalizationWithStock,
  registerCapitalizationStock,
} from '../assets/capitalization-stock.js';
import {
  buildRepairWithStock,
  registerRepairStock,
} from '../assets/repair-stock.js';
import {
  ASSET_STOCK_FEATURE,
} from '../assets/stock-link-names.js';
import {
  capitalizationBeforeWithStock,
  capitalizationRulesWithStock,
  repairBeforeWithStock,
  repairRulesWithStock,
  type AssetStockRulesDeps,
} from '../assets/stock-rules.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { userAdminServiceToken } from '../users/admin.js';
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
    if (container.has(authorizationToken)) {
      const authz = container.resolve(authorizationToken);
      authz.ui.sections.add({
        name: 'erp2.assets',
        title: appText('assetsOwn.permissions.section'),
        parent: 'administration',
      });
      for (const item of ASSETS_ITEMS) {
        authz.settings.add({
          id: item.id,
          title: appText(`assetsOwn.permissions.${item.title}`),
          actions: item.actions.map((name) => ({
            name,
            title: appText(`assetsOwn.permissions.actions.${name}`),
          })),
        });
        authz.ui.place(
          { type: 'settings', id: item.id },
          { section: 'erp2.assets' },
        );
      }
    }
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
    const database = () => container.resolve(databaseManagerToken).connection();
    const journalType = () => {
      const type = registry.get(JOURNAL_TYPE);
      if (!type) throw new Error('The journal entry type is not registered.');
      return type;
    };
    // K57d: the material of a repair and of a capitalisation. The rows exist only while `assetStock` is on; the entries of the ledger rows are
    // built whatever the switch says (no rows, no entries).
    const assetStock: AssetStockRulesDeps = {
      database,
      on: async (tx) =>
        !(
          container.has(featuresServiceToken) &&
          (await container.resolve(featuresServiceToken).closed(tx)).has(
            ASSET_STOCK_FEATURE,
          )
        ),
      booksOff: (tx) => booksSwitch(container).booksOff(tx),
    };
    // B20-4: the capitalisation is made first, as the card's step cancels the capitalisations of the card.
    const capitalization = createAssetCapitalizationType(
      assetCapitalizationOnStep({
        engine: () => container.resolve(processEngineToken),
        journalType,
        assetType: () => asset,
      }),
      { ...CAPITALIZATION_ACCOUNTING, build: buildCapitalizationWithStock },
    );
    const repair = createAssetRepairType(assetRepairOnStep(), {
      ...REPAIR_ACCOUNTING,
      build: buildRepairWithStock,
    });
    const adjustment = createAssetValueAdjustmentType(
      assetValueAdjustmentOnStep({
        documents: () => container.resolve(documentServiceToken),
        callerFor: (userId) => this.callerFor(userId),
      }),
    );
    const asset: ReturnType<typeof createAssetType> = createAssetType(
      assetOnStep({
        capitalizationType: () => capitalization,
        engine: () => container.resolve(processEngineToken),
        documents: () => container.resolve(documentServiceToken),
        movementType: () => movement,
        journalType: () => {
          const type = registry.get(JOURNAL_TYPE);
          if (!type)
            throw new Error('The journal entry type is not registered.');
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
    // The asset maintenance: the log is a document, the team and the maintenance are catalogs registered with the accounting provider.
    const maintenance: MaintenanceDeps = {
      documents: () => container.resolve(documentServiceToken),
      todos: () =>
        container.has(todoServiceToken)
          ? container.resolve(todoServiceToken)
          : undefined,
      callerFor: (userId) => this.callerFor(userId),
    };
    const maintenanceLog = createAssetMaintenanceLogType(
      assetMaintenanceLogOnStep(maintenance),
      { fields: ASSET_MAINTENANCE_LOG_AFTER_APPROVAL_FIELDS },
    );
    this.releases.push(
      registry.add(maintenanceLog),
      documents.useRules(MAINTENANCE_TEAM, maintenanceTeamRules()),
      documents.useRules(ASSET_MAINTENANCE, assetMaintenanceRules(maintenance)),
      documents.useRules(
        ASSET_MAINTENANCE_LOG,
        assetMaintenanceLogRules(maintenance),
      ),
    );
    this.releases.push(
      registry.add(allocation),
      documents.useRules(ASSET_SHIFT_ALLOCATION, assetShiftAllocationRules()),
      registry.add(movement),
      registry.add(asset),
      registry.add(capitalization),
      registry.add(repair),
      registry.add(adjustment),
      documents.useRules(ASSET_VALUE_ADJUSTMENT, assetValueAdjustmentRules()),
      documents.useRules(
        ASSET_REPAIR,
        repairRulesWithStock(
          assetRepairRules({ database }, booksSwitch(container)),
          assetStock,
        ),
      ),
      documents.useRules(
        ASSET_CAPITALIZATION,
        capitalizationRulesWithStock(assetCapitalizationRules(), assetStock),
      ),
      // U-B20-3: the card lists the three documents, and each of them lists its card (shown only, never a reason to refuse Huỷ).
      documents.useRelated(ASSET, assetAdjustmentsRelated()),
      documents.useRelated(
        ASSET_VALUE_ADJUSTMENT,
        adjustmentCard(ASSET_VALUE_ADJUSTMENT_COLLECTION),
      ),
      documents.useRelated(ASSET_REPAIR, adjustmentCard(ASSET_REPAIR_COLLECTION)),
      documents.useRelated(ASSET_CAPITALIZATION, capitalizationCards()),
      documents.useBeforeApproval(
        ASSET_VALUE_ADJUSTMENT,
        assetValueAdjustmentBefore({ database }),
      ),
      documents.useBeforeApproval(
        ASSET_REPAIR,
        repairBeforeWithStock(
          assetRepairBefore({ database }, booksSwitch(container)),
          assetStock,
        ),
      ),
      documents.useBeforeApproval(
        ASSET_CAPITALIZATION,
        capitalizationBeforeWithStock(
          assetCapitalizationBefore({
            database,
            documents: () => container.resolve(documentServiceToken),
            posting: () => container.resolve(postingServiceToken),
            callerFor: (userId) => this.callerFor(userId),
            log,
          }),
          assetStock,
        ),
      ),
      // The ledger rows and the entries of the material are written inside the step, before the repair's own entries.
      registerRepairStock(
        container.resolve(postingServiceToken),
        container.resolve(stockLedgerServiceToken),
      ),
      registerCapitalizationStock(
        container.resolve(postingServiceToken),
        container.resolve(stockLedgerServiceToken),
      ),
      documents.onRemoved(async (tx, record) => {
        if (record.type !== ASSET_REPAIR) return;
        // The repair is gone: the card's status no longer waits for it (the row was read in the `lines` hook of the save).
        const gone = await tx.query
          .selectFrom('assets')
          .select(['id'])
          .where('assetStatus', '=', 'outOfOrder')
          .execute<{ id: string }>();
        for (const card of gone) await refreshAsset(tx, card.id);
      }),
      documents.useRules(ASSET_CATEGORY, assetCategoryRules(booksSwitch(container))),
      documents.useRules(ASSET_SHIFT_FACTOR, assetShiftFactorRules()),
      documents.useRules(ASSET, assetRules(booksSwitch(container))),
      // B20-2 UI: the card's "Liên quan" lists its invoices and the depreciation and scrap entries of its disposal.
      documents.useRelated(ASSET, assetRelated()),
      documents.useRelated('purchaseInvoice', purchaseInvoiceCards()),
      documents.useRelated('salesInvoice', salesInvoiceCards()),
      documents.useRules(ASSET_MOVEMENT, assetMovementRules()),
      // B20-3: the purchase invoice makes the cards, the sales invoice sells them (docs/design/accounting-fields/gd3-tai-san.md 2.3, 10.1).
      useInvoicePostingHooks(
        assetPurchaseHooks({
          database: () => container.resolve(databaseManagerToken).connection(),
          documents: () => container.resolve(documentServiceToken),
          booksOff: (tx) => booksSwitch(container).booksOff(tx),
          shortForms: async (tx) =>
            container.has(featuresServiceToken) &&
            (await container.resolve(featuresServiceToken).closed(tx)).has(
              'fullEntry',
            ),
          noCards: async (tx) => {
            if (!container.has(featuresServiceToken)) return false;
            const closed = await container
              .resolve(featuresServiceToken)
              .closed(tx);
            return closed.has('accounting') && closed.has('assetStock');
          },
          callerFor: (userId) => this.callerFor(userId),
          log,
        }),
      ),
      useInvoicePostingHooks(
        assetSaleHooks({
          engine: () => container.resolve(processEngineToken),
          journalType: () => {
            const type = registry.get(JOURNAL_TYPE);
            if (!type)
              throw new Error('The journal entry type is not registered.');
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
    // B20-2 4.3 (`post_depreciation_entries`, daily): every row of every schedule that is due, one entry for each row; the row's link to its entry
    // is the last word, so the job is right from two processes; a failed row marks the card and tells the role in Accounts Settings.
    this.job = executor.getScheduleExecutor('erp2.accounting-depreciation');
    await this.job.addJob({
      name: 'book',
      options: { cron: '20 1 * * *', tz: NUMBERING_TIME_ZONE },
      payload: {},
      execute: unlessOff(this.app.container, 'assetBooks', async () => {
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
          administrators: () =>
            container.resolve(userAdminServiceToken).administratorRecipients(),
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
      }),
    });
    await this.job.addJob({
      name: 'maintenance',
      options: { cron: '10 1 * * *', tz: NUMBERING_TIME_ZONE },
      payload: {},
      execute: unlessOff(this.app.container, 'assets', async () => {
        await runMaintenanceStatusJob({
          database: () => container.resolve(databaseManagerToken).connection(),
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
