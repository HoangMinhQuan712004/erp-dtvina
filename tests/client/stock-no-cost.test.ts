import { expect, test } from 'vitest';

import { noCostErrors, noCostOf } from '../../client/pages/stock/no-cost';

// What the API client throws: the reason on the error, the metadata in the answer's body.
const refusal = (reason: string, metadata: Record<string, unknown>) =>
  Object.assign(new Error(reason), {
    reason,
    payload: { error: { reason, metadata } },
  });

test('the refusal of an unpriced receipt names the item and the line to mark', () => {
  const found = noCostOf(
    refusal('ACCOUNTING_STOCK_RECEIPT_PRICE', {
      item: 'Sơn đỏ',
      location: { field: 'basicRate', line: 'items', row: 2 },
    }),
  );
  expect(found).toEqual({ item: 'Sơn đỏ', at: 1 });
  expect(noCostErrors(found!, 'Chưa có giá')).toEqual({
    'lines.items.1.itemCode': 'Chưa có giá',
  });
});

test('another refusal is not read as a missing cost', () => {
  expect(noCostOf(refusal('OTHER', { item: 'x' }))).toBeUndefined();
  expect(noCostOf(new Error('x'))).toBeUndefined();
});
