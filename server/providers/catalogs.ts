import type { Application } from '@nocobase/app-server/application';
import { ServiceProvider } from '@nocobase/service-provider';

import { EXTERNAL_CATALOG_LINKS } from '../catalogs/external-links.js';
import { CATALOG_SUBSYSTEM_TONES, CATALOG_TYPES } from '../catalogs/types.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import {
  countryRules,
  languageRules,
  letterHeadRules,
  termsRules,
} from '../catalogs/master-rules.js';
import { businessLocationRules } from '../sales/locations.js';
import { taxIndustryGroupRules } from '../sales/tax-industry.js';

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
    // Tables no document type owns (the company's settings row, the dunning's text columns, an asset's depreciation schedule) name
    // catalog records too: deleting one of those is refused like any other use (`tests/server/catalog-masters.test.ts` checks them all).
    for (const link of EXTERNAL_CATALOG_LINKS)
      this.releases.push(registry.declareExternalLink(link));
    // The rules of the masters ERPNext and Frappe give the catalogs (language.py, country.py, letter_head.py, terms_and_conditions.py).
    const documents = this.app.container.resolve(documentServiceToken);
    this.releases.push(
      documents.useRules('language', languageRules()),
      documents.useRules('country', countryRules()),
      documents.useRules('letterHead', letterHeadRules()),
      documents.useRules('termsAndConditions', termsRules()),
      // Bán hàng đợt 6: one rate a day for each kind of tax; exactly one head office.
      documents.useRules('taxIndustryGroup', taxIndustryGroupRules()),
      documents.useRules('businessLocation', businessLocationRules()),
    );
  }

  override async shutdown(): Promise<void> {
    // Newest first: a catalog goes before the ones it names.
    for (const release of this.releases.splice(0).reverse()) release();
  }
}
