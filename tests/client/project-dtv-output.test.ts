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

  it('gives every operation a minute at least, and asks for the times where there is no room', () => {
    const times = (lastEnd: string, done: readonly number[] = [0, 0]) =>
      sheet(done, {}, Date.parse(`2026-12-30T${lastEnd}+07:00`)).map(
        ({ from, to, problem }) => [from.slice(11), to.slice(11), problem?.key],
      );
    expect(times('14:58:00')).toEqual([
      ['14:58', '14:59', undefined],
      ['14:59', '15:00', undefined],
    ]);
    // One minute for two operations, then none at all.
    expect(times('14:59:00')).toEqual([
      ['14:59', '15:00', undefined],
      ['15:00', '15:00', 'short'],
    ]);
    expect(times('15:00:10').map(([, , key]) => key)).toEqual([
      'short',
      'short',
    ]);
    // An operation with nothing left asks for nothing.
    expect(times('15:00:10', [10, 0]).map(([, , key]) => key)).toEqual([
      undefined,
      'short',
    ]);
    // The times a person types settle it; the same minute twice does not.
    const lastEnd = Date.parse('2026-12-30T15:00:00+07:00');
    const own = { from: '2026-12-30T13:00', to: '2026-12-30T14:00' };
    expect(sheet([0], { r1: own }, lastEnd)[0].problem).toBeUndefined();
    expect(
      sheet([0], { r1: { ...own, to: own.from } }, lastEnd)[0].problem,
    ).toEqual({ key: 'time' });
  });

  it('proposes the hours of work, and other hours only for want of room', () => {
    const times = (
      now: string,
      {
        minutes = 60,
        lastEnd = '',
      }: { minutes?: number; lastEnd?: string } = {},
    ) => {
      const record = order([0, 0]);
      return sheetOf(
        operationsOf({
          ...record,
          lines: {
            operations: record.lines.operations.map((operation) => ({
              ...operation,
              timeInMins: minutes,
            })),
          },
        }),
        {},
        Date.parse(`2026-12-${now}:00+07:00`),
        lastEnd ? Date.parse(`2026-12-${lastEnd}:00+07:00`) : 0,
      ).map(({ from, to }) => `${from.slice(8)} ${to.slice(8)}`);
    };
    // In the night: the afternoon before.
    expect(times('30T01:57')).toEqual([
      '29T15:00 29T16:00',
      '29T16:00 29T17:00',
    ]);
    // On a Monday morning: one fits, and the other goes over the Sunday, not over the night.
    expect(times('28T08:45')).toEqual([
      '26T16:00 26T17:00',
      '28T07:45 28T08:45',
    ]);
    // Longer than a day of work: outside the hours, for as long as it takes.
    expect(times('30T15:00', { minutes: 600 })).toEqual([
      '29T07:00 29T17:00',
      '30T05:00 30T15:00',
    ]);
    // The last output leaves no room in the hours of work.
    expect(times('30T20:00', { lastEnd: '30T16:50' })).toEqual([
      '30T18:00 30T19:00',
      '30T19:00 30T20:00',
    ]);
  });

  it('gives a minute to an operation without a standard time', () => {
    const record = order([0]);
    const [row] = sheetOf(
      operationsOf({
        ...record,
        lines: {
          operations: record.lines.operations.map((operation) => ({
            ...operation,
            timeInMins: 0,
          })),
        },
      }),
      {},
      NOW,
      0,
    );
    expect([row.from, row.to, row.problem]).toEqual([
      '2026-12-30T14:59',
      '2026-12-30T15:00',
      undefined,
    ]);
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

  it('holds every operation but the first to the material issued', () => {
    const issued = (
      pieces: number,
      typed: Parameters<typeof sheetOf>[1] = {},
    ) =>
      sheetOf(
        operationsOf(order([4, 2])),
        typed,
        NOW,
        0,
        new Map([['', pieces]]),
      );
    expect(issued(5).map(({ qty }) => qty)).toEqual([6, 3]);
    expect(issued(0).map(({ qty }) => qty)).toEqual([6, 0]);
    expect(issued(5, { r2: { qty: '4' } })[1].problem).toEqual({
      key: 'material',
      left: 3,
    });
    expect(issued(10).map(({ qty }) => qty)).toEqual([6, 8]);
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
