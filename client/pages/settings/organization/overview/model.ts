import type { UnitIntake } from '#components/assignment/model';

/** `GET /api/org/units/:unitId/overview` (organization.md, "The reworked page"). */
export const OVERVIEW_ISSUES = [
  'noHead',
  'empty',
  'noDispatcher',
  'noReceiver',
  'archivedSteps',
  'disabledMembers',
  'noUnit',
] as const;
export type OverviewIssueKey = (typeof OVERVIEW_ISSUES)[number];

export type OverviewSample =
  | { readonly id: string; readonly title: string }
  | { readonly userId: string; readonly name: string };

export interface OverviewIssue {
  readonly key: OverviewIssueKey;
  readonly count: number;
  readonly samples: readonly OverviewSample[];
}

export interface OverviewPerson {
  readonly id: string;
  readonly name: string;
  readonly disabled: boolean;
}

export interface OverviewChild {
  readonly id: string;
  readonly title: string;
  readonly tone: string | null;
  readonly active: boolean;
  readonly effective: boolean;
  readonly head: OverviewPerson | null;
  readonly subtreeMemberCount: number;
  readonly childCount: number;
}

export interface OverviewChange {
  readonly id: string;
  readonly occurredAt: string;
  readonly actorId: string | null;
  readonly actorName: string | null;
  readonly action: string;
  readonly objectType: string;
  readonly objectId: string | null;
  readonly objectLabel: string | null;
  /** Where a move of members (`org.memberTransfer`) or its Hoàn tác went from and to; null for other changes. */
  readonly move?: {
    readonly from: { readonly id: string; readonly title: string };
    readonly to: { readonly id: string; readonly title: string };
  } | null;
  /**
   * The people the change is about (added, removed, job title changed): the first three of `peopleCount`. The next four
   * fields are absent from a server older than 2026-11-24; the line then falls back to "action: object".
   */
  readonly people?: readonly { readonly id: string; readonly name: string }[];
  readonly peopleCount?: number;
  /** What part of the unit changed: field names, `deputies`, `memberTitle`, `autoAssignees`. */
  readonly fields?: readonly string[];
  /** Consecutive trail rows of the same change by the same person grouped into this line. */
  readonly count?: number;
}

export interface UnitOverviewData {
  readonly unitId: string;
  readonly counts: {
    readonly people: number;
    readonly direct: number;
    readonly secondary: number;
    readonly units: number;
    readonly depth: number;
    readonly archived: number;
  };
  readonly issues: readonly OverviewIssue[];
  readonly lead: {
    readonly head:
      | (OverviewPerson & {
          readonly isMember: boolean;
          readonly jobTitle: string | null;
        })
      | null;
    readonly deputies: readonly (OverviewPerson & {
      readonly isMember: boolean;
    })[];
    readonly dispatchers: readonly OverviewPerson[];
    readonly intake: {
      readonly mode: UnitIntake['mode'];
      readonly assignee: OverviewPerson | null;
      readonly autoMode: string | null;
    };
    readonly steps: number;
  };
  readonly children: {
    readonly total: number;
    readonly items: readonly OverviewChild[];
  };
  readonly recent: readonly OverviewChange[];
}

export function overviewPath(unitId: string): string {
  return `org/units/${encodeURIComponent(unitId)}/overview`;
}

/** The issues worth a line: the server sends all seven, a 0 included, and the page hides the zeros. */
export function openIssues(
  issues: readonly OverviewIssue[],
): readonly OverviewIssue[] {
  return issues.filter((issue) => issue.count > 0);
}

/** "A, B, C, +4": the samples' names and how many more there are. */
export function sampleLine(issue: OverviewIssue): {
  readonly names: readonly string[];
  readonly more: number;
} {
  const names = issue.samples.map((sample) =>
    'title' in sample ? sample.title : sample.name,
  );
  return { names, more: Math.max(0, issue.count - names.length) };
}

/** Where a line of Tổng quan leads (organization-ui.md, mục 5 "Tab Tổng quan", the table "Bấm vào thì tới"). */
export type OverviewGo =
  | {
      readonly tab: 'children';
      readonly filter: 'noHead' | 'empty' | 'noDisp' | 'noRecv' | 'archSteps';
    }
  | {
      readonly tab: 'members';
      readonly position: 'lead' | 'disabled';
      readonly subtree: boolean;
    }
  | { readonly noUnit: true }
  | { readonly chart: 'noHead' | 'empty' };

/** Where an issue's line leads; a unit with nothing below opens its members' seats instead of an empty table. */
export function issueTarget(
  key: OverviewIssueKey,
  hasUnitsBelow: boolean,
): OverviewGo {
  if (key === 'disabledMembers')
    return { tab: 'members', position: 'disabled', subtree: hasUnitsBelow };
  if (key === 'noUnit') return { noUnit: true };
  if (!hasUnitsBelow)
    return { tab: 'members', position: 'lead', subtree: false };
  const filter = (
    {
      noHead: 'noHead',
      empty: 'empty',
      noDispatcher: 'noDisp',
      noReceiver: 'noRecv',
      archivedSteps: 'archSteps',
    } as const
  )[key];
  return { tab: 'children', filter };
}
