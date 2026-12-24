import { cssZoom } from '#lib/css-zoom';
import { useEffect, useState, type RefObject } from 'react';

/** Below this a list is no use; a very short window scrolls the page instead. */
const LEAST = 320;

/** The nearest ancestor that scrolls up and down, or the page. */
function scrollerOf(node: HTMLElement): HTMLElement {
  for (let at = node.parentElement; at; at = at.parentElement)
    if (/(auto|scroll)/u.test(getComputedStyle(at).overflowY)) return at;
  return (document.scrollingElement ?? document.documentElement) as HTMLElement;
}

/**
 * The height that makes `ref` reach the bottom of the record's scrolling pane (mocks xem-binh-luan, xem-nhat-ky: the
 * list takes all that is left and the box to write stands at the foot). The frames pad their tabs differently, so the
 * room is measured. Where a tall band above the tabs leaves too little, the height is that of the pane under the pinned
 * head.
 */
export function useFillHeight(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
): number | undefined {
  const [height, setHeight] = useState<number>();
  useEffect(() => {
    const node = ref.current;
    if (!open || !node || typeof ResizeObserver === 'undefined') return;
    const scroller = scrollerOf(node);
    const measure = () => {
      if (!node.getClientRects().length || !scroller.clientHeight) return;
      let below = 0;
      for (
        let at = node.parentElement;
        at && at !== scroller;
        at = at.parentElement
      ) {
        const style = getComputedStyle(at);
        below +=
          parseFloat(style.paddingBottom) + parseFloat(style.borderBottomWidth);
      }
      const read = (name: string) =>
        parseFloat(getComputedStyle(node).getPropertyValue(name)) || 0;
      const top =
        (node.getBoundingClientRect().top -
          scroller.getBoundingClientRect().top) /
          cssZoom(node) +
        scroller.scrollTop;
      // What is left under all that stands above; with too little of it, the whole pane under the pinned head.
      const rest = scroller.clientHeight - below - read('--record-bar-height');
      const here = Math.floor(rest - top);
      const pinned = Math.floor(
        rest - Math.min(top, read('--record-sticky-height') + 32),
      );
      setHeight(here >= LEAST ? here : Math.max(LEAST, pinned));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    // What stands above may grow after the data arrives.
    if (scroller.firstElementChild)
      observer.observe(scroller.firstElementChild);
    measure();
    return () => observer.disconnect();
  }, [ref, open]);
  return height;
}
