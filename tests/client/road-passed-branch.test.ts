import { describe, expect, it } from 'vitest';

import { passedBranchText } from '../../client/components/approval/road-branches.js';

/** An order of 30 million under "from 50 million, the director approves", and the same order of 70 million. */
describe('the branch of a condition that was not taken', () => {
  it('says the steps that stand on it', () => {
    expect(passedBranchText(['Giám đốc'], [])).toEqual({
      key: 'stepsApprove',
      steps: 'Giám đốc',
    });
  });

  it('says who is not asked only when it has no step', () => {
    expect(passedBranchText([], ['Giám đốc'])).toEqual({
      key: 'noNeed',
      steps: 'Giám đốc',
    });
    expect(passedBranchText([], [])).toEqual({ key: 'noMore', steps: '' });
  });
});
