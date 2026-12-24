/**
 * "Từng loại" of one column (mock `mo-vt-3-rieng-luu`): a row for each type and settings row, a box for each task. On a
 * phone each row opens its tasks as switches.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from 'cn';

import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Switch } from '#components/ui/switch';
import { useIsMobile } from '#hooks/use-mobile';

import type { CatalogType } from '../model.js';
import {
  actionsNow,
  BLOCKS,
  expectedActions,
  expectedItem,
  itemNow,
  levelOf,
  TASKS,
  toggled,
  type Column,
  type Draft,
  type ItemLevel,
  type ItemRowDef,
  type Levels,
  type Task,
  type TypeRowDef,
} from './model.js';
import { COLUMN_LOOK, useWord } from './look.js';

interface Cell {
  readonly checked: boolean;
  readonly set: (on: boolean) => void;
}
interface Row {
  readonly key: string;
  readonly title: string;
  readonly own: boolean;
  readonly cells: Partial<Record<Task, Cell>>;
}
interface Group {
  readonly key: string;
  readonly rows: readonly Row[];
}

export function TypeTable({
  column,
  columns,
  saved,
  draft,
  catalog,
  readOnly,
  onDraft,
  onReset,
}: {
  readonly column: Column;
  readonly columns: readonly Column[];
  readonly saved: Levels;
  readonly draft: Draft;
  readonly catalog: ReadonlyMap<string, CatalogType>;
  readonly readOnly: boolean;
  readonly onDraft: (change: (draft: Draft) => Draft) => void;
  readonly onReset: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const word = useWord();
  const mobile = useIsMobile();
  const [opened, setOpened] = useState<string | null>(null);
  const block = BLOCKS[column];
  const level = levelOf(saved, draft, column);

  const actionsOf = (type: string): readonly string[] | undefined =>
    catalog
      .get(type.split(':')[0])
      ?.actions.map((action) => action.name)
      .filter((name) => !(type.includes(':') && /^(collect|pay)/u.test(name)));

  const typeRow = (def: TypeRowDef): Row | null => {
    const types = def.types.flatMap((type) => {
      const all = actionsOf(type);
      return all ? [{ type, all }] : [];
    });
    if (!types.length) return null;
    const cells: Partial<Record<Task, Cell>> = {};
    for (const task of TASKS) {
      const having = types.filter(({ all }) =>
        task.actions.some((action) => all.includes(action)),
      );
      if (!having.length) continue;
      cells[task.key] = {
        checked: having.every(({ type, all }) => {
          const now = actionsNow(type, all, saved, draft, columns);
          return task.actions
            .filter((action) => all.includes(action))
            .every((action) => now.includes(action));
        }),
        set: (on) =>
          onDraft((current) => {
            const next = { ...current.types };
            for (const { type, all } of types)
              next[type] = toggled(
                actionsNow(type, all, saved, current, columns),
                all,
                task.key,
                on,
              );
            // The warehouse type goes with the list of warehouses.
            const items = { ...current.items };
            const item = def.item;
            if (item && saved.items[item] && task.key !== 'export')
              items[item] =
                !on && task.key === 'view'
                  ? 'none'
                  : task.key === 'view'
                    ? 'view'
                    : on
                      ? 'edit'
                      : (items[item] ?? 'view');
            return { ...current, types: next, items };
          }),
      };
    }
    const own = types.some(({ type, all }) => {
      const now = actionsNow(type, all, saved, draft, columns);
      const expected = expectedActions(type, all, saved, draft, columns);
      return (
        now.length !== expected.length ||
        now.some((action) => !expected.includes(action))
      );
    });
    const single = def.types.length === 1 && !def.types[0].includes(':');
    return {
      key: def.key,
      title: single
        ? String(t(catalog.get(def.types[0])!.title))
        : word(`rows.${def.key}`),
      own,
      cells,
    };
  };

  const itemRow = (def: ItemRowDef): Row | null => {
    const cells: Partial<Record<Task, Cell>> = {};
    let own = false;
    for (const [task, key] of Object.entries(def.cells) as [Task, string][]) {
      const state = saved.items[key];
      if (!state) continue;
      const now = itemNow(key, def, column, saved, draft);
      if (now !== expectedItem(def, level)) own = true;
      const writes =
        task === 'update' || task === 'create' || task === 'cancel';
      const full: ItemLevel = state.levels.includes('edit') ? 'edit' : 'view';
      cells[task] = {
        checked: writes ? now === 'edit' : now === 'view' || now === 'edit',
        set: (on) =>
          onDraft((current) => ({
            ...current,
            items: {
              ...current.items,
              [key]: on
                ? writes
                  ? 'edit'
                  : state.levels.includes('view')
                    ? 'view'
                    : full
                : writes && state.levels.includes('view')
                  ? 'view'
                  : 'none',
            },
          })),
      };
    }
    return Object.keys(cells).length
      ? { key: def.key, title: word(`rows.${def.key}`), own, cells }
      : null;
  };

  const present = <T,>(rows: (T | null)[]) =>
    rows.filter((row): row is T => row !== null);
  const groups: Group[] = [
    { key: 'documents', rows: present(block.documents.map(typeRow)) },
    { key: 'lists', rows: present(block.lists.map(typeRow)) },
    { key: 'items', rows: present(block.items.map(itemRow)) },
  ].filter((group) => group.rows.length);
  const tasks = TASKS.filter((task) =>
    groups.some((group) => group.rows.some((row) => row.cells[task.key])),
  );
  const look = COLUMN_LOOK[column];
  const badge = (
    <span className='rounded-md bg-status-warning-background px-1.5 py-0.5 text-12 font-semibold'>
      {word('ownBadge')}
    </span>
  );
  const current = groups
    .flatMap((group) => group.rows)
    .find((row) => row.key === opened);

  return (
    <div className={cn('grid gap-2 rounded-xl p-3', look.soft)}>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h3 className={cn('text-14 font-semibold', look.text)}>
          {word('typesOf', { column: word(`column.${column}`) })}
        </h3>
        {readOnly ? null : (
          <Button variant='link' size='sm' onClick={onReset}>
            {word('reset', { level: word(`level.${level}`) })}
          </Button>
        )}
      </div>
      {mobile ? (
        groups.map((group) => (
          <div key={group.key} className='grid gap-1'>
            <p className='text-12 font-semibold text-muted-foreground'>
              {word(`group.${group.key}`)}
            </p>
            <ul className='divide-y rounded-lg border bg-card'>
              {group.rows.map((row) => (
                <li key={row.key}>
                  <button
                    type='button'
                    className='flex w-full items-center justify-between gap-2 p-3 text-left'
                    onClick={() => setOpened(row.key)}
                  >
                    <span className='grid gap-0.5'>
                      <span className='flex items-center gap-2 text-14 font-semibold'>
                        {row.title}
                        {row.own ? badge : null}
                      </span>
                      <span className='text-12 text-muted-foreground'>
                        {tasks
                          .filter((task) => row.cells[task.key]?.checked)
                          .map((task) => word(`task.${task.key}`))
                          .join(', ') || word('level.none')}
                      </span>
                    </span>
                    <ChevronRight aria-hidden className='size-4 shrink-0' />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))
      ) : (
        <div className='overflow-x-auto rounded-lg border bg-card'>
          <table className='w-full border-collapse text-13'>
            <thead>
              <tr className='bg-muted/50'>
                <th className='sticky left-0 bg-muted px-3 py-2 text-left font-semibold'>
                  {word('typesHint')}
                </th>
                {tasks.map((task) => (
                  <th
                    key={task.key}
                    className='w-20 border-l px-1 py-2 text-center text-12 font-semibold'
                  >
                    {word(`task.${task.key}`)}
                  </th>
                ))}
              </tr>
            </thead>
            {groups.map((group) => (
              <tbody key={group.key}>
                <tr className='border-t bg-muted/30'>
                  <th
                    colSpan={tasks.length + 1}
                    className='px-3 py-1 text-left text-12 font-semibold text-muted-foreground'
                  >
                    {word(`group.${group.key}`)}
                  </th>
                </tr>
                {group.rows.map((row) => (
                  <tr key={row.key} className='border-t'>
                    <th className='sticky left-0 bg-card px-3 py-1 text-left text-14 font-semibold'>
                      <span className='flex items-center gap-2'>
                        {row.title}
                        {row.own ? badge : null}
                      </span>
                    </th>
                    {tasks.map((task) => {
                      const cell = row.cells[task.key];
                      return (
                        <td
                          key={task.key}
                          className={cn(
                            'border-l text-center',
                            !cell && 'bg-muted/30',
                          )}
                        >
                          {cell ? (
                            <label className='flex min-h-9 items-center justify-center pointer-coarse:min-h-11'>
                              <Checkbox
                                className={look.check}
                                checked={cell.checked}
                                disabled={readOnly}
                                aria-label={`${row.title}: ${word(`task.${task.key}`)}`}
                                onCheckedChange={(on) => cell.set(Boolean(on))}
                              />
                            </label>
                          ) : null}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
      <Dialog
        open={current !== undefined}
        onOpenChange={(open) => {
          if (!open) setOpened(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{current?.title}</DialogTitle>
          </DialogHeader>
          <ul className='divide-y'>
            {tasks.map((task) => {
              const cell = current?.cells[task.key];
              return cell ? (
                <li key={task.key}>
                  <label className='flex min-h-12 items-center justify-between gap-3 text-14'>
                    {word(`task.${task.key}`)}
                    <Switch
                      checked={cell.checked}
                      disabled={readOnly}
                      onCheckedChange={(on) => cell.set(Boolean(on))}
                    />
                  </label>
                </li>
              ) : null;
            })}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  );
}
