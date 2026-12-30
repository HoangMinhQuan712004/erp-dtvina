import { createElement } from 'react';

import { textOf } from '../../../pages/catalogs/form-model.js';
import type { CatalogTabs } from '../catalog-parts.js';
import { CustomerContracts } from './customer-contracts.js';

export const contractCustomerTabs: CatalogTabs = (t) => [
  {
    value: 'dtvContracts',
    label: t('dtvContract.title'),
    content: (page) =>
      createElement(CustomerContracts, {
        key: textOf(page.bundle.record.id),
        customerId: textOf(page.bundle.record.id),
      }),
  },
];
