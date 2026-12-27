import { useEverOpen } from '#hooks/use-ever-open';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  X,
} from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#components/ui/alert-dialog';
import { Button } from '#components/ui/button';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import {
  Dialog,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '#components/ui/dialog';
import { Kbd } from '#components/ui/kbd';
import { Sheet, SheetContent, SheetTitle } from '#components/ui/sheet';

/* eslint-disable react-refresh/only-export-components -- the slot context, its plan and its parts are one unit */

/**
 * What a line's details are (docs/design/line-details.md, .agents/rules/line-details.md): the fields of a line that are not
 * in a column of the table. A table declares them per line, cell by cell, and `planDetails` picks how they show:
 *
 * - `edit`: an input on a draft; `afterSubmit`: an input on an approved document (`allow_on_submit`); `info`: text;
 *   `error`: the text of a background job's failure (one short red line under the name, "Xem đầy đủ" opens it whole).
 * - nothing, or only empty text: no button, no click target;
 * - text only, 1 to 3 with a value: a sub-line under the line's name cell, always shown (a table being edited has none:
 *   the texts are the panel's "Thông tin");
 * - at least one input, or 4 or more texts: the detail panel (right column from 64rem of pane, a sheet below).
 */
export type DocDetailKind = 'edit' | 'afterSubmit' | 'info' | 'error';

export interface DocDetail {
  readonly key: string;
  /** The field's name: the sub-line's label and the panel's. */
  readonly label: string;
  readonly kind: DocDetailKind;
  /** `edit` and `afterSubmit`: the labelled control (a `DocField`) as the form draws it. */
  readonly node?: ReactNode;
  /** `info`: what it says. A detail with an empty value is not counted and not drawn. */
  readonly value?: ReactNode;
  /** `edit`: the group it stands in ("Tài khoản và thuế"); without it the group is "Sửa được". */
  readonly group?: string;
  /** `edit`: a long text that takes the whole row of its group, not half. */
  readonly wide?: boolean;
  /** `afterSubmit`: typed and not yet saved; the line shows "Đã sửa". */
  readonly changed?: boolean;
}

export interface DocDetailsPlan {
  /** The texts that stand under the name cell. */
  readonly sub: readonly DocDetail[];
  /** The inputs, as groups in order. */
  readonly groups: readonly {
    readonly title: string | null;
    readonly kind: DocDetailKind;
    readonly items: readonly DocDetail[];
  }[];
  /** The texts the panel reads (4 or more texts). */
  readonly info: readonly DocDetail[];
  /** A job's failure texts. */
  readonly errors: readonly DocDetail[];
  /** The line opens a panel. */
  readonly panel: boolean;
  /** A field of it holds a value not saved yet. */
  readonly changed: boolean;
}

export const SUBLINE_MAX = 3;

const UUID_TEXT =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/iu;
const LOCALE_KEY = /^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9_]+){3,}$/u;

/**
 * Text that is a stored id or an untranslated key ("accounting.journalEntry.options.referenceType.asset", "2fa5c581-e444-…")
 * says nothing to a reader: a detail whose text is one is left out, as an empty one is (owner 2026-12-05, a journal line's
 * sub-line printed both). The cell that made it should have asked for the words; `tests/client/doc-line-details-words.test.tsx`
 * holds the locales and the places that name a stored id.
 */
export const looksRaw = (value: ReactNode): boolean =>
  typeof value === 'string' &&
  (UUID_TEXT.test(value) || LOCALE_KEY.test(value.trim()));

const filled = (value: ReactNode): boolean =>
  value !== null &&
  value !== undefined &&
  value !== false &&
  value !== '' &&
  !(Array.isArray(value) && value.length === 0);

/**
 * The pure choice of how a line's details show; a test reads it. `editing` is a table whose cells are inputs: its rows
 * never carry a sub-line (owner 2026-12-05, a line of the item's group under the picker lifted the picker off the row's
 * other inputs), so every text goes to the panel's "Thông tin" however few they are.
 */
export function planDetails(
  details: readonly DocDetail[] | null | undefined,
  options?: { readonly editing?: boolean },
): DocDetailsPlan {
  const seen = new Set<string>();
  // An input already shows its own value, so a text with the same key is not said again beside it.
  const inputKeys = new Set(
    (details ?? [])
      .filter((item) => item.kind === 'edit' || item.kind === 'afterSubmit')
      .map((item) => item.key),
  );
  const all = (details ?? []).filter((item) => {
    if (item.kind === 'info' && inputKeys.has(item.key)) return false;
    if (item.kind === 'info' || item.kind === 'error') {
      // A text said twice (a column both the type's read list and the after-approval cells name) shows once.
      const id = `${item.kind}:${item.key}`;
      if (!filled(item.value) || looksRaw(item.value) || seen.has(id))
        return false;
      seen.add(id);
    }
    return true;
  });
  const inputs = all.filter(
    (item) => item.kind === 'edit' || item.kind === 'afterSubmit',
  );
  const texts = all.filter((item) => item.kind === 'info');
  const errors = all.filter((item) => item.kind === 'error');
  const asSub = !options?.editing && texts.length <= SUBLINE_MAX;
  const sub = asSub ? texts : [];
  const info = asSub ? [] : texts;
  const groups: DocDetailsPlan['groups'][number][] = [];
  for (const item of inputs) {
    const title = item.kind === 'edit' ? (item.group ?? null) : null;
    const last = groups[groups.length - 1];
    if (last && last.kind === item.kind && last.title === title)
      (last.items as DocDetail[]).push(item);
    else groups.push({ title, kind: item.kind, items: [item] });
  }
  return {
    sub,
    groups,
    info,
    errors,
    panel: inputs.length > 0 || info.length > 0 || errors.length > 0,
    changed: all.some((item) => item.changed),
  };
}

/**
 * What the popup's foot offers on an approved document (owner 2026-12-07: "Cập nhật" shows in the popup's foot as well as in the bar
 * when a field there changed). `AllowOnSubmitProvider` fills it; it is the bar's own save, never a second flow. `null` on a draft.
 */
export interface DocDetailUpdate {
  readonly label: string;
  readonly dirty: boolean;
  readonly saving: boolean;
  readonly problem: string;
  readonly onUpdate: () => void;
}
export const DocDetailUpdateContext = createContext<DocDetailUpdate | null>(
  null,
);

/** The small muted line under a line's name: "Đối ứng: 3388 Phải trả, phải nộp khác". */
export function DocSubline({
  items,
}: {
  readonly items: readonly DocDetail[];
}): ReactElement | null {
  if (!items.length) return null;
  return (
    <span
      data-slot='doc-subline'
      className='mt-0.5 flex min-w-0 flex-wrap gap-x-3 gap-y-0.5 text-xs leading-4 font-normal text-muted-foreground'
    >
      {items.map((item) => (
        <span
          key={item.key}
          className='min-w-0 break-words [overflow-wrap:anywhere]'
        >
          {item.label ? `${item.label}: ` : ''}
          {item.value}
        </span>
      ))}
    </span>
  );
}

/**
 * No scroll lock (it changes the body's style and the record is styled again): the backdrop and the popup's own head and foot
 * swallow the wheel and the touch drag instead, so the record behind does not move. The popup's body keeps its own scroll
 * (`overscroll-contain`). Native listeners, because React's are passive and cannot `preventDefault`; module-level functions, so
 * the ref is the same on every render.
 */
const swallowScroll =
  (inPopup: boolean) =>
  (node: HTMLElement | null): (() => void) | void => {
    if (!node) return;
    const stop = (event: Event): void => {
      const target = event.target as HTMLElement | null;
      if (inPopup && target?.closest('[data-slot=doc-line-details-body]'))
        return;
      if (event.cancelable) event.preventDefault();
    };
    node.addEventListener('wheel', stop, { passive: false });
    node.addEventListener('touchmove', stop, { passive: false });
    return () => {
      node.removeEventListener('wheel', stop);
      node.removeEventListener('touchmove', stop);
    };
  };
const stopBackdropScroll = swallowScroll(false);
const stopPopupScroll = swallowScroll(true);

/** Whether the screen (not the pane) is `px` wide or more, kept up to date. */
function useScreenMin(px: number): boolean {
  return useSyncExternalStore(
    (notify) => {
      if (typeof window.matchMedia !== 'function') return () => undefined;
      const query = window.matchMedia(`(min-width: ${px}px)`);
      query.addEventListener('change', notify);
      return () => query.removeEventListener('change', notify);
    },
    () =>
      typeof window.matchMedia === 'function' &&
      window.matchMedia(`(min-width: ${px}px)`).matches,
    () => true,
  );
}

export interface DocDetailsHostProps {
  readonly plan: DocDetailsPlan;
  /** "Dòng 1 của 2". */
  readonly position: string;
  /** The region's name: "Chi tiết dòng 1". */
  readonly regionLabel: string;
  /** The line's name. */
  readonly title: string;
  readonly hasPrev: boolean;
  readonly hasNext: boolean;
  readonly onMove: (step: -1 | 1) => void;
  /** Close: asks first while a field is changed (`discard` is then offered). */
  readonly onClose: () => void;
  /** Drop what is typed in this line's after-approval fields. */
  readonly onDiscard?: () => void;
  /** Copy the line (a draft's table). */
  readonly onDuplicate?: () => void;
  /** An approved document whose line fields this person may not change. */
  readonly locked?: boolean;
  /** The server's sentence for this line, as a box at the top of the panel. */
  readonly error?: string;
  /** Focus the first input once drawn (Enter on the line). */
  readonly focusFirst?: boolean;
  readonly onFocused?: () => void;
  /** The line's own cell the focus goes back to on close. */
  readonly returnTo?: () => void;
}

/**
 * The detail panel of the one selected line, drawn once, as a popup over the record (owner 2026-12-07, line-details.md): a centred
 * `Dialog` 40rem wide from 640px of screen, a bottom `Sheet` under it. It is a portal, so it does not depend on where the frame
 * scrolls. Switching line changes its data only.
 */
export function DocDetailsHost(
  props: DocDetailsHostProps,
): ReactElement | null {
  const { t } = useTranslation();
  const { plan, onClose, onDiscard, returnTo } = props;
  const [asking, setAsking] = useState(false);
  const askBuilt = useEverOpen(asking);
  const bottom = !useScreenMin(640);
  const update = useContext(DocDetailUpdateContext);

  const requestClose = (): void => {
    if (plan.changed && onDiscard) setAsking(true);
    else {
      onClose();
      returnTo?.();
    }
  };
  const finish = (): void => {
    onClose();
    returnTo?.();
  };

  const ask = !askBuilt ? null : (
    <AlertDialog open={asking} onOpenChange={setAsking}>
      <AlertDialogContent size='sm'>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('doc.details.discardTitle')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('doc.details.discardText')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('doc.details.keep')}</AlertDialogCancel>
          <AlertDialogAction
            variant='destructive'
            onClick={() => {
              onDiscard?.();
              setAsking(false);
              finish();
            }}
          >
            {t('doc.details.discard')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  const body = (
    <PanelBody
      {...props}
      sheet={bottom}
      grab={bottom}
      update={update}
      onRequestClose={requestClose}
      onDone={finish}
    />
  );
  if (bottom)
    return (
      <>
        <Sheet
          open
          onOpenChange={(next) => {
            if (!next) requestClose();
          }}
        >
          <SheetContent
            side='bottom'
            showCloseButton={false}
            initialFocus={false}
            // The phone picker opened from a cell of this sheet hides it while it is open (styles.css), never a sheet on a sheet.
            data-doc-detail-sheet=''
            className='max-h-[85dvh] gap-0 rounded-t-2xl p-0'
          >
            <SheetTitle className='sr-only'>{props.title}</SheetTitle>
            {body}
          </SheetContent>
        </Sheet>
        {ask}
      </>
    );
  return (
    <>
      <Dialog
        open
        // Focus stays inside, but no scroll lock and no `inert` on the record behind: both make the browser style and lay out
        // the whole record again inside the click's frame (measured 2026-12-07 at CPU x4). The backdrop still takes the clicks.
        modal='trap-focus'
        onOpenChange={(next) => {
          if (!next) requestClose();
        }}
      >
        {/* The shell of `DialogContent` composed by hand: its zoom/fade and the blur of its backdrop cost this popup 150 ms
            at CPU x4 (owner 2026-12-07: not slower than the old right column), so it opens in the frame of the click. The
            backdrop is still rendered, so the layer below takes no taps while it is open. */}
        <DialogPortal>
          <DialogOverlay
            ref={stopBackdropScroll}
            forceRender
            className='duration-0 data-open:animate-none data-closed:animate-none supports-backdrop-filter:backdrop-blur-none'
          />
          <DialogPrimitive.Popup
            ref={stopPopupScroll}
            data-slot='dialog-content'
            initialFocus={false}
            data-doc-detail-popup=''
            className='fixed top-1/2 left-1/2 z-50 flex max-h-[85dvh] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-0 overflow-hidden rounded-xl bg-popover p-0 text-sm text-popover-foreground ring-1 ring-foreground/10 outline-none sm:max-w-[40rem]'
          >
            <DialogTitle className='sr-only'>{props.title}</DialogTitle>
            {body}
          </DialogPrimitive.Popup>
        </DialogPortal>
      </Dialog>
      {ask}
    </>
  );
}

function PanelBody({
  plan,
  position,
  regionLabel,
  title,
  hasPrev,
  hasNext,
  onMove,
  onDuplicate,
  locked,
  error,
  focusFirst,
  onFocused,
  sheet,
  grab,
  onRequestClose,
  onDone,
  update,
}: DocDetailsHostProps & {
  readonly sheet: boolean;
  readonly grab?: boolean;
  readonly update: DocDetailUpdate | null;
  readonly onRequestClose: () => void;
  readonly onDone?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const regionRef = useRef<HTMLElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  // A popup takes the cursor into its first input when it opens, and when a line is chosen with Enter; a phone's sheet only on Enter
  // (no keyboard popping up on open).
  const popup = !sheet;
  // The popup's frame (head, foot) is drawn in the click's frame and its fields in the next one: mounting some thirty inputs and
  // pickers is most of the open time at CPU x4 (measured 2026-12-07). A sheet and a line move keep what is drawn.
  const [drawn, setDrawn] = useState(!popup);
  useEffect(() => {
    if (drawn) return;
    const frame = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(frame);
  }, [drawn]);
  useEffect(() => {
    if (!popup || !drawn) return;
    // Only when it opens: moving to another line leaves the cursor where the person put it (the line's number, the arrows).
    // After the first paint, not in it: `focus()` of a modal's field made the browser lay the whole record out again inside
    // the click's frame (435 ms of the 390 ms-at-CPU-x4 open, measured 2026-12-07).
    let timer = 0;
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        const region = regionRef.current;
        // The person already put the cursor somewhere in the popup: leave it there.
        if (
          region?.contains(document.activeElement) &&
          document.activeElement !== region
        )
          return;
        bodyRef.current
          ?.querySelector<HTMLElement>(
            'input:not([disabled]),select,textarea,[role="combobox"],button',
          )
          ?.focus({ preventScroll: true });
      }, 0);
    });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [popup, drawn]);
  useEffect(() => {
    if (!focusFirst) return;
    const input = bodyRef.current?.querySelector<HTMLElement>(
      'input:not([disabled]),select,textarea,[role="combobox"],button',
    );
    input?.focus({ preventScroll: true });
    onFocused?.();
  }, [focusFirst, onFocused, position]);

  // A line with an error: the first invalid field takes the cursor.
  useEffect(() => {
    if (!error || !drawn) return;
    bodyRef.current
      ?.querySelector<HTMLElement>(
        '[data-invalid="true"] :is(input,select,textarea,[role="combobox"])',
      )
      ?.focus({ preventScroll: true });
  }, [error, position, drawn]);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault();
      event.stopPropagation();
      onRequestClose();
      return;
    }
    const target = event.target as HTMLElement;
    const onHead =
      target === regionRef.current || target.closest('[data-doc-details-head]');
    if (onHead && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      if (step === 1 ? hasNext : hasPrev) onMove(step);
    }
  };

  // The grab handle of a bottom sheet: a pull down by more than 72px closes it.
  const pullRef = useRef<number | null>(null);
  const onGrabDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    pullRef.current = event.clientY;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const onGrabUp = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (pullRef.current !== null && event.clientY - pullRef.current > 72)
      onRequestClose();
    pullRef.current = null;
  };

  const nothing =
    plan.groups.length === 0 &&
    plan.info.length === 0 &&
    plan.errors.length === 0 &&
    !error &&
    !locked;
  return (
    <section
      ref={regionRef}
      role='region'
      aria-label={regionLabel}
      data-slot='doc-line-details'
      data-sheet={sheet || undefined}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className={cn(
        // `@container/popup`: two columns of fields from 36rem of the popup's own width, one below.
        '@container/popup flex min-h-0 flex-1 flex-col bg-popover text-sm outline-none',
        sheet && 'h-full max-h-[85dvh]',
      )}
    >
      {grab ? (
        <div
          data-doc-grab
          className='flex h-6 shrink-0 touch-none items-center justify-center'
          onPointerDown={onGrabDown}
          onPointerUp={onGrabUp}
        >
          <span className='h-1 w-10 rounded-full bg-muted-foreground/30' />
        </div>
      ) : null}
      <header
        data-doc-details-head
        className='flex shrink-0 items-start gap-2 border-b px-4 py-3'
      >
        <div className='min-w-0 flex-1'>
          <p className='text-xs text-muted-foreground'>{position}</p>
          {/* The line's name whole: it wraps, never "…" (record-layout rule 22). */}
          <p className='font-semibold break-words [overflow-wrap:anywhere]'>
            {title}
          </p>
        </div>
        {onDuplicate ? (
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            aria-label={t('doc.lines.duplicate')}
            className='size-7 pointer-coarse:size-11'
            onClick={onDuplicate}
          >
            <Copy />
          </Button>
        ) : null}
        <Button
          type='button'
          variant='ghost'
          size='icon-sm'
          aria-label={t('doc.details.prev')}
          disabled={!hasPrev}
          className='size-7 pointer-coarse:size-11'
          onClick={() => onMove(-1)}
        >
          {sheet && grab ? <ChevronLeft /> : <ChevronUp />}
        </Button>
        <Button
          type='button'
          variant='ghost'
          size='icon-sm'
          aria-label={t('doc.details.next')}
          disabled={!hasNext}
          className='size-7 pointer-coarse:size-11'
          onClick={() => onMove(1)}
        >
          {sheet && grab ? <ChevronRight /> : <ChevronDown />}
        </Button>
        <Button
          type='button'
          variant='ghost'
          size='icon-sm'
          aria-label={t('doc.details.close')}
          className='size-7 pointer-coarse:size-11'
          onClick={onRequestClose}
        >
          <X />
        </Button>
      </header>
      <div
        ref={bodyRef}
        data-slot='doc-line-details-body'
        // Head and foot are fixed; the body scrolls (a popup and a bottom sheet are both their own scroll area).
        className={cn(
          'grid min-h-0 flex-1 content-start gap-4 overflow-y-auto overscroll-contain p-4',
          !drawn && 'min-h-56',
        )}
      >
        {error ? (
          <p
            role='alert'
            data-slot='doc-line-details-error'
            className='rounded-lg border border-destructive/60 bg-destructive/5 px-3 py-2 text-sm break-words text-destructive'
          >
            {error}
          </p>
        ) : null}
        {update?.problem ? (
          <p
            role='alert'
            data-slot='doc-line-details-error'
            className='rounded-lg border border-destructive/60 bg-destructive/5 px-3 py-2 text-sm break-words text-destructive'
          >
            {update.problem}
          </p>
        ) : null}
        {plan.errors.length ? (
          <fieldset
            data-slot='doc-details-group'
            data-kind='error'
            className='grid min-w-0 gap-2 border-0 p-0'
          >
            <legend className='mb-2 p-0 text-xs font-medium text-muted-foreground'>
              {t('doc.details.failure')}
            </legend>
            {plan.errors.map((item) => (
              <pre
                key={item.key}
                data-slot='doc-detail-failure'
                className={cn(
                  'overflow-x-auto rounded-lg border border-destructive/60 bg-destructive/5 p-3 text-xs break-words whitespace-pre-wrap text-destructive',
                  'max-h-[50dvh] overflow-y-auto',
                )}
              >
                {item.value}
              </pre>
            ))}
          </fieldset>
        ) : null}
        {(drawn ? plan.groups : []).map((group) => (
          <fieldset
            key={`${group.kind}-${group.title ?? ''}-${group.items[0]?.key ?? ''}`}
            data-slot='doc-details-group'
            data-kind={group.kind}
            className='grid min-w-0 gap-3 border-0 p-0'
          >
            <legend className='mb-2 p-0 text-xs font-medium text-muted-foreground'>
              {group.title ??
                t(
                  group.kind === 'afterSubmit'
                    ? 'doc.details.afterSubmit'
                    : 'doc.details.editable',
                )}
            </legend>
            <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 @min-[36rem]/popup:grid-cols-2'>
              {group.items.map((item) => (
                <div
                  key={item.key}
                  className={cn(
                    'min-w-0',
                    item.wide && '@min-[36rem]/popup:col-span-2',
                  )}
                >
                  {item.node}
                </div>
              ))}
            </div>
          </fieldset>
        ))}
        {drawn && plan.info.length ? (
          <fieldset
            data-slot='doc-details-group'
            data-kind='info'
            className='grid min-w-0 gap-3 border-0 p-0'
          >
            <legend className='mb-2 p-0 text-xs font-medium text-muted-foreground'>
              {t('doc.details.info')}
            </legend>
            <dl className='grid gap-3 @min-[36rem]/popup:grid-cols-2 @min-[36rem]/popup:gap-x-4'>
              {plan.info.map((item) => (
                <div key={item.key} className='min-w-0'>
                  <dt className='text-xs text-muted-foreground'>
                    {item.label}
                  </dt>
                  <dd className='text-sm break-words'>{item.value}</dd>
                </div>
              ))}
            </dl>
          </fieldset>
        ) : null}
        {locked ? (
          <p
            data-slot='doc-details-locked'
            className='text-xs text-muted-foreground'
          >
            {t('doc.details.locked')}
          </p>
        ) : null}
        {nothing ? (
          <p className='text-xs text-muted-foreground'>
            {t('doc.details.empty')}
          </p>
        ) : null}
      </div>
      <footer
        data-slot='doc-line-details-foot'
        className='flex shrink-0 items-center justify-end gap-2 border-t px-4 py-3'
      >
        {update?.dirty ? (
          <Button
            type='button'
            disabled={update.saving}
            className='pointer-coarse:h-11'
            onClick={update.onUpdate}
          >
            {update.label}
          </Button>
        ) : null}
        <Button
          type='button'
          variant={update?.dirty ? 'outline' : 'default'}
          className='pointer-coarse:h-11'
          onClick={onDone}
        >
          {t('doc.details.done')}
          <Kbd className='pointer-coarse:hidden'>Esc</Kbd>
        </Button>
      </footer>
    </section>
  );
}
