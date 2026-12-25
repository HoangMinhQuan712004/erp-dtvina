/**
 * The road of a saved document (`GET /work/route/:type/:id`, server/process/path.ts) as the record page draws it: the
 * strip over the lines and the "Quy trình" tab.
 */
import { useListData } from '#hooks/use-list-data';

import type { LevelStatus, RunStatus, TaskStatus } from './model.js';
import type { StepState } from './step-state.js';

import type { RouteGraph, TakenRoute } from './road-branches.js';

export interface RoadPerson {
  readonly id: string;
  readonly name: string | null;
}

export interface RoadTask {
  readonly taskId: string;
  readonly assignee: RoadPerson | null;
  readonly status: TaskStatus;
  readonly auto: boolean | null;
  readonly comment: string | null;
  readonly decidedAt: string | null;
  readonly createdAt: string;
}

export interface RoadLevel {
  readonly index: number;
  /** The diagram's step this level stands for. */
  readonly node?: string | null;
  readonly title: string;
  readonly status: LevelStatus;
  readonly groups: readonly {
    readonly members: readonly (RoadPerson | null)[];
  }[];
  readonly tasks: readonly RoadTask[];
}

export interface RoadFieldChange {
  readonly field: string;
  readonly from: unknown;
  readonly to: unknown;
}

/** What the sender changed after the round before sent the document back. */
export interface RoadChanges {
  readonly fields: readonly RoadFieldChange[];
  readonly lines: readonly {
    readonly table: string;
    readonly lineId: string;
    readonly position: number;
    readonly kind: 'added' | 'removed' | 'changed';
    readonly fields: readonly RoadFieldChange[];
  }[];
}

export interface RoadRound {
  readonly runId: string;
  readonly round: number;
  readonly status: RunStatus;
  readonly submitter: RoadPerson | null;
  /** Who sent this round, when not the maker of the document. */
  readonly sentBy?: RoadPerson | null;
  readonly submittedAt: string;
  readonly endedAt: string | null;
  readonly currentLevel: number | null;
  readonly active: readonly number[];
  readonly message: string | null;
  readonly returned: {
    readonly reason: string;
    readonly lineIds: readonly string[];
    readonly by: RoadPerson | null;
    readonly at: string;
  } | null;
  readonly changes?: RoadChanges | null;
  readonly levels: readonly RoadLevel[];
  /** The diagram and the path this round took through it, for the choices it made. */
  readonly graph?: RouteGraph | null;
  readonly route?: TakenRoute | null;
}

export interface RoadWork {
  readonly id: string;
  readonly title: string | null;
  readonly status: 'queued' | 'assigned' | 'done' | 'cancelled';
  readonly unit: { readonly id: string; readonly title: string } | null;
  readonly assignee: RoadPerson | null;
  readonly dueAt: string | null;
  readonly doneAt: string | null;
  readonly arrivedAt: string;
}

export interface RoadNext {
  readonly stepId: string;
  readonly title: string;
  readonly unit: { readonly id: string; readonly title: string } | null;
}

export interface DocumentRoad {
  readonly rounds: readonly RoadRound[];
  readonly work: readonly RoadWork[];
  readonly pending: readonly RoadNext[];
  /** The steps that follow each kind of document the work makes ("bước sau"). */
  readonly next?: readonly {
    readonly type: string;
    readonly steps: readonly RoadNext[];
  }[];
}

export function useDocumentRoad(type: string, id: string, active: boolean) {
  const found = useListData<{ data: DocumentRoad }>(
    `work/route/${encodeURIComponent(type)}/${encodeURIComponent(id)}`,
    // A level that passes changes the road and not the document's status: a decision is read from its announcement.
    { active, scopes: [`documents/${type}`] },
  );
  return { road: found.data?.data, reload: found.reload };
}

/** A flow from start to end with nobody to ask leaves a round too: it is no approval. */
export const asksApproval = (round: RoadRound | undefined): boolean =>
  Boolean(round?.levels.some((level) => level.status !== 'skipped'));

export const hasRoad = (road: DocumentRoad | undefined): boolean =>
  Boolean(road && (road.rounds.some(asksApproval) || road.work.length));

export function levelState(round: RoadRound, level: RoadLevel): StepState {
  if (level.status === 'rejected') return 'rejected';
  if (level.status === 'passed' || level.status === 'carried') return 'done';
  if (level.status === 'skipped') return 'done';
  return round.status === 'running' && round.active.includes(level.index)
    ? 'current'
    : 'later';
}

/** Who a level is about: the person who decided it last, else the first it asks. */
export function levelPerson(level: RoadLevel): RoadPerson | null {
  // The newest decision: the one who returned it comes after whoever had already agreed.
  const decided = level.tasks
    .filter(
      (task) => task.status === 'approved' || task.status === 'rejected',
    )
    .sort((a, b) => (a.decidedAt ?? '').localeCompare(b.decidedAt ?? ''))
    .at(-1);
  return (
    decided?.assignee ??
    level.tasks.find((task) => task.status === 'pending')?.assignee ??
    level.groups[0]?.members[0] ??
    null
  );
}

/** The names a level still waiting stands on: everyone who may decide it now, so nobody reads it as one person's. */
export function levelWaiting(level: RoadLevel): string {
  const names = [
    ...new Set(
      level.tasks
        .filter((task) => task.status === 'pending')
        .flatMap((task) => (task.assignee?.name ? [task.assignee.name] : [])),
    ),
  ];
  if (!names.length) return levelPerson(level)?.name ?? '';
  return names.length > 2
    ? `${names.slice(0, 2).join(', ')} +${names.length - 2}`
    : names.join(', ');
}

export const levelDecidedAt = (level: RoadLevel): string | null =>
  level.tasks
    .map((task) => task.decidedAt)
    .filter((at): at is string => !!at)
    .sort()
    .at(-1) ?? null;

export interface RoadEvent {
  readonly key: string;
  readonly at: string;
  readonly who: RoadPerson | null;
  readonly action: 'send' | 'resend' | 'approve' | 'return' | 'auto';
  readonly text: string | null;
  readonly round: number;
}

/** "Lúc, ai, làm gì, nội dung": every sending and every decision of every round, newest first. */
export function roadEvents(rounds: readonly RoadRound[]): RoadEvent[] {
  const events: RoadEvent[] = [];
  for (const round of rounds) {
    events.push({
      key: `send:${round.runId}`,
      at: round.submittedAt,
      who: round.sentBy ?? round.submitter,
      action: round.round > 1 ? 'resend' : 'send',
      text: round.message,
      round: round.round,
    });
    for (const level of round.levels)
      for (const task of level.tasks) {
        if (!task.decidedAt) continue;
        if (task.status !== 'approved' && task.status !== 'rejected') continue;
        events.push({
          key: task.taskId,
          at: task.decidedAt,
          who: task.assignee,
          action:
            task.status === 'rejected'
              ? 'return'
              : task.auto
                ? 'auto'
                : 'approve',
          text: task.comment,
          round: round.round,
        });
      }
  }
  return events.sort((a, b) => b.at.localeCompare(a.at));
}
