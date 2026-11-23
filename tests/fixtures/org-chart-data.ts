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
    recent: [],
  };
}
