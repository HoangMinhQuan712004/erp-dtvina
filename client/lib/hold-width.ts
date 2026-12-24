/**
 * Keeps the boxes of a panel at the width they have, so dragging the panel's edge lays nothing out again and no size
 * observer inside runs (.agents/rules/performance.md, "Kéo mép ngăn"). Returns what gives them their width back. A box
 * drawn as `display: contents` has no width of its own: its children are held instead. `skip` is the handle.
 */
export function holdWidths(panel: Element, skip: Element): () => void {
  const boxes: HTMLElement[] = [];
  const collect = (parent: Element) => {
    for (const child of parent.children) {
      if (child === skip || !(child instanceof HTMLElement)) continue;
      const { display, position } = getComputedStyle(child);
      if (display === 'contents') collect(child);
      else if (position !== 'absolute' && position !== 'fixed')
        boxes.push(child);
    }
  };
  collect(panel);
  // All read before any is written: one layout, not one per box.
  const widths = boxes.map((box) => box.offsetWidth);
  const before = boxes.map((box) => [box.style.width, box.style.flexShrink]);
  boxes.forEach((box, index) => {
    if (!widths[index]) return;
    box.style.width = `${widths[index]}px`;
    box.style.flexShrink = '0';
  });
  return () => {
    boxes.forEach((box, index) => {
      [box.style.width, box.style.flexShrink] = before[index];
    });
  };
}
