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
    // A line's error opens that line's panel: the field the server refused, framed in red there, takes the cursor.
    const refused = field.matches('[data-doc-row]')
      ? document.querySelector<HTMLElement>(
          '[data-slot="doc-line-details"] [data-invalid="true"] :is(input,select,textarea,[role="combobox"])',
        )
      : null;
    // Else the box framed red on the line itself: an empty price takes the cursor, not the line's first box.
    const marked = field.matches('[data-doc-row]')
      ? field.querySelector<HTMLElement>(
          ':is(input,select,textarea)[aria-invalid="true"], [data-invalid="true"] :is(input,select,textarea,[role="combobox"])',
        )
      : null;
    (refused ?? marked ?? field.querySelector<HTMLElement>(FOCUSABLE))?.focus({
      preventScroll: true,
    });
  };
  if (reveal && typeof requestAnimationFrame === 'function')
    requestAnimationFrame(() => requestAnimationFrame(go));
  else go();
}
