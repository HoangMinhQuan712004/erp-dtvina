import { describe, expect, it } from 'vitest';

import { TYPE_ALIASES } from '../../client/pages/settings/numbering/model.js';
import { foldSearchText } from '../../client/lib/search-text.js';

describe('numbering type search aliases', () => {
  it('lets "phiếu thu" and its unaccented spelling find the payment document', () => {
    const words = (TYPE_ALIASES.paymentEntry ?? []).map(foldSearchText);
    expect(
      words.some((word) => word.includes(foldSearchText('phiếu thu'))),
    ).toBe(true);
    expect(words.some((word) => word.includes('phieu chi'))).toBe(true);
  });
});
