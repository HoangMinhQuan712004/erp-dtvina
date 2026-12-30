import { documentRegistryToken } from '../../../documents/registry.js';
import { documentServiceToken } from '../../../documents/service.js';
import type { ServerPart } from '../part.js';
import { costingRoutes } from './routes.js';
import { costingRules, costingType, DTV_COSTING } from './types.js';

/** Tính giá thành: what one piece costs, in five groups of cost, and the quotation made from it (stream A). */
export const costingPart: ServerPart = {
  routes: [costingRoutes],
  register: (container) => [
    container.resolve(documentRegistryToken).add(costingType()),
    container
      .resolve(documentServiceToken)
      .useRules(DTV_COSTING, costingRules()),
  ],
};
