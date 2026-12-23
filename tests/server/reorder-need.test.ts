// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { reorderNeed } from '../../server/purchasing/reorder-need.js';

describe('how much a reorder row asks for', () => {
  it('tops up to the maximum at or below the minimum, counting what is on the way', () => {
    const paint = { level: 800, max: 2000, qty: 0 };
    expect(reorderNeed(paint, 620)).toBe(1380);
    expect(reorderNeed(paint, 620 + 500)).toBe(0);
    expect(reorderNeed(paint, 620 + 100)).toBe(1280);
    expect(reorderNeed(paint, 800)).toBe(1200);
    expect(reorderNeed(paint, 801)).toBe(0);
  });

  it('asks the quantity each time on a row without a maximum', () => {
    expect(reorderNeed({ level: 80, max: 0, qty: 275 }, 25)).toBe(275);
    expect(reorderNeed({ level: 100, max: 0, qty: 10 }, 0)).toBe(110);
    expect(reorderNeed({ level: 0, max: 0, qty: 0 }, 0)).toBe(0);
  });
});
