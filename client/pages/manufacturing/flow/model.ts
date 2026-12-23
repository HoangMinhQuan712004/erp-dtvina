/**
 * The operations of a screen as joined boxes: reading them out of the draft's lines, changing the joins, writing them
 * back numbered in topological order, and placing the boxes from left to right. Pure; the server's twin of the numbers is
 * `server/manufacturing/operation-graph.ts`, which the sums come from.
 */
import {
  directPredecessors,
  formatSteps,
  isStraight,
  longestPath,
  topologicalOrder,
  type LongestPath,
} from '../../../../server/manufacturing/operation-graph.js';
import { textOf, type LineDraft } from '../../catalogs/form-model.js';
import { newLineKey, numberOf } from '../../purchasing/model.js';

export interface FlowStep {
  readonly key: string;
  readonly values: LineDraft['values'];
  /** The keys of the steps right before. */
  readonly previous: readonly string[];
}

/** The draft's operation lines as steps: the stored joins, or, of lines without any, those their sequence means. */
export function stepsOfRows(rows: readonly LineDraft[]): FlowStep[] {
  const list = rows.map((row, index) => ({
    sequence: numberOf(row.values.sequence) || index + 1,
    previous: textOf(row.values.previousSteps) || null,
  }));
  const before = directPredecessors(list);
  return rows.map((row, index) => ({
    key: row.key,
    values: row.values,
    previous: before[index].map((at) => rows[at].key),
  }));
}

export function indexedSteps(steps: readonly FlowStep[]): number[][] {
  const at = new Map(steps.map((step, index) => [step.key, index]));
  return steps.map((step) =>
    step.previous.flatMap((key) => {
      const index = at.get(key);
      return index === undefined ? [] : [index];
    }),
  );
}

/** The lines a draft holds: in topological order, `sequence` and `previousSteps` from the joins. */
export function rowsOfSteps(steps: readonly FlowStep[]): LineDraft[] {
  const before = indexedSteps(steps);
  const order = topologicalOrder(before) ?? steps.map((_, index) => index);
  const position = new Map(order.map((old, at) => [old, at + 1]));
  return order.map((old, at) => ({
    key: steps[old].key,
    values: {
      ...steps[old].values,
      sequence: String(at + 1),
      previousSteps: formatSteps(before[old].map((i) => position.get(i)!)),
    },
  }));
}

export const newStep = (
  previous: readonly string[],
  values: LineDraft['values'] = {},
): FlowStep => ({
  key: newLineKey(Math.floor(Math.random() * 1e6)),
  values,
  previous,
});

export const successorKeys = (
  steps: readonly FlowStep[],
  key: string,
): string[] =>
  steps.filter((step) => step.previous.includes(key)).map((step) => step.key);

/** "Làm tiếp theo": between a box and everything after it. */
export function addAfter(
  steps: readonly FlowStep[],
  key: string,
  step: FlowStep,
): FlowStep[] {
  const next = steps.map((item) =>
    item.previous.includes(key)
      ? {
          ...item,
          previous: [
            ...new Set(
              item.previous.map((before) =>
                before === key ? step.key : before,
              ),
            ),
          ],
        }
      : item,
  );
  return [...next, { ...step, previous: [key] }];
}

/** "Làm cùng lúc": the same boxes before and the same after. */
export function addBeside(
  steps: readonly FlowStep[],
  key: string,
  step: FlowStep,
): FlowStep[] {
  const own = steps.find((item) => item.key === key);
  if (!own) return [...steps];
  const next = steps.map((item) =>
    item.previous.includes(key)
      ? { ...item, previous: [...item.previous, step.key] }
      : item,
  );
  return [...next, { ...step, previous: own.previous }];
}

/** Every step after `key`, however far. */
export function laterKeys(
  steps: readonly FlowStep[],
  key: string,
): Set<string> {
  const seen = new Set<string>();
  const todo = successorKeys(steps, key);
  while (todo.length) {
    const next = todo.pop()!;
    if (seen.has(next)) continue;
    seen.add(next);
    todo.push(...successorKeys(steps, next));
  }
  return seen;
}

/** Whether `to` may wait for `from`: not itself, not already, and no loop. */
export const mayJoin = (
  steps: readonly FlowStep[],
  from: string,
  to: string,
): boolean =>
  from !== to &&
  !laterKeys(steps, to).has(from) &&
  !steps.find((step) => step.key === to)?.previous.includes(from);

export const join = (
  steps: readonly FlowStep[],
  from: string,
  to: string,
): FlowStep[] =>
  steps.map((step) =>
    step.key === to && mayJoin(steps, from, to)
      ? { ...step, previous: [...step.previous, from] }
      : step,
  );

export const unjoin = (
  steps: readonly FlowStep[],
  from: string,
  to: string,
): FlowStep[] =>
  steps.map((step) =>
    step.key === to
      ? { ...step, previous: step.previous.filter((key) => key !== from) }
      : step,
  );

/** Taking a box out joins the ones before it to the ones after it. */
export function removeStep(
  steps: readonly FlowStep[],
  key: string,
): FlowStep[] {
  const own = steps.find((step) => step.key === key);
  if (!own) return [...steps];
  return steps
    .filter((step) => step.key !== key)
    .map((step) =>
      step.previous.includes(key)
        ? {
            ...step,
            previous: [
              ...new Set([
                ...step.previous.filter((before) => before !== key),
                ...own.previous,
              ]),
            ],
          }
        : step,
    );
}

export interface FlowFigures extends LongestPath {
  readonly straight: boolean;
}

/** "Giờ máy" and "Nhanh nhất" of the steps; `minutes` may be what is left of each. */
export function figuresOfSteps(
  steps: readonly FlowStep[],
  minutes: readonly number[] = steps.map((step) =>
    numberOf(step.values.timeInMins),
  ),
): FlowFigures {
  const before = indexedSteps(steps);
  return { ...longestPath(before, minutes), straight: isStraight(before) };
}

export interface Place {
  readonly column: number;
  readonly row: number;
}

/**
 * Columns by how many boxes come before (the longest way), rows so that a box stands level with what it follows: the
 * fullest column is filled top down, the others take the middle row of their neighbours.
 */
export function placeSteps(before: readonly (readonly number[])[]): Place[] {
  const order = topologicalOrder(before) ?? before.map((_, index) => index);
  const column: number[] = before.map(() => 0);
  for (const index of order)
    for (const from of before[index])
      column[index] = Math.max(column[index], column[from] + 1);
  const columns: number[][] = [];
  for (const index of order) (columns[column[index]] ??= []).push(index);
  if (!columns.length) return [];
  const after: number[][] = before.map(() => []);
  before.forEach((list, index) => {
    for (const from of list) after[from].push(index);
  });
  const row: number[] = before.map(() => -1);
  const widest = columns.reduce(
    (best, list, at) => (list.length > columns[best].length ? at : best),
    0,
  );
  columns[widest].forEach((index, at) => (row[index] = at));
  const fill = (at: number, neighbours: readonly number[][]): void => {
    const list = columns[at] ?? [];
    const wanted = list.map((index) => {
      const rows = neighbours[index]
        .map((other) => row[other])
        .filter((value) => value >= 0)
        .sort((a, b) => a - b);
      return {
        index,
        row: rows.length ? rows[Math.floor((rows.length - 1) / 2)] : 0,
        // A box after three boxes stands on the middle one.
        weight: rows.length,
      };
    });
    wanted.sort((a, b) => a.row - b.row);
    let free = 0;
    for (const item of wanted) {
      row[item.index] = Math.max(item.row, free);
      free = row[item.index] + 1;
    }
  };
  for (let at = widest + 1; at < columns.length; at += 1)
    fill(at, before as number[][]);
  for (let at = widest - 1; at >= 0; at -= 1) fill(at, after);
  return before.map((_, index) => ({
    column: column[index],
    row: Math.max(row[index], 0),
  }));
}

export interface DurationWords {
  readonly hours: string;
  readonly minutes: string;
  /** A number with its thousands separated, in the reader's language. */
  readonly figure?: (value: number) => string;
  /** "33.750 ngày làm". */
  readonly days?: (value: number) => string;
}

/** A time this long also says its working days, of 8 hours each. */
export const LONG_HOURS = 100;
export const HOURS_A_DAY = 8;

/** "54 giờ", "24 giờ 40", "45 phút"; from 100 hours "1.200 giờ (150 ngày làm)". */
export function durationText(minutes: number, words: DurationWords): string {
  const total = Math.round(minutes);
  const hours = Math.floor(total / 60);
  const rest = total - hours * 60;
  if (!hours) return `${rest} ${words.minutes}`;
  const figure = words.figure ?? String;
  const text = rest
    ? `${figure(hours)} ${words.hours} ${rest}`
    : `${figure(hours)} ${words.hours}`;
  return hours >= LONG_HOURS && words.days
    ? `${text} (${words.days(Math.ceil(total / 60 / HOURS_A_DAY))})`
    : text;
}
