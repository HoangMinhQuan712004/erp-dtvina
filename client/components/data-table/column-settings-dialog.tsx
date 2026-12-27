import { useEverOpen } from '#hooks/use-ever-open';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { Columns3, GripVerticalIcon } from 'lucide-react';
import { useId, useState, type ReactElement, type ReactNode } from 'react';

import {
  FormDialog,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';

import {
  clampWidth,
  MAX_COLUMN_WIDTH,
  MIN_COLUMN_WIDTH,
  type ResolvedColumns,
} from './column-settings.js';

interface Draft {
  readonly order: readonly string[];
  readonly hidden: ReadonlySet<string>;
  readonly pinned: ReadonlySet<string>;
  /** Typed widths, kept as text while typing; empty keeps the code's width. */
  readonly widths: Readonly<Record<string, string>>;
}

function ColumnRow({
  id,
  label,
  draft,
  canHide,
  pinnable,
  onChange,
}: {
  readonly id: string;
  readonly label: ReactNode;
  readonly draft: Draft;
  readonly canHide: boolean;
  readonly pinnable: boolean;
  readonly onChange: (next: Draft) => void;
}): ReactElement {
  const { t } = useTranslation();
  const showId = useId();
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  const toggle = (set: ReadonlySet<string>, on: boolean) => {
    const next = new Set(set);
    if (on) next.add(id);
    else next.delete(id);
    return next;
  };
  const width = draft.widths[id] ?? '';
  const invalid =
    width !== '' &&
    (!/^\d+$/u.test(width) ||
      Number(width) < MIN_COLUMN_WIDTH ||
      Number(width) > MAX_COLUMN_WIDTH);
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-dragging={isDragging || undefined}
      className={cn(
        'grid items-center gap-3 rounded-md px-1 py-1.5 data-dragging:relative data-dragging:z-10 data-dragging:bg-card data-dragging:shadow-md',
        pinnable
          ? 'grid-cols-[auto_auto_1fr_6rem_auto]'
          : 'grid-cols-[auto_auto_1fr_6rem]',
      )}
    >
      <button
        type='button'
        className='flex size-7 cursor-grab items-center justify-center rounded-md text-muted-foreground hover:bg-(--hover) active:cursor-grabbing'
        aria-label={t('dataTable.columns.move', {
          defaultValue: 'Move column',
        })}
        {...attributes}
        {...listeners}
      >
        <GripVerticalIcon className='size-4' />
      </button>
      <Checkbox
        id={showId}
        checked={!draft.hidden.has(id)}
        disabled={!canHide}
        aria-label={t('dataTable.columns.show', {
          defaultValue: 'Show column',
        })}
        onCheckedChange={(checked) =>
          onChange({ ...draft, hidden: toggle(draft.hidden, !checked) })
        }
      />
      {/* The name ticks the box too: a 16px square is a small thing to hit. */}
      <label
        htmlFor={showId}
        className={cn(
          'truncate py-1.5 text-sm select-none pointer-coarse:py-3',
          canHide && 'cursor-pointer',
        )}
      >
        {label}
      </label>
      <Input
        inputMode='numeric'
        value={width}
        placeholder={t('dataTable.columns.auto', { defaultValue: 'Auto' })}
        aria-label={t('dataTable.columns.width', { defaultValue: 'Width' })}
        aria-invalid={invalid || undefined}
        onChange={(event) =>
          onChange({
            ...draft,
            widths: { ...draft.widths, [id]: event.target.value.trim() },
          })
        }
      />
      {pinnable ? (
        <label className='flex items-center gap-2 text-sm'>
          <Checkbox
            checked={draft.pinned.has(id)}
            onCheckedChange={(checked) =>
              onChange({ ...draft, pinned: toggle(draft.pinned, checked) })
            }
          />
          {t('dataTable.columns.pin', { defaultValue: 'Pin' })}
        </label>
      ) : null}
    </li>
  );
}

/**
 * "Column settings" behind the gear at the end of the header row (docs/design/table.md, item 4): one row per column
 * with a drag handle that the keyboard moves too (Space, arrows, Space), show or hide, width, pin; then "Reset to
 * default" and "Update". Nothing changes until Update.
 */
export function ColumnSettingsDialog(
  props: Parameters<typeof ColumnSettingsPanel>[0],
): ReactElement | null {
  // Not built before it is first asked for: every table and every block of lines holds one.
  return useEverOpen(props.open) ? <ColumnSettingsPanel {...props} /> : null;
}

function ColumnSettingsPanel({
  open,
  onOpenChange,
  resolved,
  measured = {},
  labelOf,
  canHide,
  pinnable = true,
  description,
  onUpdate,
  onReset,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly resolved: ResolvedColumns;
  /**
   * The width each column has on screen, for columns without a saved one. Shown in the width box so every column
   * has a number (owner's request, 2026-11-21); kept out of the saved settings unless it is changed here.
   */
  readonly measured?: Readonly<Record<string, number>>;
  readonly labelOf: (id: string) => ReactNode;
  readonly canHide: (id: string) => boolean;
  /** Whether a column can be pinned while scrolling; a line table has no pinned columns. */
  readonly pinnable?: boolean;
  /** The footer's line, when the default one (which mentions pinning) does not fit the table. */
  readonly description?: string;
  readonly onUpdate: (next: ResolvedColumns) => void;
  readonly onReset: () => void;
}): ReactElement {
  const { t } = useTranslation();
  // A column measured narrower than the box allows (a 53px "Nợ") is shown at the narrowest the box accepts, so the box never
  // opens with an error the person did not cause; a width left as shown stays unsaved (see `update`).
  const shownOf = (id: string): number | undefined =>
    measured[id] === undefined
      ? undefined
      : Math.min(MAX_COLUMN_WIDTH, Math.max(MIN_COLUMN_WIDTH, measured[id]));
  const initial = (): Draft => ({
    order: resolved.order,
    hidden: resolved.hidden,
    pinned: resolved.pinned,
    widths: Object.fromEntries(
      resolved.order.flatMap((id) => {
        const width = resolved.widths[id] ?? shownOf(id);
        return width === undefined ? [] : [[id, String(Math.round(width))]];
      }),
    ),
  });
  const [draft, setDraft] = useState<{ open: boolean; value: Draft }>(() => ({
    open,
    value: initial(),
  }));
  // Each opening starts from the table as it is now. A closed dialog follows the table too: a host may drop a column
  // while it is closed (the audit trail drops Module once a module is chosen), and a stale draft would name it.
  const stale =
    draft.open !== open || (!open && draft.value.order !== resolved.order);
  const value = stale ? initial() : draft.value;
  if (stale) setDraft({ open, value });
  const change = (next: Draft) => setDraft({ open, value: next });
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = value.order.indexOf(String(active.id));
    const to = value.order.indexOf(String(over.id));
    change({ ...value, order: arrayMove([...value.order], from, to) });
  };
  const invalid = Object.values(value.widths).some(
    (width) =>
      width !== '' &&
      (!/^\d+$/u.test(width) ||
        Number(width) < MIN_COLUMN_WIDTH ||
        Number(width) > MAX_COLUMN_WIDTH),
  );
  const update = () => {
    const widths: Record<string, number> = {};
    for (const [id, width] of Object.entries(value.widths)) {
      if (width === '') continue;
      // A width left as measured stays unsaved, so the column keeps following its content.
      const shown = shownOf(id);
      if (
        resolved.widths[id] === undefined &&
        shown !== undefined &&
        width === String(Math.round(shown))
      )
        continue;
      widths[id] = clampWidth(Number(width));
    }
    onUpdate({
      order: value.order,
      hidden: value.hidden,
      pinned: value.pinned,
      widths,
    });
    onOpenChange(false);
  };
  return (
    <FormDialog
      open={open}
      onClose={() => onOpenChange(false)}
      size='lg'
      header={
        <OverlayHeader
          lead={<TileLead icon={Columns3} tone='slate' />}
          title={t('dataTable.columns.title', {
            defaultValue: 'Column settings',
          })}
        />
      }
      footer={
        <OverlayFooter
          cleanText={
            description ??
            t('dataTable.columns.description', {
              defaultValue:
                'Drag to reorder, choose which columns show, their width and which stay pinned while scrolling.',
            })
          }
          errorCount={invalid ? 1 : 0}
          extra={
            <Button
              variant='link'
              className='h-auto w-fit justify-start p-0 pointer-coarse:min-h-11'
              onClick={() => {
                onReset();
                onOpenChange(false);
              }}
            >
              {t('dataTable.columns.reset', {
                defaultValue: 'Reset to default',
              })}
            </Button>
          }
          primary={{
            label: t('dataTable.columns.update', { defaultValue: 'Update' }),
            disabled: invalid,
            onClick: update,
          }}
        />
      }
    >
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[restrictToVerticalAxis]}
        onDragEnd={onDragEnd}
      >
        <SortableContext
          items={[...value.order]}
          strategy={verticalListSortingStrategy}
        >
          <ul className='flex max-h-[60vh] flex-col gap-0.5 overflow-y-auto'>
            {value.order.map((id) => (
              <ColumnRow
                key={id}
                id={id}
                label={labelOf(id)}
                draft={value}
                canHide={canHide(id)}
                pinnable={pinnable}
                onChange={change}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      {invalid ? (
        <p role='alert' className='text-sm text-destructive'>
          {t('dataTable.columns.invalidWidth', {
            defaultValue: 'Widths are whole numbers from {{min}} to {{max}}.',
            min: MIN_COLUMN_WIDTH,
            max: MAX_COLUMN_WIDTH,
          })}
        </p>
      ) : null}
    </FormDialog>
  );
}
