// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  buildSchedule,
  type ScheduleAsset,
  type ScheduleBook,
  type ScheduleEnv,
  type ScheduleRow,
} from '../../server/accounting/asset-schedule-math.js';

/**
 * The numbers of the depreciation schedule (B20-2, docs/design/accounting-fields/gd3-tai-san.md 3.1, 4.1; ERPNext
 * `deppreciation_schedule_controller.py`, `depreciation_methods.py`). Pure: no database. The straight line example of 4.1 is the
 * specification's own (120,000,000 over 60 months is 2,000,000 each); the others are worked by hand in the comments.
 */

const sum = (rows: readonly ScheduleRow[]): number =>
  rows.reduce((total, row) => total + row.depreciationAmount, 0);

const env = (extra: Partial<ScheduleEnv> = {}): ScheduleEnv => ({
  calculateDeprUsingTotalDays: false,
  fiscalYear: (date) => {
    const year = date.slice(0, 4);
    return { start: `${year}-01-01`, end: `${year}-12-31` };
  },
  shiftFactors: new Map<string, number>([
    ['Ca ngày', 1],
    ['Ca đêm', 1.5],
  ]),
  defaultShift: 'Ca ngày',
  precision: 0,
  ...extra,
});

const asset = (extra: Partial<ScheduleAsset> = {}): ScheduleAsset => ({
  availableForUseDate: '2026-01-01',
  openingAccumulatedDepreciation: 0,
  openingNumberOfBookedDepreciations: 0,
  ...extra,
});

const book = (extra: Partial<ScheduleBook> = {}): ScheduleBook => ({
  depreciationMethod: 'straightLine',
  totalNumberOfDepreciations: 60,
  frequencyOfDepreciation: 1,
  depreciationStartDate: '2026-01-31',
  expectedValueAfterUsefulLife: 0,
  valueAfterDepreciation: 120_000_000,
  rateOfDepreciation: 0,
  dailyProrataBased: false,
  shiftBased: false,
  increaseInAssetLife: 0,
  ...extra,
});

describe('straight line', () => {
  it('120,000,000 over 60 months is 2,000,000 each, the last day of every month (spec 4.1)', () => {
    const rows = buildSchedule(asset(), book(), env());
    expect(rows).toHaveLength(60);
    expect(rows[0]).toMatchObject({
      scheduleDate: '2026-01-31',
      depreciationAmount: 2_000_000,
      accumulatedDepreciationAmount: 2_000_000,
    });
    expect(rows[1]).toMatchObject({
      scheduleDate: '2026-02-28',
      accumulatedDepreciationAmount: 4_000_000,
    });
    expect(rows[11]).toMatchObject({
      scheduleDate: '2026-12-31',
      accumulatedDepreciationAmount: 24_000_000,
    });
    expect(rows[59]).toMatchObject({
      scheduleDate: '2030-12-31',
      depreciationAmount: 2_000_000,
      accumulatedDepreciationAmount: 120_000_000,
    });
  });

  it('keeps the salvage value: 100,000,000 less 10,000,000 over 60 months is 1,500,000 each', () => {
    const rows = buildSchedule(
      asset(),
      book({
        valueAfterDepreciation: 100_000_000,
        expectedValueAfterUsefulLife: 10_000_000,
      }),
      env(),
    );
    expect(rows).toHaveLength(60);
    expect(rows[0]!.depreciationAmount).toBe(1_500_000);
    expect(rows[59]!.accumulatedDepreciationAmount).toBe(90_000_000);
  });

  it('the last row takes what the rounding left: 100,000,000 over 3 periods is 33,333,333 twice and 33,333,334', () => {
    const rows = buildSchedule(
      asset(),
      book({
        totalNumberOfDepreciations: 3,
        valueAfterDepreciation: 100_000_000,
        depreciationStartDate: '2026-01-31',
      }),
      env(),
    );
    expect(rows.map((row) => row.depreciationAmount)).toEqual([
      33_333_333, 33_333_333, 33_333_334,
    ]);
    expect(sum(rows)).toBe(100_000_000);
  });

  it('a first month that is not whole: the first row is smaller, one more row ends the schedule, and the total is exact', () => {
    // Available on the 16th, the first depreciation on the last day of that month: half a month, then 60 whole ones less half.
    const rows = buildSchedule(
      asset({ availableForUseDate: '2026-01-16' }),
      book({ depreciationStartDate: '2026-01-31' }),
      env(),
    );
    expect(rows.length).toBe(61);
    expect(rows[0]!.scheduleDate).toBe('2026-01-31');
    expect(rows[0]!.depreciationAmount).toBeLessThan(2_000_000);
    expect(rows[0]!.depreciationAmount).toBeGreaterThan(0);
    expect(rows[rows.length - 1]!.depreciationAmount).toBeLessThan(2_000_000);
    expect(sum(rows)).toBe(120_000_000);
    expect(rows[rows.length - 1]!.accumulatedDepreciationAmount).toBe(
      120_000_000,
    );
  });

  it('daily pro rata: the first row is the days left in the month over the days of the year', () => {
    const rows = buildSchedule(
      asset({ availableForUseDate: '2026-01-16' }),
      book({
        dailyProrataBased: true,
        totalNumberOfDepreciations: 12,
        valueAfterDepreciation: 36_500_000,
      }),
      env(),
    );
    expect(sum(rows)).toBe(36_500_000);
    expect(rows[0]!.depreciationAmount).toBeLessThan(
      rows[1]!.depreciationAmount,
    );
  });

  it('opening accumulated depreciation: the rows already depreciated are not made again', () => {
    const rows = buildSchedule(
      asset({
        openingAccumulatedDepreciation: 12_000_000,
        openingNumberOfBookedDepreciations: 6,
      }),
      book({
        valueAfterDepreciation: 108_000_000,
        depreciationStartDate: '2026-07-31',
      }),
      env(),
    );
    expect(rows).toHaveLength(54);
    expect(rows[0]!.accumulatedDepreciationAmount).toBe(12_000_000 + 2_000_000);
    expect(rows[53]!.accumulatedDepreciationAmount).toBe(120_000_000);
  });

  it('a booked row is kept and the rest planned again around it', () => {
    const first = buildSchedule(asset(), book(), env());
    first[0]!.journalEntry = 'PKT-1';
    first[1]!.journalEntry = 'PKT-2';
    // The book now holds the value less the two booked rows.
    const again = buildSchedule(
      asset(),
      book({ valueAfterDepreciation: 116_000_000 }),
      env(),
      first,
    );
    expect(again).toHaveLength(60);
    expect(again[0]!.journalEntry).toBe('PKT-1');
    expect(again[1]!.journalEntry).toBe('PKT-2');
    expect(again[2]!.journalEntry).toBeNull();
    expect(sum(again)).toBe(120_000_000);
  });
});

// A value adjustment lowers the card by 1,000,000 and its cancellation gives it back: cost and life are as before, so every row
// has to be what it was before (owner 2026-12-17: a 30/09 start planned 983,890 instead of 983,333 after the cancel).
describe('adjusted and cancelled, the schedule is what it was', () => {
  const booked = (rows: readonly ScheduleRow[], count: number) =>
    rows.map((row, index) =>
      index < count ? { ...row, journalEntry: `JE${index + 1}` } : row,
    );
  const roundTrip = (
    card: Partial<ScheduleAsset>,
    start: string,
  ): { before: ScheduleRow[]; after: ScheduleRow[] } => {
    const of = asset(card);
    const at = (value: number) =>
      book({
        depreciationStartDate: start,
        expectedValueAfterUsefulLife: 1_000_000,
        valueAfterDepreciation: value,
      });
    const opening = of.openingAccumulatedDepreciation;
    const before = booked(
      buildSchedule(of, at(60_000_000 - opening), env()),
      3,
    );
    const left = 60_000_000 - opening - sum(before.slice(0, 3));
    const down = buildSchedule(of, at(left - 1_000_000), env(), before);
    return { before, after: buildSchedule(of, at(left), env(), down) };
  };

  it.each([
    ['30/09', '2026-09-30', '2026-08-31'],
    ['28/02', '2027-02-28', '2027-01-31'],
    ['31/01', '2027-01-31', '2026-12-31'],
    ['30/11', '2026-11-30', '2026-10-31'],
  ])('start on %s, the last day of a month', (_name, start, available) => {
    const { before, after } = roundTrip(
      { availableForUseDate: available },
      start,
    );
    expect(after).toEqual(before);
  });

  it('a card with opening depreciation', () => {
    const { before, after } = roundTrip(
      {
        availableForUseDate: '2026-05-31',
        openingAccumulatedDepreciation: 2_949_999,
        openingNumberOfBookedDepreciations: 3,
      },
      '2026-09-30',
    );
    expect(after).toEqual(before);
  });

  it.each([
    ['a month end start, available mid month', '2026-09-30', '2026-09-15'],
    ['a start that is not a month end', '2026-09-15', '2026-08-15'],
  ])('%s', (_name, start, available) => {
    const { before, after } = roundTrip(
      { availableForUseDate: available },
      start,
    );
    expect(after).toEqual(before);
  });
});

describe('declining methods', () => {
  it('written down value: a rate on what is left, the last row down to the salvage value', () => {
    // 40% a year on 100,000,000 over 3 years: 40,000,000, 24,000,000, then what is left above the salvage value.
    const rows = buildSchedule(
      asset(),
      book({
        depreciationMethod: 'writtenDownValue',
        totalNumberOfDepreciations: 3,
        frequencyOfDepreciation: 12,
        valueAfterDepreciation: 100_000_000,
        expectedValueAfterUsefulLife: 10_000_000,
        rateOfDepreciation: 40,
        depreciationStartDate: '2026-12-31',
      }),
      env(),
    );
    expect(rows.map((row) => row.depreciationAmount)).toEqual([
      40_000_000, 24_000_000, 26_000_000,
    ]);
    expect(rows[2]!.accumulatedDepreciationAmount).toBe(90_000_000);
  });

  it('double declining balance: twice the straight line rate on what is left', () => {
    // 5 yearly periods, 100,000,000, rate = 2 / 5 = 40% (the controller takes the rate of the book): the same first row as above.
    const rows = buildSchedule(
      asset(),
      book({
        depreciationMethod: 'doubleDecliningBalance',
        totalNumberOfDepreciations: 5,
        frequencyOfDepreciation: 12,
        valueAfterDepreciation: 100_000_000,
        expectedValueAfterUsefulLife: 0,
        // asset.py `get_depreciation_rate`: 200 / (periods in years).
        rateOfDepreciation: 40,
        depreciationStartDate: '2026-12-31',
      }),
      env(),
    );
    expect(rows[0]!.depreciationAmount).toBe(40_000_000);
    expect(rows[1]!.depreciationAmount).toBe(24_000_000);
    expect(sum(rows)).toBe(100_000_000);
  });
});

describe('manual', () => {
  it('starts as the straight line rows (the controller treats Straight Line and Manual alike); a person then edits them', () => {
    const manual = buildSchedule(
      asset(),
      book({ depreciationMethod: 'manual' }),
      env(),
    );
    const line = buildSchedule(asset(), book(), env());
    expect(manual).toEqual(line);
  });
});

describe('shift based', () => {
  it('each period takes the share of its shift factor: 1 and 1.5 over 100,000,000 is 40,000,000 and 60,000,000', () => {
    const rows = buildSchedule(
      asset(),
      book({
        shiftBased: true,
        totalNumberOfDepreciations: 2,
        valueAfterDepreciation: 100_000_000,
      }),
      env(),
      [
        {
          scheduleDate: '2026-01-31',
          depreciationAmount: 0,
          accumulatedDepreciationAmount: 0,
          journalEntry: null,
          shift: 'Ca ngày',
        },
        {
          scheduleDate: '2026-02-28',
          depreciationAmount: 0,
          accumulatedDepreciationAmount: 0,
          journalEntry: null,
          shift: 'Ca đêm',
        },
      ],
    );
    expect(rows.map((row) => row.depreciationAmount)).toEqual([
      40_000_000, 60_000_000,
    ]);
    expect(rows.map((row) => row.shift)).toEqual(['Ca ngày', 'Ca đêm']);
  });

  it('a new schedule takes the default shift for every period', () => {
    const rows = buildSchedule(
      asset(),
      book({
        shiftBased: true,
        totalNumberOfDepreciations: 4,
        valueAfterDepreciation: 100_000_000,
      }),
      env(),
    );
    expect(rows.map((row) => row.shift)).toEqual(Array(4).fill('Ca ngày'));
    expect(rows.every((row) => row.depreciationAmount === 25_000_000)).toBe(
      true,
    );
  });

  it('refuses a shift based book when no shift factor is the default', () => {
    expect(() =>
      buildSchedule(
        asset(),
        book({ shiftBased: true, totalNumberOfDepreciations: 4 }),
        env({ defaultShift: null }),
      ),
    ).toThrow(/default Asset Shift Factor/);
  });
});

describe('what the schedule refuses', () => {
  it('a start date before the available date', () => {
    expect(() =>
      buildSchedule(
        asset({ availableForUseDate: '2026-03-01' }),
        book({ depreciationStartDate: '2026-01-31' }),
        env(),
      ),
    ).toThrow();
  });
});
