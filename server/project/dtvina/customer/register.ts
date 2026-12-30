import type { ServerPart } from '../part.js';

/** What the core does not keep of a customer: grade and standing (stream B). */
export const customerPart: ServerPart = {
  routes: [],
  register: () => [],
};
