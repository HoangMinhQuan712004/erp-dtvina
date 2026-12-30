import { ACTIVITY_KEYS } from './activity/keys.js';
import { CONTRACT_KEYS } from './contract/keys.js';
import { COSTING_KEYS } from './costing/keys.js';
import { CUSTOMER_KEYS } from './customer/keys.js';
import { ITEM_SPECS_KEYS } from './item-specs/keys.js';
import { OVERVIEW_KEYS } from './overview/keys.js';
import { CASH_KEYS } from './cash/keys.js';
import type { PartKeys } from './part-keys.js';

/** What closes with `dtvCrm` (`server/project/feature-items.ts`), part by part. */
export const CRM_KEYS: readonly PartKeys[] = [
  ITEM_SPECS_KEYS,
  COSTING_KEYS,
  CUSTOMER_KEYS,
  ACTIVITY_KEYS,
  CONTRACT_KEYS,
  OVERVIEW_KEYS,
  CASH_KEYS,
];

/** The refusals of the parts, joined to those of the slips (`server/project/error-reasons.ts`). */
export const CRM_ERRORS = {
  ...ITEM_SPECS_KEYS.errors,
  ...COSTING_KEYS.errors,
  ...CUSTOMER_KEYS.errors,
  ...ACTIVITY_KEYS.errors,
  ...CONTRACT_KEYS.errors,
  ...OVERVIEW_KEYS.errors,
  ...CASH_KEYS.errors,
} as const;
