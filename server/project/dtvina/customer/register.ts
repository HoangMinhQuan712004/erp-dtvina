import type { ServerPart } from '../part.js';
import { profileRoutes } from './profile.js';

/** What the core does not keep of a customer: short name, grade and standing (stream B). */
export const customerPart: ServerPart = {
  routes: [profileRoutes],
  register: () => [],
};
