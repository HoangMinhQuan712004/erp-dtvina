import { ApiClientError } from '@nocobase/app-client';

import { unitToneOf } from '#components/unit-tone';
import type { IdentityTone } from '#components/tone';
import { foldSearchText, searchWords } from '#lib/search-text';

/** The settings item that guards the page: read to open it, update to change anything on it. */
export const ORG_SETTINGS = { type: 'settings', id: 'org.units' } as const;

export interface OrgPerson {
  readonly id: string;
  readonly name: string;
}

/** One unit as `GET /api/org/units` returns it. */
export interface OrgUnitRow {
  readonly id: string;
  readonly title: string;
  readonly parentId: string | null;
  readonly head: OrgPerson | null;
  readonly deputies: readonly OrgPerson[];
  readonly sortOrder: number;
  /** False once the unit itself is archived ("turned off" in the API). */
  readonly active: boolean;
  /** False when the unit or a unit above it is archived. */
  readonly effective: boolean;
  /** Direct members only. */
  readonly memberCount: number;
  /** People in the unit and every unit below it, each counted once (absent from servers before the page redo). */
  readonly subtreeMemberCount?: number;
  /** The tone picked for the unit, or null to hash it from the code; only a top-level unit's tone is shown. */
  readonly tone?: string | null;
}

export interface OrgMemberRow {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly isPrimary: boolean;
  readonly title?: string | null;
  readonly disabled: boolean;
  /** The unit the membership is in: the unit itself, or one below it when listing a whole branch. */
  readonly unitId?: string;
  readonly unitTitle?: string;
}

export interface OrgTree {
  readonly byId: ReadonlyMap<string, OrgUnitRow>;
  /** Children in display order; `''` holds the roots and units whose parent is missing. */
  readonly children: ReadonlyMap<string, readonly OrgUnitRow[]>;
}

const compare = (a: OrgUnitRow, b: OrgUnitRow) =>
  a.sortOrder - b.sortOrder ||
  a.title.localeCompare(b.title, 'vi') ||
  a.id.localeCompare(b.id);

export function buildTree(rows: readonly OrgUnitRow[]): OrgTree {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const children = new Map<string, OrgUnitRow[]>();
  for (const row of rows) {
    const parent =
      row.parentId !== null && byId.has(row.parentId) ? row.parentId : '';
    const list = children.get(parent) ?? [];
    list.push(row);
    children.set(parent, list);
  }
  for (const list of children.values()) list.sort(compare);
  return { byId, children };
}

/** The parent as the tree places it: null for a root or a unit whose parent is missing. */
export function parentOf(tree: OrgTree, id: string): string | null {
  const parent = tree.byId.get(id)?.parentId ?? null;
  return parent !== null && tree.byId.has(parent) ? parent : null;
}

/** The unit itself and every unit below it; a target among them would make a cycle. */
export function subtreeOf(tree: OrgTree, id: string): Set<string> {
  const found = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const next = stack.pop() as string;
    if (found.has(next)) continue;
    found.add(next);
    for (const child of tree.children.get(next) ?? []) stack.push(child.id);
  }
  return found;
}

/** Ancestors from the parent up to the root. */
export function ancestorsOf(tree: OrgTree, id: string): string[] {
  const path: string[] = [];
  const seen = new Set([id]);
  let parent = parentOf(tree, id);
  while (parent !== null && !seen.has(parent)) {
    path.push(parent);
    seen.add(parent);
    parent = parentOf(tree, parent);
  }
  return path;
}

/** The title with the chain above it, such as "Phòng 1 / Phòng 2 / Phòng 4", for pickers. */
export function pathTitle(tree: OrgTree, id: string): string {
  return [...ancestorsOf(tree, id).reverse(), id]
    .map((unit) => tree.byId.get(unit)?.title ?? unit)
    .join(' / ');
}

/**
 * The identity tone of a unit (docs/design/visual-language.md): the tone of the top-level unit that contains it, so a
 * whole branch reads as one block in the tree, the chart and the table.
 */
export function unitTone(tree: OrgTree, id: string): IdentityTone {
  return unitToneOf(
    id,
    (unit) => parentOf(tree, unit),
    (unit) => tree.byId.get(unit)?.tone,
  );
}

/**
 * People in the unit and every unit below it, each counted once, as the server counts them; summed per unit (someone
 * in two of them twice) only when the server did not send the count.
 */
export function totalMembers(tree: OrgTree, id: string): number {
  const counted = tree.byId.get(id)?.subtreeMemberCount;
  if (counted !== undefined) return counted;
  let total = 0;
  for (const unit of subtreeOf(tree, id))
    total += tree.byId.get(unit)?.memberCount ?? 0;
  return total;
}

/** A unit in effect with no members, no head, no deputies and no sub-unit: usually a leftover to clean up. */
export function isEmptyUnit(tree: OrgTree, unit: OrgUnitRow): boolean {
  return (
    unit.effective &&
    unit.memberCount === 0 &&
    unit.head === null &&
    unit.deputies.length === 0 &&
    !(tree.children.get(unit.id)?.length ?? 0)
  );
}

/** The page's figures (the stat tiles): units in effect only, except the archived count. */
export function orgFigures(tree: OrgTree) {
  let units = 0;
  let blocks = 0;
  let members = 0;
  let noHead = 0;
  let empty = 0;
  let archived = 0;
  for (const unit of tree.byId.values()) {
    if (!unit.effective) {
      archived += 1;
      continue;
    }
    units += 1;
    members += unit.memberCount;
    if (parentOf(tree, unit.id) === null) blocks += 1;
    if (unit.head === null) noHead += 1;
    if (isEmptyUnit(tree, unit)) empty += 1;
  }
  return { units, blocks, members, noHead, empty, archived };
}

/**
 * A unit's value of a field of the table's Filter menu (docs/design/table.md, "Lọc nâng cao"; the three filter tiles
 * and then presets before 2026-11-22): its state, whether it has a head, whether it is empty.
 */
export function unitFilterValue(
  tree: OrgTree,
  unit: OrgUnitRow,
  field: string,
): unknown {
  if (field === 'state') return unit.effective ? 'active' : 'archived';
  if (field === 'hasHead') return unit.head !== null;
  if (field === 'empty') return isEmptyUnit(tree, unit);
  return undefined;
}

/** The text a unit is found by: its name, code and head, without accents or case. */
function haystack(unit: OrgUnitRow): string {
  return foldSearchText(`${unit.title} ${unit.id} ${unit.head?.name ?? ''}`);
}

/** Every word of the search appears in the unit's name, code or head's name, ignoring accents and case (F6). */
export function unitMatches(unit: OrgUnitRow, search: string): boolean {
  const words = searchWords(search);
  if (!words.length) return true;
  const text = haystack(unit);
  return words.every((word) => text.includes(word));
}

/**
 * Units shown by the tree: with a search, every match and the chain above it; without archived units unless asked,
 * except the selected one so it never vanishes under the viewer. Undefined means every unit.
 */
export function visibleUnits(
  tree: OrgTree,
  search: string,
  showArchived: boolean,
  selected?: string,
): Set<string> | undefined {
  const searching = searchWords(search).length > 0;
  if (!searching && showArchived) return undefined;
  const visible = new Set<string>();
  for (const row of tree.byId.values()) {
    if (!showArchived && !row.effective && row.id !== selected) continue;
    if (searching && !unitMatches(row, search)) continue;
    visible.add(row.id);
    for (const ancestor of ancestorsOf(tree, row.id)) visible.add(ancestor);
  }
  return visible;
}

/** Where a dragged unit lands on a row: the top quarter places it before, the bottom quarter after, the rest inside. */
export type DropPosition = 'before' | 'after' | 'into';

export function dropPositionAt(offsetY: number, height: number): DropPosition {
  if (height <= 0) return 'into';
  const ratio = offsetY / height;
  if (ratio < 0.25) return 'before';
  if (ratio > 0.75) return 'after';
  return 'into';
}

/**
 * Whether `unit` may be dropped at `position` of `target` (`null`: into the top level). Never into itself or a unit
 * below it, never next to itself, and not into its current parent, which would change nothing.
 */
export function canDrop(
  tree: OrgTree,
  unit: string,
  target: string | null,
  position: DropPosition,
): boolean {
  if (!tree.byId.has(unit)) return false;
  if (target === null)
    return position === 'into' && parentOf(tree, unit) !== null;
  if (!tree.byId.has(target)) return false;
  if (position === 'into') {
    if (subtreeOf(tree, unit).has(target)) return false;
    return parentOf(tree, unit) !== target;
  }
  if (target === unit) return false;
  // Next to a unit below the dragged one would place it inside its own subtree.
  if (subtreeOf(tree, unit).has(target)) return false;
  const siblings = tree.children.get(parentOf(tree, target) ?? '') ?? [];
  const from = siblings.findIndex((row) => row.id === unit);
  const at = siblings.findIndex((row) => row.id === target);
  // Already exactly there: before the next sibling or after the previous one.
  if (from >= 0 && position === 'before' && from === at - 1) return false;
  if (from >= 0 && position === 'after' && from === at + 1) return false;
  return true;
}

/** The parent a drop gives the unit: the target for "into", the target's parent otherwise. */
export function parentAfterDrop(
  tree: OrgTree,
  target: string | null,
  position: DropPosition,
): string | null {
  if (target === null || position === 'into') return target;
  return parentOf(tree, target);
}

/** The siblings a unit could swap with for "Move up" and "Move down", or undefined at the end. */
export function neighbourOf(
  tree: OrgTree,
  id: string,
  direction: 'up' | 'down',
): string | undefined {
  const siblings = (tree.children.get(parentOf(tree, id) ?? '') ?? []).filter(
    (row) => row.effective || row.id === id,
  );
  const at = siblings.findIndex((row) => row.id === id);
  if (at < 0) return undefined;
  return siblings[direction === 'up' ? at - 1 : at + 1]?.id;
}

/** Card size and gaps of the org chart. */
export const CHART_CARD = { width: 248, height: 132, gapX: 24, gapY: 56 };

export interface ChartNode {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly depth: number;
  /** Children hidden because the branch is folded. */
  readonly hiddenChildren: number;
  readonly childCount: number;
}

export interface ChartEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  /** The elbow from the parent's bottom to the child's top. */
  readonly points: readonly { readonly x: number; readonly y: number }[];
}

/**
 * The org chart's layout: a tidy tree, each parent centred over its children, top to bottom. Written here rather
 * than taken from ELK, which lays out general graphs in layers and does not keep a parent centred over its subtree.
 * `shown` limits the units (archived ones left out), `folded` hides the units below a card.
 */
export function chartLayout(
  tree: OrgTree,
  shown: (unit: OrgUnitRow) => boolean,
  folded: ReadonlySet<string>,
): { nodes: ChartNode[]; edges: ChartEdge[]; width: number; height: number } {
  const { width, height, gapX, gapY } = CHART_CARD;
  const nodes: ChartNode[] = [];
  const placed = new Map<string, ChartNode>();
  const edges: ChartEdge[] = [];
  const kidsOf = (id: string) => (tree.children.get(id) ?? []).filter(shown);
  let cursor = 0;
  let deepest = 0;
  const place = (
    unit: OrgUnitRow,
    depth: number,
    seen: Set<string>,
  ): number => {
    seen.add(unit.id);
    deepest = Math.max(deepest, depth);
    const kids = kidsOf(unit.id).filter((kid) => !seen.has(kid.id));
    const open = !folded.has(unit.id) && kids.length > 0;
    let x: number;
    if (open) {
      const centres = kids.map((kid) => place(kid, depth + 1, seen));
      x = (centres[0] + centres[centres.length - 1]) / 2;
    } else {
      x = cursor + width / 2;
      cursor += width + gapX;
    }
    const y = depth * (height + gapY);
    const node: ChartNode = {
      id: unit.id,
      x: x - width / 2,
      y,
      depth,
      hiddenChildren: open ? 0 : kids.length,
      childCount: kids.length,
    };
    nodes.push(node);
    placed.set(unit.id, node);
    if (open)
      for (const kid of kids) {
        const child = placed.get(kid.id);
        if (!child) continue;
        const middle = y + height + gapY / 2;
        edges.push({
          id: `${unit.id}->${kid.id}`,
          source: unit.id,
          target: kid.id,
          points: [
            { x, y: y + height },
            { x, y: middle },
            { x: child.x + width / 2, y: middle },
            { x: child.x + width / 2, y: child.y },
          ],
        });
      }
    return x;
  };
  const seen = new Set<string>();
  for (const root of kidsOf('')) place(root, 0, seen);
  return {
    nodes,
    edges,
    width: Math.max(0, cursor - gapX),
    height: nodes.length ? (deepest + 1) * (height + gapY) - gapY : 0,
  };
}

/** Why a unit cannot be deleted, as `POST /org/units/deletionCheck` names it. */
export const DELETION_REASONS = [
  'HAS_CHILDREN',
  'HAS_PEOPLE',
  'HAD_PEOPLE',
  'HAS_ROLE_ASSIGNMENTS',
  'HAS_DOCUMENTS',
  'HAS_NUMBER_COUNTERS',
  'UNIT_NOT_FOUND',
] as const;

export interface UnitDeletion {
  readonly id: string;
  readonly title: string | null;
  readonly deletable: boolean;
  readonly reasons: readonly string[];
  readonly archivable: boolean;
  readonly deleted?: boolean;
}

/**
 * Whether a whole branch can go at once: every unit in it was never used, the only thing holding a parent back being
 * the sub-units that go with it.
 */
export function branchDeletable(rows: readonly UnitDeletion[]): boolean {
  return (
    rows.length > 0 &&
    rows.every(
      (row) =>
        row.deletable ||
        (row.reasons.length > 0 &&
          row.reasons.every((reason) => reason === 'HAS_CHILDREN')),
    )
  );
}

/** The one rule for codes people type (server/shared/codes.ts); the server checks it again. */
export const UNIT_CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u;

const KNOWN_REASONS = new Set([
  'UNIT_NOT_FOUND',
  'UNIT_EXISTS',
  'INVALID_UNIT_CODE',
  'PARENT_NOT_FOUND',
  'PARENT_CYCLE',
  'USER_NOT_FOUND',
  'MEMBER_NOT_FOUND',
  'HEAD_IS_DEPUTY',
  'MOVE_TARGET_INVALID',
  'PRIMARY_NOT_UNIQUE',
  'UNIT_IN_USE',
]);

/** The translation key of a refusal the server explains, or undefined for an unexpected failure. */
export function orgErrorKey(error: unknown): string | undefined {
  return error instanceof ApiClientError &&
    error.reason &&
    KNOWN_REASONS.has(error.reason)
    ? `org.errors.${error.reason}`
    : undefined;
}

/** The tabs of a selected unit, in order; the tab lives in `?tab=`. */
// 'work' is the unit's "Nhận việc" (assignment.md, phase 10).
// No Roles tab since access-redesign.md: a unit's roles are given in Vai trò › Người nhận and shown in Tổng quan.
export const DETAIL_TABS = ['overview', 'members', 'work'] as const;
export type DetailTab = (typeof DETAIL_TABS)[number];

export type CodeProblem = 'EMPTY' | 'TOO_LONG' | 'BAD_START' | 'BAD_CHARACTERS';

const CODE_CHARACTER = /[A-Za-z0-9._-]/u;

/**
 * The shared code rule (server/shared/codes.ts) for an instant answer while typing; the server checks again and also
 * says whether the code is taken. Never rewrites what was typed (UX review F9).
 */
export function codeProblemOf(code: string): {
  problem: CodeProblem | null;
  characters: string[];
} {
  if (!code) return { problem: 'EMPTY', characters: [] };
  const characters = [
    ...new Set([...code].filter((c) => !CODE_CHARACTER.test(c))),
  ];
  if (characters.length) return { problem: 'BAD_CHARACTERS', characters };
  if (!/^[A-Za-z0-9]/u.test(code))
    return { problem: 'BAD_START', characters: [] };
  if (code.length > 64) return { problem: 'TOO_LONG', characters: [] };
  return { problem: null, characters: [] };
}

/**
 * On a touch screen every button of the page reaches a 44px hit area without changing its drawn size: the area grows
 * as an invisible ::after, the application's pattern (scroll-tabs, overflow-popover). Owner rule 2026-11-21: tablets and
 * phones are first-class.
 */
export const TOUCH_BUTTONS = [
  // Buttons, fields, tabs, sort headers, checkboxes and switches reach 44px through the shared `@media (pointer: coarse)`
  // block in client/styles.css. What it leaves out: a record link (a line of text, its area grows more upwards and
  // downwards than sideways) and the tree's member-count tooltip.
  'pointer-coarse:[&_:is([data-slot=tooltip-trigger],[data-slot=record-link])]:relative',
  'pointer-coarse:[&_[data-slot=tooltip-trigger]]:after:absolute pointer-coarse:[&_[data-slot=tooltip-trigger]]:after:-inset-3',
  'pointer-coarse:[&_[data-slot=record-link]]:after:absolute pointer-coarse:[&_[data-slot=record-link]]:after:-inset-x-1 pointer-coarse:[&_[data-slot=record-link]]:after:-inset-y-3.5',
].join(' ');

/** On a phone, a short dialog becomes a sheet at the bottom sized to its content (responsive audit 2026-11-21). */
export const PHONE_SHEET =
  'max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:w-full max-sm:max-w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none';

/** A dialog of this page fills a phone's screen, as a sheet (owner rule 2026-11-21). */
export const PHONE_FULL_SCREEN =
  'max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-h-dvh max-sm:w-full max-sm:max-w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none';
