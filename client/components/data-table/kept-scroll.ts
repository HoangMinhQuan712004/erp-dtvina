/**
 * Back to a list stands on the row that was left (.agents/rules/performance.md). A list left for another screen is drawn
 * anew on the way back, at the top. What was scrolled is kept for the history entry: the table's own box and every box
 * around it, noted as the person scrolls, put back when the same entry comes back through Back or Forward. In memory only.
 */
import { useLayoutEffect, type RefObject } from 'react';
import { NavigationType, useLocation, useNavigationType } from 'react-router';

interface Spot {
  /** Steps from the table's root: 0 is its own scrolling box, 1 the root's parent, and so on. */
  readonly step: number;
  readonly top: number;
  readonly left: number;
}

const places = new Map<string, readonly Spot[]>();
const LIMIT = 50;
/** How many frames a table may take to draw its rows again. */
const FRAMES = 90;

function boxAt(root: HTMLElement, step: number): Element | null {
  if (step === 0) return root.querySelector('[data-slot=table-container]');
  let node: Element | null = root;
  for (let at = 0; node && at < step; at += 1) node = node.parentElement;
  return node;
}

export function scrolledSpots(root: HTMLElement): readonly Spot[] {
  const spots: Spot[] = [];
  for (let step = 0; ; step += 1) {
    const box = boxAt(root, step);
    if (box && (box.scrollTop > 0 || box.scrollLeft > 0))
      spots.push({ step, top: box.scrollTop, left: box.scrollLeft });
    if (!box && step > 0) return spots;
  }
}

export function useKeptScroll(
  root: RefObject<HTMLElement | null>,
  tableId: string | null | undefined,
): void {
  const { key } = useLocation();
  const back = useNavigationType() === NavigationType.Pop;
  useLayoutEffect(() => {
    const node = root.current;
    if (!node || tableId === null || tableId === undefined) return;
    const name = `${key}\u0000${tableId}`;
    let waiting = back ? (places.get(name) ?? []) : [];
    let frame = 0;
    let tries = 0;
    const put = () => {
      waiting = waiting.filter((spot) => {
        const box = boxAt(node, spot.step);
        if (!box || box.scrollHeight - box.clientHeight < spot.top - 1)
          return true;
        box.scrollTop = spot.top;
        box.scrollLeft = spot.left;
        return false;
      });
      if (waiting.length > 0 && ++tries < FRAMES)
        frame = window.requestAnimationFrame(put);
    };
    // A person who scrolls first keeps the place they chose.
    const stop = () => {
      waiting = [];
    };
    // Noted while scrolling: once the screen is being left, its boxes may already be empty and back at the top.
    let noting = 0;
    const note = (event: Event) => {
      const box = event.target;
      if (noting || !(box instanceof Node)) return;
      if (!box.contains(node) && !node.contains(box)) return;
      noting = window.requestAnimationFrame(() => {
        noting = 0;
        if (!node.isConnected) return;
        places.delete(name);
        places.set(name, scrolledSpots(node));
        if (places.size > LIMIT) places.delete(places.keys().next().value!);
      });
    };
    document.addEventListener('scroll', note, { capture: true, passive: true });
    if (waiting.length > 0) {
      window.addEventListener('wheel', stop, { once: true, passive: true });
      window.addEventListener('touchstart', stop, {
        once: true,
        passive: true,
      });
      put();
    }
    return () => {
      window.cancelAnimationFrame(frame);
      window.cancelAnimationFrame(noting);
      document.removeEventListener('scroll', note, { capture: true });
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
    };
  }, [root, key, back, tableId]);
}
