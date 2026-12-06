import { CutText } from '#components/cut-text';
import { useTranslation } from '@nocobase/i18n/client';
import { Info } from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { DatePicker } from '#components/date-picker';
import { FieldError, FieldHint } from '#components/overlay';
import { Input } from '#components/ui/input';
import { Switch } from '#components/ui/switch';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';

import { RecordSlot } from '#components/record-frame/slots';
import {
  useRecordPeople,
  useRecordSlots,
} from '#components/record-frame/slots-context';
import { DocDetailSlotContext } from './doc-line-details.js';
import { DOC_INVALID_CLASS } from './field-props.js';

/**
 * The frame every accounting document is drawn in, form and view alike (docs/design/accounting-ui.md, "Làm lại 2",
 * "Khung chứng từ"). It is the pane's own container (`@container/doc`): every width rule below is the pane's width, never
 * the screen's, so the same frame is right in a drawer, expanded, or a page.
 *
 * Four slots in reading order: `top` (the kind picker and the grid of fields), `lines`, `totals`, `after` (the folds).
 * From 64rem the two columns stand side by side and each scrolls on its own (the page's head and tabs stay, the bar stays
 * under both); narrower they sit under the lines,
 * right-aligned and at most 24rem wide. The totals are drawn once, in one place or the other, never twice.
 * `bar` is the sticky bottom bar and `strip` the error strip above everything.
 *
 * The right column also holds, under the totals, the slot the lines' detail panel is drawn into (`DocDetailSlotContext`,
 * `doc-line-details.tsx`): one panel for the one framed line, from 64rem of pane. Under 64rem it is a sheet instead.
 */
export function DocumentFrame(props: DocumentFrameProps): ReactElement {
  const slots = useRecordSlots();
  // `placement='page'` inside a record page that owns the property column: the parts go to the page's places.
  return props.placement === 'page' && slots ? (
    <PageDocumentFrame {...props} />
  ) : (
    <InlineDocumentFrame {...props} />
  );
}

export interface DocumentFrameProps {
  readonly strip?: ReactNode;
  readonly top?: ReactNode;
  readonly lines?: ReactNode;
  readonly totals?: ReactNode;
  readonly after?: ReactNode;
  readonly bar?: ReactNode;
  readonly className?: string;
  readonly totalsWide?: boolean;
  /**
   * `inline` (default): the frame draws its own two columns, as every document has until it moves to the shared frame.
   * `page`: inside a `RecordPage` with `propertyColumn`, `top` goes above the tabs, `totals` into the summary groups, `after`
   * into the rest of the property column, the line panel into the column's detail slot and `bar` under both columns; the
   * frame itself draws only `strip` and `lines`. Outside such a page (a create page) it falls back to `inline`.
   */
  readonly placement?: 'inline' | 'page';
}

/** The frame inside a record page that owns the property column: only the strip and the lines stay in the body. */
function PageDocumentFrame({
  strip,
  top,
  lines,
  totals,
  after,
  bar,
  className,
}: DocumentFrameProps): ReactElement {
  const slots = useRecordSlots();
  const detail = slots?.detail ?? null;
  const scroller = useMemo(
    () => ({ current: detail?.parentElement ?? null }),
    [detail],
  );
  useRevealDetail(detail, scroller);
  return (
    <DocDetailSlotContext.Provider value={detail}>
      <div
        data-slot='document-frame'
        data-placement='page'
        className={cn('@container/doc flex min-w-0 flex-col', className)}
      >
        <RecordSlot name='above'>{top}</RecordSlot>
        <div className='grid min-w-0 gap-4 px-3 py-3 @min-[40rem]/doc:px-6 @min-[40rem]/doc:py-5'>
          {strip}
          {lines}
        </div>
        <RecordSlot name='summary'>{totals}</RecordSlot>
        <RecordSlot name='properties'>{after}</RecordSlot>
        <RecordSlot name='bar'>{bar}</RecordSlot>
      </div>
    </DocDetailSlotContext.Provider>
  );
}

function InlineDocumentFrame({
  strip,
  top,
  lines,
  totals,
  after,
  bar,
  className,
  totalsWide = false,
}: DocumentFrameProps): ReactElement {
  const { t } = useTranslation();
  const people = useRecordPeople();
  const [detailSlot, setDetailSlot] = useState<HTMLElement | null>(null);
  const sideRef = useRef<HTMLDivElement | null>(null);
  useRevealDetail(detailSlot, sideRef);
  const frameRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    // The boxes between the tab and the frame take the tab's height (styles.css, `data-doc-chain`); a screen wraps the frame in
    // boxes of its own at any depth, so they are marked from here rather than named by a selector.
    const marked: HTMLElement[] = [];
    let node = frameRef.current?.parentElement ?? null;
    while (node && node.getAttribute('data-slot') !== 'tabs-content') {
      node.setAttribute('data-doc-chain', '');
      marked.push(node);
      node = node.parentElement;
    }
    return () => {
      for (const box of marked) box.removeAttribute('data-doc-chain');
    };
  }, []);
  return (
    <DocDetailSlotContext.Provider value={detailSlot}>
      <div
        ref={frameRef}
        data-slot='document-frame'
        className={cn(
          '@container/doc flex h-full min-h-full flex-1 flex-col',
          // Narrow, the whole page scrolls: a short document would leave its bar in the middle of the screen. The frame is at least
          // the room under the head and tabs (a container query cannot test the container itself, so no `@max` here; wide, the frame is that tall anyway), so the bar (sticky, last) stands at the foot of the pane (wave 2c, DGL at 390).
          'min-h-[calc(var(--record-viewport-height,100dvh)-var(--record-sticky-height,0px)-0.5rem)]',
          className,
        )}
      >
        {/* From 64rem the frame is as tall as the room the page leaves (its tab content is a flex item of the page's body,
            record-page.tsx), the two columns each scroll on their own and the bar stays under both. Narrower nothing here
            is bounded: the whole page scrolls as one, and the bar sticks to the scroller's foot. */}
        <div className='flex min-h-0 flex-1 flex-col px-3 py-3 @min-[40rem]/doc:px-6 @min-[40rem]/doc:py-5 @min-[64rem]/doc:pb-0'>
          {strip}
          <div
            data-slot='document-body'
            className={cn(
              'grid gap-x-8 gap-y-[22px]',
              // The right column exists only from 64rem of pane.
              '@min-[64rem]/doc:min-h-0 @min-[64rem]/doc:flex-1 @min-[64rem]/doc:grid-cols-[minmax(0,1fr)_20rem] @min-[64rem]/doc:grid-rows-[minmax(0,1fr)]',
            )}
          >
            {/* Narrow, this box is not drawn (`contents`): its blocks are the grid's own, and `order` puts the totals
                between the lines and the folds. Wide it is the left scroll area. The DOM keeps the left column whole
                before the right one, so Tab goes through the fields, then the totals and the panel. */}
            <div
              data-slot='document-main'
              role='group'
              aria-label={t('doc.scrollMain')}
              className='contents @min-[64rem]/doc:-mx-2 @min-[64rem]/doc:-mt-2 @min-[64rem]/doc:flex @min-[64rem]/doc:min-h-0 @min-[64rem]/doc:min-w-0 @min-[64rem]/doc:flex-col @min-[64rem]/doc:gap-y-[22px] @min-[64rem]/doc:overflow-y-auto @min-[64rem]/doc:overscroll-contain @min-[64rem]/doc:px-2 @min-[64rem]/doc:pt-2 @min-[64rem]/doc:pb-5'
            >
              {top ? <div className='min-w-0'>{top}</div> : null}
              {lines ? <div className='min-w-0'>{lines}</div> : null}
              {after ? (
                <div className='order-2 grid min-w-0 content-start gap-3 @min-[64rem]/doc:order-none'>
                  {after}
                </div>
              ) : null}
            </div>
            <div
              ref={sideRef}
              data-slot='document-totals-slot'
              role='group'
              aria-label={t('doc.scrollSide')}
              className={cn(
                'order-1 min-w-0 w-full justify-self-end @min-[64rem]/doc:order-none @min-[64rem]/doc:-mx-2 @min-[64rem]/doc:-mt-2 @min-[64rem]/doc:min-h-0 @min-[64rem]/doc:max-w-none @min-[64rem]/doc:overflow-y-auto @min-[64rem]/doc:overscroll-contain @min-[64rem]/doc:px-2 @min-[64rem]/doc:pt-2 @min-[64rem]/doc:pb-5',
                !totalsWide && 'max-w-[24rem]',
                !totals && !people && 'hidden @min-[64rem]/doc:block',
              )}
            >
              {totals}
              <div
                ref={setDetailSlot}
                data-slot='doc-detail-slot'
                className='empty:hidden'
              />
              {people}
            </div>
          </div>
        </div>
        {bar}
      </div>
    </DocDetailSlotContext.Provider>
  );
}

/**
 * When the lines' detail panel is drawn into the right column (a line was chosen) and its head is out of that column's
 * view, the column scrolls so the head shows. Only on the panel's arrival: moving to another line keeps the scroll
 * where it is. Read once per arrival, never on a scroll.
 */
function useRevealDetail(
  slot: HTMLElement | null,
  side: { readonly current: HTMLElement | null },
): void {
  useEffect(() => {
    if (!slot || typeof MutationObserver === 'undefined') return;
    let frame = 0;
    const reveal = (): void => {
      const column = side.current;
      const panel = slot.firstElementChild;
      if (!column || !panel) return;
      const top = panel.getBoundingClientRect().top;
      const area = column.getBoundingClientRect();
      // Out of view, or its head under the foot of the column: bring the head near the top. No box, no scroll.
      if (area.height === 0 || (top >= area.top && top < area.bottom - 48))
        return;
      const reduce =
        typeof matchMedia === 'function' &&
        matchMedia('(prefers-reduced-motion: reduce)').matches;
      column.scrollTo?.({
        top: column.scrollTop + (top - area.top) - 12,
        behavior: reduce ? 'auto' : 'smooth',
      });
    };
    const observer = new MutationObserver((records) => {
      if (!records.some((record) => record.addedNodes.length > 0)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(reveal);
    });
    observer.observe(slot, { childList: true });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [slot, side]);
}

/**
 * The grid of the head's fields: four parts of a row from 40rem of pane, two below. A field says how many parts it
 * takes (`DocField span`), so "Khách hàng" two parts, the date one, the due date one are a single row.
 */
export function DocGrid({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  return (
    <div
      data-slot='doc-grid'
      className={cn(
        'grid grid-cols-[repeat(2,minmax(0,1fr))] gap-x-4 gap-y-3.5 @min-[40rem]/doc:grid-cols-[repeat(4,minmax(0,1fr))]',
        className,
      )}
    >
      {children}
    </div>
  );
}

const SPAN = {
  1: 'col-span-1',
  2: 'col-span-2',
  // A whole row of the four-part grid, still the two columns of a narrow one.
  4: 'col-span-2 @min-[40rem]/doc:col-span-4',
} as const;

/**
 * One field of the grid: the label, the control, then the error, or else the hint, or the quiet line of what it names
 * (a tax number under the customer). A required field carries a small red star after its label (tooltip "Bắt buộc");
 * an optional field says nothing: there is no "không bắt buộc" anywhere (owner rule, "Làm lại 2"). The star is not the
 * only signal: the error has words. `info` is the label's `i`, for the meaning of a term; `name` lets the error strip
 * scroll to and focus this field.
 */
export function DocField({
  name,
  label,
  required = false,
  info,
  hint,
  sub,
  error,
  span = 1,
  htmlFor,
  trailing,
  view = false,
  children,
  className,
}: {
  readonly name?: string;
  readonly label: ReactNode;
  readonly required?: boolean;
  /**
   * The field is being read, not filled (owner rule, 2026-11-29): no `*` (a record that is only read has nothing left to ask)
   * and no typing hint, whatever the caller passed. The one place the rule lives, so a screen cannot forget it.
   */
  readonly view?: boolean;
  readonly info?: ReactNode;
  readonly hint?: ReactNode;
  readonly sub?: ReactNode;
  readonly error?: ReactNode;
  readonly span?: 1 | 2 | 4;
  /** The control's id, when the label should name it. */
  readonly htmlFor?: string;
  /** A small control at the label's end (the "KH, NCC" party type). */
  readonly trailing?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const generatedId = useId();
  const id = htmlFor ?? generatedId;
  return (
    <div
      data-slot='doc-field'
      data-doc-field={name}
      data-invalid={error ? true : undefined}
      // A label longer than the property column's label track stands above its control (groups.tsx).
      data-long-label={
        typeof label === 'string' && label.length > 14 ? true : undefined
      }
      className={cn(
        'grid grid-cols-[minmax(0,1fr)] min-w-0 content-start gap-1.5',
        SPAN[span],
        className,
      )}
    >
      <div className='flex min-h-5 items-center gap-1 text-[13px] leading-5 font-medium text-secondary-foreground'>
        <label htmlFor={id} className='min-w-0'>
          {typeof label === 'string' ? (
            <CutText text={label} lines={1} />
          ) : (
            label
          )}
        </label>
        {required && !view ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <span
                  data-slot='doc-required'
                  className='cursor-default font-semibold text-destructive'
                />
              }
            >
              <span aria-hidden>*</span>
              <span className='sr-only'>{t('doc.required')}</span>
            </TooltipTrigger>
            <TooltipContent>{t('doc.required')}</TooltipContent>
          </Tooltip>
        ) : null}
        {info ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <span
                  tabIndex={0}
                  className='inline-flex cursor-help text-muted-foreground'
                />
              }
            >
              <Info aria-hidden className='size-3.5' />
              <span className='sr-only'>{info}</span>
            </TooltipTrigger>
            <TooltipContent>{info}</TooltipContent>
          </Tooltip>
        ) : null}
        {trailing ? <span className='ml-auto'>{trailing}</span> : null}
      </div>
      {children}
      {error ? (
        <FieldError id={`${id}-error`}>{error}</FieldError>
      ) : hint && !view ? (
        <FieldHint id={`${id}-hint`}>{hint}</FieldHint>
      ) : null}
      {sub ? (
        <p data-slot='doc-field-sub' className='text-12 text-muted-foreground'>
          {sub}
        </p>
      ) : null}
    </div>
  );
}

/**
 * A switch that lives in a cell of the grid: as tall as a text box, the words beside it, so it never takes a row of its
 * own. A switch tied to one field belongs inside that field's cell.
 */
export function DocSwitchField({
  label,
  checked,
  onCheckedChange,
  span = 1,
  name,
  disabled,
}: {
  readonly label: ReactNode;
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
  readonly span?: 1 | 2 | 4;
  readonly name?: string;
  readonly disabled?: boolean;
}): ReactElement {
  const id = useId();
  return (
    <div
      data-slot='doc-field'
      data-doc-field={name}
      className={cn('flex min-w-0 items-end', SPAN[span])}
    >
      <label
        htmlFor={id}
        className='col-span-2 flex min-h-8 min-w-0 cursor-pointer items-center gap-2 py-0.5 text-sm pointer-coarse:min-h-11'
      >
        <Switch
          id={id}
          checked={checked}
          disabled={disabled}
          onCheckedChange={onCheckedChange}
        />
        <span className='min-w-0'>{label}</span>
      </label>
    </div>
  );
}

/**
 * A kind picker (Bán, Trả hàng, Điều chỉnh tăng; Thu, Chi, Chuyển nội bộ): a segmented control as wide as its words, at
 * the head of the body, not a select stretched over a row.
 */
export function DocKindPicker<Value extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  readonly label: string;
  readonly value: Value;
  readonly options: readonly {
    readonly value: Value;
    readonly label: string;
  }[];
  readonly onChange: (value: Value) => void;
  readonly disabled?: boolean;
}): ReactElement {
  return (
    <div
      role='radiogroup'
      aria-label={label}
      data-slot='doc-kind-picker'
      className='inline-flex w-fit max-w-full gap-0.5 overflow-x-auto rounded-lg bg-muted p-0.5'
    >
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type='button'
            role='radio'
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex h-7 shrink-0 items-center rounded-md px-3 text-[13px] font-medium whitespace-nowrap text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center',
              on && 'bg-card text-foreground shadow-xs',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * A section of the body: one line, 14px bold, with its count and, at the end, one action ("Phím tắt", "Lấy chứng từ
 * còn nợ"). No lead sentence under it and no rule above it (the name of a table is said once, here).
 */
export function DocSection({
  title,
  count,
  action,
  children,
  className,
}: {
  readonly title: ReactNode;
  readonly count?: number;
  readonly action?: ReactNode;
  readonly children?: ReactNode;
  readonly className?: string;
}): ReactElement {
  return (
    <section
      data-slot='doc-section'
      className={cn(
        'grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2.5',
        className,
      )}
    >
      {/* The head wraps: an action wider than the room left (a template picker and a button) drops under the title instead of
          widening the section, which stretched the cards below it past the phone's edge. */}
      <div className='flex min-h-8 flex-wrap items-center gap-x-2 gap-y-2'>
        <h3 className='text-sm font-semibold'>{title}</h3>
        {count !== undefined ? (
          <span className='text-[13px] text-muted-foreground tabular-nums'>
            {count}
          </span>
        ) : null}
        {action ? (
          <div className='ml-auto flex min-w-0 max-w-full flex-wrap items-center gap-2'>
            {action}
          </div>
        ) : null}
      </div>
      {children}
    </section>
  );
}

/**
 * The posting date of a document: a locked day with a padlock at its end, no row of its own for a switch. The padlock
 * unlocks it, as an ordinary day with the time beside it and the focus on the day (the caller sets `set_posting_time`
 * from `onUnlockedChange`); the open padlock puts it back to today, which the caller does when it gets `false`.
 */
export function LockedDate({
  label,
  value,
  onChange,
  unlocked,
  onUnlockedChange,
  time,
  onTimeChange,
  invalid,
  disabled,
  id,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly unlocked: boolean;
  readonly onUnlockedChange: (unlocked: boolean) => void;
  readonly time?: string;
  readonly onTimeChange?: (time: string) => void;
  readonly invalid?: boolean;
  readonly disabled?: boolean;
  readonly id?: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div data-slot='locked-date' className='flex min-w-0 gap-2'>
      <DatePicker
        id={id}
        label={label}
        value={value}
        onChange={onChange}
        clearable={false}
        disabled={disabled}
        lockable
        locked={!unlocked}
        onLockedChange={(locked) => onUnlockedChange(!locked)}
        unlockLabel={t('doc.lock.edit')}
        relockLabel={t('doc.lock.relock')}
        className={cn('min-w-0 flex-1', invalid && DOC_INVALID_CLASS)}
      />
      {unlocked ? (
        <Input
          type='time'
          aria-label={t('doc.lock.time')}
          value={time ?? ''}
          disabled={disabled}
          onChange={(event) => onTimeChange?.(event.target.value)}
          className='w-28 shrink-0 tabular-nums'
        />
      ) : null}
    </div>
  );
}
