import type { ClientPart } from '../crm/part.js';

/** What the core does not keep of a customer: grade and standing (stream B). */
export const customerPart: ClientPart = { routes: () => [], links: [] };
