import type { ServerPart } from '../part.js';
import { itemSpecsRoutes } from './routes.js';

/** What the core does not keep of a product: drawing, material, tolerance, weight (stream A). */
export const itemSpecsPart: ServerPart = {
  routes: [itemSpecsRoutes],
  register: () => [],
};
