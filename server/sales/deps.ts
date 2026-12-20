import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';

import { accountingServiceToken } from '../accounting/service.js';
import { auditServiceToken } from '../audit/service.js';
import { featuresServiceToken } from '../features/service.js';
import type { SalesDeps } from './shared.js';

/** What the rules and commands of the quotation and the order read from the application, resolved when they run. */
export function salesDeps(container: Application['container']): SalesDeps {
  return {
    connection: () => container.resolve(databaseManagerToken).connection(),
    closed: async (tx) =>
      container.has(featuresServiceToken)
        ? container.resolve(featuresServiceToken).closed(tx)
        : new Set(),
    holdsRole: (userId, role) =>
      container.resolve(accountingServiceToken).holdsRole(userId, role),
    holders: (role) => container.resolve(accountingServiceToken).holdersOf(role),
    audit: () =>
      container.has(auditServiceToken)
        ? container.resolve(auditServiceToken)
        : undefined,
  };
}
