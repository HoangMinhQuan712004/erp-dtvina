import { createElement } from 'react';

import { textOf } from '../../../pages/catalogs/form-model.js';
import type { CatalogTabs } from '../catalog-parts.js';
import { ProfileTab } from './profile-tab.js';

export const customerTabs: CatalogTabs = (t) => [
  {
    value: 'dtvProfile',
    label: t('dtvCustomer.title'),
    content: (page) =>
      createElement(ProfileTab, {
        key: textOf(page.bundle.record.id),
        customerId: textOf(page.bundle.record.id),
      }),
  },
];
