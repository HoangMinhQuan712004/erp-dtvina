import { describe, expect, it } from 'vitest';

import plugin from '../../server/index.js';

describe('@erp2/app-plugin-concurrency-redis', () => {
  it('declares only its selected Server capabilities', () => {
    expect(plugin).toMatchObject({
      packageName: '@erp2/app-plugin-concurrency-redis',
      serviceProviders: expect.any(Array),
    });
  });
});
