import type { DocumentTypeDescription } from '#components/document-list';

import { underTest } from '../../../../server/features/project.js';
import {
  draftOf,
  type CatalogDraft,
} from '../../../pages/catalogs/form-model.js';
import { numberOf } from '../../../pages/purchasing/model.js';

type Row = Readonly<Record<string, unknown>>;
interface Start {
  readonly initial: Row | undefined;
  readonly initialDraft?: CatalogDraft;
}

/**
 * A new issue of material opens with each line the warehouse holds in full ticked as picked. The others are not, and stand at what
 * there is of them, so that a tick sends that ahead; what is missing is said over the form (`use-issue-note.tsx`). The core opens it with none ticked and then refuses to confirm an empty paper. The ticks are how the
 * paper opened, so leaving it asks nothing (`client/pages/manufacturing/paper/create.tsx`).
 */
export function pickedFirst(
  description: DocumentTypeDescription | undefined,
  initial: Row | undefined,
  /** What the warehouse holds, by item; undefined while it is read. */
  materials: readonly Row[] | undefined,
): Start {
  if (!description || !initial || !materials) return { initial: undefined };
  const draft = draftOf(description, initial);
  const rows = draft.lines.items ?? [];
  if (!rows.length) return { initial };
  const wanted = new Map<string, number>();
  for (const { values } of rows)
    wanted.set(
      values.itemId ?? '',
      (wanted.get(values.itemId ?? '') ?? 0) +
        numberOf(values.qty) * (numberOf(values.conversionFactor) || 1),
    );
  const held = new Map(
    materials.map((row) => [row.itemId, numberOf(row.onHand)]),
  );
  // What is there of an item its lines ask too much of, handed out from the first line on.
  const rest = new Map(held);
  return {
    initial,
    initialDraft: {
      ...draft,
      lines: {
        ...draft.lines,
        items: rows.map((row) => {
          const item = row.values.itemId ?? '';
          const enough =
            (held.get(item) ?? 0) >= (wanted.get(item) ?? 0) - 1e-9;
          const factor = numberOf(row.values.conversionFactor) || 1;
          const there = Math.min(
            (rest.get(item) ?? 0) / factor,
            numberOf(row.values.qty),
          );
          rest.set(item, (rest.get(item) ?? 0) - there * factor);
          return {
            ...row,
            values: {
              ...row.values,
              ...(!enough && there > 0
                ? { qty: String(Math.floor(there * 1e6 + 1e-3) / 1e6) }
                : {}),
              picked: item && enough ? '1' : '',
            },
          };
        }),
      },
    },
  };
}

/** `asked`: the paper is an issue of material of a work order. */
export const firstPicks = (
  asked: boolean,
  ...start: Parameters<typeof pickedFirst>
): Start =>
  asked && !underTest ? pickedFirst(...start) : { initial: start[1] };
