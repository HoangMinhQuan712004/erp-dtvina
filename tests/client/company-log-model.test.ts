import { describe, expect, it } from 'vitest';

import {
  changeKind,
  shownValue,
} from '../../client/pages/settings/accounting/company-log-model.js';

describe('a line of the company change log', () => {
  it('tells filling in, editing and clearing apart', () => {
    expect(changeKind({ before: null, after: '0109876543' })).toEqual({
      kind: 'fill',
      before: undefined,
      after: '0109876543',
    });
    expect(changeKind({ before: 'a', after: 'b' })).toMatchObject({
      kind: 'edit',
      before: 'a',
      after: 'b',
    });
    expect(changeKind({ before: 'a', after: '' })).toMatchObject({
      kind: 'clear',
      before: 'a',
    });
  });

  it('never prints the bytes of an image and shortens long text', () => {
    expect(shownValue('data:image/png;base64,AAAA')).toBeUndefined();
    expect(shownValue('x'.repeat(100))).toHaveLength(49);
    expect(shownValue('  Hà Nội ')).toBe('Hà Nội');
  });
});
