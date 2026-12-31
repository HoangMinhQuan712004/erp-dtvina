import { databaseManagerToken } from '@nocobase/db';

import { documentRegistryToken } from '../../../documents/registry.js';
import { documentServiceToken } from '../../../documents/service.js';
import type { ServerPart } from '../part.js';
import { contractOrderRoutes } from './order-routes.js';
import { contractRoutes } from './routes.js';
import { checkQuotation, contractRules } from './rules.js';
import { contractType, DTV_CONTRACT } from './types.js';

/** Hợp đồng: made from a quotation, printed in two languages, and the way to the order (stream B). */
export const contractPart: ServerPart = {
  routes: [contractRoutes, contractOrderRoutes],
  register: (container) => {
    const documents = container.resolve(documentServiceToken);
    // Signed at once or at the end of an approval flow; the connection is the step's own transaction.
    const check = (_caller: unknown, { id }: { readonly id: string }) =>
      checkQuotation(container.resolve(databaseManagerToken).connection(), id);
    return [
      container.resolve(documentRegistryToken).add(contractType()),
      documents.useRules(DTV_CONTRACT, contractRules()),
      documents.useBeforeApproval(DTV_CONTRACT, check),
      documents.useBeforeFlowApproval(DTV_CONTRACT, check),
    ];
  },
};
