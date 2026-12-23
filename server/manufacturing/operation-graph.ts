/**
 * Operations joined in branches (owner 2026-12-22): a row names, in `previousSteps`, the `sequence` numbers of the rows
 * that come right before it. A pure module, used by the server and by the diagram of the screens.
 *
 * `previousSteps` null (or empty) is a row of before the branches: it waits for every row of a smaller `sequence`.
 * {@link FIRST} is a first operation; `'1,2'` waits for the rows 1 and 2.
 */

export const FIRST = '0';

export interface OperationStep {
  readonly sequence: number;
  /** As stored: null for data of before the branches. */
  readonly previous: string | null;
}

export type StepProblemCode = 'cycle' | 'unknown' | 'self' | 'duplicate';
export interface StepProblem {
  readonly code: StepProblemCode;
  /** The row the problem is at (index in the rows given). */
  readonly index: number;
  /** The other row, when there is one. */
  readonly other?: number;
}

export function parseSteps(value: unknown): number[] | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  return value
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((part) => Number.isFinite(part) && part > 0);
}

export const formatSteps = (steps: readonly number[]): string =>
  steps.length ? [...steps].sort((a, b) => a - b).join(',') : FIRST;

/** The rows are joined by hand: at least one says what comes before it. */
export const isGraph = (rows: readonly { readonly previous: string | null }[]) =>
  rows.some((row) => parseSteps(row.previous) !== null || row.previous === FIRST);

/**
 * The rows right before each row, by index. Of data of before the branches, those of the nearest smaller sequence
 * (operations of one sequence run side by side).
 */
export function directPredecessors(rows: readonly OperationStep[]): number[][] {
  if (isGraph(rows)) {
    const at = new Map(rows.map((row, index) => [row.sequence, index]));
    return rows.map((row) =>
      (parseSteps(row.previous) ?? []).flatMap((step) => {
        const index = at.get(step);
        return index === undefined ? [] : [index];
      }),
    );
  }
  return rows.map((row) => {
    const before = rows.filter((other) => other.sequence < row.sequence);
    if (!before.length) return [];
    const nearest = Math.max(...before.map((other) => other.sequence));
    return rows.flatMap((other, index) =>
      other.sequence === nearest ? [index] : [],
    );
  });
}

export function successorsOf(predecessors: readonly (readonly number[])[]): number[][] {
  const out: number[][] = predecessors.map(() => []);
  predecessors.forEach((list, index) => {
    for (const before of list) out[before].push(index);
  });
  return out;
}

/** Every row after `from`, however far. */
export function descendantsOf(
  predecessors: readonly (readonly number[])[],
  from: number,
): Set<number> {
  const next = successorsOf(predecessors);
  const seen = new Set<number>();
  const todo = [...(next[from] ?? [])];
  while (todo.length) {
    const index = todo.pop()!;
    if (seen.has(index)) continue;
    seen.add(index);
    todo.push(...next[index]);
  }
  return seen;
}

/** The indexes in an order where a row comes after all before it; the given order wherever it is free. Null on a loop. */
export function topologicalOrder(
  predecessors: readonly (readonly number[])[],
): number[] | null {
  const waiting = predecessors.map((list) => new Set(list).size);
  const next = successorsOf(predecessors.map((list) => [...new Set(list)]));
  const free = waiting.flatMap((count, index) => (count ? [] : [index]));
  const out: number[] = [];
  while (free.length) {
    free.sort((a, b) => a - b);
    const index = free.shift()!;
    out.push(index);
    for (const after of next[index])
      if (--waiting[after] === 0) free.push(after);
  }
  return out.length === predecessors.length ? out : null;
}

export interface NormalizedSteps {
  /** The old index of each row, in the new order. */
  readonly order: readonly number[];
  /** By new position: `previousSteps` in the new numbers (`sequence` = position + 1). */
  readonly previous: readonly string[];
}

/**
 * Checks what a person joined and numbers the rows 1..n in topological order, the references moved with them. A row that
 * says nothing is a first operation.
 */
export function normalizeSteps(
  rows: readonly { readonly sequence: number; readonly previous: string | null }[],
): NormalizedSteps | { readonly problem: StepProblem } {
  const at = new Map<number, number>();
  for (const [index, row] of rows.entries()) {
    if (at.has(row.sequence))
      return { problem: { code: 'duplicate', index, other: at.get(row.sequence)! } };
    at.set(row.sequence, index);
  }
  const predecessors: number[][] = [];
  for (const [index, row] of rows.entries()) {
    const list: number[] = [];
    for (const step of parseSteps(row.previous) ?? []) {
      const found = at.get(step);
      if (found === undefined) return { problem: { code: 'unknown', index } };
      if (found === index) return { problem: { code: 'self', index } };
      if (list.includes(found))
        return { problem: { code: 'duplicate', index, other: found } };
      list.push(found);
    }
    predecessors.push(list);
  }
  const order = topologicalOrder(predecessors);
  if (!order) {
    // A row of the loop: one that can reach itself.
    const index = predecessors.findIndex((_, row) =>
      descendantsOf(predecessors, row).has(row),
    );
    return {
      problem: {
        code: 'cycle',
        index,
        other: predecessors[index].find((before) =>
          descendantsOf(predecessors, index).has(before),
        ),
      },
    };
  }
  const position = new Map(order.map((old, index) => [old, index + 1]));
  return {
    order,
    previous: order.map((old) =>
      formatSteps(predecessors[old].map((before) => position.get(before)!)),
    ),
  };
}

export interface LongestPath {
  /** "Nhanh nhất": the longest path by minutes. */
  readonly minutes: number;
  /** "Giờ máy": the sum. */
  readonly total: number;
  /** The rows of one longest path, and the joins between them (`from>to` by index). */
  readonly rows: ReadonlySet<number>;
  readonly edges: ReadonlySet<string>;
}

export function longestPath(
  predecessors: readonly (readonly number[])[],
  minutes: readonly number[],
): LongestPath {
  const order = topologicalOrder(predecessors) ?? minutes.map((_, i) => i);
  const finish: number[] = minutes.map(() => 0);
  const via: number[] = minutes.map(() => -1);
  let total = 0;
  for (const index of order) {
    let start = 0;
    for (const before of predecessors[index])
      if (via[index] < 0 || finish[before] > start) {
        start = finish[before];
        via[index] = before;
      }
    const own = Math.max(minutes[index] || 0, 0);
    total += own;
    finish[index] = start + own;
  }
  const best = Math.max(0, ...finish);
  const rows = new Set<number>();
  const edges = new Set<string>();
  let at = finish.lastIndexOf(best);
  while (best > 0 && at >= 0) {
    rows.add(at);
    if (via[at] >= 0) edges.add(`${via[at]}>${at}`);
    at = via[at];
  }
  return { minutes: best, total, rows, edges };
}

/** A straight line of operations: one first, and nothing forks or joins. */
export function isStraight(predecessors: readonly (readonly number[])[]): boolean {
  return (
    predecessors.filter((list) => !list.length).length <= 1 &&
    predecessors.every((list) => list.length <= 1) &&
    successorsOf(predecessors).every((list) => list.length <= 1)
  );
}

export interface LossStep {
  readonly completed: number;
  readonly loss: number;
}

/**
 * The loss before each row when the operations branch: the largest over its paths of what was lost before and in the row
 * before it, each loss capped at what that row got less what it made. Where branches meet nothing is counted twice.
 * The last value of `end` is the loss of the whole (over the rows nothing comes after).
 */
export function graphLoss(
  predecessors: readonly (readonly number[])[],
  rows: readonly LossStep[],
): { readonly before: readonly number[]; readonly end: number } {
  const order = topologicalOrder(predecessors) ?? rows.map((_, i) => i);
  const before: number[] = rows.map(() => 0);
  const after: number[] = rows.map(() => 0);
  for (const index of order) {
    const list = predecessors[index];
    before[index] = Math.max(0, ...list.map((row) => after[row]));
    const got = list.length
      ? Math.min(...list.map((row) => rows[row].completed))
      : null;
    const own =
      got === null
        ? rows[index].loss
        : Math.min(rows[index].loss, Math.max(got - rows[index].completed, 0));
    after[index] = before[index] + own;
  }
  return { before, end: Math.max(0, ...after) };
}
