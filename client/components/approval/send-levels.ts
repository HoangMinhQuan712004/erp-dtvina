/**
 * Every road a flow can take, for the "Mức duyệt" table: one row for each way from the start to the end, with the
 * conditions met on it and who then approves.
 */
import type { Branch, Node, RouteGraph } from './road-branches.js';

export interface LevelRoad {
  /** The branch each condition on this road takes, by the condition's node. */
  readonly choices: Readonly<Record<string, string>>;
  readonly conditions: readonly string[];
  /** The approval steps one after another; steps at once are one entry. */
  readonly stages: readonly string[];
  /** Nothing further along the diagram: approved here, or sending is refused. */
  readonly ended: boolean;
  readonly refused: boolean;
}

export interface StageWords {
  readonly together: (names: readonly string[]) => string;
  readonly then: (names: readonly string[]) => string;
}

/** A flow with more roads than this says no table worth reading. */
const MOST = 40;

const EMPTY: LevelRoad = {
  choices: {},
  conditions: [],
  stages: [],
  ended: false,
  refused: false,
};

const join = (first: LevelRoad, rest: LevelRoad): LevelRoad => ({
  choices: { ...first.choices, ...rest.choices },
  conditions: [...first.conditions, ...rest.conditions],
  stages: [...first.stages, ...rest.stages],
  ended: first.ended || rest.ended,
  refused: first.refused || rest.refused,
});

const follow = (
  roads: readonly LevelRoad[],
  after: () => readonly LevelRoad[],
): LevelRoad[] => {
  if (roads.every((road) => road.ended)) return [...roads];
  const rest = after();
  return roads
    .flatMap((road) =>
      road.ended ? [road] : rest.map((next) => join(road, next)),
    )
    .slice(0, MOST);
};

/** The table's rows; empty for a flow that never splits on a condition. */
export function levelRoads(
  graph: RouteGraph | null | undefined,
  branchName: (node: Node, branch: Branch) => string,
  words: StageWords,
): readonly LevelRoad[] {
  const nodes = new Map((graph?.nodes ?? []).map((node) => [node.id, node]));
  if (![...nodes.values()].some((node) => node.kind === 'condition')) return [];
  const walk = (
    from: string | undefined,
    stop: string | undefined,
    depth: number,
  ): LevelRoad[] => {
    const node = from && from !== stop ? nodes.get(from) : undefined;
    if (!node || node.kind === 'end' || depth > 60) return [EMPTY];
    const after = (): LevelRoad[] =>
      walk(
        node.join ? nodes.get(node.join)?.next : node.next,
        stop,
        depth + 1,
      );
    if (node.kind === 'condition') {
      const inside = (node.branches ?? [])
        .filter((branch) => branch.active)
        .flatMap((branch) => {
          const here: LevelRoad = {
            ...EMPTY,
            choices: { [node.id]: branch.key },
            conditions: [branchName(node, branch)],
          };
          return walk(branch.next, node.join, depth + 1).map((road) => ({
            ...join(here, road),
            ended: road.ended || Boolean(branch.end && branch.end !== 'continue'),
            refused: road.refused || branch.end === 'refuse',
          }));
        })
        .slice(0, MOST);
      return follow(inside, after);
    }
    if (node.kind === 'parallel') {
      let together: (LevelRoad & { readonly sides: readonly string[] })[] = [
        { ...EMPTY, sides: [] },
      ];
      for (const branch of (node.branches ?? []).filter((item) => item.active))
        together = together
          .flatMap((road) =>
            walk(branch.next, node.join, depth + 1).map((side) => ({
              ...join(road, { ...side, stages: [] }),
              sides: side.stages.length
                ? [...road.sides, words.then(side.stages)]
                : road.sides,
            })),
          )
          .slice(0, MOST);
      return follow(
        together.map(({ sides, ...road }) => ({
          ...road,
          stages: sides.length ? [words.together(sides)] : [],
        })),
        after,
      );
    }
    const rest = after();
    return node.kind === 'step'
      ? rest.map((road) =>
          join({ ...EMPTY, stages: [node.title ?? ''] }, road),
        )
      : rest;
  };
  return walk('start', undefined, 0);
}
