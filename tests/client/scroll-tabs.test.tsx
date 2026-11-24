// The tab strip shows a chevron on the side that has more tabs (components/scroll-tabs.tsx). The tabs can widen after
// the first measure without the strip changing size (a count arriving later, the web font loading); the strip must
// notice, or the last tab is cut with nothing showing there is more (user profile at 390, 2026-11-24).
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ScrollTabs } from '../../client/components/scroll-tabs.js';
import { Tabs } from '../../client/components/ui/tabs.js';

const observed: Element[] = [];
// Base UI's tabs keep observers of their own; every callback is called.
const callbacks: (() => void)[] = [];

beforeEach(() => {
  observed.length = 0;
  callbacks.length = 0;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        callbacks.push(callback);
      }
      observe(target: Element) {
        observed.push(target);
      }
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it('shows the forward chevron once the tabs grow wider than the strip, and watches the tabs as well as the strip', () => {
  render(
    <Tabs value='account'>
      <ScrollTabs
        label='Profile'
        value='account'
        tabs={[
          { value: 'account', label: 'Account' },
          { value: 'roles', label: 'Roles' },
          { value: 'log', label: 'Log' },
        ]}
      />
    </Tabs>,
  );
  const scroller = document.querySelector<HTMLElement>('[data-scroll-x]')!;
  const list = screen.getByRole('tablist', { name: 'Profile' });
  expect(observed).toContain(scroller);
  expect(observed).toContain(list);
  // Everything fits at first.
  expect(screen.queryAllByRole('button')).toHaveLength(0);

  // The tabs widen; the strip keeps its width.
  Object.defineProperty(scroller, 'clientWidth', {
    configurable: true,
    value: 360,
  });
  Object.defineProperty(scroller, 'scrollWidth', {
    configurable: true,
    value: 420,
  });
  act(() => {
    for (const callback of callbacks) callback();
  });
  expect(screen.getAllByRole('button')).toHaveLength(1);
});
