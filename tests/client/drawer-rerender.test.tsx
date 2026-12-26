// A list page does not re-render when a drawer opens or closes over it (docs/design/drawer.md, "Hết khựng"): the page
// reads its query through `usePageSearchParams`, navigates through `usePageNavigate` and learns that it is covered from
// `useListLocation`, all published per route by `ClientRoute`, instead of subscribing to the location itself.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { renderWithApp } from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { Link, Outlet, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';

import { RouteDrawer } from '../../client/components/route-drawer';
import { useListLocation } from '../../client/hooks/use-list-location';
import { usePageNavigate } from '../../client/hooks/use-page-navigate';
import { usePageSearchParams } from '../../client/hooks/use-page-search';
import { RouteTreeProvider } from '../../client/routing/route-context';
import { renderRouteTree } from '../../client/routing/route-tree';
import packageMetadata from '../../package.json' with { type: 'json' };
import enUS from '../../client/locales/en-US.js';

const options = {
  namespace: packageMetadata.name,
  namespaces: { [packageMetadata.name]: enUS },
  route: '/items?q=pump',
  services(app: import('@nocobase/app-client').ClientApplication) {
    app.container.singleton(
      authorizationClientToken,
      (resolver) => new AuthorizationClient(resolver.resolve(apiClientToken)),
    );
  },
};
const LOAD = { timeout: 10_000 };

const renders = { list: 0, covered: [] as boolean[] };

function ItemsPage(): ReactElement {
  // Counting renders is what this test checks.
  // eslint-disable-next-line react-hooks/immutability
  renders.list += 1;
  const [params, setParams] = usePageSearchParams();
  const navigate = usePageNavigate();
  return (
    <main>
      <h1>Items</h1>
      <output data-testid='query'>{params.get('q')}</output>
      <Link to={{ pathname: '7', search: `?${params.toString()}` }}>
        Open item
      </Link>
      <button
        type='button'
        onClick={() => void navigate({ pathname: '8', search: '?q=pump' })}
      >
        Open by navigate
      </button>
      <button type='button' onClick={() => setParams({ q: 'valve' })}>
        Search valve
      </button>
      <Outlet />
    </main>
  );
}

function CoveredList(): ReactElement {
  const { active, params } = useListLocation();
  renders.covered.push(active);
  return (
    <main>
      <h1>Covered list</h1>
      <output data-testid='active'>{String(active)}</output>
      <output data-testid='list-query'>{params.get('q')}</output>
      <Link to={{ pathname: '7', search: '?q=pump&detailTab=log' }}>
        Open item
      </Link>
      <Outlet />
    </main>
  );
}

function ItemDrawer(): ReactElement {
  return (
    <RouteDrawer title='Item'>
      <p>Item body</p>
    </RouteDrawer>
  );
}

function Location(): ReactElement {
  const location = useLocation();
  return (
    <output data-testid='location'>
      {location.pathname + location.search}
    </output>
  );
}

function route(
  name: string,
  path: string,
  component: () => ReactElement,
  extra: Partial<AppClientRegisteredRoute> = {},
): AppClientRegisteredRoute {
  return {
    id: `test:${name}`,
    name,
    path,
    auth: 'required',
    authz: 'skip',
    packageName: packageMetadata.name,
    source: 'application',
    componentLoader: async () => ({ default: component }),
    ...extra,
  };
}

function routesFor(
  list: () => ReactElement,
): readonly AppClientRegisteredRoute[] {
  return [
    route('items', '/items', list, {
      children: [
        route('item', '/items/:itemId', ItemDrawer, {
          presentation: { kind: 'drawer', title: 'routeOverlay.close' },
        }),
      ],
    }),
  ];
}

async function renderList(list: () => ReactElement) {
  const routes = routesFor(list);
  const user = userEvent.setup();
  await renderWithApp(
    <RouteTreeProvider routes={routes}>
      <Routes>{renderRouteTree(routes)}</Routes>
      <Location />
    </RouteTreeProvider>,
    options,
  );
  return user;
}

describe('a drawer over a list page', () => {
  it('opens and closes without re-rendering a page that reads its query and navigates through the page hooks', async () => {
    renders.list = 0;
    const user = await renderList(ItemsPage);
    await screen.findByRole('heading', { name: 'Items' }, LOAD);
    expect(screen.getByTestId('query')).toHaveTextContent('pump');
    const before = renders.list;

    await user.click(screen.getByRole('link', { name: 'Open item' }));
    await screen.findByText('Item body', {}, LOAD);
    expect(screen.getByTestId('location')).toHaveTextContent('/items/7?q=pump');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByTestId('location')).toHaveTextContent(
      /^\/items\?q=pump$/,
    );

    // The page's stable navigate resolves relative paths against the page's route.
    await user.click(screen.getByRole('button', { name: 'Open by navigate' }));
    await screen.findByText('Item body', {}, LOAD);
    expect(screen.getByTestId('location')).toHaveTextContent('/items/8?q=pump');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    expect(renders.list).toBe(before);

    // A change of its own query still renders it.
    await user.click(screen.getByRole('button', { name: 'Search valve' }));
    await waitFor(() =>
      expect(screen.getByTestId('query')).toHaveTextContent('valve'),
    );
    expect(renders.list).toBeGreaterThan(before);
  });

  it('tells a list it is covered after the drawer opens, keeping the list query and not the drawer one', async () => {
    renders.covered = [];
    const user = await renderList(CoveredList);
    await screen.findByRole('heading', { name: 'Covered list' }, LOAD);
    expect(screen.getByTestId('active')).toHaveTextContent('true');

    await user.click(screen.getByRole('link', { name: 'Open item' }));
    await screen.findByText('Item body', {}, LOAD);
    await waitFor(() =>
      expect(screen.getByTestId('active')).toHaveTextContent('false'),
    );
    // The drawer added `detailTab`; the list keeps the query it was visited with, and becoming covered took one render.
    expect(screen.getByTestId('list-query')).toHaveTextContent('pump');
    expect(renders.covered).toEqual([true, false]);

    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.getByTestId('active')).toHaveTextContent('true'),
    );
  });

  it('slides the drawer the last 3rem in over 150ms, without blurring the page behind', async () => {
    const user = await renderList(ItemsPage);
    await screen.findByRole('heading', { name: 'Items' }, LOAD);
    await user.click(screen.getByRole('link', { name: 'Open item' }));
    const drawer = await screen.findByRole('dialog', {}, LOAD);
    expect(drawer).toHaveAttribute('data-presentation', 'drawer');
    expect(drawer.className).toContain('duration-150');
    expect(drawer.className).toContain('data-open:slide-in-from-right-12');
    expect(drawer.className).toContain('ease-out');
    expect(drawer.className).toContain('motion-reduce:data-open:animate-none');
    // No transition on width or position, so a dragged edge follows the pointer.
    expect(drawer.className).toContain('transition-none');
    // The blur is the unlayered overlay rule of styles.css; the drawer's backdrop is marked for the rule that drops it.
    const backdrop = document.querySelector('[data-slot="dialog-overlay"]');
    expect(backdrop).toHaveAttribute('data-presentation', 'drawer');
    const css = readFileSync(
      fileURLToPath(new URL('../../client/styles.css', import.meta.url)),
      'utf8',
    );
    expect(css).toMatch(
      /\[data-slot='dialog-overlay'\]\[data-presentation='drawer'\]\s*\)\s*\{[^}]*backdrop-filter:\s*none;/u,
    );
  });
});
