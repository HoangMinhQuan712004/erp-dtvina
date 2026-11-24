import type {
  MemberPage,
  MemberRow,
} from '../../client/pages/settings/organization/model';
import type { UnitOverviewData } from '../../client/pages/settings/organization/overview/model';
import { bigOrganisation } from './org-chart-units';

/** The generated tree the chart fixture and the client tests share. */
export const fixtureUnits = bigOrganisation();

const byId = new Map(fixtureUnits.map((unit) => [unit.id, unit]));

/** A believable overview for any fixture unit: the branch's real counts, a few made-up server-only issues. */
export function fixtureOverview(unitId: string): UnitOverviewData {
  const unit = byId.get(unitId);
  const branch = fixtureUnits.filter(
    (row) => row.id === unitId || row.id.startsWith(`${unitId}.`),
  );
  const live = branch.filter((row) => row.effective);
  const noHead = live.filter((row) => row.head === null);
  const empty = live.filter((row) => (row.subtreeMemberCount ?? 0) === 0);
  const children = fixtureUnits.filter((row) => row.parentId === unitId);
  const ref = (row: (typeof fixtureUnits)[number]) => ({
    id: row.id,
    title: row.title,
  });
  return {
    unitId,
    counts: {
      people: unit?.subtreeMemberCount ?? 0,
      direct: unit?.memberCount ?? 0,
      secondary: Math.floor((unit?.memberCount ?? 0) / 8),
      units: live.length - 1,
      depth:
        Math.max(0, ...branch.map((row) => row.id.split('.').length)) -
        unitId.split('.').length,
      archived: branch.filter((row) => !row.active).length,
    },
    issues: [
      {
        key: 'noHead',
        count: noHead.length,
        samples: noHead.slice(0, 3).map(ref),
      },
      {
        key: 'empty',
        count: empty.length,
        samples: empty.slice(0, 3).map(ref),
      },
      {
        key: 'noDispatcher',
        count: Math.min(2, noHead.length),
        samples: noHead.slice(0, 2).map(ref),
      },
      { key: 'noReceiver', count: 0, samples: [] },
      {
        key: 'archivedSteps',
        count: branch.some((row) => !row.active) ? 1 : 0,
        samples: branch
          .filter((row) => !row.active)
          .slice(0, 1)
          .map(ref),
      },
      {
        key: 'disabledMembers',
        count: 1,
        samples: [{ userId: 'u-off', name: 'Đỗ Văn Khoá' }],
      },
      ...(unit?.parentId
        ? []
        : [
            {
              key: 'noUnit' as const,
              count: 64,
              samples: [{ userId: 'u-n1', name: 'An Văn Chưa' }],
            },
          ]),
    ],
    lead: {
      head: unit?.head
        ? {
            ...unit.head,
            disabled: false,
            isMember: true,
            jobTitle: 'Trưởng phòng',
          }
        : null,
      deputies: (unit?.deputies ?? []).map((person) => ({
        ...person,
        disabled: false,
        isMember: true,
      })),
      dispatchers: [],
      intake: { mode: 'dispatch', assignee: null, autoMode: null },
      steps: 2,
    },
    children: {
      total: children.length,
      items: children.slice(0, 12).map((row) => ({
        id: row.id,
        title: row.title,
        tone: null,
        active: row.active,
        effective: row.effective,
        head: row.head ? { ...row.head, disabled: false } : null,
        subtreeMemberCount: row.subtreeMemberCount ?? 0,
        childCount: fixtureUnits.filter((child) => child.parentId === row.id)
          .length,
      })),
    },
    recent: [
      // A move of one member out to the first sub-unit, and its Hoàn tác (the newest two).
      ...(children[0]
        ? (['org.memberTransferUndo', 'org.memberTransfer'] as const).map(
            (action, index) => {
              const here = { id: unitId, title: unit?.title ?? unitId };
              const there = { id: children[0]!.id, title: children[0]!.title };
              return {
                id: `${unitId}-t${index}`,
                occurredAt: new Date(
                  Date.UTC(2026, 10, 24, 3 - index),
                ).toISOString(),
                actorId: 'u-admin',
                actorName: 'Tạ Thị Hoa',
                action,
                objectType: 'user',
                objectId: 'u-moved',
                objectLabel: 'Nguyễn Văn Chuyển',
                move:
                  action === 'org.memberTransfer'
                    ? { from: here, to: there }
                    : { from: there, to: here },
                people: [],
                peopleCount: 0,
                fields: ['unitId'],
                count: 1,
              };
            },
          )
        : []),
      // A unit edit saved twice in a row (one line, "2 lần"), two people added, a move to another parent.
      ...(
        [
          ['org.unitUpdate', 'Sửa thông tin', ['title', 'headId'], [], 2],
          [
            'org.memberAdd',
            'Thêm người',
            [],
            [
              { id: 'u-son', name: 'Bùi Thanh Sơn' },
              { id: 'u-lan', name: 'Lê Thị Lan' },
            ],
            1,
          ],
          ['org.unitMove', 'Chuyển cấp trên', ['parentId'], [], 1],
        ] as const
      ).map(([action, label, fields, people, count], index) => ({
        id: `${unitId}-r${index}`,
        occurredAt: new Date(
          Date.UTC(2026, 10, 23 - index, 2 + index),
        ).toISOString(),
        actorId: 'u-admin',
        actorName: 'Tạ Thị Hoa',
        action: action as string,
        objectType: 'unit',
        objectId: unitId,
        objectLabel: `${unit?.title ?? unitId} (${label})`,
        move: null,
        people,
        peopleCount: people.length,
        fields,
        count,
      })),
    ],
  };
}

const MODES = ['dispatch', 'direct', 'auto', 'pool'] as const;

/** A unit's intake (`GET /api/work/units/:id/intake`), the way picked by the unit's place in the list. */
export function fixtureIntake(unitId: string) {
  const unit = byId.get(unitId);
  const at = fixtureUnits.findIndex((row) => row.id === unitId);
  const members = Array.from(
    { length: Math.min(unit?.memberCount ?? 0, 6) },
    (_, index) => ({
      id: `${unitId}-m${index}`,
      name: `Thành viên ${index + 1}`,
      open: (index * 3) % 7,
    }),
  );
  const mode = MODES[Math.max(at, 0) % MODES.length] ?? 'dispatch';
  return {
    unitId,
    mode,
    assignee: mode === 'direct' ? (members[0] ?? null) : null,
    autoMode: mode === 'auto' ? 'leastOpen' : null,
    dispatchers: [
      ...(unit?.head ? [{ ...unit.head, default: true }] : []),
      ...(unit?.deputies ?? []).map((who) => ({ ...who, default: true })),
      ...(members[2] ? [{ ...members[2], default: false }] : []),
    ],
    autoAssignees: mode === 'auto' ? members.slice(0, 3) : [],
    members,
  };
}

/** The steps sending work to a unit (`GET /api/work/units/:id/steps`): two for every third unit. */
export function fixtureSteps(unitId: string) {
  const at = fixtureUnits.findIndex((row) => row.id === unitId);
  if (at % 3 !== 0) return [];
  return [
    {
      id: `${unitId}-s1`,
      sourceType: 'Đơn bán hàng',
      partKey: 'delivery',
      targetType: 'Phiếu giao hàng',
      title: 'Giao hàng cho khách',
      on: 'approved',
    },
    {
      id: `${unitId}-s2`,
      sourceType: 'Yêu cầu sửa chữa',
      partKey: 'repair',
      targetType: 'Phiếu sửa chữa',
      title: 'Sửa chữa tại chỗ',
      on: 'submitted',
    },
  ];
}

/**
 * `GET /api/org/units` as the server answers it since the intake and issue flags: every unit's intake, and with
 * `?issues=true` its noDisp / noRecv / archSteps flags (made up from the unit's place, head and state).
 */
export function fixtureUnitList(withIssues: boolean) {
  return fixtureUnits.map((unit, at) => {
    const mode = MODES[at % MODES.length] ?? 'dispatch';
    const row = {
      ...unit,
      intake: {
        mode,
        assigneeId: mode === 'direct' ? `${unit.id}-m0` : null,
        autoMode: mode === 'auto' ? 'leastOpen' : null,
      },
    };
    if (!withIssues) return row;
    const issues: ('noDisp' | 'noRecv' | 'archSteps')[] = [];
    if (unit.effective && mode === 'dispatch' && unit.head === null)
      issues.push('noDisp');
    if (unit.effective && mode === 'direct' && at % 5 === 0)
      issues.push('noRecv');
    if (!unit.effective && at % 3 === 0) issues.push('archSteps');
    return { ...row, issues };
  });
}

/**
 * A unit's members (`GET /api/org/units/:id/members`, page mode): its head and deputies first, then made-up members up
 * to the unit's `memberCount`, every third one with a job title, the fifth disabled. `limit` and `offset` page it;
 * the counts come with every page. Search and position filters are not applied.
 */
export function fixtureMembers(
  unitId: string,
  limit: number,
  offset: number,
): MemberPage {
  const unit = byId.get(unitId);
  const total = unit?.memberCount ?? 0;
  const row = (
    id: string,
    name: string,
    positions: MemberRow['positions'],
    index: number,
  ): MemberRow => ({
    id,
    name,
    username: id,
    email: null,
    disabled: index === 4,
    unitId,
    unitTitle: unit?.title ?? unitId,
    isMember: true,
    isPrimary: true,
    title: index % 3 === 0 ? 'Chuyên viên' : null,
    positions,
    primaryUnit: { id: unitId, title: unit?.title ?? unitId },
  });
  const leaders = [
    ...(unit?.head ? [{ ...unit.head, position: 'head' as const }] : []),
    ...(unit?.deputies ?? []).map((who) => ({
      ...who,
      position: 'deputy' as const,
    })),
  ].slice(0, total);
  const rows = Array.from({ length: total }, (_, index) => {
    const leader = leaders[index];
    return leader
      ? row(leader.id, leader.name, [leader.position], index)
      : row(`${unitId}-m${index}`, `Thành viên ${index + 1}`, [], index);
  });
  const lead = leaders.length;
  return {
    data: rows.slice(offset, offset + limit),
    meta: {
      limit,
      offset,
      hasMore: offset + limit < total,
      counts: {
        all: total,
        head: unit?.head ? 1 : 0,
        deputy: (unit?.deputies ?? []).length,
        dispatcher: 0,
        lead,
        secondary: 0,
        nonMember: 0,
        disabled: total > 4 ? 1 : 0,
      },
    },
  };
}
