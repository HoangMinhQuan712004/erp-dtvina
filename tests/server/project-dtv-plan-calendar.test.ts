// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  GAP,
  layOut,
  momentOf,
  startOf,
  workTo,
  type PlanStep,
} from '../../server/project/dtvina/plan/calendar.js';

/** "Tự xếp lịch" (`server/project/dtvina/plan/calendar.ts`): 07:30 to 17:00, no Sunday, 15 minutes between two operations, of one order or on one machine. */
const at = (text: string): number =>
  Math.round(Date.parse(`${text}:00Z`) / 60_000);
const said = (minutes: number): string =>
  new Date(minutes * 60_000).toISOString().slice(0, 16);
const step = (values: Partial<PlanStep> = {}): PlanStep => ({
  station: null,
  minutes: 60,
  before: [],
  held: null,
  ...values,
});
const laid = (
  steps: readonly PlanStep[],
  day: string,
  busy: ReadonlyMap<
    string,
    readonly { from: number; to: number }[]
  > = new Map(),
): string[] =>
  layOut(steps, startOf(day), busy).map(
    ({ from, to }) => `${said(from)} ${said(to)}`,
  );

describe('the calendar of the workshop', () => {
  it('lays one operation after the other from 07:30, 15 minutes apart', () => {
    expect(GAP).toBe(15);
    // 2026-12-28 is a Monday.
    expect(
      laid([step(), step({ minutes: 90, before: [0] })], '2026-12-28'),
    ).toEqual([
      '2026-12-28T07:30 2026-12-28T08:30',
      '2026-12-28T08:45 2026-12-28T10:15',
    ]);
  });

  it('carries work over the end of the day to the next morning', () => {
    // 570 minutes make a day: 600 leave 30 for the morning after.
    expect(laid([step({ minutes: 600 })], '2026-12-28')).toEqual([
      '2026-12-28T07:30 2026-12-29T08:00',
    ]);
    // A day filled to 17:00 ends there; the next operation begins in the morning.
    expect(
      laid([step({ minutes: 570 }), step({ before: [0] })], '2026-12-28'),
    ).toEqual([
      '2026-12-28T07:30 2026-12-28T17:00',
      '2026-12-29T07:30 2026-12-29T08:30',
    ]);
  });

  it('never works on a Sunday', () => {
    // 2027-01-02 is a Saturday, 2027-01-03 a Sunday.
    expect(laid([step({ minutes: 600 })], '2027-01-02')).toEqual([
      '2027-01-02T07:30 2027-01-04T08:00',
    ]);
    expect(laid([step()], '2027-01-03')).toEqual([
      '2027-01-04T07:30 2027-01-04T08:30',
    ]);
  });

  it('gives a machine one work at a time and moves back until it is free', () => {
    const busy = new Map([
      [
        'phay',
        [
          { from: at('2026-12-28T08:00'), to: at('2026-12-28T09:00') },
          { from: at('2026-12-28T09:30'), to: at('2026-12-28T10:00') },
        ],
      ],
    ]);
    // Neither before 08:00 nor between the two is there room for an hour; the machine is changed over before the next.
    expect(laid([step({ station: 'phay' })], '2026-12-28', busy)).toEqual([
      '2026-12-28T10:15 2026-12-28T11:15',
    ]);
    // A quarter of an hour and the change-over fit before the first; half an hour does not.
    expect(
      laid([step({ station: 'phay', minutes: 15 })], '2026-12-28', busy),
    ).toEqual(['2026-12-28T07:30 2026-12-28T07:45']);
    expect(
      laid([step({ station: 'phay', minutes: 30 })], '2026-12-28', busy),
    ).toEqual(['2026-12-28T10:15 2026-12-28T10:45']);
    // Another machine is free.
    expect(laid([step({ station: 'mai' })], '2026-12-28', busy)).toEqual([
      '2026-12-28T07:30 2026-12-28T08:30',
    ]);
  });

  it('puts two operations side by side on one machine one after the other', () => {
    expect(
      laid(
        [step({ station: 'phay' }), step({ station: 'phay' })],
        '2026-12-28',
      ),
    ).toEqual([
      '2026-12-28T07:30 2026-12-28T08:30',
      '2026-12-28T08:45 2026-12-28T09:45',
    ]);
  });

  it('keeps the hours typed by hand and lays the rest around them', () => {
    const typed = { from: at('2026-12-28T13:00'), to: at('2026-12-28T14:00') };
    expect(
      laid(
        [
          step({ station: 'phay', minutes: 400 }),
          step({ station: 'phay', before: [0], held: typed }),
          step({ before: [1] }),
        ],
        '2026-12-28',
      ),
    ).toEqual([
      // 400 minutes do not fit before 13:00 on the same machine.
      '2026-12-28T14:15 2026-12-29T11:25',
      '2026-12-28T13:00 2026-12-28T14:00',
      '2026-12-28T14:15 2026-12-28T15:15',
    ]);
  });

  it('ends a run by the hours of work and tells the moment on the clock of the company', () => {
    expect(said(workTo(at('2026-12-28T16:00'), 90))).toBe('2026-12-29T08:00');
    expect(momentOf(at('2026-12-28T07:30')).toISOString()).toBe(
      '2026-12-28T00:30:00.000Z',
    );
  });
});
