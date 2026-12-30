import type { PartKeys } from '../part-keys.js';

export const CONTRACT_KEYS = {
  types: ['dtvContract'],
  apiPaths: ['dtv/contracts'],
  routes: ['dtvContracts'],
  errors: {},
} as const satisfies PartKeys;
