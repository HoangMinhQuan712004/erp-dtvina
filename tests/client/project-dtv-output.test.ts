/** The sheet "Ghi sản lượng" (`client/project/dtvina/output/model.ts`): what it proposes and what it holds back. */
import { describe, expect, it } from 'vitest';

import {
  bodyOf,
  hasOutputLeft,
  namesOf,
  operationsOf,
  sheetOf,
  wholeSheet,
} from '../../client/project/dtvina/output/model.js';

const NOW = Date.parse('2026-12-30T15:00:30+07:00');
const order = (done: readonly number[], status = 'active') => ({
  status,
  qty: 10,
  uomId: 'cai',
  lines: {
    operations: done.map((completedQty, index) => ({
      id: `r${index + 1}`,
      sequence: index + 1,
      operationId: `o${index + 1}`,
      workstationId: 'w',
      timeInMins: 60,
      completedQty,
      processLossQty: 0,
      status:
        completedQty === 10
          ? 'completed'
          : completedQty
            ? 'inProgress'
            : 'pending',
    })),
  },
});
const sheet = (
  done: readonly number[],
  typed: Parameters<typeof sheetOf>[1] = {},
  lastEnd = 0,
) => sheetOf(operationsOf(order(done)), typed, NOW, lastEnd);

describe('the sheet of output', () => {
  it('proposes all that is left, one operation after the other, ending now', () => {
    expect(sheet([4, 0]).map(({ qty, from, to }) => [qty, from, to])).toEqual([
      [6, '2026-12-30T13:24', '2026-12-30T14:00'],
      [10, '2026-12-30T14:00', '2026-12-30T15:00'],
    ]);
    expect(bodyOf(sheet([10, 4])).rows).toEqual([
      {
        operationRowId: 'r2',
        qty: 6,
        employeeName: null,
        fromTime: '2026-12-30T07:24:00.000Z',
        toTime: '2026-12-30T08:00:00.000Z',
      },
    ]);
  });

  it('begins no earlier than the last output, and never ends after now', () => {
    const lastEnd = Date.parse('2026-12-30T14:40:00+07:00');
    expect(
      sheet([0, 0], {}, lastEnd).map(({ from, to }) => [
        from.slice(11),
        to.slice(11),
      ]),
    ).toEqual([
      ['14:40', '14:50'],
      ['14:50', '15:00'],
    ]);
    const later = Date.parse('2026-12-31T09:00:00+07:00');
    for (const { to } of sheet([0, 0], {}, later))
      expect(to).toBe('2026-12-30T15:00');
  });

  it('follows what is typed above, and says what is too much', () => {
    expect(sheet([0, 0], { r1: { qty: '4' } }).map(({ qty }) => qty)).toEqual([
      4, 4,
    ]);
    expect(
      sheet([0, 0], { r1: { qty: '4' }, r2: { qty: '5' } })[1].problem,
    ).toEqual({ key: 'before', left: 4, before: 'r1' });
    expect(sheet([4, 0], { r1: { qty: '7' } })[0].problem).toEqual({
      key: 'left',
      left: 6,
    });
    expect(sheet([0], { r1: { from: '2026-12-30T16:00' } })[0].problem).toEqual(
      { key: 'time' },
    );
  });

  it('writes one name down the sheet until another is typed', () => {
    const typed = { r1: { qty: '4', who: 'Tổ 1 ' }, r3: { who: 'Tổ 2' } };
    expect(sheet([0, 0, 0], typed).map(({ who }) => who)).toEqual([
      'Tổ 1 ',
      'Tổ 1 ',
      'Tổ 2',
    ]);
    expect(namesOf(operationsOf(order([0, 0, 0])), typed)).toEqual([
      'Tổ 1',
      'Tổ 2',
    ]);
    // "Ghi hết các công đoạn" takes the names and leaves the quantities.
    expect(
      sheet([0, 0, 0], wholeSheet(typed)).map(({ qty, who }) => [qty, who]),
    ).toEqual([
      [10, 'Tổ 1 '],
      [10, 'Tổ 1 '],
      [10, 'Tổ 2'],
    ]);
  });

  it('is offered while an order in work has an operation to do', () => {
    expect(hasOutputLeft(order([10, 9]))).toBe(true);
    expect(hasOutputLeft(order([10, 10]))).toBe(false);
    expect(hasOutputLeft(order([0, 0], 'draft'))).toBe(false);
    expect(hasOutputLeft({ status: 'active', qty: 1, lines: {} })).toBe(false);
  });
});
