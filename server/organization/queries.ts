/**
 * Reads of the reworked Tổ chức page (docs/design/organization-ui.md, section 10, "Phiên T-S"): a unit's members by
 * page and position, the person search, the pasted list, the effect of archiving and a branch's overview.
 *
 * Every function here is pure over the organisation snapshot and the people index the route hands in (the Users
 * directory: id, name, username, email, disabled, in memory and checked against the `user` table once per request), so
 * none of them queries and none keeps state between requests: two processes answer the same.
 *
 * Email: a caller who may only read Tổ chức never receives an address (decision 4). Each function takes `showEmail`
 * and answers `email: null` without it; the person search then also leaves the address out of what it matches, so a
 * reader cannot probe "is X's address …".
 *
 * Search arrives as a `TextMatch` the route builds (accent-insensitive, from the documents' search helpers), since
 * this module calls only shared and telemetry (architecture.md, module table).
 */
import { ORG_SUBJECTS } from './subjects.js';
import {
  buildSnapshot,
  deputyUnits,
  descendantsOf,
  directMembers,
  dispatchersOf,
  headedUnits,
  intakeOf,
  type AutoMode,
  type IntakeMode,
  type OrgSnapshot,
} from './tree.js';

/** One person as the Users directory knows them. */
export interface OrgPerson {
  readonly id: string;
  readonly name: string;
  readonly username: string | null;
  readonly email: string;
  readonly disabled: boolean;
  /** When the account was made (ISO). */
  readonly createdAt?: string | null;
}

export type PeopleIndex = ReadonlyMap<string, OrgPerson>;

/** Whether a text matches the search; undefined when there is no search. */
export type TextMatch = (text: string) => boolean;

/** A seat a person holds in a unit besides membership: Trưởng, Phó, Điều phối (named, not the head or deputies). */
export type HeldPosition = 'head' | 'deputy' | 'dispatcher';

/** The values of the members list's `position` filter (organization-ui.md, "Tab Thành viên"). */
export const MEMBER_FILTERS = [
  'head',
  'deputy',
  'dispatcher',
  /** Trưởng, phó, điều phối: any seat. */
  'lead',
  /** Kiêm nhiệm: a member whose primary unit is another one. */
  'secondary',
  /** Holds a seat in the unit without being a member. */
  'nonMember',
  /** The account is disabled (or no longer exists). */
  'disabled',
] as const;
export type MemberFilter = (typeof MEMBER_FILTERS)[number];

export interface UnitRef {
  readonly id: string;
  readonly title: string;
}

/** One row of a unit's members: a person and one unit they are a member of or hold a seat in. */
export interface MemberRow {
  readonly id: string;
  readonly name: string;
  readonly username: string | null;
  readonly email: string | null;
  readonly disabled: boolean;
  readonly unitId: string;
  readonly unitTitle: string;
  readonly isMember: boolean;
  /** This unit is the person's primary unit. */
  readonly isPrimary: boolean;
  /** Job title in this unit; null for a seat holder who is not a member. */
  readonly title: string | null;
  /** Seats held in this unit, in the order Trưởng, Phó, Điều phối. */
  readonly positions: readonly HeldPosition[];
  /** The person's primary unit, wherever it is (it may be archived); null when they have none. */
  readonly primaryUnit: UnitRef | null;
}

export type MemberCounts = Readonly<Record<'all' | MemberFilter, number>>;

export interface MemberPage {
  readonly rows: readonly MemberRow[];
  readonly hasMore: boolean;
  readonly counts?: MemberCounts;
}

const collator = new Intl.Collator('vi', { sensitivity: 'base' });

const unknownPerson = (id: string): OrgPerson => ({
  id,
  name: id,
  username: null,
  email: '',
  // Someone the directory no longer lists (deleted, or not a person) cannot work in the unit.
  disabled: true,
});

const unitRef = (snapshot: OrgSnapshot, id: string): UnitRef => ({
  id,
  title: snapshot.units.get(id)?.title ?? id,
});

/** The person's primary membership, effective or not. */
function primaryOf(snapshot: OrgSnapshot, userId: string): UnitRef | null {
  const row = (snapshot.membershipsOf.get(userId) ?? []).find(
    (item) => item.isPrimary,
  );
  return row ? unitRef(snapshot, row.unitId) : null;
}

/** Seats each person holds in one unit. */
function seatsIn(
  snapshot: OrgSnapshot,
  unitId: string,
): Map<string, HeldPosition[]> {
  const seats = new Map<string, HeldPosition[]>();
  const add = (userId: string, position: HeldPosition) => {
    const list = seats.get(userId);
    if (!list) seats.set(userId, [position]);
    else if (!list.includes(position)) list.push(position);
  };
  const head = snapshot.units.get(unitId)?.headId;
  if (head) add(head, 'head');
  for (const id of snapshot.deputies.get(unitId) ?? []) add(id, 'deputy');
  for (const id of snapshot.dispatchers.get(unitId) ?? [])
    add(id, 'dispatcher');
  return seats;
}

const RANK: Record<HeldPosition, number> = {
  head: 0,
  deputy: 1,
  dispatcher: 2,
};
const rankOf = (row: MemberRow) =>
  row.positions.length ? RANK[row.positions[0]] : 3;

const matchesFilter = (row: MemberRow, filter: MemberFilter): boolean => {
  switch (filter) {
    case 'head':
    case 'deputy':
    case 'dispatcher':
      return row.positions.includes(filter);
    case 'lead':
      return row.positions.length > 0;
    case 'secondary':
      return row.isMember && !row.isPrimary;
    case 'nonMember':
      return !row.isMember;
    case 'disabled':
      return row.disabled;
  }
};

/** Every row of a unit (or of it and every unit below), before search and filter, in list order. */
export function memberRows(
  snapshot: OrgSnapshot,
  people: PeopleIndex,
  unitId: string,
  subtree: boolean,
  showEmail: boolean,
): MemberRow[] {
  const units = subtree
    ? [unitId, ...descendantsOf(snapshot, unitId)]
    : [unitId];
  const rows: MemberRow[] = [];
  for (const id of units) {
    const unitTitle = snapshot.units.get(id)?.title ?? id;
    const seats = seatsIn(snapshot, id);
    const row = (
      userId: string,
      membership: { isPrimary: boolean; title?: string | null } | undefined,
    ): MemberRow => {
      const person = people.get(userId) ?? unknownPerson(userId);
      return {
        id: userId,
        name: person.name,
        username: person.username,
        email: showEmail ? person.email : null,
        disabled: person.disabled,
        unitId: id,
        unitTitle,
        isMember: Boolean(membership),
        isPrimary: membership?.isPrimary ?? false,
        title: membership?.title ?? null,
        positions: [...(seats.get(userId) ?? [])].sort(
          (a, b) => RANK[a] - RANK[b],
        ),
        primaryUnit: primaryOf(snapshot, userId),
      };
    };
    const members = snapshot.members.get(id) ?? [];
    const memberIds = new Set(members.map((item) => item.userId));
    for (const membership of members)
      rows.push(row(membership.userId, membership));
    for (const userId of seats.keys())
      if (!memberIds.has(userId)) rows.push(row(userId, undefined));
  }
  return rows.sort(
    (a, b) =>
      rankOf(a) - rankOf(b) ||
      collator.compare(a.name, b.name) ||
      collator.compare(a.unitTitle, b.unitTitle) ||
      a.id.localeCompare(b.id) ||
      a.unitId.localeCompare(b.unitId),
  );
}

/**
 * One page of a unit's members (organization-ui.md, "Tab Thành viên"; section 6): search without accents over name,
 * username and job title, then the position filter, then `offset`/`limit`. `counts` (asked on the first page) counts
 * each position over the searched rows, before the position filter, so the buttons show what each would list.
 */
export function memberPage(
  snapshot: OrgSnapshot,
  people: PeopleIndex,
  input: {
    readonly unitId: string;
    readonly subtree: boolean;
    readonly match?: TextMatch;
    readonly position?: MemberFilter;
    readonly limit: number;
    readonly offset: number;
    readonly counts: boolean;
    readonly showEmail: boolean;
  },
): MemberPage {
  const { match } = input;
  const searched = memberRows(
    snapshot,
    people,
    input.unitId,
    input.subtree,
    input.showEmail,
  ).filter(
    (row) =>
      !match || match(`${row.name} ${row.username ?? ''} ${row.title ?? ''}`),
  );
  const filtered = input.position
    ? searched.filter((row) => matchesFilter(row, input.position!))
    : searched;
  const counts = input.counts
    ? (Object.fromEntries([
        ['all', searched.length],
        ...MEMBER_FILTERS.map((filter) => [
          filter,
          searched.filter((row) => matchesFilter(row, filter)).length,
        ]),
      ]) as MemberCounts)
    : undefined;
  return {
    rows: filtered.slice(input.offset, input.offset + input.limit),
    hasMore: filtered.length > input.offset + input.limit,
    ...(counts ? { counts } : {}),
  };
}

/** A person found by the search, with where they work. */
export interface PersonResult {
  readonly id: string;
  readonly name: string;
  readonly username: string | null;
  readonly email: string | null;
  readonly disabled: boolean;
  /** When the account was made (ISO); sent with `noUnit=true`, the list "Người chưa có đơn vị". */
  readonly createdAt?: string | null;
  /** The roles given to them directly, by name; sent with `noUnit=true`. `title` is a name or a translation key. */
  readonly roles?: readonly {
    readonly key: string;
    readonly title?: string | { readonly key: string; readonly ns?: string };
  }[];
  readonly primaryUnit: UnitRef | null;
  readonly units: readonly {
    readonly id: string;
    readonly title: string;
    readonly isPrimary: boolean;
    readonly effective: boolean;
    readonly jobTitle: string | null;
  }[];
  /** Seats held, member there or not. */
  readonly positions: readonly {
    readonly unitId: string;
    readonly unitTitle: string;
    readonly position: HeldPosition;
    readonly effective: boolean;
  }[];
}

function personResult(
  snapshot: OrgSnapshot,
  person: OrgPerson,
  showEmail: boolean,
): PersonResult {
  const positions: PersonResult['positions'][number][] = [];
  const seat = (unitId: string, position: HeldPosition) =>
    positions.push({
      unitId,
      unitTitle: snapshot.units.get(unitId)?.title ?? unitId,
      position,
      effective: snapshot.effective.has(unitId),
    });
  for (const id of snapshot.headOf.get(person.id) ?? []) seat(id, 'head');
  for (const id of snapshot.deputyOf.get(person.id) ?? []) seat(id, 'deputy');
  for (const id of snapshot.dispatcherOf.get(person.id) ?? [])
    seat(id, 'dispatcher');
  return {
    id: person.id,
    name: person.name,
    username: person.username,
    email: showEmail ? person.email : null,
    disabled: person.disabled,
    ...(person.createdAt !== undefined ? { createdAt: person.createdAt } : {}),
    primaryUnit: primaryOf(snapshot, person.id),
    units: (snapshot.membershipsOf.get(person.id) ?? []).map((row) => ({
      id: row.unitId,
      title: snapshot.units.get(row.unitId)?.title ?? row.unitId,
      isPrimary: row.isPrimary,
      effective: snapshot.effective.has(row.unitId),
      jobTitle: row.title ?? null,
    })),
    positions,
  };
}

/**
 * The person search of the page, open to a reader (organization-ui.md, "Quyền chỉ xem"; section 6: at most 20). Words
 * match name and username without accents, and the address only when the caller may see it. `noUnit` lists the enabled
 * people in no unit at all ("Người chưa có đơn vị" at the foot of the tree). By name.
 */
export function findPeople(
  snapshot: OrgSnapshot,
  people: readonly OrgPerson[],
  input: {
    readonly match?: TextMatch;
    readonly noUnit: boolean;
    readonly limit: number;
    readonly offset: number;
    readonly showEmail: boolean;
  },
): { readonly rows: readonly PersonResult[]; readonly hasMore: boolean } {
  const { match } = input;
  const matched = people
    .filter(
      (person) =>
        (!input.noUnit ||
          (!person.disabled && inNoUnit(snapshot, person.id))) &&
        (!match ||
          match(
            input.showEmail
              ? `${person.name} ${person.username ?? ''} ${person.email}`
              : `${person.name} ${person.username ?? ''}`,
          )),
    )
    .sort(
      (a, b) => collator.compare(a.name, b.name) || a.id.localeCompare(b.id),
    );
  return {
    rows: matched
      .slice(input.offset, input.offset + input.limit)
      .map((person) => personResult(snapshot, person, input.showEmail)),
    hasMore: matched.length > input.offset + input.limit,
  };
}

export interface ResolvedLine {
  readonly line: string;
  readonly id: string;
  readonly name: string;
  readonly username: string | null;
  readonly email: string;
}

export interface Resolution {
  /** Lines that name an enabled person not yet in the unit: the ones to add. */
  readonly matched: readonly ResolvedLine[];
  /** Lines that match no username or address. */
  readonly unknown: readonly string[];
  /** Lines naming a person an earlier line already named (the same text again, or their username and their address). */
  readonly duplicate: readonly ResolvedLine[];
  /** Lines naming a person already a member of `unitId`. */
  readonly alreadyMember: readonly ResolvedLine[];
  /** Lines naming a disabled account, which cannot be added. */
  readonly disabled: readonly ResolvedLine[];
}

/**
 * "Dán danh sách" (organization-ui.md, "Hộp Thêm người"): each non-empty line, trimmed, is a username or an address,
 * compared without case. A person is reported once, under the first line that names them.
 */
export function resolveLines(
  snapshot: OrgSnapshot,
  people: readonly OrgPerson[],
  lines: readonly string[],
  unitId: string | undefined,
): Resolution {
  const byKey = new Map<string, OrgPerson>();
  for (const person of people) {
    if (person.username) byKey.set(person.username.toLowerCase(), person);
    if (person.email) byKey.set(person.email.toLowerCase(), person);
  }
  const members = new Set(
    unitId ? directMembers(snapshot, unitId) : ([] as string[]),
  );
  const seen = new Set<string>();
  const result = {
    matched: [] as ResolvedLine[],
    unknown: [] as string[],
    duplicate: [] as ResolvedLine[],
    alreadyMember: [] as ResolvedLine[],
    disabled: [] as ResolvedLine[],
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const person = byKey.get(line.toLowerCase());
    if (!person) {
      result.unknown.push(line);
      continue;
    }
    const resolved: ResolvedLine = {
      line,
      id: person.id,
      name: person.name,
      username: person.username,
      email: person.email,
    };
    if (seen.has(person.id)) result.duplicate.push(resolved);
    else if (person.disabled) result.disabled.push(resolved);
    else if (members.has(person.id)) result.alreadyMember.push(resolved);
    else result.matched.push(resolved);
    seen.add(person.id);
  }
  return result;
}

/** A role assignment as the authorization plugin lists it. */
export interface RoleAssignmentRow {
  readonly permissionSet: string;
  readonly subject: { readonly type: string; readonly id: string };
}

/** The same tree with `unitId` turned off: what archiving it would leave. */
function withArchived(snapshot: OrgSnapshot, unitId: string): OrgSnapshot {
  const flat = <T>(map: ReadonlyMap<string, readonly T[]>) =>
    [...map.values()].flat();
  return buildSnapshot({
    version: snapshot.version,
    units: [...snapshot.units.values()].map((unit) =>
      unit.id === unitId ? { ...unit, active: false } : unit,
    ),
    deputies: [...snapshot.deputies].flatMap(([id, users]) =>
      users.map((userId) => ({ unitId: id, userId })),
    ),
    memberships: flat(snapshot.members),
    dispatchers: [...snapshot.dispatchers].flatMap(([id, users]) =>
      users.map((userId) => ({ unitId: id, userId })),
    ),
    autoAssignees: [...snapshot.autoAssignees].flatMap(([id, users]) =>
      users.map((userId, sortOrder) => ({ unitId: id, userId, sortOrder })),
    ),
  });
}

/**
 * Who holds a role through its assignments in a tree: people named, the members of an effective unit and of every
 * effective unit below it, every head or deputy of an effective unit. `undefined` when the role is given to every
 * signed-in person (or to a subject this module does not know), so nobody can lose it through the tree.
 */
function holdersOf(
  snapshot: OrgSnapshot,
  rows: readonly RoleAssignmentRow[],
): Set<string> | undefined {
  const holders = new Set<string>();
  for (const { subject } of rows) {
    if (subject.type === 'user') holders.add(subject.id);
    else if (subject.type === ORG_SUBJECTS.unit) {
      if (!snapshot.effective.has(subject.id)) continue;
      for (const id of [subject.id, ...descendantsOf(snapshot, subject.id)])
        if (snapshot.effective.has(id))
          for (const row of snapshot.members.get(id) ?? [])
            holders.add(row.userId);
    } else if (subject.type === ORG_SUBJECTS.head) {
      for (const userId of snapshot.headOf.keys())
        if (headedUnits(snapshot, userId).length) holders.add(userId);
    } else if (subject.type === ORG_SUBJECTS.deputy) {
      for (const userId of snapshot.deputyOf.keys())
        if (deputyUnits(snapshot, userId).length) holders.add(userId);
    } else return undefined;
  }
  return holders;
}

/** Steps "Lưu trữ…" names; the rest are counted. */
export const ARCHIVE_STEPS_NAMED = 5;

export interface ArchiveImpact {
  readonly unitId: string;
  /** The unit is already turned off: archiving changes nothing. */
  readonly archived: boolean;
  /** Units below it now in effect that stop with it. */
  readonly units: number;
  /** People in the unit and the units below it now in effect, each once. */
  readonly people: number;
  /** Of `people`, those left in no unit in effect at all once the branch is off: they fall into "Người chưa có đơn vị". */
  readonly noUnit: number;
  /** People who stop holding at least one role, and per role how many. */
  readonly roleLosses: {
    readonly people: number;
    readonly roles: readonly {
      readonly key: string;
      readonly people: number;
    }[];
  };
  /**
   * Steps switched on that send work to the unit or a unit below it now in effect, how many units they reach, the
   * first five by name (translation keys: the step and its document type) and how many more there are.
   */
  readonly steps: {
    readonly count: number;
    readonly units: number;
    readonly items: readonly {
      readonly id: string;
      readonly title: string;
      readonly typeTitle: string;
    }[];
    readonly more: number;
  };
  /**
   * Roles held "tại đơn vị" naming the unit or one below it (role-units.ts): they stay given, but their "Cùng đơn vị"
   * scope stops covering these units.
   */
  readonly roleUnitLimits: {
    readonly assignments: number;
    readonly people: number;
    readonly roles: number;
  };
}

/**
 * What turning a unit off would do (organization-ui.md, "Hộp thoại", Lưu trữ…): told before, never refused. People
 * losing a role are compared role by role, before and after, so someone who keeps the role another way is not counted.
 */
export function archiveImpact(
  snapshot: OrgSnapshot,
  input: {
    readonly unitId: string;
    readonly assignments: readonly RoleAssignmentRow[];
    readonly steps: readonly {
      readonly unitId: string;
      readonly id: string;
      readonly title: string;
      readonly typeTitle: string;
    }[];
    readonly limits: readonly {
      readonly role: string;
      readonly userId: string;
      readonly unitId: string;
    }[];
  },
): ArchiveImpact {
  const { unitId } = input;
  const subtree = [unitId, ...descendantsOf(snapshot, unitId)];
  const inSubtree = new Set(subtree);
  const live = subtree.filter((id) => snapshot.effective.has(id));
  const people = new Set<string>();
  for (const id of live)
    for (const row of snapshot.members.get(id) ?? []) people.add(row.userId);
  const after = live.length ? withArchived(snapshot, unitId) : snapshot;
  // People left in no unit at all once the branch is off: nothing of their memberships is still in effect.
  let noUnit = 0;
  if (live.length)
    for (const id of people)
      if (
        !(after.membershipsOf.get(id) ?? []).some((row) =>
          after.effective.has(row.unitId),
        )
      )
        noUnit += 1;
  const byRole = new Map<string, RoleAssignmentRow[]>();
  for (const row of input.assignments)
    byRole.set(row.permissionSet, [
      ...(byRole.get(row.permissionSet) ?? []),
      row,
    ]);
  const lost = new Set<string>();
  const roles: { key: string; people: number }[] = [];
  if (live.length)
    for (const [key, rows] of byRole) {
      if (!rows.some((row) => row.subject.type.startsWith('org.'))) continue;
      const before = holdersOf(snapshot, rows);
      const later = holdersOf(after, rows);
      if (!before || !later) continue;
      const gone = [...before].filter((id) => !later.has(id));
      if (!gone.length) continue;
      for (const id of gone) lost.add(id);
      roles.push({ key, people: gone.length });
    }
  const liveSet = new Set(live);
  const stepRows = input.steps.filter((step) => liveSet.has(step.unitId));
  const stepUnits = new Set(stepRows.map((step) => step.unitId)).size;
  const stepItems = stepRows.slice(0, ARCHIVE_STEPS_NAMED).map((step) => ({
    id: step.id,
    title: step.title,
    typeTitle: step.typeTitle,
  }));
  const limits = input.limits.filter((row) => inSubtree.has(row.unitId));
  return {
    unitId,
    archived: !snapshot.units.get(unitId)?.active,
    units: live.filter((id) => id !== unitId).length,
    people: people.size,
    noUnit,
    roleLosses: {
      people: lost.size,
      roles: roles.sort(
        (a, b) => b.people - a.people || a.key.localeCompare(b.key),
      ),
    },
    steps: {
      count: stepRows.length,
      units: stepUnits,
      items: stepItems,
      more: stepRows.length - stepItems.length,
    },
    roleUnitLimits: {
      assignments: new Set(
        limits.map((row) => `${row.role}\u0000${row.userId}`),
      ).size,
      people: new Set(limits.map((row) => row.userId)).size,
      roles: new Set(limits.map((row) => row.role)).size,
    },
  };
}

/** The seven things Tổng quan asks to fix (organization-ui.md, "Tab Tổng quan"). */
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
  /** The first three, in tree order (units) or by name (people). */
  readonly samples: readonly OverviewSample[];
}

export interface OverviewPerson {
  readonly id: string;
  readonly name: string;
  readonly disabled: boolean;
}

export interface UnitOverview {
  readonly unitId: string;
  readonly counts: {
    /** People in the unit and the units below it in effect, each once. */
    readonly people: number;
    /** Members of the unit itself. */
    readonly direct: number;
    /** Of those, whose primary unit is another one (kiêm nhiệm). */
    readonly secondary: number;
    /** Units below it in effect. */
    readonly units: number;
    /** Levels below it (0 without sub-units). */
    readonly depth: number;
    /** Units below it turned off themselves. */
    readonly archived: number;
  };
  /** All seven in that order, `count` 0 included; `noUnit` only for a top-level unit. */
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
    /** People named dispatchers besides the head and deputies. */
    readonly dispatchers: readonly OverviewPerson[];
    readonly intake: {
      readonly mode: IntakeMode;
      readonly assignee: OverviewPerson | null;
      readonly autoMode: AutoMode | null;
    };
    /** Steps switched on that send work to this unit as their fixed receiver. */
    readonly steps: number;
  };
  readonly children: {
    readonly total: number;
    readonly items: readonly {
      readonly id: string;
      readonly title: string;
      readonly tone: string | null;
      readonly active: boolean;
      readonly effective: boolean;
      readonly head: OverviewPerson | null;
      readonly subtreeMemberCount: number;
      readonly childCount: number;
    }[];
  };
}

/**
 * Whether work sent to the unit reaches someone, as `AssignmentService.route` sends it: an enabled dispatcher (head,
 * deputy, named) always takes the queue; otherwise Hàng chờ chung needs an enabled member, Giao thẳng an enabled
 * assignee, Chia tự động an enabled person among those it deals to (its list, or the members); Điều phối nobody else.
 */
export function unitReceives(
  snapshot: OrgSnapshot,
  unitId: string,
  enabled: (userId: string) => boolean,
): boolean {
  if (dispatchersOf(snapshot, unitId).some(enabled)) return true;
  const intake = intakeOf(snapshot, unitId);
  const members = directMembers(snapshot, unitId);
  if (intake.mode === 'pool') return members.some(enabled);
  if (intake.mode === 'direct')
    return Boolean(intake.assigneeId && enabled(intake.assigneeId));
  if (intake.mode === 'auto') {
    const listed = snapshot.autoAssignees.get(unitId) ?? [];
    const inUnit = new Set(members);
    return (listed.length ? listed : members).some(
      (id) => inUnit.has(id) && enabled(id),
    );
  }
  return false;
}

/** "Nhận việc kiểu Điều phối nhưng không có ai điều phối": intake `dispatch` (or never chosen), no enabled dispatcher. */
export function lacksDispatcher(
  snapshot: OrgSnapshot,
  unitId: string,
  enabled: (userId: string) => boolean,
): boolean {
  return (
    intakeOf(snapshot, unitId).mode === 'dispatch' &&
    !dispatchersOf(snapshot, unitId).some(enabled)
  );
}

/** "Có bước gửi việc về nhưng không có ai nhận": a fixed step sends work here and {@link unitReceives} finds nobody. */
export function lacksReceiver(
  snapshot: OrgSnapshot,
  unitId: string,
  enabled: (userId: string) => boolean,
  stepsByUnit: ReadonlyMap<string, number>,
): boolean {
  return (
    (stepsByUnit.get(unitId) ?? 0) > 0 &&
    !unitReceives(snapshot, unitId, enabled)
  );
}

/** "Đơn vị đã lưu trữ vẫn có bước gửi việc về": not in effect, and a fixed step still sends work here. */
export function archivedWithSteps(
  snapshot: OrgSnapshot,
  unitId: string,
  stepsByUnit: ReadonlyMap<string, number>,
): boolean {
  return !snapshot.effective.has(unitId) && (stepsByUnit.get(unitId) ?? 0) > 0;
}

/** The flags of `GET /org/units?issues=true`, keyed as the Đơn vị con chips are. */
export const UNIT_FLAGS = ['noDisp', 'noRecv', 'archSteps'] as const;
export type UnitFlag = (typeof UNIT_FLAGS)[number];

/**
 * The three things to fix that only the server can tell, per unit, by the rules of {@link unitOverview}: `noDisp` and
 * `noRecv` (its `noDispatcher`, `noReceiver`) for a unit in effect, `archSteps` (its `archivedSteps`) for one not in
 * effect. A unit in effect counts in the overview of every live branch holding it, so the flags and the overview's
 * counts agree for any unit in effect; an archived branch's overview also counts its archived units, which carry only
 * `archSteps` here.
 */
export function unitFlags(
  snapshot: OrgSnapshot,
  unitId: string,
  enabled: (userId: string) => boolean,
  stepsByUnit: ReadonlyMap<string, number>,
): UnitFlag[] {
  if (!snapshot.effective.has(unitId))
    return archivedWithSteps(snapshot, unitId, stepsByUnit)
      ? ['archSteps']
      : [];
  const flags: UnitFlag[] = [];
  if (lacksDispatcher(snapshot, unitId, enabled)) flags.push('noDisp');
  if (lacksReceiver(snapshot, unitId, enabled, stepsByUnit))
    flags.push('noRecv');
  return flags;
}

/**
 * "Người chưa có đơn vị": in no unit in effect, as the Users page's filter `unit=none` and its `withoutUnit` count
 * (`server/users/list-columns.ts`, `inNoUnit`); a person left only in turned-off units is in none. Service accounts
 * are not people (the directory lists `kind = 'person'` only); a system administrator is a person like any other, as
 * on the Users page.
 */
export function inNoUnit(snapshot: OrgSnapshot, userId: string): boolean {
  return !(snapshot.membershipsOf.get(userId) ?? []).some((row) =>
    snapshot.effective.has(row.unitId),
  );
}

/**
 * The people of a unit and of the units below it that count, each person once: below a unit in effect, only the units
 * in effect (a turned-off unit's people no longer count above it); below a unit not in effect, every unit, so an
 * archived branch still shows who is in it. One rule for `subtreeMemberCount` of `GET /org/units` and the overview's
 * `counts.people`, `empty` and children. Memoized per call, so every unit of a tree costs one walk.
 */
export function branchReach(
  snapshot: OrgSnapshot,
): (unitId: string) => ReadonlySet<string> {
  const reach = new Map<string, Set<string>>();
  const reachOf = (id: string): Set<string> => {
    const known = reach.get(id);
    if (known) return known;
    const set = new Set<string>();
    reach.set(id, set);
    for (const row of snapshot.members.get(id) ?? []) set.add(row.userId);
    const live = snapshot.effective.has(id);
    for (const child of snapshot.children.get(id) ?? [])
      if (!live || snapshot.effective.has(child))
        for (const userId of reachOf(child)) set.add(userId);
    return set;
  };
  return reachOf;
}

const MAX_CHILDREN = 12;
const SAMPLES = 3;

/**
 * Tổng quan of a branch (organization-ui.md, "Tab Tổng quan"; section 6): its numbers, the seven things to fix with
 * three examples each, who leads it and the direct sub-units, from the snapshot and the people index in one pass.
 * The branch is the unit and every unit below it in effect; when the unit itself is turned off, every unit of its
 * branch counts, so an archived branch can still be read. "Đơn vị đã lưu trữ vẫn có bước gửi việc về" looks at the
 * units of the branch not in effect.
 */
export function unitOverview(
  snapshot: OrgSnapshot,
  input: {
    readonly unitId: string;
    readonly people: PeopleIndex;
    /** Everyone the directory lists, by name: for "Người chưa có đơn vị". */
    readonly everyone: readonly OrgPerson[];
    readonly stepsByUnit: ReadonlyMap<string, number>;
  },
): UnitOverview {
  const { unitId, people } = input;
  const unit = snapshot.units.get(unitId)!;
  const live = snapshot.effective.has(unitId);
  const below = descendantsOf(snapshot, unitId);
  const branch = [unitId, ...below].filter(
    (id) => !live || snapshot.effective.has(id),
  );
  const enabled = (id: string) => people.get(id)?.disabled === false;
  const person = (id: string): OverviewPerson => {
    const found = people.get(id);
    return {
      id,
      name: found?.name ?? id,
      disabled: found ? found.disabled : true,
    };
  };

  // People of each unit with the units below it that count, each once (as `GET /org/units` counts them).
  const reachOf = branchReach(snapshot);
  const branchPeople = reachOf(unitId);
  const direct = snapshot.members.get(unitId) ?? [];

  const depthOf = new Map<string, number>([[unitId, 0]]);
  for (const id of below) {
    const parent = snapshot.units.get(id)?.parentId;
    depthOf.set(id, (parent ? (depthOf.get(parent) ?? 0) : 0) + 1);
  }

  const unitSamples = (ids: readonly string[]): OverviewIssue['samples'] =>
    ids.slice(0, SAMPLES).map((id) => unitRef(snapshot, id));
  const personSamples = (ids: readonly string[]): OverviewIssue['samples'] =>
    ids
      .map((id) => person(id))
      .sort(
        (a, b) => collator.compare(a.name, b.name) || a.id.localeCompare(b.id),
      )
      .slice(0, SAMPLES)
      .map((item) => ({ userId: item.id, name: item.name }));
  const unitIssue = (key: OverviewIssueKey, ids: readonly string[]) => ({
    key,
    count: ids.length,
    samples: unitSamples(ids),
  });

  const noHead = branch.filter((id) => !snapshot.units.get(id)?.headId);
  const empty = branch.filter((id) => !reachOf(id).size);
  const noDispatcher = branch.filter((id) =>
    lacksDispatcher(snapshot, id, enabled),
  );
  const noReceiver = branch.filter((id) =>
    lacksReceiver(snapshot, id, enabled, input.stepsByUnit),
  );
  const archivedSteps = [unitId, ...below].filter((id) =>
    archivedWithSteps(snapshot, id, input.stepsByUnit),
  );
  const disabled = [...branchPeople].filter((id) => !enabled(id));
  const issues: OverviewIssue[] = [
    unitIssue('noHead', noHead),
    unitIssue('empty', empty),
    unitIssue('noDispatcher', noDispatcher),
    unitIssue('noReceiver', noReceiver),
    unitIssue('archivedSteps', archivedSteps),
    {
      key: 'disabledMembers',
      count: disabled.length,
      samples: personSamples(disabled),
    },
  ];
  if (!unit.parentId) {
    const noUnit = input.everyone.filter(
      (item) => !item.disabled && inNoUnit(snapshot, item.id),
    );
    issues.push({
      key: 'noUnit',
      count: noUnit.length,
      samples: noUnit
        .slice(0, SAMPLES)
        .map((item) => ({ userId: item.id, name: item.name })),
    });
  }

  const memberOf = new Map(direct.map((row) => [row.userId, row]));
  const intake = intakeOf(snapshot, unitId);
  const children = (snapshot.children.get(unitId) ?? []).filter(
    (id) => !live || snapshot.effective.has(id),
  );
  return {
    unitId,
    counts: {
      people: branchPeople.size,
      direct: direct.length,
      secondary: direct.filter((row) => !row.isPrimary).length,
      units: branch.length - 1,
      depth: Math.max(0, ...branch.map((id) => depthOf.get(id) ?? 0)),
      archived: below.filter((id) => !snapshot.units.get(id)?.active).length,
    },
    issues,
    lead: {
      head: unit.headId
        ? {
            ...person(unit.headId),
            isMember: memberOf.has(unit.headId),
            jobTitle: memberOf.get(unit.headId)?.title ?? null,
          }
        : null,
      deputies: (snapshot.deputies.get(unitId) ?? []).map((id) => ({
        ...person(id),
        isMember: memberOf.has(id),
      })),
      dispatchers: (snapshot.dispatchers.get(unitId) ?? []).map(person),
      intake: {
        mode: intake.mode,
        assignee: intake.assigneeId ? person(intake.assigneeId) : null,
        autoMode: intake.autoMode,
      },
      steps: input.stepsByUnit.get(unitId) ?? 0,
    },
    children: {
      total: children.length,
      items: children.slice(0, MAX_CHILDREN).map((id) => {
        const child = snapshot.units.get(id)!;
        return {
          id,
          title: child.title,
          tone: child.tone ?? null,
          active: child.active,
          effective: snapshot.effective.has(id),
          head: child.headId ? person(child.headId) : null,
          subtreeMemberCount: reachOf(id).size,
          childCount: (snapshot.children.get(id) ?? []).filter(
            (grandchild) => !live || snapshot.effective.has(grandchild),
          ).length,
        };
      }),
    },
  };
}
