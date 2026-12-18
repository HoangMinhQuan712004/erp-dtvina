// @vitest-environment node
import { describe, expect, test } from 'vitest';

import { SEED_TEMPLATES, shippedTemplate } from '../../server/print/seeds.js';

describe('shipped print templates', () => {
  test('every seed names a file the application carries, and its key is its own', () => {
    const keys = SEED_TEMPLATES.map((seed) => seed.seedKey);
    expect(new Set(keys).size).toBe(keys.length);
    for (const seed of SEED_TEMPLATES)
      expect(shippedTemplate(seed.file).subarray(0, 2).toString()).toBe('PK');
  });
});
