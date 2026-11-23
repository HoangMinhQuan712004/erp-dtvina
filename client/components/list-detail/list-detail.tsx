import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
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
 * The list-and-detail workspace of a settings module (docs/design/roles-page-ui.md, mục 4): as tall as the shell's
 * content area, so the page never scrolls as a whole and each pane scrolls on its own. From 1024px the list stands on
 * the left (272px, 240px below 1280px); below 1024px, or with `listHidden` (a detail that needs the whole width, such
 * as the permission grid), the list opens in a sheet from the detail header's switcher: from the left on a tablet,
 * from the bottom on a phone. "/" moves into the search of the pane in use (the detail's toolbar first).
 */
export function ListDetail({
  list,
  listLabel,
  listHidden = false,
  children,
  className,
}: {
  /** The `ListPane`. */
  readonly list: ReactNode;
  /** Names the list's sheet, such as "Vai trò". */
  readonly listLabel: string;
  readonly listHidden?: boolean;
  /** The `DetailPane`. */
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  const width = useListDetailWidth();
  const listInline = width === 'wide' && !listHidden;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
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
        {listInline ? (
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
        'relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden',
        className,
      )}
    >
      {children}
    </section>
  );
}
