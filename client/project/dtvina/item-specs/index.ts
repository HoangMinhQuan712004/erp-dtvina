import type { ClientPart } from '../crm/part.js';

/** What the core does not keep of a product: drawing, material, tolerance, weight (stream A). */
export const itemSpecsPart: ClientPart = { routes: () => [], links: [] };
