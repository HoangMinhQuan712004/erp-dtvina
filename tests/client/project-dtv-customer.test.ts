import { describe, expect, it } from 'vitest';

import { CATALOG_CONFIGS } from '../../client/pages/catalogs/config.js';
import { visibleCatalogConfig } from '../../client/pages/catalogs/visible-config.js';
import { territoryShown } from '../../client/project/dtvina/customer/list-columns.js';
import { closedBy } from '../../server/features/closed.js';
import { PROJECT_CEILING } from '../../server/features/project.js';

describe('the list of customers', () => {
  const fields = closedBy(PROJECT_CEILING).hiddenFields.customer?.fields ?? [];
  const config = visibleCatalogConfig(
    territoryShown(CATALOG_CONFIGS.customer!),
    {
      field: (name) => fields.includes(name),
      table: () => false,
      line: () => false,
    },
    true,
  );

  it('shows the territory right after the group, and filters by it', () => {
    expect(config.columns.map((column) => column.field)).toEqual([
      'name',
      'customerGroup',
      'territory',
      'phone',
    ]);
    expect(config.hidden).not.toContain('territory');
    expect(config.filters).toContain('territory');
  });

  it('leaves the other lists as they are', () => {
    const supplier = CATALOG_CONFIGS.supplier!;
    expect(territoryShown(supplier)).toBe(supplier);
  });
});
