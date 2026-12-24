/**
 * At most one call a frame, for a drag that renders (.agents/rules/performance.md, "Kéo"): the first value goes through
 * at once, the last one of a frame at its end. `stop` drops what waits, for the release that applies the value itself.
 */
export function perFrame<T>(apply: (value: T) => void): {
  readonly push: (value: T) => void;
  readonly stop: () => void;
} {
  let frame = 0;
  let waiting: { readonly value: T } | undefined;
  const run = () => {
    frame = 0;
    if (!waiting) return;
    const { value } = waiting;
    waiting = undefined;
    apply(value);
    frame = requestAnimationFrame(run);
  };
  return {
    push(value) {
      if (frame) waiting = { value };
      else {
        apply(value);
        frame = requestAnimationFrame(run);
      }
    },
    stop() {
      cancelAnimationFrame(frame);
      frame = 0;
      waiting = undefined;
    },
  };
}
