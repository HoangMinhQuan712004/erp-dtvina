import { describe, expect, it } from 'vitest';

import { dueTime, workDue } from '../../client/pages/work/model';
import type { WorkItem } from '../../client/components/assignment/model';

const t = (key: string, options?: Record<string, unknown>) =>
  options?.count === undefined ? key : `${key}:${String(options.count)}`;
const now = new Date('2026-12-24T09:00:00').getTime();
const item = (due: string | null, dueAt: string | null = null): WorkItem =>
  ({ dueAt, summary: { due } }) as unknown as WorkItem;

describe('when a work item is wanted', () => {
  it("takes the document's date and says late, today or the day", () => {
    expect(workDue(item('2026-12-23'), t, now)).toEqual({
      text: 'workPage.due.late:1',
      late: true,
    });
    expect(workDue(item('2026-12-24'), t, now)).toEqual({
      text: 'workPage.due.today',
      late: false,
    });
    expect(workDue(item('2026-12-28'), t, now)?.text).toBe('28/12');
    expect(workDue(item(null), t, now)).toBeNull();
  });

  it("takes the item's own deadline when it comes first, and sorts the soonest first", () => {
    const own = item('2026-12-28', '2026-12-23T08:00:00');
    expect(workDue(own, t, now)?.late).toBe(true);
    expect(dueTime(own)).toBeLessThan(dueTime(item('2026-12-24')));
    expect(dueTime(item(null))).toBeGreaterThan(dueTime(item('2027-01-01')));
  });
});
