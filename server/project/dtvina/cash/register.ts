import type { ServerPart } from '../part.js';
import { cashRoutes } from './routes.js';

/** Thu chi: the core's receipts and payments, found from a slip or an order, and Sổ quỹ. Nothing is written here. */
export const cashPart: ServerPart = {
  routes: [cashRoutes],
  register: () => [],
};
