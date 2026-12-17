import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { ServiceProvider } from '@nocobase/service-provider';

import { partyRules } from '../accounting/party.js';
import { PURCHASING_ITEMS } from '../purchasing/access.js';
import { appText } from './audit.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import {
  PURCHASING_SUBSYSTEM,
  PURCHASING_TONE,
  PURCHASING_TYPES,
} from '../purchasing/types.js';

/**
 * Registers the Mua hàng module (docs/design/accounting.md 2.5 and 8): the supplier group and the supplier, with the rules
 * they share with the customers (`server/accounting/party.ts`). Roles grant them like any type; no grant is seeded.
 */
export default class PurchasingProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/purchasing';
  private readonly releases: (() => void)[] = [];

  override async boot(): Promise<void> {
    const container = this.app.container;
    const registry = container.resolve(documentRegistryToken);
    this.releases.push(
      registry.declareSubsystemTone(PURCHASING_SUBSYSTEM, PURCHASING_TONE),
    );
    for (const type of PURCHASING_TYPES) this.releases.push(registry.add(type));
    const documents = container.resolve(documentServiceToken);
    this.releases.push(
      documents.useRules('supplier', partyRules('supplier')),
      documents.useRules('supplierGroup', partyRules('supplierGroup')),
    );
    if (!container.has(authorizationToken)) return;
    const authz = container.resolve(authorizationToken);
    authz.ui.sections.add({
      name: 'erp2.purchasing',
      title: appText('purchasing.permissions.section'),
      parent: 'administration',
    });
    for (const item of PURCHASING_ITEMS) {
      authz.settings.add({
        id: item.id,
        title: appText(`purchasing.permissions.${item.title}`),
        actions: item.actions.map((name) => ({
          name,
          title: appText(`purchasing.permissions.actions.${name}`),
        })),
      });
      authz.ui.place(
        { type: 'settings', id: item.id },
        { section: 'erp2.purchasing' },
      );
    }
  }

  override async shutdown(): Promise<void> {
    // Newest first: a type goes before the ones it names.
    for (const release of this.releases.splice(0).reverse()) release();
  }
}
