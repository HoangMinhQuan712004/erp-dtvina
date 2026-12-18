import type { Application } from '@nocobase/app-server/application';
import type { DatabaseConnection } from '@nocobase/db';
import { ServiceProvider } from '@nocobase/service-provider';

import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { processEngineToken } from '../process/engine.js';
import { quotationStep, rfqStep } from '../purchasing/quote-links.js';
import {
  assertQuoting,
  quotationRules,
  rfqRules,
} from '../purchasing/quote-rules.js';
import {
  REQUEST_FOR_QUOTATION,
  requestForQuotationType,
  SUPPLIER_QUOTATION,
  supplierQuotationType,
} from '../purchasing/quote-types.js';
import { readSupplier } from '../purchasing/shared.js';

/**
 * Registers Hỏi giá and Báo giá nhà cung cấp (dot-3, mục 3 to 5). Before the documents of the order: a purchase order
 * names the quotation it is made from.
 */
export default class PurchasingQuotesProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/purchasing-quotes';
  private readonly releases: (() => void)[] = [];

  override async boot(): Promise<void> {
    const container = this.app.container;
    const registry = container.resolve(documentRegistryToken);
    const documents = container.resolve(documentServiceToken);
    const quoted = async (
      tx: DatabaseConnection,
      step: { id: string; transition: string; to: string },
    ): Promise<void> => {
      if (!container.has(processEngineToken)) return;
      await quotationStep(
        tx,
        container.resolve(processEngineToken),
        step,
        async (rfqId, supplierId) => {
          await assertQuoting(tx, rfqId, await readSupplier(tx, supplierId));
        },
      );
    };
    this.releases.push(
      registry.add(requestForQuotationType(rfqStep)),
      registry.add(supplierQuotationType(quoted)),
      documents.useRules(REQUEST_FOR_QUOTATION, rfqRules()),
      documents.useRules(SUPPLIER_QUOTATION, quotationRules()),
    );
  }

  override async shutdown(): Promise<void> {
    for (const release of this.releases.splice(0).reverse()) release();
  }
}
