import { describe, expect, it } from 'vitest';

import {
  failedCount,
  groupOf,
  jobsRow,
  sortRows,
} from '../../client/pages/settings/technical/task-rows';

const run = (outcome: 'completed' | 'failed', at: string) => ({
  outcome,
  scheduledAt: at,
  finishedAt: at,
});

describe('Tác vụ định kỳ rows', () => {
  it('groups a jobs scope by what it belongs to', () => {
    expect(groupOf('erp2.accounting-fx-fetch')).toBe('accounting');
    expect(groupOf('erp2.approval')).toBe('approval');
    expect(groupOf('erp2.assignment')).toBe('assignment');
    expect(groupOf('erp2.notices')).toBe('notice');
    expect(groupOf('@nocobase/app-plugin-agents')).toBe('ai');
    expect(groupOf('erp2.print')).toBe('system');
  });

  it('keeps the 14 firings newest first and falls back to the last run as one square', () => {
    const many = jobsRow('erp2.print', {
      jobName: 'sweep',
      every: 3_600_000,
      history: [
        run('failed', '2026-12-12T10:00:00Z'),
        run('completed', '2026-12-12T09:00:00Z'),
      ],
      lastRun: {
        jobId: '1',
        ...run('failed', '2026-12-12T10:00:00Z'),
      },
    });
    expect(many.runs.map((r) => r.square)).toEqual(['failed', 'ok']);
    expect(failedCount(many.runs)).toBe(1);
    expect(many.last?.failed).toBe(true);
    const old = jobsRow('erp2.print', {
      jobName: 'sweep',
      lastRun: { jobId: '1', ...run('completed', '2026-12-12T10:00:00Z') },
    });
    expect(old.runs).toHaveLength(1);
    expect(old.canToggle).toBe(false);
  });

  it('puts tasks whose last run failed first', () => {
    const ok = jobsRow('erp2.print', {
      jobName: 'a',
      lastRun: { jobId: '1', ...run('completed', '2026-12-12T10:00:00Z') },
    });
    const bad = jobsRow('erp2.print', {
      jobName: 'b',
      lastRun: { jobId: '2', ...run('failed', '2026-12-12T10:00:00Z') },
    });
    expect(sortRows([ok, bad]).map((r) => r.fallbackName)).toEqual(['b', 'a']);
  });
});
