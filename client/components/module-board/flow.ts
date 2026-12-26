/**
 * Where the cards of an overview stand. Each step names its place in the whole process (a grid column: cards on the odd
 * ones, arrows on the even ones); a person may see only some steps, so the places are closed up and only the arrows
 * between cards that are there are drawn. A card of the lower row with no card of the process over it moves up (#303).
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
  /** Whether a step stands on the row under the process. */
  readonly side: (step: string) => boolean;
  /** Some columns of the process have no card here: the cards stand together instead of across the page. */
  readonly few: boolean;
  /** Some steps are hidden and what is left fits one row. */
  readonly one: boolean;
}

/** The first and last card columns a place covers, in the whole process. */
function span(column: string): readonly [number, number] {
  const [first, end] = column.split('/').map(Number);
  return [first, end ? end - 1 : first];
}

export function flowOf(
  all: Readonly<Record<string, Place>>,
  shown: readonly string[],
  drops: readonly number[],
  dotted: boolean,
): Flow {
  // With steps hidden and no more cards than a row holds, they all stand in one row from the left, of one kind and evenly
  // spaced: the process first, then what stood under it (#303).
  if (shown.length < Object.keys(all).length && shown.length <= 5) {
    const main = (key: string): boolean => !all[key].side;
    const row = [...shown.filter(main), ...shown.filter((key) => !main(key))];
    return {
      template: row.map(() => 'minmax(0, 172px)').join(' 48px '),
      column: (key) => String(row.indexOf(key) * 2 + 1),
      joins: row.flatMap((key, index) =>
        index + 1 < row.length && main(key) && main(row[index + 1])
          ? [index * 2 + 2]
          : [],
      ),
      drops: [],
      dotted: null,
      side: () => false,
      few: true,
      one: true,
    };
  }
  const over = (key: string): boolean => {
    const [first, last] = span(all[key].column);
    return shown.some((other) => {
      const column = Number(all[other].column);
      return !all[other].side && column >= first && column <= last;
    });
  };
  const places: Readonly<Record<string, Place>> = Object.fromEntries(
    shown.map((key) => [
      key,
      all[key].side && !over(key)
        ? { column: String(span(all[key].column)[0]) }
        : all[key],
    ]),
  );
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
      // A card that moved up is no step of the process: no arrow leads to it.
      (key) => !all[key].side && Number(all[key].column) === old,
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
  const joins = slots.flatMap((old, index) =>
    index + 1 < slots.length && main(old) && main(slots[index + 1])
      ? [index * 2 + 2]
      : [],
  );
  const few =
    slots.length < Object.values(all).filter((place) => !place.side).length;
  return {
    side: (key) => places[key].side === true,
    few,
    one: false,
    template: slots
      .map((_, index) => {
        if (index === slots.length - 1) return 'minmax(0, 172px)';
        const gap = few ? '48px' : 'minmax(12px, 1fr)';
        return `minmax(0, 172px) ${gap}`;
      })
      .join(' '),
    column: (key) => {
      const [first, last] = span(places[key].column);
      const covered = slots.filter((old) => first <= old && old <= last);
      const from = at(covered[0]);
      const to = at(covered[covered.length - 1]);
      return from === to ? String(from) : `${from} / ${to + 1}`;
    },
    joins,
    drops: drops.flatMap((old) => {
      const key = under(old);
      return key && main(old) ? [{ column: at(old), under: key }] : [];
    }),
    dotted:
      dotted && wide && past ? at(span(places[past].column)[0]) - 1 : null,
  };
}
