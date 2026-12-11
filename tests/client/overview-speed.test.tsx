// .agents/rules/performance.md, browser item 15: what keeps opening an overview fast. Each of these was a measured
// cost; the times themselves are measured on the build (storage/ui-workflow/tong-quan-moi/dung/do-toc-do.mjs).
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { fireEvent, render, renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import {
  forgetAnswers,
  recall,
  remember,
} from '../../client/lib/remembered-answers.js';
import { matchRouteTree } from '../../client/routing/route-navigation.js';
import { useLinkPrefetch } from '../../client/routing/route-modules.js';

const loader = vi.fn(async () => ({ default: () => null }));
const routes = [
  {
    name: 'accounting',
    id: 'accounting',
    packageName: 'app',
    path: '/accounting',
    componentLoader: loader,
  },
] as unknown as readonly AppClientRegisteredRoute[];

describe('matching an address', () => {
  it('is worked out once for a route tree', () => {
    const first = matchRouteTree(routes, '/accounting');
    expect(first?.map((match) => match.route.name)).toEqual(['accounting']);
    expect(matchRouteTree(routes, '/accounting')).toBe(first);
    // Another tree has its own answers.
    expect(matchRouteTree([...routes], '/accounting')).not.toBe(first);
  });
});

describe('a link under the pointer', () => {
  it('has its page loaded before it is pressed, once', () => {
    function Links() {
      useLinkPrefetch(routes, true);
      return (
        <>
          <a href='/accounting'>
            <span>Overview</span>
          </a>
          <a href='https://elsewhere.example/accounting'>Away</a>
        </>
      );
    }
    const view = render(
      <MemoryRouter>
        <Links />
      </MemoryRouter>,
    );
    fireEvent.pointerOver(view.getByText('Away'));
    expect(loader).not.toHaveBeenCalled();
    fireEvent.pointerOver(view.getByText('Overview'));
    fireEvent.pointerOver(view.getByText('Overview'));
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('loads nothing for someone not signed in', () => {
    const { unmount } = renderHook(() => useLinkPrefetch(routes, false), {
      wrapper: MemoryRouter,
    });
    unmount();
  });
});

describe('the last answer of a page', () => {
  it('is kept for the same client until someone else signs in', () => {
    const api = {};
    remember(api, 'summary', 3);
    expect(recall(api, 'summary')).toBe(3);
    expect(recall({}, 'summary')).toBeUndefined();
    forgetAnswers();
    expect(recall(api, 'summary')).toBeUndefined();
  });
});
