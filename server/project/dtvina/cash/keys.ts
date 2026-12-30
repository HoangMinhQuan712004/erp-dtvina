import type { PartKeys } from '../part-keys.js';

export const CASH_KEYS = {
  types: [],
  apiPaths: ['dtv/cash'],
  routes: ['dtvCashBook'],
  errors: {},
} as const satisfies PartKeys;
