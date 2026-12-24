/**
 * Where the cards of an overview stand. Each step names its place in the whole process (a grid column: cards on the odd
 * ones, arrows on the even ones); a person may see only some steps, so the places are closed up and only the arrows
 * between cards that are there are drawn.
 */
interface Place {
  /** `'3'`, or `'5 / 8'` for a card under two. */
  readonly column: string;
  /** Stands on the row under the process. */
  readonly side?: boolean;
}

export interface Flow {
  readonly template: string;
  /** The `grid-column` of a step. */
  readonly column: (step: string) => string;
  readonly joins: readonly number[];
  readonly drops: readonly {
    readonly column: number;
    readonly under: string;
  }[];
  /** The column of the dotted arrow from the wide card to the one past it. */
  readonly dotted: number | null;
}

/** The first and last card columns a place covers, in the whole process. */
function span(column: string): readonly [number, number] {
  const [first, end] = column.split('/').map(Number);
  return [first, end ? end - 1 : first];
}

export function flowOf(
  places: Readonly<Record<string, Place>>,
  shown: readonly string[],
  drops: readonly number[],
  dotted: boolean,
): Flow {
  // The columns of the process that keep a card; a card under two asks for one only when neither is there.
  const taken = new Set(
    shown.flatMap((key) =>
      places[key].column.includes('/') ? [] : [span(places[key].column)[0]],
    ),
  );
  for (const key of shown) {
    const [first, last] = span(places[key].column);
    if (![...taken].some((old) => first <= old && old <= last))
      taken.add(first);
  }
  const slots = [...taken].sort((a, b) => a - b);
  const at = (old: number): number => slots.indexOf(old) * 2 + 1;
  const main = (old: number): boolean =>
    shown.some(
      (key) => !places[key].side && Number(places[key].column) === old,
    );
  const sides = shown.filter((key) => places[key].side);
  const under = (old: number): string | undefined =>
    sides.find((key) => {
      const [first, last] = span(places[key].column);
      return first <= old && old <= last;
    });
  const wide = sides.find((key) => places[key].column.includes('/'));
  const past = wide
    ? sides.find(
        (key) => span(places[key].column)[0] > span(places[wide].column)[1],
      )
    : undefined;
  return {
    template: slots
      .map((_, index) =>
        index === slots.length - 1
          ? 'minmax(0, 172px)'
          : 'minmax(0, 172px) minmax(12px, 1fr)',
      )
      .join(' '),
    column: (key) => {
      const [first, last] = span(places[key].column);
      const covered = slots.filter((old) => first <= old && old <= last);
      const from = at(covered[0]);
      const to = at(covered[covered.length - 1]);
      return from === to ? String(from) : `${from} / ${to + 1}`;
    },
    joins: slots.flatMap((old, index) =>
      index + 1 < slots.length && main(old) && main(slots[index + 1])
        ? [index * 2 + 2]
        : [],
    ),
    drops: drops.flatMap((old) => {
      const key = under(old);
      return key && main(old) ? [{ column: at(old), under: key }] : [];
    }),
    dotted:
      dotted && wide && past ? at(span(places[past].column)[0]) - 1 : null,
  };
}
