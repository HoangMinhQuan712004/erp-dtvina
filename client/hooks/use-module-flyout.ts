import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { useLocation } from 'react-router';

import { aimsAt, type Point } from '#lib/module-flyout-model';

/**
 * Application change (docs/design/dieu-huong-phan-he.md, "Bảng con"): when the panel beside the rail, or beside a group's
 * row in the module sidebar (`GROUP_ROW_CELLS`), opens and closes (`#components/module-flyout` draws it).
 *
 * - Mouse: opens after the pointer rests on a cell, switches at once between cells, waits while the pointer heads for the
 *   open panel, and closes a little after the pointer leaves both. A click on the cell still goes to the subsystem.
 * - Touch: the first tap opens the panel, a second tap on the same cell goes to the subsystem.
 * - Keyboard: focus alone opens nothing; the right arrow opens and enters the panel, arrows move, Escape returns.
 * - A group's row is no link: a click, a tap or Enter on it opens its panel.
 * - One panel at a time: opening one closes the other controller's.
 *
 * Nothing animates (.agents/rules/shell.md, "No sidebar motion").
 */
export const FLYOUT_DELAY = {
  /** A resting pointer: the panel is built, hidden, so that showing it costs only a paint. A sweep passes sooner. */
  prepare: 30,
  /** A resting pointer, no panel open. */
  open: 150,
  /** A pointer crossing other cells on its way to the panel. */
  aim: 300,
  /** The pointer left the cell and the panel. */
  close: 300,
};

export interface FlyoutCells {
  /** The cells the up and down arrows move between, within the cell's `nav`. */
  readonly cells: string;
  /** A click opens the panel and nothing else. */
  readonly clickOpens: boolean;
}

const RAIL_CELLS: FlyoutCells = { cells: '.app-rail-item', clickOpens: false };

/** The rows of the module sidebar: pages and the groups that open a panel. */
export const GROUP_ROW_CELLS: FlyoutCells = {
  cells: '[data-sidebar="menu-button"]',
  clickOpens: true,
};

/** Closes whichever controller's panel is open. */
let closeShown: (() => void) | null = null;

interface PanelPlace {
  readonly key: string;
  /** The rail cell the panel sits beside. */
  readonly anchor: HTMLElement;
}

interface OpenPanel extends PanelPlace {
  /** Opened from the keyboard: focus moves to the first row. */
  readonly focus: boolean;
}

export interface FlyoutCellProps {
  readonly 'aria-expanded': boolean;
  readonly 'aria-haspopup': 'true';
  readonly 'data-flyout-cell': string;
  readonly onClick: (event: ReactMouseEvent<HTMLElement>) => void;
  readonly onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void;
  readonly onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  readonly onPointerLeave: (event: ReactPointerEvent<HTMLElement>) => void;
  readonly onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void;
}

/** What one cell is given; the same functions for the rail's whole life, so a cell redraws only when it changes. */
export type FlyoutCellHandlers = Omit<FlyoutCellProps, 'aria-expanded'>;

export interface ModuleFlyoutController {
  readonly open: OpenPanel | null;
  /** The panel waiting to open: drawn hidden. */
  readonly prepared: PanelPlace | null;
  readonly panelRef: RefObject<HTMLElement | null>;
  readonly cellProps: (key: string) => FlyoutCellHandlers;
  readonly close: () => void;
  /** The pointer is on the panel: nothing pending happens. */
  readonly hold: () => void;
  /** The pointer left the panel. */
  readonly release: () => void;
}

/**
 * Which panel is open, and when it opens and closes. One per rail and one per module sidebar. Where the module sidebar is not docked, `tap` takes a
 * finger's tap instead of the panel: it opens the cell's column in the drawer.
 */
export function useModuleFlyout(
  tap?: (key: string) => void,
  { cells: cellSelector, clickOpens }: FlyoutCells = RAIL_CELLS,
): ModuleFlyoutController {
  const [open, setOpen] = useState<OpenPanel | null>(null);
  const openRef = useRef<OpenPanel | null>(null);
  const [prepared, setPrepared] = useState<PanelPlace | null>(null);
  const preparingRef = useRef<number | undefined>(undefined);
  const panelRef = useRef<HTMLElement | null>(null);
  const pendingRef = useRef<{ key: string; timer: number } | null>(null);
  const closingRef = useRef<number | undefined>(undefined);
  const lastRef = useRef<Point | null>(null);
  const pointerRef = useRef('');
  // A cell just clicked: its panel stays shut until the pointer leaves it.
  const dismissedRef = useRef<string | null>(null);
  const { key: locationKey } = useLocation();

  const stopTimers = useCallback(() => {
    if (pendingRef.current) window.clearTimeout(pendingRef.current.timer);
    pendingRef.current = null;
    window.clearTimeout(closingRef.current);
    window.clearTimeout(preparingRef.current);
  }, []);
  const cancel = useCallback(() => {
    stopTimers();
    setPrepared(null);
  }, [stopTimers]);
  const close = useCallback(() => {
    cancel();
    openRef.current = null;
    setOpen(null);
  }, [cancel]);
  const set = useCallback(
    (next: OpenPanel) => {
      cancel();
      if (closeShown !== close) closeShown?.();
      closeShown = close;
      openRef.current = next;
      setOpen(next);
    },
    [cancel, close],
  );
  const release = useCallback(() => {
    window.clearTimeout(closingRef.current);
    if (openRef.current)
      closingRef.current = window.setTimeout(close, FLYOUT_DELAY.close);
  }, [close]);

  // Another page closes the panel (state adjusted while rendering, as React recommends over an effect).
  const [shownAt, setShownAt] = useState(locationKey);
  if (shownAt !== locationKey) {
    setShownAt(locationKey);
    setOpen(null);
    setPrepared(null);
  }
  useEffect(() => {
    openRef.current = null;
    stopTimers();
  }, [locationKey, stopTimers]);
  useEffect(() => stopTimers, [stopTimers]);

  useEffect(() => {
    if (!open) return;
    const onPress = (event: PointerEvent): void => {
      const target = event.target as Element;
      if (
        !panelRef.current?.contains(target) &&
        !target.closest('[data-flyout-cell]')
      )
        close();
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      // Only the panel closes: a drawer or dialog underneath keeps its own Escape.
      event.preventDefault();
      event.stopPropagation();
      const inside = panelRef.current?.contains(document.activeElement);
      close();
      if (inside) open.anchor.focus();
    };
    document.addEventListener('pointerdown', onPress, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('pointerdown', onPress, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', close);
    };
  }, [open, close]);

  const cellProps = useCallback(
    (key: string): FlyoutCellHandlers => ({
      'aria-haspopup': 'true',
      'data-flyout-cell': key,
      onPointerMove(event) {
        if (event.pointerType === 'touch') return;
        // A cell that appears under a resting pointer has not been pointed at (see `useRealHover`, user-menu.tsx).
        if (event.movementX === 0 && event.movementY === 0) return;
        const anchor = event.currentTarget;
        const now = { x: event.clientX, y: event.clientY };
        const before = lastRef.current;
        // Sampled every few pixels, so one jittery event does not decide where the pointer is heading.
        if (!before || Math.hypot(now.x - before.x, now.y - before.y) >= 4)
          lastRef.current = now;
        window.clearTimeout(closingRef.current);
        if (openRef.current?.key === key) {
          cancel();
          return;
        }
        if (dismissedRef.current === key) return;
        const schedule = (delay: number) => {
          if (pendingRef.current?.key === key) return;
          cancel();
          preparingRef.current = window.setTimeout(
            () => setPrepared({ key, anchor }),
            FLYOUT_DELAY.prepare,
          );
          pendingRef.current = {
            key,
            timer: window.setTimeout(
              () => set({ key, anchor, focus: false }),
              delay,
            ),
          };
        };
        if (!openRef.current) {
          schedule(FLYOUT_DELAY.open);
          return;
        }
        const panel = panelRef.current?.getBoundingClientRect();
        if (panel && before && aimsAt(before, now, panel))
          schedule(FLYOUT_DELAY.aim);
        else set({ key, anchor, focus: false });
      },
      onPointerLeave(event) {
        if (event.pointerType === 'touch') return;
        dismissedRef.current = null;
        cancel();
        release();
      },
      onPointerDown(event) {
        pointerRef.current = event.pointerType;
      },
      onClick(event) {
        if (clickOpens) {
          pointerRef.current = '';
          // `detail` is 0 for Enter and Space: focus follows into the panel.
          set({ key, anchor: event.currentTarget, focus: event.detail === 0 });
          return;
        }
        const touch =
          pointerRef.current === 'touch' || pointerRef.current === 'pen';
        pointerRef.current = '';
        if (touch && tap) {
          event.preventDefault();
          close();
          tap(key);
          return;
        }
        if (touch && openRef.current?.key !== key) {
          event.preventDefault();
          set({ key, anchor: event.currentTarget, focus: false });
          return;
        }
        dismissedRef.current = key;
        close();
      },
      onKeyDown(event) {
        pointerRef.current = '';
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          set({ key, anchor: event.currentTarget, focus: true });
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const cells = Array.from(
            event.currentTarget
              .closest('nav')
              ?.querySelectorAll<HTMLElement>(cellSelector) ?? [],
          );
          const at = cells.indexOf(event.currentTarget);
          cells[at + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
          close();
        }
      },
    }),
    [set, cancel, close, release, tap, cellSelector, clickOpens],
  );

  return {
    open,
    prepared,
    panelRef,
    cellProps,
    close,
    hold: cancel,
    release,
  };
}
