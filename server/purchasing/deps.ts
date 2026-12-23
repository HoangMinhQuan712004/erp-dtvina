import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';

import { accountingServiceToken } from '../accounting/service.js';
import { auditServiceToken } from '../audit/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { featuresServiceToken } from '../features/service.js';
import { numberingServiceToken } from '../numbering/service.js';
import type { PurchasingDeps } from './shared.js';

export function purchasingDeps(
  container: Application['container'],
): PurchasingDeps {
  return {
    connection: () => container.resolve(databaseManagerToken).connection(),
    closed: async (tx) =>
      container.has(featuresServiceToken)
        ? container.resolve(featuresServiceToken).closed(tx)
        : new Set(),
    holdsRole: (userId, role) =>
      container.resolve(accountingServiceToken).holdsRole(userId, role),
    canConfirm: async (caller, key) => {
      const type = container.resolve(documentRegistryToken).get(key);
      return (
        !!type &&
        (await container
          .resolve(documentServiceToken)
          .roleScope(caller, type, 'submit')) !== false
      );
    },
    numbering: () => container.resolve(numberingServiceToken),
    identityLevel: async (caller) => {
      const registry = container.resolve(documentRegistryToken);
      const documents = container.resolve(documentServiceToken);
      const order = ['hidden', 'view', 'edit'] as const;
      let least = 2;
      for (const key of ['purchaseInvoice', 'supplier']) {
        const type = registry.get(key);
        if (!type) continue;
        const level =
          (await documents.groupLevels(caller, type)).get('identity') ?? 'edit';
        least = Math.min(least, order.indexOf(level));
      }
      return order[least] ?? 'hidden';
    },
    audit: () =>
      container.has(auditServiceToken)
        ? container.resolve(auditServiceToken)
        : undefined,
  };
}
