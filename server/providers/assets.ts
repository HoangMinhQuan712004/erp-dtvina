import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { loggingToken } from '@nocobase/app-server/logging';
import { ServiceProvider } from '@nocobase/service-provider';

import {
  assetCategoryRules,
  assetShiftFactorRules,
} from '../accounting/asset-category-rules.js';
import { assetMovementRules, movementOnStep } from '../accounting/asset-movement-rules.js';
import { assetOnStep, assetRules } from '../accounting/asset-rules.js';
import {
  ASSET,
  ASSET_AFTER_APPROVAL_FIELDS,
  ASSET_CATEGORY,
  ASSET_MOVEMENT,
  ASSET_SHIFT_FACTOR,
  createAssetMovementType,
  createAssetType,
} from '../accounting/asset-types.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { processEngineToken } from '../process/engine.js';

/**
 * Registers the fixed assets (B20-1, docs/design/accounting-fields/gd3-tai-san.md): the card and the movement, and the
 * rules of the three catalogs the accounting provider declared (the category, the location is a plain tree, the shift factor). It comes
 * after the catalogs (the card names an item) and the deferred provider.
 */
export default class AssetsProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/assets';
  private readonly releases: (() => void)[] = [];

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
        callerFor: (userId) => this.callerFor(userId),
        log,
      }),
      { fields: ASSET_AFTER_APPROVAL_FIELDS },
    );
    this.releases.push(
      registry.add(movement),
      registry.add(asset),
      documents.useRules(ASSET_CATEGORY, assetCategoryRules()),
      documents.useRules(ASSET_SHIFT_FACTOR, assetShiftFactorRules()),
      documents.useRules(ASSET, assetRules()),
      documents.useRules(ASSET_MOVEMENT, assetMovementRules()),
    );
    return Promise.resolve();
  }

  override shutdown(): Promise<void> {
    for (const release of this.releases.splice(0).reverse()) release();
    return Promise.resolve();
  }
}
