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
 * Application change (docs/design/dieu-huong-phan-he.md, "Bảng con"): when the panel beside the rail opens and closes
 * (`#components/module-flyout` draws it).
 *
 * - Mouse: opens after the pointer rests on a cell, switches at once between cells, waits while the pointer heads for the
 *   open panel, and closes a little after the pointer leaves both. A click on the cell still goes to the subsystem.
 * - Touch: the first tap opens the panel, a second tap on the same cell goes to the subsystem.
 * - Keyboard: focus alone opens nothing; the right arrow opens and enters the panel, arrows move, Escape returns.
 *
 * Nothing animates (.agents/rules/shell.md, "No sidebar motion").
 */
export const FLYOUT_DELAY = {
  /** A resting pointer, no panel open. */
  open: 150,
  /** A pointer crossing other cells on its way to the panel. */
  aim: 300,
  /** The pointer left the cell and the panel. */
  close: 300,
};

interface OpenPanel {
  readonly key: string;
  /** The rail cell the panel sits beside. */
  readonly anchor: HTMLElement;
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

export interface ModuleFlyoutController {
  readonly open: OpenPanel | null;
  readonly panelRef: RefObject<HTMLElement | null>;
  readonly cellProps: (key: string) => FlyoutCellProps;
  readonly close: () => void;
  /** The pointer is on the panel: nothing pending happens. */
  readonly hold: () => void;
  /** The pointer left the panel. */
  readonly release: () => void;
}

/** Which panel is open, and when it opens and closes. One per rail. */
export function useModuleFlyout(): ModuleFlyoutController {
  const [open, setOpen] = useState<OpenPanel | null>(null);
  const openRef = useRef<OpenPanel | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const pendingRef = useRef<{ key: string; timer: number } | null>(null);
  const closingRef = useRef<number | undefined>(undefined);
  const lastRef = useRef<Point | null>(null);
  const pointerRef = useRef('');
  // A cell just clicked: its panel stays shut until the pointer leaves it.
  const dismissedRef = useRef<string | null>(null);
  const { key: locationKey } = useLocation();

  const cancel = useCallback(() => {
    if (pendingRef.current) window.clearTimeout(pendingRef.current.timer);
    pendingRef.current = null;
    window.clearTimeout(closingRef.current);
  }, []);
  const set = useCallback(
    (next: OpenPanel | null) => {
      cancel();
      openRef.current = next;
      setOpen(next);
    },
    [cancel],
  );
  const close = useCallback(() => set(null), [set]);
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
  }
  useEffect(() => {
    openRef.current = null;
    cancel();
  }, [locationKey, cancel]);
  useEffect(() => cancel, [cancel]);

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
    (key: string): FlyoutCellProps => ({
      'aria-expanded': open?.key === key,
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
        if (pendingRef.current) window.clearTimeout(pendingRef.current.timer);
        pendingRef.current = null;
        release();
      },
      onPointerDown(event) {
        pointerRef.current = event.pointerType;
      },
      onClick(event) {
        const touch =
          pointerRef.current === 'touch' || pointerRef.current === 'pen';
        pointerRef.current = '';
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
              ?.querySelectorAll<HTMLElement>('.app-rail-item') ?? [],
          );
          const at = cells.indexOf(event.currentTarget);
          cells[at + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
          close();
        }
      },
    }),
    [open, set, cancel, close, release],
  );

  return { open, panelRef, cellProps, close, hold: cancel, release };
}
