import type { PartKeys } from '../part-keys.js';

export const CUSTOMER_KEYS = {
  types: [],
  apiPaths: ['dtv/customers'],
  routes: [],
  errors: {},
} as const satisfies PartKeys;
