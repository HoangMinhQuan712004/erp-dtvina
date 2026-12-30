import { createElement } from 'react';

import type { CatalogTabs } from '../catalog-parts.js';
import { ItemSpecsTab } from './specs-tab.js';

/** `KEPT_TABS` of the item's screen names it (`client/pages/catalogs/item-view/index.tsx`). */
export const itemSpecsTabs: CatalogTabs = (t) => [
  {
    value: 'dtvSpecs',
    label: t('dtvItemSpecs.title'),
    content: (page) => createElement(ItemSpecsTab, { page }),
  },
];
