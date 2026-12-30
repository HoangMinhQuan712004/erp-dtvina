import type { PartKeys } from '../part-keys.js';

export const OVERVIEW_KEYS = {
  types: [],
  apiPaths: ['dtv/overview'],
  routes: ['dtvOverview'],
  errors: {},
} as const satisfies PartKeys;
