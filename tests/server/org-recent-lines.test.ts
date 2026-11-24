// @vitest-environment node
import { describe, expect, it } from 'vitest';

import type { AuditEventRow } from '../../server/audit/service.js';
import type { OrgPerson } from '../../server/organization/queries.js';
import { recentLines } from '../../server/organization/recent.js';

/** "Thay đổi gần đây" lines (components.md, owner's review rules 2 and 3): names, fields and grouping. */
const people = new Map<string, OrgPerson>(
  ['Son', 'Lan', 'Minh', 'Hoa', 'Quan'].map((name) => [
    `u-${name}`,
    { id: `u-${name}`, name, username: null, email: '', disabled: false },
  ]),
);

let seq = 0;
function row(
  action: string,
  at: string,
  changes: unknown,
  extra: Partial<AuditEventRow> = {},
): AuditEventRow {
  seq += 1;
  return {
    id: `r${seq}`,
    occurredAt: `2026-11-24T08:${at}.000Z`,
    actorId: 'admin',
    actorName: 'Admin',
    action,
    objectType: 'orgUnit',
    objectId: 'sales',
    objectLabel: 'Sales',
    changes,
    requestId: null,
    ...extra,
  } as AuditEventRow;
}

const members = (
  added: string[],
  removed: string[] = [],
  changed: string[] = [],
) => ({
  rows: {
    members: {
      added,
      removed,
      changed: changed.map((id) => ({
        id,
        fields: { title: { from: null, to: 'X' } },
      })),
    },
  },
});

describe('recentLines', () => {
  it("names more people when asked, as a unit's Nhật ký does to open a line in place", () => {
    const everyone = ['u-Son', 'u-Lan', 'u-Minh', 'u-Hoa', 'u-Quan'];
    const [line] = recentLines(
      [row('org.memberAdd', '20:00', members(everyone))],
      people,
      30,
      50,
    );
    expect(line?.people.map((person) => person.name)).toEqual([
      'Son',
      'Lan',
      'Minh',
      'Hoa',
      'Quan',
    ]);
    expect(line?.peopleCount).toBe(5);
    expect(line?.unit).toEqual({ id: 'sales', title: 'Sales' });
  });

  it('names the people a line is about, the first three of how many', () => {
    const [added, removed] = recentLines(
      [
        row('org.memberAdd', '10:00', members(['u-Son'])),
        row(
          'org.memberRemove',
          '05:00',
          members([], ['u-Lan', 'u-Minh', 'u-Hoa', 'u-Quan', 'u-gone']),
        ),
      ],
      people,
      6,
    );
    expect(added).toMatchObject({
      people: [{ id: 'u-Son', name: 'Son' }],
      peopleCount: 1,
      count: 1,
    });
    expect(removed!.people.map((person) => person.name)).toEqual([
      'Lan',
      'Minh',
      'Hoa',
    ]);
    expect(removed!.peopleCount).toBe(5);
  });

  it('says which part of the unit changed', () => {
    const [line] = recentLines(
      [
        row('org.unitUpdate', '10:00', {
          fields: {
            title: { from: 'A', to: 'B' },
            headId: { from: null, to: 'u-Son' },
          },
          rows: { deputies: { added: ['u-Lan'], removed: [], changed: [] } },
        }),
      ],
      people,
      6,
    );
    expect(line!.fields).toEqual(['title', 'headId', 'deputies']);
    const [title] = recentLines(
      [row('org.unitUpdate', '10:00', members([], [], ['u-Quan']))],
      people,
      6,
    );
    expect(title).toMatchObject({
      fields: ['memberTitle'],
      people: [{ name: 'Quan' }],
    });
  });

  it('groups the same change by the same person on the same unit within a minute, and nothing else', () => {
    const lines = recentLines(
      [
        row('org.unitUpdate', '10:30', {
          fields: { title: { from: 'A', to: 'B' } },
        }),
        row('org.unitUpdate', '10:05', {
          fields: { tone: { from: null, to: 'blue' } },
        }),
        // Two minutes before: a line of its own.
        row('org.unitUpdate', '08:00', {
          fields: { title: { from: 'Z', to: 'A' } },
        }),
        // Another actor.
        row('org.unitUpdate', '07:59', { fields: {} }, { actorId: 'other' }),
        // Moves never group: each says where one person went.
        row('org.memberTransfer', '07:58', {
          fields: { unitId: { from: 'a', to: 'b' } },
        }),
        row('org.memberTransfer', '07:57', {
          fields: { unitId: { from: 'b', to: 'a' } },
        }),
      ],
      people,
      6,
    );
    expect(lines.map((line) => [line.action, line.count])).toEqual([
      ['org.unitUpdate', 2],
      ['org.unitUpdate', 1],
      ['org.unitUpdate', 1],
      ['org.memberTransfer', 1],
      ['org.memberTransfer', 1],
    ]);
    expect(lines[0]!.fields).toEqual(['title', 'tone']);
    expect(lines[3]!.move).toEqual({
      from: { id: 'a', title: null },
      to: { id: 'b', title: null },
    });
  });

  it('merges the people of grouped additions and stops at the limit of lines', () => {
    const lines = recentLines(
      [
        row('org.memberAdd', '10:30', members(['u-Son'])),
        row('org.memberAdd', '10:20', members(['u-Lan'])),
        row('org.unitCreate', '05:00', { fields: {} }, { objectId: 'a' }),
        row('org.unitCreate', '04:00', { fields: {} }, { objectId: 'b' }),
        row('org.unitCreate', '03:00', { fields: {} }, { objectId: 'c' }),
      ],
      people,
      3,
    );
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatchObject({ count: 2, peopleCount: 2 });
    expect(lines[0]!.people.map((person) => person.name)).toEqual([
      'Son',
      'Lan',
    ]);
  });
});
