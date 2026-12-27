import { createContext, useCallback, useEffect, useRef } from 'react';

/**
 * The one foot of a saved draft in the short edition (ban-cuoi R1–R5). The record page holds it at the bottom of the
 * drawer; the `DocBar` of the type's form is drawn into it, so every kind of draft ends the same way: "Bỏ thay đổi"
 * once something changed, "Lưu nháp", and the one bold button that sends the document on.
 */
export interface DraftFoot {
  /** The record page's element: a bar in a dialog opened over the draft is not part of it. */
  readonly root: HTMLElement | null;
  readonly node: HTMLElement | null;
  readonly dirty: boolean;
  readonly send?: {
    readonly label: string;
    readonly onSelect: () => void;
    readonly disabled?: boolean;
  };
  /** A bar of the form stands in the foot, so the page draws none of its own. */
  readonly register: () => () => void;
  /** Runs at once, or after the click when a button of the foot is being pressed. Returns the way to call it off. */
  readonly afterPress: (run: () => void) => () => void;
}

export const DraftFootContext = createContext<DraftFoot | null>(null);

/**
 * The press on the foot's buttons. A click into them leaves the box being typed in, which makes the draft "changed", and
 * the form's bar then replaces the page's one: replaced under the pointer the button never gets its click. So the bar
 * waits until the click is done (a finger moves the focus only after it lifts, so lifting is not the end).
 */
export function useFootPress(
  node: HTMLElement | null,
): DraftFoot['afterPress'] {
  const pressed = useRef(false);
  const waiting = useRef(new Set<() => void>());
  useEffect(() => {
    if (!node) return;
    const queue = waiting.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const release = (): void => {
      clearTimeout(timer);
      if (!pressed.current) return;
      pressed.current = false;
      for (const run of queue) run();
      queue.clear();
    };
    const down = (): void => {
      clearTimeout(timer);
      pressed.current = true;
    };
    // After the click's own handlers.
    const click = (): void => {
      clearTimeout(timer);
      timer = setTimeout(release);
    };
    // A press that slid off the button has no click.
    const up = (): void => {
      if (!pressed.current) return;
      clearTimeout(timer);
      timer = setTimeout(release, 500);
    };
    node.addEventListener('pointerdown', down, true);
    node.addEventListener('click', click, true);
    addEventListener('pointerup', up, true);
    addEventListener('pointercancel', release, true);
    return () => {
      node.removeEventListener('pointerdown', down, true);
      node.removeEventListener('click', click, true);
      removeEventListener('pointerup', up, true);
      removeEventListener('pointercancel', release, true);
      release();
    };
  }, [node]);
  return useCallback((run) => {
    if (!pressed.current) {
      run();
      return () => undefined;
    }
    const queue = waiting.current;
    queue.add(run);
    return () => void queue.delete(run);
  }, []);
}
