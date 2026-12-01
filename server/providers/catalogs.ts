import type { Application } from '@nocobase/app-server/application';
import { ServiceProvider } from '@nocobase/service-provider';

import { CATALOG_SUBSYSTEM_TONES, CATALOG_TYPES } from '../catalogs/types.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import {
  countryRules,
  languageRules,
  letterHeadRules,
  termsRules,
} from '../catalogs/master-rules.js';

/**
 * Registers the catalogs of the Sales and Stock modules (docs/design/catalogs.md). Roles grant them like any type; no
 * grant is seeded for anyone.
 */
export default class CatalogsProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/catalogs';
  private readonly releases: (() => void)[] = [];

  override async boot(): Promise<void> {
    const registry = this.app.container.resolve(documentRegistryToken);
    for (const [subsystem, tone] of Object.entries(CATALOG_SUBSYSTEM_TONES))
      this.releases.push(registry.declareSubsystemTone(subsystem, tone));
    for (const type of CATALOG_TYPES) this.releases.push(registry.add(type));
    // The rules of the masters ERPNext and Frappe give the catalogs (language.py, country.py, letter_head.py, terms_and_conditions.py).
    const documents = this.app.container.resolve(documentServiceToken);
    this.releases.push(
      documents.useRules('language', languageRules()),
      documents.useRules('country', countryRules()),
      documents.useRules('letterHead', letterHeadRules()),
      documents.useRules('termsAndConditions', termsRules()),
    );
  }

  override async shutdown(): Promise<void> {
    // Newest first: a catalog goes before the ones it names.
    for (const release of this.releases.splice(0).reverse()) release();
  }
}
