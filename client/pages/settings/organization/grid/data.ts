/**
 * `GET /api/org/grid`, the changes a person makes on the Tổ chức cards, and how they are sent back
 * (server/routes/org-grid.ts). Changes are a list of operations over what is stored: each one is a line of the bar
 * under the page and can be dropped on its own; the request is the difference they make.
 */
import { isBoardTitle } from '@erp2/approval-graph';

export interface Person {
  readonly id: string;
  readonly name: string;
}

export interface GridUser extends Person {
  readonly email: string;
  readonly disabled: boolean;
  /** Work assigned to them and not finished. */
  readonly open: number;
  /** Roles given to them in person. */
  readonly roles: readonly string[];
}

export interface GridUnit {
  readonly id: string;
  readonly title: string;
  readonly parentId: string | null;
  readonly sortOrder: number;
  readonly tone: string | null;
  readonly head: Person | null;
  readonly deputies: readonly Person[];
  readonly members: readonly Person[];
  readonly titles: Readonly<Record<string, string>>;
  readonly roles: readonly string[];
}

export interface GridRole {
  readonly key: string;
  /** A plugin's role names itself by a translation key. */
  readonly title: string | { readonly key: string; readonly ns?: string };
  readonly tone: string | null;
  readonly assignable: boolean;
}

export interface Grid {
  readonly version: number;
  readonly can: { readonly edit: boolean; readonly roles: boolean };
  readonly units: readonly GridUnit[];
  readonly roles: readonly GridRole[];
  readonly everyoneRoles: readonly string[];
  readonly users: readonly GridUser[];
  readonly people: number;
  readonly noUnit: number;
}

export type Seat = 'head' | 'deputy' | 'member';

export type Op =
  | {
      readonly kind: 'move';
      readonly userId: string;
      /** Null: they join without leaving anywhere. */
      readonly from: string | null;
      /** Null: they leave `from` and join nothing. */
      readonly to: string | null;
    }
  | {
      readonly kind: 'seat';
      readonly userId: string;
      readonly unitId: string;
      readonly seat: Seat;
    }
  | {
      readonly kind: 'title';
      readonly userId: string;
      readonly unitId: string;
      readonly title: string;
    }
  | {
      readonly kind: 'userRole';
      readonly userId: string;
      readonly role: string;
      readonly on: boolean;
    }
  | {
      /** "Trực thuộc": the unit this one sits under, null for none. */
      readonly kind: 'parent';
      readonly unitId: string;
      readonly parentId: string | null;
    }
  | {
      readonly kind: 'unitRole';
      readonly unitId: string;
      readonly role: string;
      readonly on: boolean;
    };

export interface DraftUnit {
  parent: string | null;
  readonly members: Set<string>;
  head: string | null;
  readonly deputies: Set<string>;
  readonly titles: Map<string, string>;
  readonly roles: Set<string>;
}

export interface Draft {
  readonly units: Map<string, DraftUnit>;
  readonly userRoles: Map<string, Set<string>>;
}

export function savedDraft(grid: Grid): Draft {
  return {
    units: new Map(
      grid.units.map((unit) => [
        unit.id,
        {
          parent: unit.parentId,
          members: new Set(unit.members.map((person) => person.id)),
          head: unit.head?.id ?? null,
          deputies: new Set(unit.deputies.map((person) => person.id)),
          titles: new Map(Object.entries(unit.titles)),
          roles: new Set(unit.roles),
        },
      ]),
    ),
    userRoles: new Map(
      grid.users.map((user) => [user.id, new Set(user.roles)]),
    ),
  };
}

const flip = (set: Set<string>, value: string, on: boolean): boolean => {
  if (set.has(value) === on) return false;
  if (on) set.add(value);
  else set.delete(value);
  return true;
};

/** Whether `unitId` is `under` or one of the units above it. */
export function isUnder(draft: Draft, under: string, unitId: string): boolean {
  const seen = new Set<string>();
  let at: string | null = under;
  while (at && !seen.has(at)) {
    if (at === unitId) return true;
    seen.add(at);
    at = draft.units.get(at)?.parent ?? null;
  }
  return false;
}

/** Applies one operation in place; false when it changes nothing. */
function applyOp(draft: Draft, op: Op): boolean {
  if (op.kind === 'userRole') {
    const held = draft.userRoles.get(op.userId) ?? new Set<string>();
    draft.userRoles.set(op.userId, held);
    return flip(held, op.role, op.on);
  }
  if (op.kind === 'move') {
    const from = op.from ? draft.units.get(op.from) : undefined;
    const to = op.to ? draft.units.get(op.to) : undefined;
    let changed = false;
    if (from?.members.delete(op.userId)) {
      if (from.head === op.userId) from.head = null;
      from.deputies.delete(op.userId);
      from.titles.delete(op.userId);
      changed = true;
    }
    if (to && !to.members.has(op.userId)) {
      to.members.add(op.userId);
      changed = true;
    }
    return changed;
  }
  const unit = draft.units.get(op.unitId);
  if (!unit) return false;
  if (op.kind === 'unitRole') return flip(unit.roles, op.role, op.on);
  if (op.kind === 'parent') {
    // No unit sits under itself.
    if (unit.parent === op.parentId) return false;
    if (op.parentId && isUnder(draft, op.parentId, op.unitId)) return false;
    unit.parent = op.parentId;
    return true;
  }
  if (!unit.members.has(op.userId)) return false;
  if (op.kind === 'title') {
    if ((unit.titles.get(op.userId) ?? '') === op.title) return false;
    if (op.title) unit.titles.set(op.userId, op.title);
    else unit.titles.delete(op.userId);
    return true;
  }
  const before: Seat =
    unit.head === op.userId
      ? 'head'
      : unit.deputies.has(op.userId)
        ? 'deputy'
        : 'member';
  if (before === op.seat) return false;
  if (op.seat === 'head') unit.head = op.userId;
  else if (unit.head === op.userId) unit.head = null;
  flip(unit.deputies, op.userId, op.seat === 'deputy');
  return true;
}

export function draftWith(grid: Grid, ops: readonly Op[]): Draft {
  const draft = savedDraft(grid);
  for (const op of ops) applyOp(draft, op);
  return draft;
}

/** What two operations on the same thing share: the later one replaces the earlier. */
const slot = (op: Op): string | null =>
  op.kind === 'seat'
    ? `seat:${op.unitId}:${op.userId}`
    : op.kind === 'title'
      ? `title:${op.unitId}:${op.userId}`
      : op.kind === 'userRole'
        ? `userRole:${op.userId}:${op.role}`
        : op.kind === 'unitRole'
          ? `unitRole:${op.unitId}:${op.role}`
          : op.kind === 'parent'
            ? `parent:${op.unitId}`
            : null;

/** The list with one more operation, moves of one person chained into one and nothing that changes nothing left. */
export function addOp(grid: Grid, ops: readonly Op[], next: Op): Op[] {
  let list = [...ops];
  let added: Op | null = next;
  const key = slot(next);
  if (key) list = list.filter((op) => slot(op) !== key);
  else if (next.kind === 'move' && next.from) {
    const prior = list.find(
      (op) =>
        op.kind === 'move' && op.userId === next.userId && op.to === next.from,
    );
    if (prior?.kind === 'move') {
      list = list.filter((op) => op !== prior);
      added = prior.from === next.to ? null : { ...next, from: prior.from };
    }
  } else if (next.kind === 'move') {
    // Joining again the unit a change just took them out of is that change undone.
    const prior = list.find(
      (op) =>
        op.kind === 'move' &&
        op.userId === next.userId &&
        op.from === next.to &&
        op.to === null,
    );
    if (prior) {
      list = list.filter((op) => op !== prior);
      added = null;
    }
  }
  if (added) list.push(added);
  const draft = savedDraft(grid);
  return list.filter((op) => applyOp(draft, op));
}

/** The body of `PUT /api/org/grid`: the difference between what is stored and the draft. */
export function savePayload(grid: Grid, draft: Draft) {
  const saved = savedDraft(grid);
  const units = [...draft.units].flatMap(([unitId, next]) => {
    const before = saved.units.get(unitId)!;
    const change: Record<string, unknown> = {};
    if (next.parent !== before.parent) change.parentId = next.parent;
    const add = [...next.members].filter((id) => !before.members.has(id));
    const remove = [...before.members].filter((id) => !next.members.has(id));
    if (add.length) change.add = add;
    if (remove.length) change.remove = remove;
    if (next.head !== before.head) change.headId = next.head;
    if (
      next.deputies.size !== before.deputies.size ||
      [...next.deputies].some((id) => !before.deputies.has(id))
    )
      change.deputyIds = [...next.deputies];
    const titles = [...next.members].flatMap((userId) => {
      const title = next.titles.get(userId) ?? null;
      return title === (before.titles.get(userId) ?? null)
        ? []
        : [{ userId, title }];
    });
    if (titles.length) change.titles = titles;
    const give = [...next.roles].filter((key) => !before.roles.has(key));
    const take = [...before.roles].filter((key) => !next.roles.has(key));
    if (give.length || take.length) change.roles = { add: give, remove: take };
    return Object.keys(change).length ? [{ unitId, ...change }] : [];
  });
  const userRoles = [...draft.userRoles].flatMap(([userId, next]) => {
    const before = saved.userRoles.get(userId) ?? new Set<string>();
    const add = [...next].filter((key) => !before.has(key));
    const remove = [...before].filter((key) => !next.has(key));
    return add.length || remove.length ? [{ userId, add, remove }] : [];
  });
  // Parents nearest the top are written first, so no step of the way makes a circle the end result does not have.
  const depth = (unitId: string): number => {
    let count = 0;
    for (
      let at = draft.units.get(unitId)?.parent;
      at && count < draft.units.size;
      at = draft.units.get(at)?.parent
    )
      count += 1;
    return count;
  };
  units.sort((a, b) => depth(a.unitId) - depth(b.unitId));
  return {
    version: grid.version,
    units,
    ...(userRoles.length ? { userRoles } : {}),
  };
}

/** The units directly under one, or the top ones for null, in their order. */
export function unitsUnder(
  units: readonly GridUnit[],
  parentId: string | null,
): GridUnit[] {
  const known = new Set(units.map((unit) => unit.id));
  return units
    .filter(
      (unit) =>
        (unit.parentId && known.has(unit.parentId) ? unit.parentId : null) ===
        parentId,
    )
    .sort(
      (a, b) =>
        a.sortOrder - b.sortOrder || a.title.localeCompare(b.title, 'vi'),
    );
}

/**
 * The unit the company hangs from: the only one at the top, or the board of directors among several. Its units get
 * cards of their own; deeper ones sit inside their unit's card.
 */
export function companyTop(units: readonly GridUnit[]): GridUnit | undefined {
  const roots = unitsUnder(units, null);
  const top =
    roots.length === 1
      ? roots[0]
      : roots.find((unit) => isBoardTitle(unit.title));
  return top && unitsUnder(units, top.id).length ? top : undefined;
}

/** Members with the head first, then deputies, then the rest, each group in name order. */
export function ordered(
  unit: DraftUnit,
  names: ReadonlyMap<string, GridUser>,
): string[] {
  const rank = (id: string) =>
    unit.head === id ? 0 : unit.deputies.has(id) ? 1 : 2;
  const name = (id: string) => names.get(id)?.name ?? id;
  return [...unit.members].sort(
    (a, b) => rank(a) - rank(b) || name(a).localeCompare(name(b), 'vi'),
  );
}

export const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/giu, 'd')
    .toLocaleLowerCase();
