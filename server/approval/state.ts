import type { RunRoute, StepNode } from '@erp2/approval-graph';

import type {
  DecisionMode,
  FlowLevel,
  OverdueAction,
  ResubmitMode,
  ReturnTarget,
} from './flow.js';

/**
 * The state of one approval run, stored in `approvalRuns.state` (approval.md, "Chụp luồng"): the levels of the flow
 * version as they were at Gửi duyệt, each group with the approvers taken then, and how far each got. Adding,
 * transferring and delegating change the members of a group in this run only.
 */
export type LevelStatus =
  'waiting' | 'active' | 'passed' | 'rejected' | 'skipped' | 'carried';
export type GroupStatus = 'open' | 'passed' | 'rejected' | 'skipped';

export interface RunGroup {
  readonly index: number;
  readonly title?: string;
  readonly mode: DecisionMode;
  readonly quorum?: number;
  members: string[];
  status: GroupStatus;
}

export interface RunLevel {
  readonly index: number;
  readonly key: string;
  /** The step of the diagram this level runs (schema 2); absent in a run of the old shape. */
  readonly node?: string;
  /**
   * The levels right before this one, by index (docs/design/luong-duyet-dag.md, 6.1). Absent in a run of the old
   * shape, which reads as a line: `after = [index - 1]` (`afterOf` in `@erp2/approval-graph`).
   */
  readonly after?: number[];
  readonly title: string;
  status: LevelStatus;
  /** Why it was skipped: its condition did not hold, or no group found anybody. */
  skipReason?: 'condition' | 'empty';
  /** How many times the level started in this run: a return to it starts it again. 0 before it starts. */
  pass: number;
  /** The people whose approval counted when it passed (approval.md, "Người duyệt trùng"). */
  approved: string[];
  readonly returnTo: ReturnTarget;
  /** For `returnTo: 'step'`: the run index of the step to go back to (set when the run opens). */
  readonly returnStep?: number;
  readonly resubmit: ResubmitMode;
  readonly allowAdd: boolean;
  readonly allowTransfer: boolean;
  readonly remindAfterHours: number | null;
  readonly dueAfterHours: number | null;
  readonly onOverdue: OverdueAction;
  groups: RunGroup[];
}

import type { DocumentChanges, DocumentSnapshot } from './changes.js';

export interface RunState {
  readonly flow: {
    readonly id: string;
    readonly title: string;
    readonly version: number;
    readonly versionId: string;
  };
  levels: RunLevel[];
  /** The path the document took through the diagram and the values it read (schema 2 only). */
  route?: RunRoute & {
    /** Why a resume started from the top: the step that rejected is no longer on the path. */
    readonly restartReason?: 'pathChanged';
  };
  /** Who sent this round, when not the maker of the document (`submitterId` of the run is the maker). */
  sentBy?: string;
  /** Set when this round was sent back: by whom, why, which lines to fix, and the document as it was then. */
  returned?: {
    readonly byId: string;
    readonly at: string;
    readonly reason: string;
    readonly lineIds: readonly string[];
    readonly snapshot: DocumentSnapshot;
  };
  /** On a round sent again: the submitter's note and what changed since it was returned. */
  readonly message?: string;
  readonly changes?: DocumentChanges;
}

export function levelOf(
  definition: FlowLevel,
  index: number,
  groups: RunGroup[],
  status: LevelStatus,
  skipReason?: 'condition' | 'empty',
): RunLevel {
  return {
    index,
    key: definition.key,
    title: definition.title,
    status,
    ...(skipReason ? { skipReason } : {}),
    pass: 0,
    approved: [],
    returnTo: definition.returnTo,
    resubmit: definition.resubmit,
    allowAdd: definition.allowAdd,
    allowTransfer: definition.allowTransfer,
    remindAfterHours: definition.remindAfterHours,
    dueAfterHours: definition.dueAfterHours,
    onOverdue: definition.onOverdue,
    groups,
  };
}

/** A level of the run from a step of the diagram: one group, the step's own settings, and where it sits. */
export function levelOfStep(
  step: StepNode,
  index: number,
  after: readonly number[],
  groups: RunGroup[],
  status: LevelStatus,
  skipReason?: 'condition' | 'empty',
  returnStep?: number,
): RunLevel {
  return {
    index,
    key: step.id,
    node: step.id,
    after: [...after],
    title: step.title,
    status,
    ...(skipReason ? { skipReason } : {}),
    pass: 0,
    approved: [],
    returnTo: step.returnTo,
    ...(returnStep !== undefined ? { returnStep } : {}),
    resubmit: step.resubmit,
    allowAdd: step.allowAdd,
    allowTransfer: step.allowTransfer,
    remindAfterHours: step.remindAfterHours,
    dueAfterHours: step.dueAfterHours,
    onOverdue: step.onOverdue,
    groups,
  };
}

export function parseState(value: unknown): RunState {
  const parsed: unknown =
    typeof value === 'string' ? (JSON.parse(value) as unknown) : value;
  return parsed as RunState;
}

/** Task statuses that are still someone's to act on. */
export const OPEN_TASK = ['pending', 'waiting', 'queued'] as const;
/** The tasks that make a person count in a group; consultations and steps added after someone hang on one. */
export const MEMBER_KINDS = [
  'original',
  'with',
  'transfer',
  'escalate',
] as const;

export interface TaskRow {
  readonly id: string;
  readonly runId: string;
  readonly type: string;
  readonly recordId: string;
  readonly level: number;
  readonly pass: number;
  readonly assigneeId: string;
  readonly kind: string;
  readonly parentId: string | null;
  readonly addedById: string | null;
  readonly delegatedFromId: string | null;
  status: string;
  comment: string | null;
  readonly auto: string | null;
  decidedAt: Date | string | null;
  readonly dueAt: Date | string | null;
  readonly remindAt: Date | string | null;
  readonly remindedAt: Date | string | null;
  readonly overdueHandledAt: Date | string | null;
  readonly notifiedAt: Date | string | null;
  readonly createdAt: Date | string;
}

export type Decision = 'approved' | 'rejected' | 'pending' | 'none';

/** What a member's task, and the steps added after it, come to (approval.md, "Thêm người sau tôi"). */
export function decisionOf(
  member: string,
  tasks: readonly TaskRow[],
): Decision {
  const own = tasks
    .filter(
      (task) =>
        task.assigneeId === member &&
        (MEMBER_KINDS as readonly string[]).includes(task.kind) &&
        task.status !== 'transferred',
    )
    .at(-1);
  if (!own) return 'none';
  let current: TaskRow = own;
  for (;;) {
    if (current.status !== 'approved') break;
    const after = tasks
      .filter(
        (task) =>
          task.parentId === current.id &&
          task.kind === 'after' &&
          task.status !== 'notNeeded' &&
          task.status !== 'cancelled',
      )
      .at(-1);
    if (!after) break;
    current = after;
  }
  if (current.status === 'approved') return 'approved';
  if (current.status === 'rejected') return 'rejected';
  if (current.status === 'notNeeded' || current.status === 'cancelled')
    return 'none';
  return 'pending';
}

/** "Nhóm trong cấp": whether a group passed, failed or is still open, by its decision mode. */
export function groupOutcome(
  group: RunGroup,
  decisions: readonly Decision[],
): 'passed' | 'rejected' | 'open' {
  const total = decisions.length;
  const approved = decisions.filter((item) => item === 'approved').length;
  const rejected = decisions.filter((item) => item === 'rejected').length;
  switch (group.mode) {
    // One person returning it returns the document at once, whether one approval or everybody's is needed (owner's
    // coordinator 2026-12-25, as ERPNext's Reject): the others have nothing left to decide.
    case 'one':
    case 'all':
    case 'sequential':
      if (rejected >= 1) return 'rejected';
      if (group.mode === 'one') return approved >= 1 ? 'passed' : 'open';
      return approved === total ? 'passed' : 'open';
    case 'quorum': {
      const needed = Math.min(group.quorum ?? 1, total);
      if (approved >= needed) return 'passed';
      return rejected > total - needed ? 'rejected' : 'open';
    }
  }
}

/** The member a sequential group waits on: the first who has not approved. */
export function activeMember(
  group: RunGroup,
  tasks: readonly TaskRow[],
): string | undefined {
  return group.members.find(
    (member) => decisionOf(member, tasks) !== 'approved',
  );
}
