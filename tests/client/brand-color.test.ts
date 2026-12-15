import { describe, expect, it } from 'vitest';

import { isWideLogo } from '../../client/lib/brand-color';

describe('the shape of a logo', () => {
  it('tells a wordmark from a square logo', () => {
    expect(isWideLogo(400, 100)).toBe(true);
    expect(isWideLogo(100, 100)).toBe(false);
    expect(isWideLogo(10, 0)).toBe(false);
  });
});
