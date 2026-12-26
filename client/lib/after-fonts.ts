/**
 * Runs `measure` once the web fonts have arrived, and does nothing when they are already here. Reading
 * `document.fonts.ready` after that makes the browser work out style and layout on the spot (85 ms on a record opened
 * again, .agents/rules/performance.md). `status` costs nothing. Callers also watch their content with a ResizeObserver,
 * which reports a font that starts loading later.
 */
export function afterFonts(measure: () => void): void {
  if (typeof document === 'undefined' || document.fonts?.status !== 'loading')
    return;
  void document.fonts.ready.then(measure);
}
