import type { CellEdits } from '#components/cell-edit/index';

/** `GET /api/org/grid`, and how the changed cells are sent back (server/routes/org-grid.ts). */
export interface Person {
  readonly id: string;
  readonly name: string;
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
  readonly roles: readonly string[];
}

export interface GridRole {
  readonly key: string;
  readonly title: string;
  readonly tone: string | null;
  readonly assignable: boolean;
}

export interface Grid {
  readonly version: number;
  readonly can: {
    readonly edit: boolean;
    readonly roles: boolean;
  };
  readonly units: readonly GridUnit[];
  readonly roles: readonly GridRole[];
  readonly everyoneRoles: readonly string[];
  readonly people: number;
  readonly noUnit: number;
}

const byId = (a: Person, b: Person) => a.id.localeCompare(b.id);

/** A unit as it will be once saved: what is stored, with the changed cells over it. */
export function draftOf(unit: GridUnit, edits: CellEdits) {
  const saved = savedOf(unit);
  return {
    head: edits.value(`${unit.id}:head`, saved.head),
    deputies: edits.value(`${unit.id}:deputies`, saved.deputies),
    members: edits.value(`${unit.id}:members`, saved.members),
    roles: edits.value(`${unit.id}:roles`, saved.roles),
  };
}

/** The stored values in the order the comparison of changes expects. */
export function savedOf(unit: GridUnit): {
  head: Person | null;
  deputies: readonly Person[];
  members: readonly Person[];
  roles: readonly string[];
} {
  return {
    head: unit.head,
    deputies: [...unit.deputies].sort(byId),
    members: [...unit.members].sort(byId),
    roles: [...unit.roles].sort(),
  };
}

export const sortPeople = (people: readonly Person[]): Person[] =>
  [...people].sort(byId);

/** The body of `PUT /api/org/grid`: only what changed. */
export function savePayload(grid: Grid, edits: CellEdits) {
  const units = grid.units.flatMap((unit) => {
    const saved = savedOf(unit);
    const next = draftOf(unit, edits);
    const has = (field: string) => edits.changed(`${unit.id}:${field}`);
    const change: Record<string, unknown> = {};
    if (has('head')) change.headId = next.head?.id ?? null;
    if (has('deputies')) change.deputyIds = next.deputies.map((p) => p.id);
    if (has('members')) {
      const before = new Set(saved.members.map((p) => p.id));
      const after = new Set(next.members.map((p) => p.id));
      const add = [...after].filter((id) => !before.has(id));
      const remove = [...before].filter((id) => !after.has(id));
      if (add.length) change.add = add;
      if (remove.length) change.remove = remove;
    }
    if (has('roles'))
      change.roles = {
        add: next.roles.filter((key) => !saved.roles.includes(key)),
        remove: saved.roles.filter((key) => !next.roles.includes(key)),
      };
    return Object.keys(change).length ? [{ unitId: unit.id, ...change }] : [];
  });
  return { version: grid.version, units };
}

/** Units in tree order with their depth. */
export function inTreeOrder(
  units: readonly GridUnit[],
): { unit: GridUnit; depth: number }[] {
  const known = new Set(units.map((unit) => unit.id));
  const children = new Map<string, GridUnit[]>();
  for (const unit of units) {
    const parent =
      unit.parentId && known.has(unit.parentId) ? unit.parentId : '';
    const list = children.get(parent) ?? [];
    list.push(unit);
    children.set(parent, list);
  }
  const out: { unit: GridUnit; depth: number }[] = [];
  const walk = (parent: string, depth: number) => {
    for (const unit of (children.get(parent) ?? []).sort(
      (a, b) =>
        a.sortOrder - b.sortOrder || a.title.localeCompare(b.title, 'vi'),
    )) {
      out.push({ unit, depth });
      walk(unit.id, depth + 1);
    }
  };
  walk('', 0);
  return out;
}
