import { cssZoom } from '#lib/css-zoom';
import { useEffect, type RefObject } from 'react';

// A long list keeps its toolbar and its column heads in view while the page scrolls (docs/design/table.md, "Thanh công
// cụ và hàng tiêu đề dính"). The CSS in styles.css does the work with `position: sticky`; this hook gives it the two
// numbers it cannot know and covers the one case it cannot reach:
//
//  - `data-sticky` on the toolbar: it sticks only while it is compact (one or two lines, at most 128px and a fifth of the
//    scroll box), so a phone whose toolbar wraps into four lines of filters does not lose a third of its screen to it.
//  - `--data-table-sticky-top` on the table's `thead`: the toolbar's height when it sticks, so the heads stick right
//    under it; 0 when it does not. On the `thead`, not on the wrapper: a custom property is inherited, so writing it on
//    the wrapper restyled every cell of the table each time a list was shown (about 130 ms on a long report).
//  - `--data-table-head-shift` on the table's `thead`, only while the table scrolls sideways (`data-scroll-x`): the
//    container then owns a vertical scroll box too, so a sticky head would bind to it and never move. The heads are
//    translated by hand instead, the same distance the page has scrolled past the toolbar. It is set on the `thead`, not
//    on the container (perf-client3): a custom property is inherited, so a new value on the container restyled every
//    cell of every row on every scroll frame (about 2,400 elements and 55 ms per frame on a 100-row audit list); on the
//    `thead` only the heads read it.
function scrollParent(element: HTMLElement): HTMLElement | undefined {
  for (
    let parent = element.parentElement;
    parent;
    parent = parent.parentElement
  ) {
    if (/(auto|scroll|overlay)/.test(getComputedStyle(parent).overflowY)) {
      return parent;
    }
  }
  return undefined;
}

// `rootRef` is the list's outermost element (the toolbar and the table are its children); `ready` changes whenever the
// table itself appears or goes (rows, cards, empty), so the pieces are looked up again.
export function useStickyHead(
  rootRef: RefObject<HTMLElement | null>,
  ready: string,
) {
  useEffect(() => {
    const wrapper = rootRef.current;
    if (!wrapper || typeof ResizeObserver === 'undefined') return;
    const toolbar = wrapper.querySelector<HTMLElement>(
      ':scope > [data-slot="data-table-toolbar"]',
    );
    const container = wrapper.querySelector<HTMLElement>(
      '[data-slot="table-container"]',
    );
    const head = container?.querySelector<HTMLElement>('thead');
    const scroller = scrollParent(wrapper);
    let frame = 0;

    const place = () => {
      frame = 0;
      const height = toolbar?.offsetHeight ?? 0;
      const limit = Math.min(128, (scroller?.clientHeight ?? 900) * 0.2);
      const sticks = height > 0 && height <= limit;
      if (toolbar) toolbar.dataset.sticky = sticks ? 'true' : 'false';
      // One pixel under the toolbar's edge: a head standing exactly at it leaves a hairline where the rows show through.
      const top = sticks ? height - 1 : 0;
      if (!container || !head) return;
      head.style.setProperty('--data-table-sticky-top', `${top}px`);
      if (container.dataset.scrollX !== 'true') {
        head.style.removeProperty('--data-table-head-shift');
        return;
      }
      const edge = scroller?.getBoundingClientRect().top ?? 0;
      const tableTop = container.getBoundingClientRect().top;
      const room = container.offsetHeight - head.offsetHeight;
      const shift = Math.min(
        Math.max((edge - tableTop) / cssZoom(container) + top, 0),
        room,
      );
      head.style.setProperty('--data-table-head-shift', `${shift}px`);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };

    place();
    const observer = new ResizeObserver(schedule);
    if (toolbar) observer.observe(toolbar);
    if (scroller) observer.observe(scroller);
    if (container) observer.observe(container);
    const mutation = new MutationObserver(schedule);
    if (container) {
      mutation.observe(container, {
        attributes: true,
        attributeFilter: ['data-scroll-x'],
      });
    }
    const target: HTMLElement | Window = scroller ?? window;
    target.addEventListener('scroll', schedule, { passive: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      mutation.disconnect();
      target.removeEventListener('scroll', schedule);
    };
  }, [rootRef, ready]);
}
