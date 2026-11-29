import { expect, test } from 'vitest';

import { AccountingError } from '../../server/accounting/errors.js';
import { assertCanDeleteCancelledEntries } from '../../server/accounting/immutable.js';

// 8.3 of docs/design/accounting-fields/gd2-so-ky-chieu.md: a repost never deletes cancelled entries of an immutable ledger.
test('deleting cancelled entries is refused only while the immutable ledger is on', () => {
  expect(() =>
    assertCanDeleteCancelledEntries({ enableImmutableLedger: false }),
  ).not.toThrow();
  try {
    assertCanDeleteCancelledEntries({ enableImmutableLedger: true });
    expect.unreachable();
  } catch (error) {
    expect(error).toBeInstanceOf(AccountingError);
    expect((error as AccountingError).reason).toBe(
      'ACCOUNTING_IMMUTABLE_REPOST_DELETE',
    );
  }
});
