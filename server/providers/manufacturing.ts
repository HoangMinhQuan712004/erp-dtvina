import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { ServiceProvider } from '@nocobase/service-provider';

import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { featuresServiceToken } from '../features/service.js';
import { MANUFACTURING_ITEMS } from '../manufacturing/access.js';
import { registerJobCards } from '../manufacturing/job-card-register.js';
import { registerMaterialPapers } from '../manufacturing/material-register.js';
import { registerProductionCosting } from '../manufacturing/costing-register.js';
import { bomRules } from '../manufacturing/bom.js';
import { workOrderRules } from '../manufacturing/work-order.js';
import type { ShortEntry } from '../manufacturing/settings.js';
import { routingRules } from '../manufacturing/routing.js';
import { operationRules, workstationRules } from '../manufacturing/rules.js';
import {
  BOM,
  manufacturingTypes,
  MANUFACTURING_SUBSYSTEM,
  OPERATION,
  ROUTING,
  WORK_ORDER,
  WORKSTATION,
} from '../manufacturing/types.js';
import { appText } from './audit.js';

/**
 * Sản xuất, dot 0 (docs/design/san-xuat-fields/dot-0-nen.md): the two catalogs and the seven document shells, the rules of the two
 * catalogs, and the permission item `manufacturing.settings`. The feature manifest closes all of it with the switch `manufacturing`.
 */
export default class ManufacturingProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/manufacturing';
  private readonly releases: (() => void)[] = [];

  override async shutdown(): Promise<void> {
    for (const release of this.releases.splice(0).reverse()) release();
  }

  override async boot(): Promise<void> {
    const container = this.app.container;
    const registry = container.resolve(documentRegistryToken);
    this.releases.push(
      registry.declareSubsystemTone(MANUFACTURING_SUBSYSTEM, 'amber'),
    );
    for (const type of manufacturingTypes())
      this.releases.push(registry.add(type));
    const documents = container.resolve(documentServiceToken);
    const shortEntry: ShortEntry = async (tx) =>
      container.has(featuresServiceToken) &&
      (await container.resolve(featuresServiceToken).closed(tx)).has(
        'fullEntry',
      );
    this.releases.push(
      documents.useRules(WORKSTATION, workstationRules()),
      documents.useRules(OPERATION, operationRules()),
      documents.useRules(BOM, bomRules(shortEntry)),
      documents.useRules(ROUTING, routingRules()),
      documents.useRules(WORK_ORDER, workOrderRules(shortEntry)),
      // Dots 3 to 6: the papers, the job card and the period costing, after the work order they stand under.
      ...registerMaterialPapers(container),
      ...registerJobCards(container),
      ...registerProductionCosting(container),
    );
    if (!container.has(authorizationToken)) return;
    const authz = container.resolve(authorizationToken);
    authz.ui.sections.add({
      name: 'erp2.manufacturing',
      title: appText('manufacturing.permissions.section'),
      parent: 'administration',
    });
    for (const item of MANUFACTURING_ITEMS) {
      authz.settings.add({
        id: item.id,
        title: appText(`manufacturing.permissions.${item.title}`),
        actions: item.actions.map((name) => ({
          name,
          title: appText(`manufacturing.permissions.actions.${name}`),
        })),
      });
      authz.ui.place(
        { type: 'settings', id: item.id },
        { section: 'erp2.manufacturing' },
      );
    }
  }
}
