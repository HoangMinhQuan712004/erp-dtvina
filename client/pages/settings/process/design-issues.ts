/**
 * The chips of the design drawer: errors and hints found in the draft, each with a one-tap fix
 * (docs/design/vong-3-day-dan.md; v6 sketches). Pure: the drawer passes what it knows and applies the fix.
 */
import type { ApproverPreview, StepStats } from './design-api.js';
import {
  laneThreshold,
  laneValues,
  stepsSignature,
  type Draft,
  type Issue,
  type Lane,
  type SplitMode,
} from './design-model.js';
import type { FlowLevel } from './flow-model.js';

const DAY_SECONDS = 86_400;
const days = (seconds: number): number =>
  Math.round((seconds / DAY_SECONDS) * 10) / 10;

export function computeIssues({
  draft,
  mode,
  preview,
  stats,
  label,
  stepName,
}: {
  readonly draft: Draft;
  readonly mode: SplitMode | null;
  readonly preview: ApproverPreview | undefined;
  readonly stats: StepStats | undefined;
  /** The name of a lane as the page shows it. */
  readonly label: (lane: Lane) => string;
  readonly stepName: (level: FlowLevel) => string;
}): Issue[] {
  const issues: Issue[] = [];
  const lanes = draft.lanes;
  const field = draft.field;

  // A case lane that names nothing: nothing can ever reach it.
  for (const lane of lanes) {
    if (lane.isDefault || !field) continue;
    const empty =
      mode === 'choice'
        ? (laneValues(lane, field)?.filter(Boolean).length ?? 0) === 0
        : lane.conditions.some(
            (condition) =>
              condition.op !== 'empty' &&
              condition.op !== 'notEmpty' &&
              (condition.value === '' || condition.value === undefined),
          );
    if (empty)
      issues.push({
        id: `empty:${lane.key}`,
        severity: 'error',
        laneKey: lane.key,
        text: {
          key: 'quyTrinh7.issue.emptyLane',
          values: { lane: label(lane) },
        },
        fix: {
          label: 'quyTrinh7.fix.removeLane',
          fix: { code: 'removeLane', laneKey: lane.key },
        },
      });
  }

  // A lane an earlier one already covers: same conditions, so it is never reached.
  lanes.forEach((lane, index) => {
    if (lane.isDefault) return;
    const sameBefore = lanes
      .slice(0, index)
      .find(
        (other) =>
          !other.isDefault &&
          JSON.stringify(other.conditions) === JSON.stringify(lane.conditions),
      );
    if (sameBefore)
      issues.push({
        id: `shadow:${lane.key}`,
        severity: 'error',
        laneKey: lane.key,
        text: {
          key: 'quyTrinh7.issue.shadowed',
          values: { lane: label(lane), above: label(sameBefore) },
        },
        fix: {
          label: 'quyTrinh7.fix.removeLane',
          fix: { code: 'removeLane', laneKey: lane.key },
        },
      });
  });

  // Two lanes that say the same: merge them (or let the rest take them).
  const reported = new Set<string>();
  for (let i = 0; i < lanes.length; i += 1)
    for (let j = i + 1; j < lanes.length; j += 1) {
      const a = lanes[i];
      const b = lanes[j];
      if (reported.has(a.key) || reported.has(b.key)) continue;
      if (a.levels.length === 0 || stepsSignature(a) !== stepsSignature(b))
        continue;
      if (
        mode === 'choice' &&
        !a.isDefault &&
        !b.isDefault &&
        field &&
        laneValues(a, field) &&
        laneValues(b, field)
      ) {
        issues.push({
          id: `same:${a.key}:${b.key}`,
          severity: 'hint',
          laneKey: b.key,
          text: {
            key: 'quyTrinh7.issue.sameLanes',
            values: { a: label(a), b: label(b) },
          },
          fix: {
            label: 'quyTrinh7.fix.mergeLanes',
            fix: { code: 'mergeLanes', laneKey: a.key, other: b.key },
          },
        });
        reported.add(a.key).add(b.key);
      } else if (
        (mode === 'scale' || mode === 'choice') &&
        !a.isDefault &&
        field
      ) {
        // The case is the same as the lane the document would fall to anyway.
        const lower =
          mode === 'scale' &&
          !b.isDefault &&
          laneThreshold(a, field) !== null &&
          laneThreshold(b, field) !== null;
        if (lower || b.isDefault) {
          issues.push({
            id: `same:${a.key}:${b.key}`,
            severity: 'hint',
            laneKey: a.key,
            text: {
              key: 'quyTrinh7.issue.sameLanes',
              values: { a: label(a), b: label(b) },
            },
            fix: {
              label: 'quyTrinh7.fix.removeLane',
              fix: { code: 'removeLane', laneKey: a.key },
            },
          });
          reported.add(a.key).add(b.key);
        }
      }
    }

  // What the sample document shows, in the lane it took.
  const taken = preview?.flow?.key
    ? lanes.find((lane) => lane.key === preview.flow?.key)
    : undefined;
  if (preview && taken) {
    const submitterId = preview.submitter?.id;
    preview.levels.forEach((level, index) => {
      const levelDef = taken.levels[index];
      if (!levelDef) return;
      if (level.status === 'error') {
        issues.push({
          id: `nobody:${taken.key}:${index}`,
          severity: 'error',
          laneKey: taken.key,
          text: {
            key: 'quyTrinh7.issue.nobody',
            values: { step: stepName(levelDef) },
          },
          fix: {
            label: 'quyTrinh7.fix.pickPerson',
            fix: { code: 'openStep', laneKey: taken.key, index },
          },
        });
        return;
      }
      const members = level.groups.flatMap((group) => group.members);
      if (
        level.status === 'waiting' &&
        submitterId &&
        members.length > 0 &&
        members.every((member) => member.id === submitterId)
      )
        issues.push({
          id: `self:${taken.key}:${index}`,
          severity: 'error',
          laneKey: taken.key,
          text: {
            key: 'quyTrinh7.issue.selfApprove',
            values: { step: stepName(levelDef) },
          },
          fix: {
            label: 'quyTrinh7.fix.openStep',
            fix: { code: 'openStep', laneKey: taken.key, index },
          },
        });
      const next = preview.levels[index + 1];
      if (level.status === 'waiting' && next?.status === 'waiting') {
        const mine = new Set(members.map((member) => member.id));
        const nextMembers = next.groups.flatMap((group) => group.members);
        if (
          mine.size === 1 &&
          nextMembers.length === 1 &&
          mine.has(nextMembers[0].id) &&
          nextMembers[0].id !== submitterId
        )
          issues.push({
            id: `twice:${taken.key}:${index}`,
            severity: 'hint',
            laneKey: taken.key,
            text: {
              key: 'quyTrinh7.issue.twice',
              values: { name: nextMembers[0].name ?? '' },
            },
            fix: {
              label: 'quyTrinh7.fix.mergeSteps',
              fix: { code: 'mergeSteps', laneKey: taken.key, index },
            },
          });
      }
    });
  }

  // A deadline far above what the step really takes.
  if (stats)
    for (const lane of lanes) {
      if (!lane.id) continue;
      lane.levels.forEach((level, index) => {
        if (!level.dueAfterHours) return;
        const rows = stats.steps.filter(
          (row) =>
            row.flowId === lane.id &&
            row.level === index &&
            row.averageSeconds !== null,
        );
        const count = rows.reduce((sum, row) => sum + row.count, 0);
        if (count < 3) return;
        const average =
          rows.reduce(
            (sum, row) => sum + (row.averageSeconds ?? 0) * row.count,
            0,
          ) / count;
        const due = level.dueAfterHours * 3600;
        if (average < due / 3)
          issues.push({
            id: `deadline:${lane.key}:${index}`,
            severity: 'hint',
            laneKey: lane.key,
            text: {
              key: 'quyTrinh7.issue.deadline',
              values: {
                due: Math.round(level.dueAfterHours / 24),
                actual: days(average),
              },
            },
            fix: {
              label: 'quyTrinh7.fix.setDeadline',
              fix: {
                code: 'setDeadline',
                laneKey: lane.key,
                index,
                days: Math.max(1, Math.ceil(average / DAY_SECONDS)),
              },
            },
          });
      });
    }

  // One person who carries the most.
  if (stats && stats.people.length >= 2) {
    const [top] = stats.people;
    const median = stats.people[Math.floor(stats.people.length / 2)];
    if (top && median && top.count >= 20 && top.count >= median.count * 2) {
      const lane = lanes.find((candidate) =>
        stats.steps.some(
          (row) => row.assigneeId === top.userId && row.flowId === candidate.id,
        ),
      );
      const row = lane
        ? stats.steps.find(
            (item) => item.assigneeId === top.userId && item.flowId === lane.id,
          )
        : undefined;
      if (lane && row)
        issues.push({
          id: `load:${lane.key}`,
          severity: 'hint',
          laneKey: lane.key,
          text: {
            key: 'quyTrinh7.issue.load',
            values: { name: top.name ?? '', count: top.count },
          },
          fix: {
            label: 'quyTrinh7.fix.addApprover',
            fix: { code: 'addApprover', laneKey: lane.key, index: row.level },
          },
        });
    }
  }

  // Errors first, in the order found.
  return [
    ...issues.filter((issue) => issue.severity === 'error'),
    ...issues.filter((issue) => issue.severity === 'hint'),
  ];
}
