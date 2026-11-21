// A dialog, sheet or alert dialog opened by a finger takes focus on its panel, not on its first control: Base UI's
// default focuses the first tabbable element, which drew a heavy focus ring on the close button and, on a form, popped
// the on-screen keyboard over a panel the person had not read yet (responsive review 2026-11-21). Route overlays do
// the same through their own `initialFocus` (client/components/route-overlay.tsx); the shadcn primitives under
// client/components/ui/ are not edited, so this one capture listener on the document moves the first focus that
// lands inside a newly opened panel. A keyboard or a mouse keeps the default. Installed once, as the client starts
// (client/index.tsx).
const PANELS =
  "[data-slot='dialog-content'], [data-slot='sheet-content'], [data-slot='alert-dialog-content']";

type Input = 'keyboard' | 'touch' | 'mouse' | 'pen';

export function focusPanelsOpenedByTouch(): void {
  if (typeof document === 'undefined') return;
  let last: Input | undefined;
  const seen = new WeakSet<Element>();
  document.addEventListener(
    'pointerdown',
    (event) => {
      last = (event.pointerType || 'mouse') as Input;
    },
    true,
  );
  document.addEventListener(
    'keydown',
    () => {
      last = 'keyboard';
    },
    true,
  );
  document.addEventListener(
    'focusin',
    (event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      const panel = target.closest<HTMLElement>(PANELS);
      if (!panel || seen.has(panel)) return;
      seen.add(panel);
      if (target === panel) return;
      // Before any input (a page opened straight on a dialog), the device decides.
      const touch =
        last === undefined
          ? typeof window.matchMedia === 'function' &&
            window.matchMedia('(pointer: coarse)').matches
          : last === 'touch' || last === 'pen';
      if (!touch) return;
      if (!panel.hasAttribute('tabindex')) panel.tabIndex = -1;
      panel.focus({ preventScroll: true });
    },
    true,
  );
}
