/* eslint-disable react-refresh/only-export-components -- the drawer's size hook and its two controls belong together */
import { useTranslation } from '@nocobase/i18n/client';
import { Maximize2, Minimize2 } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
} from 'react';

import { DRAWER_WIDTH } from '#components/drawer-widths';
import { Button } from '#components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';
import { useDrawerSettings } from '#hooks/use-drawer-settings';
import { holdWidths } from '#lib/hold-width';
import { cn } from 'cn';

/**
 * A resizable right-hand drawer (docs/design/drawer.md, "Co giãn"; .agents/rules/components.md#route-drawer). The
 * drawer's left edge drags; the narrowest is `DRAWER_MIN_WIDTH` (or the drawer's own default when that is narrower), the widest is
 * the viewport minus `DRAWER_GUTTER`, so a strip of the page behind always shows. Below `PHONE_WIDTH` the drawer takes
 * the whole width as before and nothing is resizable. Every drawer can also be expanded with the icon button in its top
 * left corner (owner, 2026-11-22; drawer.md "Co giãn" item 9): it stays a drawer over the dimmed page, full height
 * over the header too, and only its left edge moves to the right edge of the subsystem rail (coordinator, 2026-12-24).
 * Both are kept per person and kind of drawer.
 *
 * shadcn's Resizable is made for panes laid side by side inside a page, not for a modal panel on the viewport's edge,
 * so the handle is a separator of the drawer's own (drawer.md, "Tham chiếu").
 */
// 8rem of the list stays visible beside the widest drawer (rule 38, coordinator 2026-12-08): a record drawer opens at 64rem on a 1166px
// window, which the old 240px gutter capped at 926px, below the 64rem where the wide layout starts.
export const DRAWER_GUTTER = 128;
/**
 * The narrowest any drawer goes: 30rem, the same for every drawer (owner, 2026-12-06, replacing "the narrowest is the
 * default width": a record drawer opens at 72rem and could hardly be narrowed). A drawer whose default is narrower
 * keeps its default as the floor. The content follows the drawer's width through container queries.
 */
export const DRAWER_MIN_WIDTH = 480;
/** 1180px of content and the drawer's own edge. */
const SHORT_TWO_COLUMNS = 1182;
export const DRAWER_KEY_STEP = 32;
export const PHONE_WIDTH = 640;
/** How long a dragged edge stands still before the drawer lays its content out again. */
const REST_MS = 150;

function subscribeToResize(notify: () => void): () => void {
  window.addEventListener('resize', notify);
  return () => window.removeEventListener('resize', notify);
}

const viewportWidth = () => window.innerWidth;

/** The viewport's width, following resizes. */
function useViewportWidth(): number {
  return useSyncExternalStore(subscribeToResize, viewportWidth, () => 1440);
}

/**
 * The width the drawer's classes give it, read with this module's inline sizes taken off for the reading. Transitions
 * are switched off while reading: a panel still transitioning reports its width part way (the 761px read for a
 * 1024px drawer on 2026-11-22).
 */
function naturalWidth(popup: HTMLElement): number {
  const { style } = popup;
  const kept = [
    'transition',
    'max-width',
    'width',
    'top',
    'left',
    'height',
    'max-height',
  ].map((name) => [name, style.getPropertyValue(name)] as const);
  // With nothing inline to take off, the width on screen is the classes' own: touching the styles restyled and laid out
  // the whole record again (20ms twice per opening, 2026-12-26).
  if (kept.every(([, value]) => !value)) return popup.offsetWidth;
  for (const [name] of kept) style.removeProperty(name);
  style.setProperty('transition', 'none');
  const width = Math.round(popup.getBoundingClientRect().width);
  style.removeProperty('transition');
  for (const [name, value] of kept) if (value) style.setProperty(name, value);
  return width;
}

/** The element an expanded drawer begins after: the subsystem rail, else the content area (a shell without a rail). */
function anchorElement(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('[data-slot="app-rail"]') ??
    document.querySelector<HTMLElement>('[data-slot="app-content"]') ??
    document.querySelector<HTMLElement>('main')
  );
}

/** The left edge of an expanded drawer: everything to the right of the subsystem rail, over the module's own column. */
function expandedLeft(): number {
  const anchor = anchorElement();
  if (!anchor) return 0;
  const rect = anchor.getBoundingClientRect();
  return anchor.dataset.slot === 'app-rail' ? rect.right : rect.left;
}

export interface DrawerSize {
  /** Inline sizes for the drawer panel. */
  readonly style: CSSProperties | undefined;
  /** False on a phone, and while the drawer is expanded. */
  readonly resizable: boolean;
  readonly expanded: boolean;
  readonly expandable: boolean;
  readonly width: number;
  /** The width the drawer's classes give it, measured: where it opens the first time and what a double click returns. */
  readonly defaultWidth: number;
  readonly minWidth: number;
  readonly maxWidth: number;
  readonly dragging: boolean;
  readonly setWidth: (width: number | null) => void;
  readonly setDragging: (dragging: boolean) => void;
  /** The panel, which a drag sizes directly, frame by frame, without rendering the drawer (drawer.md, "Hết khựng"). */
  readonly panel: HTMLElement | null;
  readonly toggleExpanded: () => void;
  /** Put on the drawer panel as a ref: the panel mounts after the frame, in a portal. */
  readonly attach: (node: HTMLElement | null) => void;
}

export function useDrawerSize({
  enabled,
  resizeKey,
  expandable = true,
  className,
}: {
  /** True for a drawer; a dialog keeps its size. */
  readonly enabled: boolean;
  /** The fixed key its width is kept under; without one the width lasts for this opening. */
  readonly resizeKey?: string;
  /** False keeps the drawer from expanding up to the sidebar; every drawer may by default. */
  readonly expandable?: boolean;
  /** The drawer's own classes, which set its default width: measured again when they change. */
  readonly className?: string;
}): DrawerSize {
  const viewport = useViewportWidth();
  const phone = viewport < PHONE_WIDTH;
  const { settings, save } = useDrawerSettings(
    enabled && resizeKey ? resizeKey : null,
  );
  const [defaultWidth, setDefaultWidth] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [edge, setEdge] = useState<number | undefined>(undefined);
  const expanded =
    enabled && expandable && !phone && Boolean(settings?.expanded);

  const [node, setNode] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!enabled || !node) return;
    // The default width is the panel's class width, readable only from the mounted panel. Read after the frame is on
    // screen, when the layout is done: read in a layout effect it laid the whole page out twice before the drawer's
    // first frame (owner, 2026-12-26; .agents/rules/performance.md).
    let timer: number | undefined;
    const frame = window.requestAnimationFrame(() => {
      timer = window.setTimeout(() => setDefaultWidth(naturalWidth(node)));
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [enabled, node, viewport, className, phone]);

  // The edge moves when the rail or the sidebar changes its width, as well as with the window.
  useLayoutEffect(() => {
    if (!expanded) return;
    const measure = () => setEdge(expandedLeft());
    // eslint-disable-next-line @eslint-react/set-state-in-effect -- a DOM measurement, as above
    measure();
    const anchor = anchorElement();
    if (!anchor || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(anchor);
    return () => observer.disconnect();
  }, [expanded, viewport]);

  // A short document stands in two columns from 1180px of its own width (short-form.css): where the screen gives that,
  // a width kept narrower would leave a large screen emptier than a small one (#208).
  const shortLines = className?.includes(DRAWER_WIDTH.shortLines);
  const minWidth =
    shortLines && defaultWidth >= SHORT_TWO_COLUMNS
      ? SHORT_TWO_COLUMNS
      : Math.min(DRAWER_MIN_WIDTH, defaultWidth);
  // A short document's line table takes 95% of the screen (chủ dự án 2026-12-22), more than the gutter leaves.
  const maxWidth = Math.max(
    minWidth,
    viewport - DRAWER_GUTTER,
    shortLines ? defaultWidth : 0,
  );
  const clamp = useCallback(
    (value: number) =>
      Math.round(Math.min(maxWidth, Math.max(minWidth, value))),
    [maxWidth, minWidth],
  );
  const stored = settings?.width;
  const width = clamp(stored ?? defaultWidth);

  const setWidth = useCallback(
    (next: number | null) => {
      const value = next === null ? null : clamp(next);
      save({
        ...settings,
        // The default is no setting: a drawer whose default changes in the code follows it.
        width: value === null || value === defaultWidth ? undefined : value,
      });
    },
    [clamp, defaultWidth, save, settings],
  );
  const toggleExpanded = useCallback(
    () => save({ ...settings, expanded: !settings?.expanded }),
    [save, settings],
  );

  let style: CSSProperties | undefined;
  if (enabled && !phone) {
    // Expanded, the drawer keeps its place on the right and its full height over the header; only its left edge moves,
    // to the right edge of the subsystem rail, and never to the right of where it stood (coordinator, 2026-12-24:
    // a short document's 95% drawer must not shrink when expanded).
    if (expanded && edge !== undefined)
      style = {
        left: Math.max(0, Math.min(edge, viewport - width)),
        width: 'auto',
        maxWidth: 'none',
      };
    else if (defaultWidth > 0 && width !== defaultWidth)
      style = { maxWidth: width };
    // The first frame, before the default width has been read: a kept width holds from the start.
    else if (defaultWidth === 0 && stored !== undefined)
      style = { maxWidth: Math.min(stored, viewport - DRAWER_GUTTER) };
  }
  return {
    style,
    resizable: enabled && !phone && !expanded,
    expanded,
    expandable: enabled && expandable && !phone,
    width,
    defaultWidth,
    minWidth,
    maxWidth,
    dragging,
    setWidth,
    setDragging,
    toggleExpanded,
    attach: setNode,
    panel: node,
  };
}

/**
 * The drawer's left edge: drag it, double-click it for the default width, or focus it and use the arrow keys, Home,
 * End and Enter. A thin `primary` line shows while it is pointed at or dragged; keyboard focus rings the whole panel.
 */
export function DrawerResizeHandle({
  size,
}: {
  readonly size: DrawerSize;
}): ReactElement | null {
  const { t } = useTranslation();
  const startRef = useRef<{
    x: number;
    width: number;
    latest: number;
    /** The panel's inline max-width when the drag began, put back when it ends without a change. */
    inline: string;
    /** Gives what the drawer holds its width back, while it is held still. */
    release?: () => void;
    /** Waits for the pointer to rest. */
    rest?: ReturnType<typeof setTimeout>;
  } | null>(null);
  if (!size.resizable) return null;
  const end = (event: PointerEvent<HTMLDivElement>, commit: boolean) => {
    const drag = startRef.current;
    if (!drag) return;
    startRef.current = null;
    clearTimeout(drag.rest);
    drag.release?.();
    if (event.currentTarget.hasPointerCapture?.(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    document.documentElement.style.removeProperty('cursor');
    document.documentElement.style.removeProperty('user-select');
    size.setDragging(false);
    // Saved once, when the pointer is let go, not at every step of the drag. The render that follows sets the same
    // inline width the drag left.
    if (commit && drag.latest !== drag.width) size.setWidth(drag.latest);
    else {
      const panel = event.currentTarget.parentElement;
      if (panel) panel.style.maxWidth = drag.inline;
      event.currentTarget.setAttribute('aria-valuenow', String(drag.width));
    }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next =
      event.key === 'ArrowLeft'
        ? size.width + DRAWER_KEY_STEP
        : event.key === 'ArrowRight'
          ? size.width - DRAWER_KEY_STEP
          : event.key === 'Home'
            ? size.minWidth
            : event.key === 'End'
              ? size.maxWidth
              : event.key === 'Enter'
                ? null
                : undefined;
    if (next === undefined) return;
    event.preventDefault();
    size.setWidth(next);
  };
  return (
    <div
      role='separator'
      aria-orientation='vertical'
      aria-label={t('drawer.resize')}
      aria-valuemin={size.minWidth}
      aria-valuemax={size.maxWidth}
      aria-valuenow={size.width}
      tabIndex={0}
      data-slot='drawer-resize-handle'
      data-dragging={size.dragging ? '' : undefined}
      className={cn(
        // 12px under a mouse and 44px under a finger, half outside the drawer's edge and half over its padding, so it
        // never covers the scrollbar or a button (drawer.md, "Co giãn" item 2).
        'absolute inset-y-0 left-0 z-10 w-3 -translate-x-1/2 cursor-col-resize touch-none outline-none pointer-coarse:w-11',
        'before:pointer-events-none before:absolute before:inset-y-0 before:left-1/2 before:w-0.5 before:-translate-x-1/2 before:bg-primary before:opacity-0 before:transition-opacity',
        // Focus from the keyboard rings the whole panel instead (route-overlay.tsx), so the line is a pointer's only.
        'hover:before:opacity-100 data-dragging:before:opacity-100',
      )}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        startRef.current = {
          x: event.clientX,
          width: size.width,
          latest: size.width,
          inline: event.currentTarget.parentElement?.style.maxWidth ?? '',
        };
        document.documentElement.style.cursor = 'col-resize';
        document.documentElement.style.userSelect = 'none';
        size.setDragging(true);
      }}
      onPointerMove={(event) => {
        const drag = startRef.current;
        if (!drag) return;
        // Dragging the left edge leftwards widens the drawer.
        const next = Math.round(
          Math.min(
            size.maxWidth,
            Math.max(size.minWidth, drag.width + drag.x - event.clientX),
          ),
        );
        drag.latest = next;
        // What the drawer holds keeps its width while the pointer moves, so the edge costs no layout of the form; it is
        // laid out again when the pointer rests or lets go (chủ dự án, 24/12: the drag stuttered).
        const handle = event.currentTarget;
        if (!drag.release && handle.parentElement)
          drag.release = holdWidths(handle.parentElement, handle);
        clearTimeout(drag.rest);
        drag.rest = setTimeout(() => {
          drag.release?.();
          drag.release = undefined;
        }, REST_MS);
        // Written straight onto the panel: the edge follows the pointer in the same frame, and neither the drawer nor
        // what it holds renders while it moves (2026-11-22: a render per step left the edge 19-93px behind).
        // The handle is the panel's own child.
        const panel = event.currentTarget.parentElement;
        if (panel)
          panel.style.maxWidth = next !== size.defaultWidth ? `${next}px` : '';
        event.currentTarget.setAttribute('aria-valuenow', String(next));
      }}
      onPointerUp={(event) => end(event, true)}
      onPointerCancel={(event) => end(event, false)}
      onLostPointerCapture={(event) => end(event, true)}
      onDoubleClick={() => size.setWidth(null)}
      onKeyDown={onKeyDown}
    />
  );
}

/**
 * "Expand" and "Collapse" in the drawer's top left corner (owner, 2026-11-22): an icon of two arrows pointing out, then
 * in. Expanded, the drawer reaches the sidebar's right edge; Collapse returns it to the width it had. Clear of the resize edge and of the title, 44px under a finger; not on a phone, where the
 * drawer is already the whole screen.
 */
export function DrawerExpandButton({
  size,
  inline = false,
}: {
  readonly size: Pick<DrawerSize, 'expandable' | 'expanded' | 'toggleExpanded'>;
  /** In the first row of a bare drawer's record head (`#components/drawer-head`) instead of its top left corner. */
  readonly inline?: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!size.expandable) return null;
  const label = size.expanded ? t('drawer.collapse') : t('drawer.expand');
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant='ghost'
            size='icon-sm'
            data-slot='drawer-expand'
            className={
              inline
                ? 'shrink-0'
                : 'absolute top-2 left-4 pointer-coarse:left-6 pointer-coarse:size-11'
            }
            aria-label={label}
            aria-pressed={size.expanded}
            onClick={size.toggleExpanded}
          />
        }
      >
        {size.expanded ? <Minimize2 /> : <Maximize2 />}
      </TooltipTrigger>
      <TooltipContent side='bottom'>{label}</TooltipContent>
    </Tooltip>
  );
}
