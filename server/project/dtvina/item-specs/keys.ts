import type { PartKeys } from '../part-keys.js';

export const ITEM_SPECS_KEYS = {
  types: [],
  apiPaths: ['dtv/itemSpecs'],
  routes: [],
  errors: {},
} as const satisfies PartKeys;
