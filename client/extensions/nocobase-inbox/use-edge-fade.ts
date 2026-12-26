import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { afterFonts } from '#lib/after-fonts';

/**
 * The 48px edge fade of a sideways strip (record-layout.md rule 35): the edge that still hides content fades from
 * transparent to the background, the left edge only once scrolled. Put `attach` (the ref), `onScroll` and `style` on the element that
 * scrolls. The fade is a mask, so it follows any background (Inbox tabs and chips, wave 6b).
 */
export function useEdgeFade<T extends HTMLElement>(): readonly [
  attach: (node: T | null) => void,
  scroll: { onScroll: () => void; style: CSSProperties },
] {
  const [fade, setFade] = useState({ left: false, right: false });
  const [observed, setObserved] = useState<T | null>(null);
  const measure = useCallback(() => {
    if (!observed) return;
    const left = observed.scrollLeft > 1;
    const right =
      observed.scrollLeft + observed.clientWidth < observed.scrollWidth - 1;
    setFade((old) =>
      old.left === left && old.right === right ? old : { left, right },
    );
  }, [observed]);
  useEffect(() => {
    if (!observed || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(observed);
    for (const child of Array.from(observed.children)) observer.observe(child);
    afterFonts(measure);
    return () => observer.disconnect();
  }, [measure, observed]);
  const mask = `linear-gradient(to right, ${
    fade.left ? 'transparent, #000 48px' : '#000, #000'
  }, ${fade.right ? '#000 calc(100% - 48px), transparent' : '#000, #000'})`;
  return [
    setObserved,
    { onScroll: measure, style: { maskImage: mask, WebkitMaskImage: mask } },
  ];
}
