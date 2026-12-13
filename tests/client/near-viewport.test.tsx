import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { NearViewport } from '#components/near-viewport';
import { chunksOf } from '#lib/chunks-of';

type Callback = (entries: { isIntersecting: boolean }[]) => void;
const watchers: { callback: Callback; options: IntersectionObserverInit }[] =
  [];

beforeEach(() => {
  watchers.length = 0;
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: Callback, options: IntersectionObserverInit = {}) {
        watchers.push({ callback, options });
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

it('splits a list into runs', () => {
  expect(chunksOf([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  expect(chunksOf([], 3)).toEqual([]);
});

it('builds the eager chunk at once and the others only when they come near the scroll window', () => {
  const view = render(
    <ul style={{ overflowY: 'auto' }}>
      <NearViewport rows={2} rowHeight={40} eager>
        <li>first</li>
        <li>second</li>
      </NearViewport>
      <NearViewport rows={2} rowHeight={40}>
        <li>third</li>
        <li>fourth</li>
      </NearViewport>
    </ul>,
  );
  expect(view.queryByText('first')).not.toBeNull();
  // The far chunk is one empty line as tall as its rows: the scroll length holds and nothing else is built.
  expect(view.queryByText('third')).toBeNull();
  const spacer = view.container.querySelector<HTMLElement>('[data-spacer]');
  expect(spacer?.style.height).toBe('80px');
  expect(watchers).toHaveLength(1);
  // The window reaches beyond the edge of the scroller, so a chunk is ready before it shows.
  expect(watchers[0]?.options.rootMargin).toBe('600px 0px');
  expect(watchers[0]?.options.root).toBe(view.container.querySelector('ul'));

  act(() => watchers[0]?.callback([{ isIntersecting: false }]));
  expect(view.queryByText('third')).toBeNull();
  act(() => watchers[0]?.callback([{ isIntersecting: true }]));
  expect(view.queryByText('third')).not.toBeNull();
  expect(view.container.querySelector('[data-spacer]')).toBeNull();
});

it('builds everything at once where there is no IntersectionObserver', () => {
  vi.unstubAllGlobals();
  vi.stubGlobal('IntersectionObserver', undefined);
  const view = render(
    <ul>
      <NearViewport rows={1} rowHeight={40}>
        <li>only</li>
      </NearViewport>
    </ul>,
  );
  expect(view.queryByText('only')).not.toBeNull();
});
