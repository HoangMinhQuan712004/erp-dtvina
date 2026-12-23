/** The changes waiting on the save bar, each in a few words (mock `mo-vt-3-rieng-luu`). */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import {
  actionsNow,
  BLOCKS,
  levelOf,
  savedLevel,
  TASKS,
  type Column,
  type Draft,
  type Levels,
} from './model.js';
import { useWord } from './look.js';

export function ChangeSummary({
  saved,
  draft,
  columns,
  people,
  actionsOf,
  titleOf,
  receiverTitle,
}: {
  readonly saved: Levels;
  readonly draft: Draft;
  readonly columns: readonly Column[];
  /** How many people the role is held by. */
  readonly people: number;
  readonly actionsOf: (type: string) => readonly string[] | undefined;
  readonly titleOf: (type: string) => string | undefined;
  readonly receiverTitle: (type: string) => string | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const word = useWord();
  const translated = (key: string | undefined, fallback: string) =>
    key ? String(t(key, { defaultValue: key })) : fallback;
  const chips: { key: string; name: string; text: string }[] = [];

  for (const column of columns)
    if (draft.levels[column] !== undefined)
      chips.push({
        key: `level:${column}`,
        name: word(`column.${column}`),
        text: word('change.to', {
          from: word(`level.${savedLevel(saved, column)}`),
          to: word(`level.${levelOf(saved, draft, column)}`),
        }),
      });

  const scopes = Object.entries(draft.scopes);
  const oneScope = new Set(scopes.map(([, scope]) => scope)).size === 1;
  for (const [column, scope] of oneScope ? scopes.slice(0, 1) : scopes)
    chips.push({
      key: `scope:${column}`,
      name:
        oneScope && scopes.length > 1
          ? word('whose')
          : `${word('whose')} (${word(`column.${column}`)})`,
      text: word(`scope.${scope.replace('erp.', '')}`),
    });

  if (draft.prices)
    for (const side of ['sell', 'buy'] as const)
      if (draft.prices[side] !== saved.prices[side])
        chips.push({
          key: `price:${side}`,
          name: word(`price.${side}`),
          text: word(draft.prices[side] ? 'change.on' : 'change.off'),
        });

  for (const type of Object.keys(draft.types)) {
    const all = actionsOf(type) ?? [];
    const before = actionsNow(
      type,
      all,
      saved,
      { ...draft, types: {} },
      columns,
    );
    const now = actionsNow(type, all, saved, draft, columns);
    const tasks = (from: readonly string[], to: readonly string[]) =>
      TASKS.filter((task) =>
        task.actions.some(
          (action) => from.includes(action) && !to.includes(action),
        ),
      ).map((task) => word(`task.${task.key}`));
    const added = tasks(now, before);
    const removed = tasks(before, now);
    chips.push({
      key: `type:${type}`,
      name: translated(titleOf(type), type),
      text: [
        added.length ? word('change.add', { what: added.join(', ') }) : '',
        removed.length
          ? word('change.remove', { what: removed.join(', ') })
          : '',
      ]
        .filter(Boolean)
        .join('; '),
    });
  }

  for (const [key, level] of Object.entries(draft.items)) {
    const row = Object.values(BLOCKS)
      .flatMap((block) => block.items)
      .find((entry) => Object.values(entry.cells).includes(key));
    chips.push({
      key: `item:${key}`,
      name:
        key === 'assistant'
          ? word('assistant.title')
          : row
            ? word(`rows.${row.key}`)
            : word(`system.item.${key}`),
      text: word(`system.level.${level}`),
    });
  }

  for (const [type, pick] of Object.entries(draft.receivers))
    chips.push({
      key: `receiver:${type}`,
      name: translated(receiverTitle(type), type),
      text: word(`incoming.${pick.on ? pick.mode : 'none'}`),
    });

  return (
    <span className='flex max-h-24 flex-wrap items-center gap-2 overflow-y-auto'>
      {chips.map((chip) => (
        <span
          key={chip.key}
          className='rounded-lg bg-muted px-2 py-1 text-13 text-muted-foreground'
        >
          <span className='mr-1 font-semibold text-foreground'>
            {chip.name}
          </span>
          {chip.text}
        </span>
      ))}
      {people ? (
        <span className='text-13 text-muted-foreground'>
          {word('change.people', { count: people })}
        </span>
      ) : null}
    </span>
  );
}
