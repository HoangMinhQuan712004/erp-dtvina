/** Which read of the camera is taken (scan-accept): check digits, two reads where there is none, the same code again. */
import { describe, expect, it } from 'vitest';

import {
  confirmReads,
  nearestMiddle,
  plainCode,
  repeatGate,
} from '../../client/components/scan-accept.js';

describe('taking a read', () => {
  it('takes a checked code at once and refuses a wrong check digit', () => {
    const sure = confirmReads();
    expect(sure({ value: '8936012345674', format: 'EAN13' }, 0)).toBe(
      '8936012345674',
    );
    expect(
      sure({ value: '8936012345675', format: 'EAN13' }, 0),
    ).toBeUndefined();
    expect(sure({ value: 'LO-1', format: 'Code128' }, 0)).toBe('LO-1');
  });

  it('wants an unchecked code twice in a row, soon', () => {
    const sure = confirmReads();
    expect(sure({ value: 'KHO-A1', format: 'Code39' }, 0)).toBeUndefined();
    expect(sure({ value: 'KHO-A', format: 'Code39' }, 100)).toBeUndefined();
    expect(sure({ value: 'KHO-A1', format: 'Code39' }, 200)).toBeUndefined();
    expect(sure({ value: 'KHO-A1', format: 'Code39' }, 300)).toBe('KHO-A1');
    expect(
      sure({ value: '18936012345671', format: 'ITF' }, 400),
    ).toBeUndefined();
    expect(
      sure({ value: '18936012345671', format: 'ITF' }, 5000),
    ).toBeUndefined();
  });

  it('gives a UPC code as the 12 digits printed under it', () => {
    expect(plainCode({ value: '0012345678905', format: 'EAN13' })).toBe(
      '012345678905',
    );
    expect(plainCode({ value: '0012345678905', format: 'Code128' })).toBe(
      '0012345678905',
    );
  });
});

describe('a camera that stays open', () => {
  it('gives a code once while it is in sight, again after it has been away', () => {
    const fresh = repeatGate();
    expect(fresh('A', 0)).toBe(true);
    expect(fresh('A', 2000)).toBe(false);
    expect(fresh('A', 4000)).toBe(false);
    expect(fresh('A', 6600)).toBe(true);
  });

  it('loses none of different codes one after another', () => {
    const fresh = repeatGate();
    expect(['A', 'B', 'C'].map((code, at) => fresh(code, at * 300))).toEqual([
      true,
      true,
      true,
    ]);
    // Back to the first after it was away: one more of it.
    expect(fresh('A', 1500)).toBe(true);
  });

  it('does not let two labels in sight take turns', () => {
    const fresh = repeatGate();
    const given = [0, 1, 2, 3, 4, 5].filter((at) =>
      fresh(at % 2 ? 'B' : 'A', at * 100),
    );
    expect(given).toEqual([0, 1]);
  });
});

describe('the middle of the frame', () => {
  it('takes the code across the middle and none that only shows at an edge', () => {
    const edge = { span: { top: 0, bottom: 0.2 } };
    const middle = { span: { top: 0.4, bottom: 0.6 } };
    expect(nearestMiddle([edge, middle])).toBe(middle);
    expect(nearestMiddle([edge])).toBeUndefined();
  });
});
