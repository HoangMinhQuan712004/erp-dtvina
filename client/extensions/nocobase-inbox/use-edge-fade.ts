import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';

/**
 * The 48px edge fade of a sideways strip (record-layout.md rule 35): the edge that still hides content fades from
 * transparent to the background, the left edge only once scrolled. Put `ref`, `onScroll` and `style` on the element that
 * scrolls. The fade is a mask, so it follows any background (Inbox tabs and chips, wave 6b).
 */
export function useEdgeFade<T extends HTMLElement>(): {
  readonly ref: (node: T | null) => void;
  readonly onScroll: () => void;
  readonly style: CSSProperties;
} {
  const nodeRef = useRef<T | null>(null);
  const [fade, setFade] = useState({ left: false, right: false });
  const [observed, setObserved] = useState<T | null>(null);
  const measure = useCallback(() => {
    const node = nodeRef.current;
    if (!node) return;
    const left = node.scrollLeft > 1;
    const right = node.scrollLeft + node.clientWidth < node.scrollWidth - 1;
    setFade((old) =>
      old.left === left && old.right === right ? old : { left, right },
    );
  }, []);
  const ref = useCallback((node: T | null) => {
    nodeRef.current = node;
    setObserved(node);
  }, []);
  useLayoutEffect(() => {
    measure();
  }, [measure, observed]);
  useEffect(() => {
    if (!observed || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(observed);
    for (const child of Array.from(observed.children)) observer.observe(child);
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, [measure, observed]);
  const mask = `linear-gradient(to right, ${
    fade.left ? 'transparent, #000 48px' : '#000, #000'
  }, ${fade.right ? '#000 calc(100% - 48px), transparent' : '#000, #000'})`;
  return {
    ref,
    onScroll: measure,
    style: { maskImage: mask, WebkitMaskImage: mask },
  };
}
