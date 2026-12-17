import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';

import { accountingServiceToken } from '../accounting/service.js';
import { featuresServiceToken } from '../features/service.js';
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
  };
}
