const FOCUSABLE = 'input,select,textarea,[role="combobox"],button,[tabindex]';

/**
 * Scrolls to the field named `name` and puts the cursor in it. A fold or a row strip that hides the field is opened by
 * `reveal` first; the focus then waits two frames for it to render.
 */
export function focusDocField(name: string, reveal?: () => void): void {
  reveal?.();
  const go = (): void => {
    const escaped =
      typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(name) : name;
    const field = document.querySelector<HTMLElement>(
      `[data-doc-field="${escaped}"], [data-doc-row="${escaped}"]`,
    );
    if (!field) return;
    field.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    field.querySelector<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true });
  };
  if (reveal && typeof requestAnimationFrame === 'function')
    requestAnimationFrame(() => requestAnimationFrame(go));
  else go();
}
