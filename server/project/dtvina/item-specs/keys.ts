import type { PartKeys } from '../part-keys.js';

export const ITEM_SPECS_KEYS = {
  types: [],
  apiPaths: ['dtv/itemSpecs', 'dtv/itemBoms'],
  routes: [],
  errors: {},
} as const satisfies PartKeys;
