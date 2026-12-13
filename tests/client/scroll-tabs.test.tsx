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

it('has the selected tab centred in the strip by the time the first render is done, with no later scroll needed', () => {
  const original = HTMLElement.prototype.getBoundingClientRect;
  const clientWidth = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'clientWidth',
  );
  const scrollWidth = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'scrollWidth',
  );
  // A 300px strip over 800px of tabs; the open tab sits at 600..660 of the content.
  const rect = (left: number, width: number) =>
    ({
      left,
      right: left + width,
      width,
      top: 0,
      bottom: 44,
      height: 44,
      x: left,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (this.hasAttribute('data-scroll-x')) return rect(0, 300);
    if (this.hasAttribute('data-active')) {
      const scroller = this.closest<HTMLElement>('[data-scroll-x]')!;
      return rect(600 - scroller.scrollLeft, 60);
    }
    return rect(0, 0);
  };
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.hasAttribute('data-scroll-x') ? 300 : 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.hasAttribute('data-scroll-x') ? 800 : 0;
    },
  });
  try {
    render(
      <Tabs value='plugins'>
        <ScrollTabs
          label='Settings'
          value='plugins'
          tabs={[
            { value: 'status', label: 'Status' },
            { value: 'plugins', label: 'Plugins' },
          ]}
        />
      </Tabs>,
    );
    const scroller = document.querySelector<HTMLElement>('[data-scroll-x]')!;
    // Centred: 600 - (300 - 60) / 2 = 480, set during the layout effect, before any animation frame or timer ran.
    expect(scroller.scrollLeft).toBe(480);
  } finally {
    HTMLElement.prototype.getBoundingClientRect = original;
    if (clientWidth)
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', clientWidth);
    if (scrollWidth)
      Object.defineProperty(HTMLElement.prototype, 'scrollWidth', scrollWidth);
  }
});

it('brings the selected tab back into view when the strip is narrowed after it was settled (a window made 390 wide, a phone turned)', () => {
  const original = HTMLElement.prototype.getBoundingClientRect;
  const clientWidth = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'clientWidth',
  );
  const scrollWidth = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'scrollWidth',
  );
  let width = 900;
  const rect = (left: number, w: number) =>
    ({
      left,
      right: left + w,
      width: w,
      top: 0,
      bottom: 44,
      height: 44,
      x: left,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (this.hasAttribute('data-scroll-x')) return rect(0, width);
    if (this.hasAttribute('data-active')) {
      const scroller = this.closest<HTMLElement>('[data-scroll-x]')!;
      return rect(600 - scroller.scrollLeft, 60);
    }
    return rect(0, 0);
  };
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.hasAttribute('data-scroll-x') ? width : 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.hasAttribute('data-scroll-x') ? 900 : 0;
    },
  });
  try {
    render(
      <Tabs value='plugins'>
        <ScrollTabs
          label='Settings'
          value='plugins'
          tabs={[
            { value: 'status', label: 'Status' },
            { value: 'plugins', label: 'Plugins' },
          ]}
        />
      </Tabs>,
    );
    const scroller = document.querySelector<HTMLElement>('[data-scroll-x]')!;
    // Wide: everything fits, nothing to scroll.
    expect(scroller.scrollLeft).toBe(0);
    width = 300;
    act(() => {
      for (const callback of callbacks) callback();
    });
    expect(scroller.scrollLeft).toBe(480);
  } finally {
    HTMLElement.prototype.getBoundingClientRect = original;
    if (clientWidth)
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', clientWidth);
    if (scrollWidth)
      Object.defineProperty(HTMLElement.prototype, 'scrollWidth', scrollWidth);
  }
});
