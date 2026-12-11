import { expect, test } from 'vitest';

import {
  groupTyped,
  marksFor,
  parseTyped,
  showNumber,
} from '../../client/pages/settings/process/grouped-number';
import { recordSubtitle } from '../../client/pages/print/record-subtitle';

const vi = marksFor('vi-VN');
const en = marksFor('en-US');

test("typing digits groups the thousands with the language's own mark", () => {
  expect(groupTyped('1000000', vi)).toBe('1.000.000');
  expect(groupTyped('1.000.0000', vi)).toBe('10.000.000');
  expect(groupTyped('1000000', en)).toBe('1,000,000');
  expect(groupTyped('12,5', vi)).toBe('12,5');
  expect(groupTyped('1234,', vi)).toBe('1.234,');
});

test('the value kept is a number', () => {
  expect(parseTyped('1.000.000', vi)).toBe(1_000_000);
  expect(parseTyped('1.234,5', vi)).toBe(1234.5);
  expect(parseTyped('1,000,000', en)).toBe(1_000_000);
  expect(parseTyped('', vi)).toBe('');
  expect(showNumber(50_000_000, vi)).toBe('50.000.000');
  expect(showNumber(1234.5, vi)).toBe('1.234,5');
  expect(showNumber(undefined, vi)).toBe('');
});

test('a record is told apart by its date and the other side of the document', () => {
  expect(
    recordSubtitle({
      id: '1',
      number: 'HDB-1',
      postingDate: '2026-12-04',
      customerName: 'Khách hàng A',
    }),
  ).toBe('04/12/2026, Khách hàng A');
  expect(recordSubtitle({ id: '2', postingDate: '2026-12-04' })).toBe(
    '04/12/2026',
  );
});
