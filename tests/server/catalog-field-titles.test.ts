import { describe, expect, it } from 'vitest';

import { CATALOG_TYPES } from '../../server/catalogs/types.js';

// A link field is labelled by its own key, not by the catalog it names: "Bảng giá mặc định", not "Bảng giá".
describe('catalog field titles', () => {
  it('labels every field by its own key', () => {
    for (const type of CATALOG_TYPES) {
      for (const [key, field] of Object.entries(type.fields)) {
        expect(field.title, `${type.key}.${key}`).toBe(
          `catalogs.fields.${key}`,
        );
      }
    }
  });
});
