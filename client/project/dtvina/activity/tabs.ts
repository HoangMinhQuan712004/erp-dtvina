import { createElement } from 'react';

import { textOf } from '../../../pages/catalogs/form-model.js';
import type { CatalogTabs } from '../catalog-parts.js';
import { CustomerActivitiesTab } from './customer-tab.js';

export const activityCustomerTabs: CatalogTabs = (t) => [
  {
    value: 'dtvActivities',
    label: t('dtvActivity.title'),
    content: (page) =>
      createElement(CustomerActivitiesTab, {
        key: textOf(page.bundle.record.id),
        customerId: textOf(page.bundle.record.id),
        customerName: textOf(page.bundle.record.name),
        canAdd: page.editable,
      }),
  },
];
