import { documentRegistryToken } from '../../../documents/registry.js';
import { documentServiceToken } from '../../../documents/service.js';
import type { ServerPart } from '../part.js';
import { contractRoutes } from './routes.js';
import { contractRules } from './rules.js';
import { contractType, DTV_CONTRACT } from './types.js';

/** Hợp đồng: made from a quotation, printed in two languages, and the way to the order (stream B). */
export const contractPart: ServerPart = {
  routes: [contractRoutes],
  register: (container) => [
    container.resolve(documentRegistryToken).add(contractType()),
    container
      .resolve(documentServiceToken)
      .useRules(DTV_CONTRACT, contractRules()),
  ],
};
