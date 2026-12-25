/**
 * The organisation as one in-memory snapshot and the rules read from it (docs/design/organization.md). Every function
 * here is pure: the service loads the snapshot once per version and every permission check, approver source and page
 * reads it without touching the database again.
 */

import { isBoardTitle } from '@erp2/approval-graph';

export interface OrgUnit {
  readonly id: string;
  readonly title: string;
  readonly parentId: string | null;
  readonly headId: string | null;
  readonly sortOrder: number;
  readonly active: boolean;
  /**
   * The identity tone picked for the unit (migration 202611212000), or null to hash it from the code. Display only:
   * the rules never read it, and only a top-level unit's tone is shown (its sub-units take it).
   */
  readonly tone?: string | null;
  /**
   * How the unit takes the work sent to it (assignment.md, "Bốn cách nhận việc"; migration 202611212200). Left out it
   * is `dispatch`.
   */
  readonly intake?: UnitIntake;
}

/** The four intake modes of assignment.md: Điều phối, Giao thẳng, Chia tự động, Hàng chờ chung. */
export const INTAKE_MODES = ['dispatch', 'direct', 'auto', 'pool'] as const;
export type IntakeMode = (typeof INTAKE_MODES)[number];
/** Chia tự động: lần lượt từng người, or the person with the fewest unfinished items. */
export const AUTO_MODES = ['roundRobin', 'leastOpen'] as const;
export type AutoMode = (typeof AUTO_MODES)[number];

export interface UnitIntake {
  readonly mode: IntakeMode;
  /** Giao thẳng: the person every item goes to. */
  readonly assigneeId: string | null;
  /** Chia tự động: the rule; round robin when not set. */
  readonly autoMode: AutoMode | null;
}

export interface OrgMembership {
  readonly unitId: string;
  readonly userId: string;
  readonly isPrimary: boolean;
  /** The person's job title in this unit, for display only (migration 202611211700); the rules never read it. */
  readonly title?: string | null;
}

export interface OrgSnapshot {
  readonly version: number;
  readonly units: ReadonlyMap<string, OrgUnit>;
  /** Child ids by parent id (`''` for the roots), in display order. */
  readonly children: ReadonlyMap<string, readonly string[]>;
  readonly deputies: ReadonlyMap<string, readonly string[]>;
  readonly members: ReadonlyMap<string, readonly OrgMembership[]>;
  readonly membershipsOf: ReadonlyMap<string, readonly OrgMembership[]>;
  readonly headOf: ReadonlyMap<string, readonly string[]>;
  readonly deputyOf: ReadonlyMap<string, readonly string[]>;
  /** Units that are active together with every unit above them. */
  readonly effective: ReadonlySet<string>;
  /** People named as dispatchers of a unit besides its head and deputies (`orgUnitDispatchers`). */
  readonly dispatchers: ReadonlyMap<string, readonly string[]>;
  readonly dispatcherOf: ReadonlyMap<string, readonly string[]>;
  /** Who Chia tự động deals to, in order (`orgUnitAutoAssignees`); none means every member. */
  readonly autoAssignees: ReadonlyMap<string, readonly string[]>;
}

const push = <K, V>(map: Map<K, V[]>, key: K, value: V) => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};

export function buildSnapshot(input: {
  readonly version: number;
  readonly units: readonly OrgUnit[];
  readonly deputies: readonly { unitId: string; userId: string }[];
  readonly memberships: readonly OrgMembership[];
  readonly dispatchers?: readonly { unitId: string; userId: string }[];
  readonly autoAssignees?: readonly {
    unitId: string;
    userId: string;
    sortOrder: number;
  }[];
}): OrgSnapshot {
  const units = new Map(input.units.map((unit) => [unit.id, unit]));
  const children = new Map<string, string[]>();
  const sorted = [...input.units].sort(
    (a, b) =>
      a.sortOrder - b.sortOrder ||
      a.title.localeCompare(b.title, 'vi') ||
      a.id.localeCompare(b.id),
  );
  for (const unit of sorted) {
    // A parent that no longer exists makes the unit a root rather than losing it.
    const parent =
      unit.parentId && units.has(unit.parentId) ? unit.parentId : '';
    push(children, parent, unit.id);
  }
  const deputies = new Map<string, string[]>();
  const deputyOf = new Map<string, string[]>();
  for (const row of input.deputies) {
    push(deputies, row.unitId, row.userId);
    push(deputyOf, row.userId, row.unitId);
  }
  const members = new Map<string, OrgMembership[]>();
  const membershipsOf = new Map<string, OrgMembership[]>();
  for (const row of input.memberships) {
    push(members, row.unitId, row);
    push(membershipsOf, row.userId, row);
  }
  const headOf = new Map<string, string[]>();
  for (const unit of input.units)
    if (unit.headId) push(headOf, unit.headId, unit.id);

  const effective = new Set<string>();
  const walk = (parent: string, seen: Set<string>) => {
    for (const id of children.get(parent) ?? []) {
      if (seen.has(id)) continue;
      seen.add(id);
      if (!units.get(id)?.active) continue;
      effective.add(id);
      walk(id, seen);
    }
  };
  walk('', new Set());
  const dispatchers = new Map<string, string[]>();
  const dispatcherOf = new Map<string, string[]>();
  for (const row of input.dispatchers ?? []) {
    push(dispatchers, row.unitId, row.userId);
    push(dispatcherOf, row.userId, row.unitId);
  }
  const autoAssignees = new Map<string, string[]>();
  for (const row of [...(input.autoAssignees ?? [])].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.userId.localeCompare(b.userId),
  ))
    push(autoAssignees, row.unitId, row.userId);
  return {
    dispatchers,
    dispatcherOf,
    autoAssignees,
    version: input.version,
    units,
    children,
    deputies,
    members,
    membershipsOf,
    headOf,
    deputyOf,
    effective,
  };
}

/** The units above `unitId`, nearest first. Stops at a unit already seen, so a cycle written by mistake ends. */
export function ancestorsOf(
  snapshot: OrgSnapshot,
  unitId: string,
): readonly string[] {
  const result: string[] = [];
  const seen = new Set([unitId]);
  let parent = snapshot.units.get(unitId)?.parentId ?? null;
  while (parent && snapshot.units.has(parent) && !seen.has(parent)) {
    result.push(parent);
    seen.add(parent);
    parent = snapshot.units.get(parent)?.parentId ?? null;
  }
  return result;
}

/** Every unit below `unitId`, depth first in display order. */
export function descendantsOf(
  snapshot: OrgSnapshot,
  unitId: string,
): readonly string[] {
  const result: string[] = [];
  const seen = new Set([unitId]);
  const walk = (id: string) => {
    for (const child of snapshot.children.get(id) ?? []) {
      if (seen.has(child)) continue;
      seen.add(child);
      result.push(child);
      walk(child);
    }
  };
  walk(unitId);
  return result;
}

/** Whether putting `unitId` under `parentId` would make a unit its own ancestor. */
export function createsCycle(
  snapshot: OrgSnapshot,
  unitId: string,
  parentId: string | null,
): boolean {
  if (parentId === null) return false;
  return (
    parentId === unitId || ancestorsOf(snapshot, parentId).includes(unitId)
  );
}

const unique = (ids: readonly string[]) => [...new Set(ids)];

/**
 * The units a user is a member of, with every unit above them: who receives a role assigned to a unit ("Một đơn vị:
 * thành viên của đơn vị đó và của mọi đơn vị cấp dưới"). Only effective units count.
 */
export function memberUnitsWithAncestors(
  snapshot: OrgSnapshot,
  userId: string,
): readonly string[] {
  const direct = (snapshot.membershipsOf.get(userId) ?? [])
    .map((row) => row.unitId)
    .filter((id) => snapshot.effective.has(id));
  return unique(direct.flatMap((id) => [id, ...ancestorsOf(snapshot, id)]));
}

/** Effective units the user heads. */
export function headedUnits(
  snapshot: OrgSnapshot,
  userId: string,
): readonly string[] {
  return (snapshot.headOf.get(userId) ?? []).filter((id) =>
    snapshot.effective.has(id),
  );
}

/** Effective units where the user is a deputy. */
export function deputyUnits(
  snapshot: OrgSnapshot,
  userId: string,
): readonly string[] {
  return (snapshot.deputyOf.get(userId) ?? []).filter((id) =>
    snapshot.effective.has(id),
  );
}

/** Effective units where the user is named a dispatcher (`orgUnitDispatchers`), not counting head or deputy seats. */
export function namedDispatcherUnits(
  snapshot: OrgSnapshot,
  userId: string,
): readonly string[] {
  return (snapshot.dispatcherOf.get(userId) ?? []).filter((id) =>
    snapshot.effective.has(id),
  );
}

/**
 * The units of the data scope "Cùng đơn vị": the effective units the user is a member, head or deputy of, and every
 * effective unit below them (organization.md, "Phân quyền theo tổ chức").
 */
export function scopeUnits(
  snapshot: OrgSnapshot,
  userId: string,
): readonly string[] {
  const own = unique([
    ...(snapshot.membershipsOf.get(userId) ?? []).map((row) => row.unitId),
    ...(snapshot.headOf.get(userId) ?? []),
    ...(snapshot.deputyOf.get(userId) ?? []),
  ]).filter((id) => snapshot.effective.has(id));
  return unique(
    own.flatMap((id) => [
      id,
      ...descendantsOf(snapshot, id).filter((child) =>
        snapshot.effective.has(child),
      ),
    ]),
  );
}

/**
 * The units of "Cùng đơn vị" for a role held "tại đơn vị" (access-redesign.md, "Gán vai trò tại đơn vị"): each named
 * unit that is effective, with every effective unit below it. A unit turned off (or under one turned off) adds
 * nothing, so when every named unit is off the answer is empty: never every unit.
 */
export function unitsWithin(
  snapshot: OrgSnapshot,
  unitIds: readonly string[],
): readonly string[] {
  return unique(
    unitIds
      .filter((id) => snapshot.effective.has(id))
      .flatMap((id) => [
        id,
        ...descendantsOf(snapshot, id).filter((child) =>
          snapshot.effective.has(child),
        ),
      ]),
  );
}

/** The user's primary unit while it is effective. */
export function primaryUnitOf(
  snapshot: OrgSnapshot,
  userId: string,
): string | undefined {
  const primary = (snapshot.membershipsOf.get(userId) ?? []).find(
    (row) => row.isPrimary,
  );
  return primary && snapshot.effective.has(primary.unitId)
    ? primary.unitId
    : undefined;
}

export type OrgPosition = 'head' | 'deputy' | 'staff';

/** "Chức vụ" on the Users page: head anywhere, else deputy anywhere, else staff when a member; none otherwise. */
export function positionOf(
  snapshot: OrgSnapshot,
  userId: string,
): OrgPosition | undefined {
  if (headedUnits(snapshot, userId).length) return 'head';
  if (deputyUnits(snapshot, userId).length) return 'deputy';
  return (snapshot.membershipsOf.get(userId) ?? []).some((row) =>
    snapshot.effective.has(row.unitId),
  )
    ? 'staff'
    : undefined;
}

/**
 * The unit of the head of the company: the only top unit in effect, or the board of directors among several
 * (`isBoardTitle`, as the organisation chart draws it).
 */
export function companyTopUnit(snapshot: OrgSnapshot): string | undefined {
  const roots = (snapshot.children.get('') ?? []).filter((id) =>
    snapshot.effective.has(id),
  );
  if (roots.length === 1) return roots[0];
  return roots.find((id) => isBoardTitle(snapshot.units.get(id)!.title));
}

/** Units from `fromId` upwards, `fromId` included; the board stands above every top unit, as on the chart. */
export function upwards(
  snapshot: OrgSnapshot,
  fromId: string,
): readonly string[] {
  const chain = [fromId, ...ancestorsOf(snapshot, fromId)];
  const top = companyTopUnit(snapshot);
  return top && !chain.includes(top) ? [...chain, top] : chain;
}

/**
 * The unit at a level above a base unit (organization.md, "Cấp trên"). Level 1 is the base unit, or the unit above it
 * when the person counted is the base unit's own head; level N goes N − 1 units further up. `undefined` past the top or
 * when the base unit is not effective. Stepping over a head never goes past the top: "Cấp trên" of a department head is
 * the head of the company.
 */
export function unitAtLevel(
  snapshot: OrgSnapshot,
  baseUnitId: string,
  level: number,
  actorId: string,
): string | undefined {
  if (level < 1 || !snapshot.effective.has(baseUnitId)) return undefined;
  const chain = upwards(snapshot, baseUnitId);
  const start = snapshot.units.get(baseUnitId)?.headId === actorId ? 1 : 0;
  const at = start + level - 1;
  return chain[start && at === chain.length ? at - 1 : at];
}

/**
 * "Trưởng bậc N": the head of the unit at that level; a unit without a head passes to the one above. Empty when no unit
 * up to the top has one. The actor is never their own approver.
 */
export function headAtLevel(
  snapshot: OrgSnapshot,
  baseUnitId: string,
  level: number,
  actorId: string,
): readonly string[] {
  const unit = unitAtLevel(snapshot, baseUnitId, level, actorId);
  if (unit === undefined) return [];
  for (const id of upwards(snapshot, unit)) {
    const head = snapshot.units.get(id)?.headId;
    if (head) return head === actorId ? [] : [head];
  }
  return [];
}

/** "Phó bậc N": every deputy of the unit at that level; none there means none, never the deputies above. */
export function deputiesAtLevel(
  snapshot: OrgSnapshot,
  baseUnitId: string,
  level: number,
  actorId: string,
): readonly string[] {
  const unit = unitAtLevel(snapshot, baseUnitId, level, actorId);
  if (unit === undefined) return [];
  return (snapshot.deputies.get(unit) ?? []).filter((id) => id !== actorId);
}

/**
 * "Chuỗi trưởng đi lên": the heads of level 1, 2, 3… in order, skipping units without a head, until `levels` units have
 * been passed or the unit `stopAt` has been included. A person heading two consecutive units appears once.
 */
export function headChain(
  snapshot: OrgSnapshot,
  baseUnitId: string,
  actorId: string,
  until: { readonly levels?: number; readonly stopAt?: string },
): readonly string[] {
  const first = unitAtLevel(snapshot, baseUnitId, 1, actorId);
  if (first === undefined) return [];
  const units = upwards(snapshot, first);
  const result: string[] = [];
  for (const [index, id] of units.entries()) {
    if (until.levels !== undefined && index >= until.levels) break;
    const head = snapshot.units.get(id)?.headId;
    if (head && head !== actorId && result.at(-1) !== head) result.push(head);
    if (id === until.stopAt) break;
  }
  return result;
}

/** "Trưởng hoặc phó của đơn vị chỉ định". */
export function ofUnit(
  snapshot: OrgSnapshot,
  unitId: string,
  role: 'head' | 'deputies',
  actorId: string,
): readonly string[] {
  if (!snapshot.effective.has(unitId)) return [];
  const ids =
    role === 'head'
      ? [snapshot.units.get(unitId)?.headId].filter(
          (id): id is string => typeof id === 'string',
        )
      : (snapshot.deputies.get(unitId) ?? []);
  return ids.filter((id) => id !== actorId);
}

/** Whether `unitId` is `ancestorId` or below it: the approval condition "thuộc … hoặc cấp dưới". */
export function isWithin(
  snapshot: OrgSnapshot,
  unitId: string,
  ancestorId: string,
): boolean {
  return (
    unitId === ancestorId || ancestorsOf(snapshot, unitId).includes(ancestorId)
  );
}

/** A unit's intake; `dispatch` for a unit that never chose (assignment.md: "Đơn vị chưa chọn cách nào thì mặc định là Điều phối"). */
export function intakeOf(snapshot: OrgSnapshot, unitId: string): UnitIntake {
  const stored = snapshot.units.get(unitId)?.intake;
  // "Máy chia đều" is gone: a unit that had it is read as shared out by its head.
  return !stored || stored.mode === 'auto'
    ? { mode: 'dispatch', assigneeId: null, autoMode: null }
    : stored;
}

/** The dispatchers of a unit: its head, its deputies and the people named, each once (assignment.md). */
export function dispatchersOf(
  snapshot: OrgSnapshot,
  unitId: string,
): readonly string[] {
  const head = snapshot.units.get(unitId)?.headId;
  return unique([
    ...(head ? [head] : []),
    ...(snapshot.deputies.get(unitId) ?? []),
    ...(snapshot.dispatchers.get(unitId) ?? []),
  ]);
}

/** Effective units whose queue the user dispatches: as head, deputy or named dispatcher. */
export function dispatchedUnits(
  snapshot: OrgSnapshot,
  userId: string,
): readonly string[] {
  return unique([
    ...headedUnits(snapshot, userId),
    ...deputyUnits(snapshot, userId),
    ...(snapshot.dispatcherOf.get(userId) ?? []).filter((id) =>
      snapshot.effective.has(id),
    ),
  ]);
}

/** The direct members of a unit, in the snapshot's order. */
export function directMembers(
  snapshot: OrgSnapshot,
  unitId: string,
): readonly string[] {
  return unique((snapshot.members.get(unitId) ?? []).map((row) => row.userId));
}
