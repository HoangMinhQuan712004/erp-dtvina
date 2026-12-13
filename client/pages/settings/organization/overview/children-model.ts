import type { IntakeMode } from '#components/assignment/model';
import { foldSearchText, searchWords } from '#lib/search-text';

import { hasNobody, lacksHead } from '../chart/model.js';
import type { OrgTree, OrgUnitRow } from '../model.js';

/** The chips counted from the page's own list of units. */
export const LOCAL_FILTERS = ['noHead', 'empty', 'arch'] as const;
/** The chips counted from `GET /org/units?issues=true`: only the server knows intake receivers and steps. */
export const SERVER_FILTERS = ['noDisp', 'noRecv', 'archSteps'] as const;
export type LocalFilter = (typeof LOCAL_FILTERS)[number];
export type ServerFilter = (typeof SERVER_FILTERS)[number];
export type ChildFilter = LocalFilter | ServerFilter;

/**
 * A unit as `GET /org/units` gives it since the intake and issue flags (organization.md, "The reworked page"):
 * `intake` always, `issues` only with `?issues=true`. `OrgUnitRow` (the page shell's type) does not name them yet.
 */
export type FlaggedUnit = OrgUnitRow & {
  readonly intake?: {
    readonly mode: IntakeMode;
    readonly assigneeId?: string | null;
    readonly autoMode?: string | null;
  } | null;
  readonly issues?: readonly ServerFilter[];
};

/** Each unit's server flags, by id. */
export type UnitFlags = ReadonlyMap<string, readonly ServerFilter[]>;

export function unitFlags(units: readonly FlaggedUnit[]): UnitFlags {
  const flags = new Map<string, readonly ServerFilter[]>();
  for (const unit of units)
    if (unit.issues?.length) flags.set(unit.id, unit.issues);
  return flags;
}

export function isServerFilter(value: string | null): value is ServerFilter {
  return (SERVER_FILTERS as readonly string[]).includes(value ?? '');
}

export function isChildFilter(value: string | null): value is ChildFilter {
  return (
    isServerFilter(value) ||
    (LOCAL_FILTERS as readonly string[]).includes(value ?? '')
  );
}

export interface ChildRow {
  readonly unit: OrgUnitRow;
  /** 0 for a direct sub-unit, 1 for one below it, and so on: the indent of Mọi cấp. */
  readonly level: number;
  /** Tree order, so the table unsorted reads like the tree. */
  readonly order: number;
  /** Sub-units of this row in effect. */
  readonly childCount: number;
  /** What the row asks to look at (`attentionOf`); set by the tab once the server flags are known. */
  readonly attention?: readonly Attention[];
}

/** The direct sub-units, or every unit below (`all`), in tree order; walked without recursion for deep trees. */
export function branchRows(
  tree: OrgTree,
  unitId: string,
  all: boolean,
): ChildRow[] {
  const rows: ChildRow[] = [];
  const pending: { unit: OrgUnitRow; level: number }[] = [];
  const push = (parent: string, level: number) => {
    const children = tree.children.get(parent) ?? [];
    for (let index = children.length - 1; index >= 0; index -= 1)
      pending.push({ unit: children[index], level });
  };
  push(unitId, 0);
  const seen = new Set<string>([unitId]);
  while (pending.length) {
    const { unit, level } = pending.pop() as {
      unit: OrgUnitRow;
      level: number;
    };
    if (seen.has(unit.id)) continue;
    seen.add(unit.id);
    rows.push({
      unit,
      level,
      order: rows.length,
      childCount: (tree.children.get(unit.id) ?? []).filter(
        (child) => child.effective,
      ).length,
    });
    if (all) push(unit.id, level + 1);
  }
  return rows;
}

/** Out of effect: archived itself or under an archived unit. The default view hides these, as the tree does. */
const outOfEffect = (unit: OrgUnitRow) => !unit.effective;

const LOCAL_TESTS: Record<LocalFilter, (unit: OrgUnitRow) => boolean> = {
  noHead: lacksHead,
  empty: hasNobody,
  arch: outOfEffect,
};

/** The figures on the chips; the server ones only once the flags are read (`flags`). */
export function filterCounts(
  rows: readonly ChildRow[],
  flags?: UnitFlags,
): Record<ChildFilter, number> {
  const counts = {
    noHead: 0,
    empty: 0,
    arch: 0,
    noDisp: 0,
    noRecv: 0,
    archSteps: 0,
  };
  for (const { unit } of rows) {
    for (const key of LOCAL_FILTERS)
      if (LOCAL_TESTS[key](unit)) counts[key] += 1;
    for (const key of flags?.get(unit.id) ?? []) counts[key] += 1;
  }
  return counts;
}

/**
 * The rows the table shows. Without a chip: the units in effect, or every row when the unit itself is out of effect
 * (all of its sub-units are, and an empty table would hide them). A local chip keeps the rows it counts; a server chip
 * keeps the rows the server flagged (`flags`). The search then looks in name and code without accents.
 */
export function shownRows(
  rows: readonly ChildRow[],
  options: {
    readonly unitEffective: boolean;
    readonly filter: ChildFilter | null;
    readonly flags?: UnitFlags;
    readonly search: string;
  },
): ChildRow[] {
  const { filter, flags, unitEffective } = options;
  const words = searchWords(options.search);
  return rows.filter(({ unit }) => {
    if (filter && isServerFilter(filter)) {
      if (!flags?.get(unit.id)?.includes(filter)) return false;
    } else if (filter) {
      if (!LOCAL_TESTS[filter](unit)) return false;
    } else if (unitEffective && !unit.effective) return false;
    if (!words.length) return true;
    const text = foldSearchText(`${unit.title} ${unit.id}`);
    return words.every((word) => text.includes(word));
  });
}

/** What a row asks to look at, most pressing first (the "Cần xem" column of Đơn vị con). */
export const ATTENTION_ORDER = [
  'noHead',
  'noRecv',
  'noDisp',
  'archSteps',
  'empty',
] as const;
export type Attention = (typeof ATTENTION_ORDER)[number];

/**
 * The things to look at on one sub-unit: the local marks (no head, nobody in it) and, once the server flags arrived,
 * the unit's intake and steps. A unit that is archived or out of effect asks for nothing.
 */
export function attentionOf(
  unit: OrgUnitRow,
  flags: UnitFlags | undefined,
): Attention[] {
  if (!unit.active || !unit.effective) return [];
  const server = flags?.get(unit.id) ?? [];
  const found = new Set<Attention>();
  if (lacksHead(unit)) found.add('noHead');
  if (hasNobody(unit)) found.add('empty');
  for (const flag of server)
    if (flag === 'noRecv' || flag === 'noDisp' || flag === 'archSteps')
      found.add(flag);
  return ATTENTION_ORDER.filter((key) => found.has(key));
}
