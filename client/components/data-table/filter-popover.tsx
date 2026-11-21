import { useTranslation } from '@nocobase/i18n/client';
import { ListFilterIcon, PlusIcon, XIcon } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { Button } from '#components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { cn } from 'cn';

import { ConditionRow } from './condition-editor.js';
import { TYPING_DELAY_MS, type ConditionRowState } from './condition-hooks.js';
import { DataTableFilterSheet } from './filters.js';
import { MAX_CONDITIONS } from './filter-model.js';
import {
  newRowId,
  type ConditionController,
} from './use-condition-controller.js';

/**
 * The desktop "Filter" button, with the number of applied conditions and, while any applies, a joined × that clears
 * them all, and its popover of conditions (table.md, "Lọc nâng cao", item 2): one line per
 * condition, field, operator, value and a remove button, then "Add condition". A line applies as soon as it is
 * complete; typed values wait for typing to pause.
 */
export function DataTableFilterPopover({
  controller,
}: {
  readonly controller: ConditionController;
}): ReactElement {
  const { t } = useTranslation();
  const { count, rows, open, setOpen } = controller;
  const mainGroup = controller.mainGroup ?? t('dataTable.filter.fields');
  const title = t('dataTable.filter.button');
  return (
    <div data-slot='data-table-filter-button' className='flex shrink-0'>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          // Open on an empty line to fill in; a line left without a field is dropped on closing.
          if (next && controller.rows.length === 0) controller.add();
          if (!next && controller.rows.some((row) => !row.field))
            controller.replace(controller.rows.filter((row) => row.field));
        }}
      >
        <PopoverTrigger
          render={
            <Button
              variant='outline'
              aria-label={
                count > 0
                  ? t('dataTable.filter.buttonApplied', { count })
                  : title
              }
              className={cn(count > 0 && 'rounded-r-none')}
            />
          }
        >
          <ListFilterIcon />
          {title}
          {count > 0 ? (
            <span
              aria-hidden='true'
              className='flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-xs font-medium text-primary-foreground tabular-nums'
            >
              {count}
            </span>
          ) : null}
        </PopoverTrigger>
        <PopoverContent
          align='start'
          aria-label={t('dataTable.filter.title')}
          className='w-[min(46rem,calc(100vw-2rem))] gap-3 p-3'
        >
          {rows.length ? (
            <ol className='flex flex-col gap-2'>
              {rows.map((row, index) => (
                <ConditionRow
                  key={row.id}
                  row={row}
                  index={index}
                  fields={controller.fields}
                  mainGroup={mainGroup}
                  delay={TYPING_DELAY_MS}
                  layout='line'
                  onChange={(patch) => controller.update(row.id, patch)}
                  onRemove={() => controller.remove(row.id)}
                />
              ))}
            </ol>
          ) : (
            <p className='px-1 py-2 text-muted-foreground'>
              {t('dataTable.filter.none')}
            </p>
          )}
          <div className='flex items-center justify-between gap-2 border-t pt-2.5'>
            <Button
              variant='ghost'
              size='sm'
              disabled={rows.length >= MAX_CONDITIONS}
              onClick={controller.add}
            >
              <PlusIcon />
              {t('dataTable.filter.add')}
            </Button>
            {rows.length ? (
              <Button
                variant='ghost'
                size='sm'
                className='text-muted-foreground'
                onClick={controller.clear}
              >
                {t('dataTable.filter.clear')}
              </Button>
            ) : null}
          </div>
        </PopoverContent>
      </Popover>
      {count > 0 ? (
        <Button
          variant='outline'
          size='icon'
          className='-ml-px rounded-l-none text-muted-foreground'
          aria-label={t('dataTable.filter.clearAll')}
          onClick={controller.clear}
        >
          <XIcon />
        </Button>
      ) : null}
    </div>
  );
}

/**
 * The phone's filter sheet with condition rows (table.md, "Lọc nâng cao", item 2; mobile.md M4.2). The rows are a
 * draft: nothing is sent until "Apply", because each send reloads the list behind the sheet and people usually change
 * several conditions in a row. Closing the sheet without applying drops the draft.
 */
export function DataTableConditionSheet({
  controller,
  children,
  extraCount = 0,
}: {
  readonly controller: ConditionController;
  /** The table's own fixed filters, shown above the conditions. */
  readonly children?: ReactNode;
  readonly extraCount?: number;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ConditionRowState[]>([]);
  const mainGroup = controller.mainGroup ?? t('dataTable.filter.fields');
  const change = (id: string, patch: Partial<ConditionRowState>) =>
    setDraft((rows) =>
      rows.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
  return (
    <DataTableFilterSheet
      count={controller.count + extraCount}
      open={open}
      onOpenChange={(next) => {
        if (next)
          setDraft(
            controller.rows.length ? controller.rows : [{ id: newRowId() }],
          );
        setOpen(next);
      }}
      footer={
        <div className='grid grid-cols-2 gap-2'>
          <Button variant='outline' onClick={() => setDraft([])}>
            {t('dataTable.filter.clear')}
          </Button>
          <Button
            onClick={() => {
              controller.replace(draft.filter((row) => row.field));
              setOpen(false);
            }}
          >
            {t('dataTable.filter.apply')}
          </Button>
        </div>
      }
    >
      {children}
      <section
        aria-label={t('dataTable.filter.title')}
        className='flex flex-col gap-3'
      >
        {draft.length ? (
          <ol className='flex flex-col gap-3'>
            {draft.map((row, index) => (
              <ConditionRow
                key={row.id}
                row={row}
                index={index}
                fields={controller.fields}
                mainGroup={mainGroup}
                // Nothing is sent before "Apply", so every keystroke may go straight into the draft.
                delay={0}
                layout='stack'
                onChange={(patch) => change(row.id, patch)}
                onRemove={() =>
                  setDraft((rows) => rows.filter((item) => item.id !== row.id))
                }
              />
            ))}
          </ol>
        ) : (
          <p className='text-sm text-muted-foreground'>
            {t('dataTable.filter.none')}
          </p>
        )}
        <Button
          variant='outline'
          className='self-start'
          disabled={draft.length >= MAX_CONDITIONS}
          onClick={() => setDraft((rows) => [...rows, { id: newRowId() }])}
        >
          <PlusIcon />
          {t('dataTable.filter.add')}
        </Button>
      </section>
    </DataTableFilterSheet>
  );
}
