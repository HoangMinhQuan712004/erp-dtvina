// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  recentOf,
  summarise,
  targetOf,
  type PrintRunRow,
} from '../../server/print/stats.js';

const row = (
  over: Partial<PrintRunRow> & { details?: Record<string, unknown> } = {},
): PrintRunRow => {
  const { details, ...rest } = over;
  return {
    occurredAt: '2026-12-12T03:00:00.000Z',
    actorId: 'u1',
    actorName: 'Nguyễn Thị Hoa',
    objectType: 'paymentEntry',
    objectId: 'PC-1',
    objectLabel: 'PC-2026-00001',
    changes: {
      details: { templateId: 'tpl-a', template: 'Phiếu chi', ...details },
    },
    ...rest,
  };
};

describe('print stats', () => {
  it('counts real prints by target and template and leaves out tries', () => {
    const stats = summarise([
      row(),
      row({
        occurredAt: '2026-12-12T05:00:00.000Z',
        actorId: 'u2',
        actorName: 'Lê Thu Hà',
      }),
      row({ details: { preview: true } }),
      row({
        objectType: 'print.report',
        objectId: 'tt99.b01',
        details: { templateId: 'tpl-b', template: 'B01-DN' },
      }),
      // Stored as text by some databases.
      row({
        changes: JSON.stringify({
          details: { templateId: 'tpl-a', template: 'Phiếu chi' },
        }),
      }),
    ]);
    expect(stats.total.runs).toBe(4);
    expect(stats.targets['document:paymentEntry']).toMatchObject({
      runs: 3,
      people: 2,
    });
    expect(stats.targets['report:tt99.b01'].runs).toBe(1);
    expect(stats.templates['tpl-a']).toMatchObject({
      runs: 3,
      people: 2,
      lastAt: '2026-12-12T05:00:00.000Z',
      lastBy: 'Lê Thu Hà',
    });
    expect(stats.topPeople[0]).toEqual({ name: 'Nguyễn Thị Hoa', runs: 3 });
    expect(stats.topTemplates[0]).toEqual({
      id: 'tpl-a',
      name: 'Phiếu chi',
      runs: 3,
    });
  });

  it('answers zeros for nothing and names the target of a row', () => {
    const stats = summarise([]);
    expect(stats.total).toEqual({
      runs: 0,
      people: 0,
      lastAt: null,
      lastBy: null,
    });
    expect(targetOf(row({ objectType: null }))).toBeNull();
    expect(
      targetOf(row({ objectType: 'print.report', objectId: null })),
    ).toBeNull();
  });

  it('lists the latest five prints of one template, newest first, without tries', () => {
    const rows = Array.from({ length: 8 }, (_, i) =>
      row({
        occurredAt: `2026-12-1${i}T03:00:00.000Z`,
        objectLabel: `PC-${i}`,
      }),
    );
    rows.push(
      row({
        details: { preview: true },
        occurredAt: '2026-12-20T00:00:00.000Z',
      }),
    );
    rows.push(
      row({
        details: { templateId: 'other' },
        occurredAt: '2026-12-21T00:00:00.000Z',
      }),
    );
    const recent = recentOf(rows, (_r, d) => d.templateId === 'tpl-a');
    expect(recent.map((r) => r.label)).toEqual([
      'PC-7',
      'PC-6',
      'PC-5',
      'PC-4',
      'PC-3',
    ]);
  });
});
