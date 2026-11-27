// Owner's question of 2026-11-28 ("sao lại có cột người phụ trách"): the accounting set-up catalogs have no owner, in the
// list, the filter, the bulk change and the record's side column; every other catalog keeps it
// (docs/design/catalogs.md, "Đợt 2"). The list and the drawer both read `noOwner` from the catalog's config.
import { describe, expect, it } from 'vitest';

import {
  CATALOG_CONFIGS,
  CATALOG_SUBSYSTEM,
  type CatalogConfig,
} from '../../client/pages/catalogs/config.js';

const entries = Object.entries(CATALOG_CONFIGS) as [string, CatalogConfig][];

describe('which catalogs have an owner', () => {
  it('drops the owner from every accounting catalog', () => {
    const accounting = entries.filter(
      ([key]) =>
        CATALOG_SUBSYSTEM[key as keyof typeof CATALOG_SUBSYSTEM] ===
        'accounting',
    );
    expect(accounting.length).toBeGreaterThanOrEqual(11);
    expect(accounting.filter(([, config]) => config.noOwner !== true)).toEqual(
      [],
    );
  });

  it('keeps the owner of customers, suppliers, items and the groups', () => {
    for (const key of [
      'customer',
      'supplier',
      'item',
      'priceList',
      'customerGroup',
      'supplierGroup',
      'itemGroup',
      'territory',
    ] as const) {
      expect(CATALOG_CONFIGS[key]?.noOwner === true).toBe(false);
    }
  });
});
