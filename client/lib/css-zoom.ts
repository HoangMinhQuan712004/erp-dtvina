/**
 * On a laptop a drawer's content is drawn at 87.5% (`[data-slot=drawer-zoom]`, styles.css). Inside it a pointer's
 * `clientX` and `getBoundingClientRect()` are screen pixels, while `offsetWidth`, `clientWidth`, `scrollTop` and every
 * px written to a style are the element's own pixels: divide the first by this before mixing them.
 */
export function cssZoom(element: Element | null | undefined): number {
  if (!element) return 1;
  const own = (element as { readonly currentCSSZoom?: number }).currentCSSZoom;
  if (own) return own;
  const box = element.closest('[data-slot="drawer-zoom"]');
  const zoom = box ? parseFloat(getComputedStyle(box).zoom) : 1;
  return zoom > 0 ? zoom : 1;
}
