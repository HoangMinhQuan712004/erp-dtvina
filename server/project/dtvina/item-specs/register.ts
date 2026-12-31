import type { ServerPart } from '../part.js';
import { itemBomRoutes } from './bom-routes.js';
import { itemSpecsRoutes } from './routes.js';

/** What the core does not keep of a product: drawing, material, tolerance, weight (stream A); and which BOM it is made by. */
export const itemSpecsPart: ServerPart = {
  routes: [itemSpecsRoutes, itemBomRoutes],
  register: () => [],
};
