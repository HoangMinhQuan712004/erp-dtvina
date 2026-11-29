import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { ServiceProvider } from '@nocobase/service-provider';

import { budgetOnStep, budgetRules } from '../accounting/budget-rules.js';
import { BudgetService, budgetServiceToken } from '../accounting/budget-service.js';
import { AFTER_APPROVAL_FIELDS, BUDGET, createBudgetType } from '../accounting/budget-types.js';
import { readCompany } from '../accounting/company.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';

/**
 * Registers the budget (B18, docs/design/accounting-fields/gd3-ngan-sach-phan-bo.md 1): the document type, its rules and the revise
 * service. The check of a posting is a guard installed by the accounting controls provider; the report and the revise button are
 * `routes/accounting-budget.ts`. It comes after the foreign currency provider.
 */
export default class BudgetProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/budget';
  private readonly releases: (() => void)[] = [];

  override register(): void {
    const container = this.app.container;
    container.singleton(
      budgetServiceToken,
      () =>
        new BudgetService({
          database: () => container.resolve(databaseManagerToken).connection(),
          documents: () => container.resolve(documentServiceToken),
        }),
    );
  }

  override boot(): Promise<void> {
    const container = this.app.container;
    const registry = container.resolve(documentRegistryToken);
    const documents = container.resolve(documentServiceToken);
    const deps = {
      registry: () => registry,
      currency: async (tx: Parameters<typeof readCompany>[0]) =>
        (await readCompany(tx)).defaultCurrency,
    };
    this.releases.push(
      registry.add(
        createBudgetType({ fields: AFTER_APPROVAL_FIELDS }, budgetOnStep(deps)),
      ),
      documents.useRules(BUDGET, budgetRules(deps)),
    );
    return Promise.resolve();
  }

  override shutdown(): Promise<void> {
    for (const release of this.releases.splice(0).reverse()) release();
    return Promise.resolve();
  }
}
