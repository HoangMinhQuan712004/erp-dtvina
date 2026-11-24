import { describe, expect, it } from 'vitest';

import {
  groupTrail,
  memberChangeOf,
  type LogRow,
} from '../../client/pages/settings/permissions/trail-groups.js';

/** Gộp dòng của Lịch sử quyền (components.md, rule 2): one bulk change of recipients reads as one line. */
let next = 0;
const row = (fields: Partial<LogRow> & { details?: object }): LogRow => {
  next += 1;
  const { details, ...rest } = fields;
  return {
    id: `e${next}`,
    occurredAt: '2026-11-23T08:56:40.000Z',
    actorId: 'admin',
    actorName: 'Super Admin',
    action: 'permission.userRoles',
    objectType: 'user',
    objectId: `u${next}`,
    objectLabel: `Person ${next}`,
    changes: details ? { details: details as Record<string, unknown> } : null,
    requestId: `r${next}`,
    ...rest,
  };
};
const at = (seconds: number) =>
  new Date(Date.UTC(2026, 10, 23, 8, 56, 40) - seconds * 1000).toISOString();
const added = (role: string) => ({ added: [role], removed: [] });

describe('groupTrail', () => {
  it('groups one actor adding the same role to people a fraction of a second apart, each in its own request', () => {
    const rows = [0, 0.2, 0.4].map((seconds) =>
      row({ occurredAt: at(seconds), details: added('member') }),
    );
    const items = groupTrail(rows);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: 'group',
      id: rows[0].id,
      change: { direction: 'add', added: ['member'], removed: [] },
    });
    expect(items[0].kind === 'group' && items[0].rows).toHaveLength(3);
  });

  it('keeps rows apart when the actor, the change, the reason or the time differ', () => {
    const items = groupTrail([
      row({ occurredAt: at(0), details: added('member') }),
      row({ occurredAt: at(1), details: added('sales') }),
      row({ occurredAt: at(2), actorId: 'hoa', details: added('sales') }),
      row({ occurredAt: at(3), details: added('sales') }),
      // Two minutes later: another run.
      row({ occurredAt: at(130), details: added('sales') }),
    ]);
    expect(items.map((item) => item.kind)).toEqual([
      'row',
      'row',
      'row',
      'row',
      'row',
    ]);
  });

  it('joins rows of one request however far apart they were written', () => {
    const items = groupTrail([
      row({ occurredAt: at(0), requestId: 'bulk', details: added('member') }),
      row({ occurredAt: at(300), requestId: 'bulk', details: added('member') }),
    ]);
    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe('group');
  });

  it('never groups a role edit, and a role edit between two runs splits them', () => {
    const edit = row({
      occurredAt: at(0.3),
      action: 'permission.roleUpdate',
      objectType: 'role',
      objectId: 'member',
    });
    const items = groupTrail([
      row({ occurredAt: at(0), details: added('member') }),
      row({ occurredAt: at(0.2), details: added('member') }),
      edit,
      row({ occurredAt: at(0.4), details: added('member') }),
      row({ occurredAt: at(0.6), details: added('member') }),
      row({ occurredAt: at(0.8), action: 'permission.roleUpdate' }),
      row({ occurredAt: at(1), action: 'permission.roleUpdate' }),
    ]);
    expect(items.map((item) => item.kind)).toEqual([
      'group',
      'row',
      'group',
      'row',
      'row',
    ]);
  });

  it("inside one role's history groups by whether that role was given or taken, whatever else changed", () => {
    const items = groupTrail(
      [
        row({ occurredAt: at(0), details: { added: ['member'] } }),
        row({
          occurredAt: at(0.2),
          details: { added: ['member', 'sales'], removed: ['viewer'] },
        }),
        row({ occurredAt: at(0.4), details: { removed: ['member'] } }),
      ],
      { role: 'member' },
    );
    expect(items.map((item) => item.kind)).toEqual(['group', 'row']);
  });

  it('groups assignments of a role to people, and the deletions the server made, by their reason', () => {
    const unassign = (seconds: number, reason?: string) =>
      row({
        occurredAt: at(seconds),
        action: 'permission.unassign',
        objectType: 'role',
        details: {
          role: 'member',
          subject: { type: 'user', id: 'x' },
          ...(reason ? { reason } : {}),
        },
      });
    const items = groupTrail([
      unassign(0, 'userDeleted'),
      unassign(0.1, 'userDeleted'),
      unassign(0.2),
    ]);
    expect(items.map((item) => item.kind)).toEqual(['group', 'row']);
    expect(items[0]).toMatchObject({
      change: {
        direction: 'remove',
        removed: ['member'],
        reason: 'userDeleted',
      },
    });
  });

  it("does not group a person's own history", () => {
    const rows = [0, 0.2].map((seconds) =>
      row({ occurredAt: at(seconds), details: added('member') }),
    );
    expect(groupTrail(rows, { group: false })).toHaveLength(2);
  });
});

describe('memberChangeOf', () => {
  it('reads a change of both ways as a change, and a unit assignment as no change of people', () => {
    expect(
      memberChangeOf(
        row({ details: { added: ['sales'], removed: ['viewer'] } }),
      ),
    ).toMatchObject({ direction: 'change' });
    expect(
      memberChangeOf(
        row({
          action: 'permission.assign',
          details: { role: 'member', subject: { type: 'org.unit', id: 'u1' } },
        }),
      ),
    ).toBeUndefined();
  });
});
