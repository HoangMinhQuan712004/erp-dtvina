import { createElement } from 'react';

import { textOf } from '../../../pages/catalogs/form-model.js';
import type { CatalogTabs } from '../catalog-parts.js';
import { ItemBomTab } from './bom-tab.js';
import { ItemSpecsTab } from './specs-tab.js';

/** `KEPT_TABS` of the item's screen names it (`client/pages/catalogs/item-view/index.tsx`). */
export const itemSpecsTabs: CatalogTabs = (t) => [
  {
    // Taken out again for what is bought and for a service (`../record-parts.ts`).
    value: 'dtvBom',
    label: t('dtvBom.title'),
    content: ({ bundle: { record, refs } }) =>
      createElement(ItemBomTab, {
        itemId: textOf(record.id),
        uom: textOf(refs?.catalogs?.uom?.[textOf(record.uom)]?.name),
      }),
  },
  {
    value: 'dtvSpecs',
    label: t('dtvItemSpecs.title'),
    content: (page) => createElement(ItemSpecsTab, { page }),
  },
];
