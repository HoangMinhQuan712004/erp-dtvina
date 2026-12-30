import { underTest } from '../../../server/features/project.js';
import type { CatalogParts } from '../../pages/catalogs/parts.js';
import { activityCustomerTabs } from './activity/tabs.js';
import { contractCustomerTabs } from './contract/tabs.js';
import { costingItemTabs } from './costing/tabs.js';
import { customerTabs } from './customer/tabs.js';
import { itemSpecsTabs } from './item-specs/tabs.js';

export type CatalogTabs = NonNullable<CatalogParts['tabs']>;

/** The core's tests see the core's tabs (`underTest`). */
const joined =
  (...parts: readonly CatalogTabs[]): CatalogTabs =>
  (t) =>
    underTest ? [] : parts.flatMap((tabs) => tabs(t));

/** The tabs DT Vina adds to a customer and to a product (`client/pages/catalogs/parts.ts`), in the order they stand. */
export const dtvCustomerTabs = joined(
  customerTabs,
  activityCustomerTabs,
  contractCustomerTabs,
);
export const dtvItemTabs = joined(itemSpecsTabs, costingItemTabs);
