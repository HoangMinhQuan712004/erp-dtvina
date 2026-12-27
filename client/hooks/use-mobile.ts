import * as React from 'react';

const MOBILE_BREAKPOINT = 768;

// Application change (.agents/rules/performance.md, "A form is drawn once"): the width is read while drawing. Set in an
// effect (`undefined`, then `false`), it drew every component that asked twice, a form of 900 parts among them.
const media = (): MediaQueryList | undefined =>
  // jsdom (page tests) has no matchMedia: the width is read once, as a browser without media queries would.
  typeof window.matchMedia === 'function'
    ? window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)
    : undefined;

const subscribe = (onChange: () => void): (() => void) => {
  const mql = media();
  mql?.addEventListener('change', onChange);
  return () => mql?.removeEventListener('change', onChange);
};

const narrow = (): boolean => window.innerWidth < MOBILE_BREAKPOINT;

export function useIsMobile() {
  return React.useSyncExternalStore(subscribe, narrow, () => false);
}
