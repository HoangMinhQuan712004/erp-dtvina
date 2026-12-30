import type { PartKeys } from '../part-keys.js';

export const COSTING_KEYS = {
  types: ['dtvCosting'],
  apiPaths: ['dtv/costing'],
  routes: ['dtvCostings'],
  errors: {},
} as const satisfies PartKeys;
