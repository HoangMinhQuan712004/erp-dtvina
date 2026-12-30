import type { PartKeys } from '../part-keys.js';

export const ACTIVITY_KEYS = {
  types: [],
  apiPaths: ['dtv/activities'],
  routes: ['dtvActivities'],
  errors: {},
} as const satisfies PartKeys;
