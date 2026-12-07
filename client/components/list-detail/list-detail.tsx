import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '#components/ui/sheet';

import {
  ListDetailContext,
  useListDetailWidth,
  type ListDetailState,
} from './layout.js';

/** Whether a key press lands where `/` is typed text rather than the search shortcut. */
function typingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.closest('[role="combobox"],[role="textbox"]') !== null
  );
}

const SEARCH = '[data-list-detail-search] input';

/**
 * A list a person may widen by dragging its edge (organization-ui.md, mục 9: the tree of Tổ chức, 240–440px). The
 * width is a per-viewer convenience kept in this browser under `storageKey`; a browser that refuses storage simply
 * starts from the default each time.
 */
export interface ResizableList {
  /** Where the width is kept, such as "org.tree". */
  readonly storageKey: string;
  readonly min?: number;
  readonly max?: number;
  /** The width before the person drags; the pattern's 272px when left out. */
  readonly initial?: number;
  /** The handle's accessible name, such as "Độ rộng cây đơn vị". */
  readonly label: string;
}

const RESIZE_STEP = 16;

function readWidth(key: string): number | undefined {
  try {
    const value = Number(window.localStorage.getItem(`list-detail:${key}`));
    return Number.isFinite(value) && value > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

function writeWidth(key: string, width: number) {
  try {
    window.localStorage.setItem(`list-detail:${key}`, String(width));
  } catch {
    // Storage refused (private window, blocked site data): the width lasts until the page closes.
  }
}

/** The width of a resizable list and the handlers of its edge. */
function useListWidth(resizable: ResizableList | undefined) {
  const min = resizable?.min ?? 240;
  const max = resizable?.max ?? 440;
  const key = resizable?.storageKey;
  const clamp = useCallback(
    (value: number) => Math.round(Math.min(max, Math.max(min, value))),
    [min, max],
  );
  const [width, setWidth] = useState<number>(() =>
    clamp((key ? readWidth(key) : undefined) ?? resizable?.initial ?? 272),
  );
  const commit = useCallback(
    (value: number) => {
      const next = clamp(value);
      setWidth(next);
      if (key) writeWidth(key, next);
    },
    [clamp, key],
  );
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const start = width;
    const handle = event.currentTarget;
    handle.setPointerCapture?.(event.pointerId);
    let last = start;
    const move = (next: PointerEvent) => {
      last = clamp(start + next.clientX - startX);
      setWidth(last);
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      commit(last);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const next =
      event.key === 'ArrowLeft'
        ? width - RESIZE_STEP
        : event.key === 'ArrowRight'
          ? width + RESIZE_STEP
          : event.key === 'Home'
            ? min
            : event.key === 'End'
              ? max
              : undefined;
    if (next === undefined) return;
    event.preventDefault();
    commit(next);
  };
  return { width, min, max, onPointerDown, onKeyDown };
}

/**
 * The list-and-detail workspace of a settings module (docs/design/roles-page-ui.md, mục 4): as tall as the shell's
 * content area, so the page never scrolls as a whole and each pane scrolls on its own. From 1024px the list stands on
 * the left (272px, 240px below 1280px); below 1024px, or with `listHidden` (a detail that needs the whole width, such
 * as the permission grid), the list opens in a sheet from the detail header's switcher: from the left on a tablet,
 * from the bottom on a phone. "/" moves into the search of the pane in use (the detail's toolbar first). With
 * `resizableList` the inline list has a handle on its edge that drags (or ←/→ when focused) its width within bounds,
 * kept for the next visit; without it the widths above stay as they are.
 */
export function ListDetail({
  list,
  listLabel,
  listHidden = false,
  resizableList,
  children,
  className,
}: {
  /** The `ListPane`. */
  readonly list: ReactNode;
  /** Names the list's sheet, such as "Vai trò". */
  readonly listLabel: string;
  readonly listHidden?: boolean;
  /** Lets the person drag the inline list wider or narrower (the tree of Tổ chức); fixed widths otherwise. */
  readonly resizableList?: ResizableList;
  /** The `DetailPane`. */
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  const width = useListDetailWidth();
  const listInline = width === 'wide' && !listHidden;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const sized = useListWidth(resizableList);
  const openList = useCallback(() => setOpen(true), []);
  const closeList = useCallback(() => setOpen(false), []);
  const state = useMemo<ListDetailState>(
    () => ({ width, listInline, openList, closeList }),
    [width, listInline, openList, closeList],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const root = rootRef.current;
      if (
        event.key !== '/' ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.isComposing ||
        !root ||
        typingTarget(event.target) ||
        root.closest('[inert],[aria-hidden="true"]')
      )
        return;
      const active = document.activeElement;
      const inList =
        active instanceof Element && active.closest('[data-list-pane]');
      const listSearch = root.querySelector<HTMLInputElement>(
        `[data-list-pane] ${SEARCH}`,
      );
      const detailSearch = root.querySelector<HTMLInputElement>(
        `[data-detail-pane] ${SEARCH}`,
      );
      const target = inList
        ? listSearch
        : (detailSearch ?? (listInline ? listSearch : null));
      if (!target) return;
      event.preventDefault();
      target.focus();
      target.select();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [listInline]);

  return (
    <ListDetailContext.Provider value={state}>
      <div
        ref={rootRef}
        data-slot='list-detail'
        className={cn('flex h-full min-h-0 w-full overflow-hidden', className)}
      >
        {listInline && resizableList ? (
          <aside
            aria-label={listLabel}
            data-resizable=''
            className='relative flex shrink-0 flex-col border-r'
            style={{ width: sized.width }}
          >
            {list}
            {/* The edge that drags the width: 8px over the pane divider, a line in the primary colour on hover and
                focus; ←/→ step it from the keyboard. */}
            <div
              role='separator'
              aria-orientation='vertical'
              aria-label={resizableList.label}
              aria-valuemin={sized.min}
              aria-valuemax={sized.max}
              aria-valuenow={sized.width}
              tabIndex={0}
              onPointerDown={sized.onPointerDown}
              onKeyDown={sized.onKeyDown}
              className='absolute inset-y-0 -right-1 z-10 w-2 cursor-col-resize touch-none outline-none after:absolute after:inset-y-0 after:left-1/2 after:w-px after:-translate-x-1/2 hover:after:w-0.5 hover:after:bg-primary focus-visible:after:w-0.5 focus-visible:after:bg-primary'
            />
          </aside>
        ) : listInline ? (
          <aside
            aria-label={listLabel}
            className='flex w-60 shrink-0 flex-col border-r xl:w-68'
          >
            {list}
          </aside>
        ) : (
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetContent
              side={width === 'phone' ? 'bottom' : 'left'}
              className={cn(
                'gap-0 p-0',
                width === 'phone'
                  ? 'max-h-[85dvh] rounded-t-xl pb-[env(safe-area-inset-bottom)]'
                  : 'w-80 max-w-[85vw] sm:max-w-80',
              )}
            >
              <SheetHeader className='border-b py-3 pr-14'>
                <SheetTitle>{listLabel}</SheetTitle>
              </SheetHeader>
              <div className='flex min-h-0 flex-1 flex-col'>{list}</div>
            </SheetContent>
          </Sheet>
        )}
        {children}
      </div>
    </ListDetailContext.Provider>
  );
}

/** The detail side: a flex column taking the rest of the width; its `TabBody` is the one part that scrolls. */
export function DetailPane({
  children,
  className,
  label,
}: {
  readonly children: ReactNode;
  readonly className?: string;
  /** Names the region, such as the record's name. */
  readonly label?: string;
}): ReactElement {
  return (
    <section
      data-detail-pane=''
      aria-label={label}
      className={cn(
        // One scroller (rule 38): the head row and the tabs stick, the body is as tall as its content.
        'relative flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto',
        className,
      )}
    >
      {children}
    </section>
  );
}
