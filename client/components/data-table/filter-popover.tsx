import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDownIcon, ListFilterIcon, XIcon } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { cn } from 'cn';

import { ConditionEditor, FieldList } from './condition-editor.js';
import { editorIsWide, useConditionSummary } from './condition-summary.js';
import { isComplete, MAX_CONDITIONS } from './filter-model.js';
import {
  useConditionController,
  type ConditionController,
  type DataTableConditions,
} from './use-condition-controller.js';

/*
 * The advanced filter as chips (docs/design/table.md, "Lọc nâng cao", redone 2026-11-22, direction A of
 * docs/design/mockups/loc-nang-cao.html): "Filter" on the toolbar adds a condition — the field list, then the value in
 * the same popover — and each applied condition is a chip under the toolbar that reads as a short sentence ("Result:
 * Error", "Result is not Error"). A chip opens its own editor; its × removes it; "Clear filters" at the end of the chips
 * is the one way to clear them all. A condition exists only once it has a value: nothing is ever "unfinished".
 */

/** The editor popover: wide enough for the ready-made ranges and two months, otherwise a list's width. */
function editorClass(wide: boolean): string {
  return cn(
    'max-h-[min(40rem,var(--available-height))] gap-0 overflow-hidden p-0',
    wide
      ? 'w-[min(46rem,calc(100vw-1rem))]'
      : 'w-[min(22rem,calc(100vw-1rem))]',
  );
}

/**
 * Where the focus goes as an editor opens: its first box with a mouse or the keyboard, so typing starts at once; nowhere
 * under a finger, so a phone's keyboard does not rise over the list it has just opened (a box that is the whole editor
 * still takes the focus with `autoFocus`).
 */
function focusUnlessTouch(openType: string): boolean {
  return openType !== 'touch';
}

/**
 * The toolbar's "Filter" button. It opens the list of fields; picking one moves on to that field's editor in the same
 * popover, where the condition applies as soon as it has a value and shows as a chip. Back returns to the fields and
 * drops the condition; closing keeps it only if it is complete. No count on the button: the chips say what applies.
 */
export function DataTableFilterButton({
  controller,
}: {
  readonly controller: ConditionController;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  // The condition being added, once its field is picked.
  const [adding, setAdding] = useState<string>();
  const row = adding
    ? controller.rows.find((entry) => entry.id === adding)
    : undefined;
  const field = row
    ? controller.fields.find((entry) => entry.name === row.field)
    : undefined;
  const close = () => {
    setOpen(false);
    setAdding(undefined);
    controller.prune();
  };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setOpen(true);
        else close();
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant='outline'
            className='shrink-0'
            disabled={controller.rows.length >= MAX_CONDITIONS}
            data-slot='data-table-filter-button'
          />
        }
      >
        <ListFilterIcon />
        {t('dataTable.filter.button')}
      </PopoverTrigger>
      <PopoverContent
        align='start'
        initialFocus={focusUnlessTouch}
        aria-label={
          field
            ? t('dataTable.filter.editing', { label: field.label })
            : t('dataTable.filter.add')
        }
        className={editorClass(editorIsWide(field, row))}
      >
        {row && field ? (
          <ConditionEditor
            field={field}
            row={row}
            onChange={(patch) => controller.update(row.id, patch)}
            onBack={() => {
              controller.remove(row.id);
              setAdding(undefined);
            }}
            onRemove={() => {
              controller.remove(row.id);
              close();
            }}
            onDone={close}
          />
        ) : (
          <FieldList
            fields={controller.fields}
            mainGroup={controller.mainGroup ?? t('dataTable.filter.fields')}
            onPick={(name) => setAdding(controller.addField(name))}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

/** One applied condition: the sentence, which opens its editor, and × to remove it. */
function ConditionChip({
  controller,
  id,
}: {
  readonly controller: ConditionController;
  readonly id: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const summarize = useConditionSummary();
  const [open, setOpen] = useState(false);
  const row = controller.rows.find((entry) => entry.id === id);
  const field = row
    ? controller.fields.find((entry) => entry.name === row.field)
    : undefined;
  if (!row || !field) return null;
  const summary = summarize(field, row);
  const close = () => {
    setOpen(false);
    controller.prune();
  };
  return (
    <li
      data-slot='data-table-filter-chip'
      data-open={open ? '' : undefined}
      className={cn(
        'inline-flex max-w-full min-w-0 items-stretch rounded-lg border border-input bg-background text-sm transition-[border-color,box-shadow] duration-150',
        open && 'border-ring ring-3 ring-ring/20',
      )}
    >
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (next) setOpen(true);
          else close();
        }}
      >
        <PopoverTrigger
          aria-label={t('dataTable.filter.editChip', {
            condition: summary.full,
          })}
          className='flex min-h-8 min-w-0 cursor-pointer items-center gap-1.5 rounded-l-lg py-1 pr-1.5 pl-2.5 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11'
        >
          <span className='min-w-0 break-words'>
            <span className='text-muted-foreground'>
              {summary.field}
              {summary.op ? ` ${summary.op}` : ''}
            </span>{' '}
            <span className='font-semibold text-foreground'>
              {summary.value}
            </span>
          </span>
          <ChevronDownIcon
            aria-hidden='true'
            className={cn(
              'size-4 shrink-0 text-muted-foreground transition-transform duration-150',
              open && 'rotate-180',
            )}
          />
        </PopoverTrigger>
        <PopoverContent
          align='start'
          initialFocus={focusUnlessTouch}
          aria-label={t('dataTable.filter.editing', { label: field.label })}
          className={editorClass(editorIsWide(field, row))}
        >
          <ConditionEditor
            field={field}
            row={row}
            onChange={(patch) => controller.update(row.id, patch)}
            onRemove={() => {
              setOpen(false);
              controller.remove(row.id);
            }}
            onDone={close}
          />
        </PopoverContent>
      </Popover>
      <button
        type='button'
        aria-label={t('dataTable.filter.removeChip', {
          condition: summary.full,
        })}
        className='grid w-8 shrink-0 cursor-pointer place-items-center rounded-r-lg border-l border-input text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:w-11'
        onClick={(event) => {
          // The focus moves to the next chip, else the one before, else "Filter", rather than falling to the page.
          const chip = event.currentTarget.closest('li');
          const list = chip?.parentElement;
          const chips = list
            ? [...list.querySelectorAll('[data-slot="data-table-filter-chip"]')]
            : [];
          const index = chip ? chips.indexOf(chip) : -1;
          const next = (chips[index + 1] ?? chips[index - 1])?.querySelector(
            'button',
          );
          const target =
            next ??
            list?.parentElement?.querySelector<HTMLElement>(
              '[data-slot="data-table-filter-button"]',
            );
          controller.remove(row.id);
          target?.focus();
        }}
      >
        <XIcon aria-hidden='true' className='size-4' />
      </button>
    </li>
  );
}

/**
 * The applied conditions as chips, on a row of their own under the toolbar, wrapping when there are many; nothing at
 * all while none applies, so the table does not move. `onClear` ends the row with the one "Clear filters" of the page,
 * which on a `DataTable` also clears the search.
 */
export function DataTableFilterChips({
  controller,
  onClear,
}: {
  readonly controller: ConditionController;
  readonly onClear?: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const shown = controller.rows.filter((row) =>
    isComplete(
      row,
      controller.fields.find((entry) => entry.name === row.field),
    ),
  );
  if (!shown.length) return null;
  return (
    <ul
      data-slot='data-table-filter-chips'
      aria-label={t('dataTable.filter.applied')}
      className='flex w-full basis-full flex-wrap items-center gap-2'
    >
      {shown.map((row) => (
        <ConditionChip key={row.id} controller={controller} id={row.id} />
      ))}
      <li className='contents'>
        <Button
          variant='ghost'
          size='sm'
          className='text-primary hover:text-primary pointer-coarse:h-11'
          onClick={onClear ?? controller.clear}
        >
          {t('dataTable.filter.clearFilters')}
        </Button>
      </li>
    </ul>
  );
}

/**
 * The filter of a list that is not a `DataTable`, such as the notice types' matrix or the roles' list: the "Filter"
 * button and its chips over the list's own conditions. It renders into the host's flex row (`contents`): the button
 * where it stands, the chips wrapping onto a row of their own, so the host row must wrap.
 */
export function DataTableConditionFilter({
  conditions,
}: {
  readonly conditions: DataTableConditions;
}): ReactElement {
  const controller = useConditionController(conditions);
  return (
    <div className='contents'>
      <DataTableFilterButton controller={controller} />
      <DataTableFilterChips controller={controller} />
    </div>
  );
}
