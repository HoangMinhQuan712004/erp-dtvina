import { useTranslation } from '@nocobase/i18n/client';
import { ListFilterIcon, XIcon } from 'lucide-react';
import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { Button } from '#components/ui/button';
import { Sheet, SheetContent, SheetTrigger } from '#components/ui/sheet';
import { AddConditionList } from '../list-toolbar/add-condition.js';
import { usePhone } from '../list-toolbar/use-phone.js';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { cn } from 'cn';

import { ConditionEditor, FieldList } from './condition-editor.js';
import { editorIsWide, useConditionSummary } from './condition-summary.js';
import { categoryOf, isComplete, MAX_CONDITIONS } from './filter-model.js';
import {
  useConditionController,
  type ConditionController,
  type DataTableConditions,
} from './use-condition-controller.js';

/*
 * The advanced filter as chips (docs/design/table.md, "Lọc nâng cao", redone 2026-11-22, direction A of
 * docs/design/mockups/loc-nang-cao.html, light chips after the owner's "lọc xong vẫn hơi xấu"): "Filter" on the toolbar
 * lists the fields; picking one adds its chip right after the last one and opens that chip's editor, so the editor
 * never covers the chips. Each applied condition is a light chip on the toolbar's row ("Result Error", "Result is not
 * Error"); a chip opens its own editor, its × removes it, and from two conditions "Clear filters" follows the last chip.
 * A condition applies once it has a value; one still without a value lives only while its editor is open.
 */

/** The editor popover's width: the ready-made ranges and two months, otherwise a list's width. */
const WIDE = 736;
const NARROW = 352;

function editorClass(wide: boolean): string {
  return cn(
    'max-h-[min(40rem,var(--available-height))] gap-0 overflow-hidden p-0',
    wide
      ? 'w-[min(46rem,calc(100vw-1rem))]'
      : 'w-[min(22rem,calc(100vw-1rem))]',
  );
}

type Align = 'start' | 'center' | 'end';

/** A chip's words: 28px to see; under a finger the press reaches 8px above and below, 44px in all. */
const TRIGGER_CLASS =
  'relative flex min-h-7 min-w-0 cursor-pointer flex-wrap items-baseline gap-x-1.25 rounded-md py-1.25 pr-0.5 pl-2.25 text-left outline-none pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2';

/**
 * The editor's side of its chip that keeps it over the page's content rather than the sidebar: from the chip's left
 * edge when it fits before the content's right edge, else ending at the chip's right edge, else centred (a phone,
 * where it takes the screen's width anyway).
 */
function alignWithin(anchor: Element | null, wide: boolean): Align {
  if (!anchor) return 'start';
  const box = anchor.getBoundingClientRect();
  const bounds = (
    anchor.closest('main') ?? document.body
  ).getBoundingClientRect();
  const width = Math.min(wide ? WIDE : NARROW, window.innerWidth - 16);
  if (box.left + width <= bounds.right) return 'start';
  if (box.right - width >= bounds.left) return 'end';
  return 'center';
}

/**
 * Where the focus goes as an editor opens: its first box with a mouse or the keyboard, so typing starts at once; nowhere
 * under a finger, so a phone's keyboard does not rise over the list it has just opened (a box that is the whole editor
 * still takes the focus with `autoFocus`). An editor opened by picking a field takes how that pick was made.
 */
function focusFor(controller: ConditionController) {
  return (openType: string): boolean =>
    (openType || controller.lastPointer()) !== 'touch';
}

/**
 * The toolbar's "Filter" button. It lists the fields; picking one closes the list, adds the condition's chip and opens
 * its editor there. Its look does not change with conditions applied: the chips say what applies.
 */
export function DataTableFilterButton({
  controller,
  compact = false,
  extra,
  changed = false,
}: {
  readonly controller: ConditionController;
  /**
   * An icon button with the number of conditions on it, for the narrow head of a list pane
   * (docs/design/roles-page-ui.md, mục 4, `ListPane`).
   */
  readonly compact?: boolean;
  /**
   * Controls shown at the head of the popover or sheet: under 640px the list toolbar's toggle chips ("Đã huỷ") live here,
   * so they take no row of their own.
   */
  readonly extra?: ReactNode;
  /** A control in `extra` is away from its default: a dot on the button says so while the sheet is shut. */
  readonly changed?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const active = controller.rows.length;
  // A pick hands the focus to the new chip's editor; otherwise closing returns it to "Filter".
  const pickedRef = useRef(false);
  const phone = usePhone();
  // A list that names its usual fields or gives suggestions lists them first (docs/design/accounting-ui.md, "Bấm Lọc");
  // on a phone that list rises from the bottom. Every other list keeps its plain list in a popover.
  const suggestions = controller.suggestions ?? [];
  const rich =
    suggestions.length > 0 ||
    controller.fields.some((field) => field.common !== undefined);
  const trigger = (
    <Button
      // A "Lọc" is a secondary button, not the blue-outlined one that looked like every other action
      // (docs/design/accounting-ui.md, "Làm lại 3").
      variant='secondary'
      size={compact ? 'icon-sm' : 'default'}
      className={cn('relative shrink-0', compact && 'size-8')}
      disabled={controller.rows.length >= MAX_CONDITIONS}
      data-slot='data-table-filter-button'
      aria-label={compact ? t('dataTable.filter.button') : undefined}
      title={compact ? t('dataTable.filter.button') : undefined}
    >
      <ListFilterIcon />
      {compact ? (
        active ? (
          <span
            aria-hidden='true'
            className='absolute -top-1.5 -right-1.5 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-medium text-primary-foreground tabular-nums'
          >
            {active}
          </span>
        ) : null
      ) : (
        t('dataTable.filter.button')
      )}
      {changed ? (
        <span
          role='img'
          aria-label={t('listToolbar.filterChanged')}
          className='absolute top-1 right-1 size-1.5 rounded-full bg-primary'
        />
      ) : null}
    </Button>
  );
  const withExtra = (content: ReactElement): ReactElement =>
    extra ? (
      <>
        <div
          data-slot='filter-extra'
          className='flex flex-wrap items-center gap-2 border-b border-border px-3 py-2'
        >
          {extra}
        </div>
        {content}
      </>
    ) : (
      content
    );
  const pick = (name: string) => {
    pickedRef.current = true;
    const id = controller.addField(name);
    controller.setEditing(id);
    controller.setOpen(false);
  };
  const list = rich ? (
    <AddConditionList
      fields={controller.fields}
      mainGroup={controller.mainGroup ?? t('dataTable.filter.fields')}
      suggestions={suggestions}
      onPick={pick}
      onSuggest={(conditions) => {
        controller.addConditions(conditions);
        controller.setOpen(false);
      }}
    />
  ) : (
    <FieldList
      fields={controller.fields}
      mainGroup={controller.mainGroup ?? t('dataTable.filter.fields')}
      onPick={pick}
    />
  );
  if (rich && phone)
    return (
      <Sheet
        open={controller.open}
        onOpenChange={(next) => {
          if (next) pickedRef.current = false;
          controller.setOpen(next);
        }}
      >
        <SheetTrigger render={trigger} />
        <SheetContent
          side='bottom'
          showCloseButton
          aria-label={t('dataTable.filter.add')}
          initialFocus={focusFor(controller)}
          finalFocus={() => !pickedRef.current}
          className='max-h-[85dvh] gap-0 overflow-hidden rounded-t-xl p-0'
          onPointerDownCapture={(event) => {
            controller.notePointer(event.pointerType);
          }}
        >
          <div className='border-b border-border px-4 py-3 text-base font-medium'>
            {t('dataTable.filter.add')}
          </div>
          {withExtra(list)}
        </SheetContent>
      </Sheet>
    );
  return (
    <Popover
      open={controller.open}
      onOpenChange={(next) => {
        if (next) pickedRef.current = false;
        controller.setOpen(next);
      }}
    >
      <PopoverTrigger render={trigger} />
      <PopoverContent
        align='start'
        initialFocus={focusFor(controller)}
        finalFocus={() => !pickedRef.current}
        aria-label={t('dataTable.filter.add')}
        className={editorClass(false)}
        onPointerDownCapture={(event) => {
          controller.notePointer(event.pointerType);
        }}
        onKeyDownCapture={() => {
          controller.notePointer('keyboard');
        }}
      >
        {withExtra(list)}
      </PopoverContent>
    </Popover>
  );
}

/** One condition: the sentence, which opens its editor, and × to remove it; `trailing` stays on its line. */
function ConditionChip({
  controller,
  id,
  trailing,
}: {
  readonly controller: ConditionController;
  readonly id: string;
  readonly trailing?: ReactNode;
}): ReactElement | null {
  const { t } = useTranslation();
  const summarize = useConditionSummary();
  const chipRef = useRef<HTMLDivElement>(null);
  const sheetTriggerRef = useRef<HTMLButtonElement>(null);
  const [align, setAlign] = useState<Align>('start');
  const row = controller.rows.find((entry) => entry.id === id);
  const field = row
    ? controller.fields.find((entry) => entry.name === row.field)
    : undefined;
  const open = controller.editing === id;
  // On a phone the editor rises from the bottom: under chips that wrap there is no room for a calendar below them.
  const sheet = usePhone();
  const wide = field && row ? editorIsWide(field, row) : false;
  // A DOM measurement as the editor opens: the chip's place on the page decides the editor's side.
  useLayoutEffect(() => {
    if (open) setAlign(alignWithin(chipRef.current, wide));
  }, [open, wide]);
  if (!row || !field) return null;
  const complete = isComplete(row, field);
  const summary = summarize(field, row);
  const close = () => {
    controller.setEditing(undefined);
    controller.prune();
  };
  const openEditor = () => {
    controller.setOpen(false);
    controller.setEditing(id);
  };
  const label = complete
    ? t('dataTable.filter.editChip', { condition: summary.full })
    : t('dataTable.filter.editing', { label: field.label });
  // The spaces keep the words apart in the text; the flex gap sets the look.
  const words = (
    <>
      <span className='text-muted-foreground'>{summary.field}</span>
      {summary.op ? (
        <>
          {' '}
          <span className='text-muted-foreground'>{summary.op}</span>
        </>
      ) : null}
      {summary.value ? (
        <>
          {' '}
          <span className='min-w-0 font-medium break-words'>
            {summary.value}
          </span>
        </>
      ) : null}
    </>
  );
  // A new condition goes back to the fields: its chip goes, the list comes back.
  const back = complete
    ? undefined
    : () => {
        controller.setEditing(undefined);
        controller.remove(row.id);
        controller.setOpen(true);
      };
  const editor = (
    <ConditionEditor
      field={field}
      row={row}
      onChange={(patch) => controller.update(row.id, patch)}
      onBack={back}
      onRemove={() => {
        controller.setEditing(undefined);
        controller.remove(row.id);
      }}
      onDone={close}
    />
  );
  return (
    <li
      data-slot='data-table-filter-chip-item'
      className='flex max-w-full min-w-0 items-center gap-1.5'
    >
      <div
        ref={chipRef}
        data-slot='data-table-filter-chip'
        data-open={open ? '' : undefined}
        className={cn(
          // The ring of the keyboard's focus goes round the whole chip, as does the ring of its open editor.
          'flex max-w-full min-w-0 items-center rounded-md bg-accent text-[13px] leading-[18px] text-foreground transition-colors duration-150 hover:bg-primary/12 has-[>[data-slot=data-table-filter-chip-trigger]:focus-visible]:ring-2 has-[>[data-slot=data-table-filter-chip-trigger]:focus-visible]:ring-ring',
          open && 'ring-2 ring-ring',
        )}
      >
        {sheet ? (
          <>
            <button
              type='button'
              ref={sheetTriggerRef}
              data-slot='data-table-filter-chip-trigger'
              aria-label={label}
              aria-haspopup='dialog'
              aria-expanded={open}
              className={TRIGGER_CLASS}
              onClick={openEditor}
            >
              {words}
            </button>
            <Sheet
              open={open}
              onOpenChange={(next) => {
                if (!next) close();
              }}
            >
              <SheetContent
                side='bottom'
                showCloseButton={false}
                initialFocus={focusFor(controller)}
                // Back to the chip, also when "Filter" opened it through a pick.
                finalFocus={sheetTriggerRef}
                aria-label={t('dataTable.filter.editing', {
                  label: field.label,
                })}
                className='max-h-[85dvh] gap-0 overflow-hidden rounded-t-xl p-0'
                onPointerDownCapture={(event) => {
                  controller.notePointer(event.pointerType);
                }}
              >
                {editor}
              </SheetContent>
            </Sheet>
          </>
        ) : (
          <Popover
            open={open}
            onOpenChange={(next) => {
              if (next) openEditor();
              else close();
            }}
          >
            <PopoverTrigger
              data-slot='data-table-filter-chip-trigger'
              aria-label={label}
              className={TRIGGER_CLASS}
            >
              {words}
            </PopoverTrigger>
            <PopoverContent
              align={align}
              initialFocus={focusFor(controller)}
              aria-label={t('dataTable.filter.editing', { label: field.label })}
              className={editorClass(wide)}
              onPointerDownCapture={(event) => {
                controller.notePointer(event.pointerType);
              }}
            >
              {editor}
            </PopoverContent>
          </Popover>
        )}
        <button
          type='button'
          aria-label={t('dataTable.filter.removeChip', {
            condition: complete ? summary.full : field.label,
          })}
          // 20px with a 14px cross; under a finger 32px wide, and its press reaches 6px to each side and 12px above and
          // below: 44px by 44px.
          className='relative mr-1 ml-0.5 grid size-5 shrink-0 cursor-pointer place-items-center rounded-sm text-muted-foreground outline-none hover:bg-primary/15 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:mr-0 pointer-coarse:ml-0 pointer-coarse:w-8 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1.5 pointer-coarse:after:-inset-y-3'
          onClick={(event) => {
            // The focus moves to the next chip, else the one before, else "Filter", rather than falling to the page.
            const chip = event.currentTarget.closest(
              '[data-slot="data-table-filter-chip"]',
            );
            const list = chip?.closest('ul');
            const chips = list
              ? [
                  ...list.querySelectorAll(
                    '[data-slot="data-table-filter-chip"]',
                  ),
                ]
              : [];
            const index = chip ? chips.indexOf(chip) : -1;
            const next = (chips[index + 1] ?? chips[index - 1])?.querySelector(
              'button',
            );
            const target =
              next ??
              list?.parentElement?.querySelector<HTMLElement>(
                '[data-slot="data-table-filter-button"]',
              ) ??
              // The applied row of a list with the list toolbar stands under the toolbar, not beside "Lọc".
              list
                ?.closest('[data-slot="data-table-toolbar"]')
                ?.querySelector<HTMLElement>(
                  '[data-slot="data-table-filter-button"]',
                );
            if (open) controller.setEditing(undefined);
            controller.remove(row.id);
            target?.focus();
          }}
        >
          <XIcon aria-hidden='true' className='size-3.5' />
        </button>
      </div>
      {trailing}
    </li>
  );
}

/**
 * The conditions as chips, rendered into the host's wrapping row (`contents`) right after "Filter": the applied ones,
 * and a new one while its editor is open. Nothing at all while none applies. A range of days, the longest chip, comes
 * last so the short ones can share a line. From two conditions `onClear` adds "Clear filters" after the last chip, the
 * page's one way to clear them all (on a `DataTable` it also clears the search); with one, its × is enough.
 */
export function DataTableFilterChips({
  controller,
  onClear,
  showClear = true,
}: {
  readonly controller: ConditionController;
  readonly onClear?: () => void;
  /** False in the list toolbar's applied row, where "Về mặc định" is the one way back. */
  readonly showClear?: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const fieldOf = (name: string | undefined) =>
    controller.fields.find((entry) => entry.name === name);
  const shown = controller.rows.filter(
    (row) =>
      row.id === controller.editing || isComplete(row, fieldOf(row.field)),
  );
  if (!shown.length) return null;
  const isRange = (row: (typeof shown)[number]) => {
    const field = fieldOf(row.field);
    return (
      field !== undefined &&
      categoryOf(field) === 'date' &&
      row.op === 'between'
    );
  };
  const ordered = [
    ...shown.filter((row) => !isRange(row)),
    ...shown.filter(isRange),
  ];
  const applied = shown.filter((row) =>
    isComplete(row, fieldOf(row.field)),
  ).length;
  const clear =
    showClear && applied >= 2 ? (
      <Button
        variant='ghost'
        size='sm'
        className='relative h-7 px-1.5 text-[13px] font-normal text-muted-foreground hover:bg-transparent hover:text-foreground pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2'
        onClick={onClear ?? controller.clear}
      >
        {t('dataTable.filter.clearFilters')}
      </Button>
    ) : undefined;
  return (
    <ul
      role='list'
      data-slot='data-table-filter-chips'
      aria-label={t('dataTable.filter.applied')}
      className='contents'
    >
      {ordered.map((row, index) => (
        <ConditionChip
          key={row.id}
          controller={controller}
          id={row.id}
          trailing={index === ordered.length - 1 ? clear : undefined}
        />
      ))}
    </ul>
  );
}

/**
 * The filter of a list that is not a `DataTable`, such as the notice types' matrix or the roles' list: the "Filter"
 * button and its chips over the list's own conditions. It renders into the host's flex row (`contents`), which must
 * wrap: the button where it stands, the chips after it.
 */
export function DataTableConditionFilter({
  conditions,
  compact = false,
}: {
  readonly conditions: DataTableConditions;
  /** The icon-only "Filter" button with its count (a list pane's head). */
  readonly compact?: boolean;
}): ReactElement {
  const controller = useConditionController(conditions);
  return (
    <div className='contents'>
      <DataTableFilterButton controller={controller} compact={compact} />
      <DataTableFilterChips controller={controller} />
    </div>
  );
}
