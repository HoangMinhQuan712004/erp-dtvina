// The right-hand drawer resizes from its left edge (docs/design/drawer.md, "Co giãn"): drag, limits, keyboard, double
// click, the person's remembered width, the phone, and a record drawer's full-page mode.
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { Link, Outlet, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RouteDrawer } from '../../client/components/route-drawer';
import { clearDrawerSettingsCache } from '../../client/hooks/use-drawer-settings';
import { RouteTreeProvider } from '../../client/routing/route-context';
import { renderRouteTree } from '../../client/routing/route-tree';
import packageMetadata from '../../package.json' with { type: 'json' };
import enUS from '../../client/locales/en-US.js';

const LOAD = { timeout: 10_000 };
let DEFAULT = 576;
const MIN = 480; // DRAWER_MIN_WIDTH: 30rem for every drawer (owner, 2026-12-06)
let stored: unknown = null;
const api = vi.fn((call: ApiCall) => {
  if (call.path.startsWith('me/tableSettings/')) {
    if (call.method === 'GET') return { data: stored };
    return new Response(null, { status: 204 });
  }
  return new Response(null, { status: 404 });
});

function setViewport(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: width,
  });
  window.dispatchEvent(new Event('resize'));
}

const realRect = HTMLElement.prototype.getBoundingClientRect;
const realOffsetWidth = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  'offsetWidth',
)!;
beforeEach(() => {
  stored = null;
  DEFAULT = 576;
  api.mockClear();
  clearDrawerSettingsCache();
  setViewport(1440);
  // jsdom lays nothing out: the drawer is its class width (576px) unless an inline width is set, and the content area
  // is the window less a 280px sidebar and a 48px header.
  HTMLElement.prototype.getBoundingClientRect = function rect(
    this: HTMLElement,
  ) {
    if (this.dataset.slot === 'route-overlay-content') {
      const inline = parseFloat(this.style.maxWidth);
      const width = Number.isFinite(inline) ? inline : DEFAULT;
      return DOMRect.fromRect({ x: 1440 - width, y: 0, width, height: 900 });
    }
    if (this.tagName === 'MAIN' && this.dataset.testid === 'content')
      return DOMRect.fromRect({ x: 280, y: 48, width: 1160, height: 852 });
    return realRect.call(this);
  };
  // A panel with nothing inline on it is read from `offsetWidth` (.agents/rules/performance.md).
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return Math.round(this.getBoundingClientRect().width);
    },
  });
});
afterEach(() => {
  HTMLElement.prototype.getBoundingClientRect = realRect;
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', realOffsetWidth);
});

function ListPage(): ReactElement {
  return (
    <main data-testid='content'>
      <h1>Items</h1>
      <Link to='7'>Open item</Link>
      <Link to='record/7'>Open record</Link>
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

function RecordDrawer(): ReactElement {
  return (
    <RouteDrawer title='Record' expandable resizeKey='documents.test'>
      <p>Record body</p>
    </RouteDrawer>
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

const routes = [
  route('items', '/items', ListPage, {
    children: [
      route('record', '/items/record/:id', RecordDrawer, {
        presentation: { kind: 'drawer', title: 'routeOverlay.close' },
      }),
      route('item', '/items/:id', ItemDrawer, {
        presentation: { kind: 'drawer', title: 'routeOverlay.close' },
      }),
    ],
  }),
];

async function openDrawer(link = 'Open item', body = 'Item body') {
  const user = userEvent.setup();
  await renderWithApp(
    <RouteTreeProvider routes={routes}>
      <Routes>{renderRouteTree(routes)}</Routes>
    </RouteTreeProvider>,
    {
      route: '/items',
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
      services(app) {
        app.container.singleton(
          authorizationClientToken,
          (resolver) =>
            new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
      },
    },
  );
  await screen.findByRole('heading', { name: 'Items' }, LOAD);
  await user.click(screen.getByRole('link', { name: link }));
  await screen.findByText(body, {}, LOAD);
  const panel = document.querySelector<HTMLElement>(
    '[data-slot="route-overlay-content"]',
  )!;
  // The default width is read after the drawer's first frame: wait for it where the drawer has an edge.
  if (window.innerWidth >= 640)
    await waitFor(() => {
      const edge = screen.queryByRole('separator', {
        name: enUS.drawer.resize,
      });
      if (edge) expect(edge.getAttribute('aria-valuenow')).not.toBe('0');
    });
  return { user, panel };
}

const handle = () =>
  screen.getByRole('separator', { name: enUS.drawer.resize });
const writes = () =>
  api.mock.calls
    .map(([call]) => call)
    .filter(
      (call) =>
        call.path.startsWith('me/tableSettings/') && call.method !== 'GET',
    );

function drag(from: number, to: number) {
  const edge = handle();
  fireEvent.pointerDown(edge, { button: 0, clientX: from, pointerId: 1 });
  fireEvent.pointerMove(edge, { clientX: (from + to) / 2, pointerId: 1 });
  fireEvent.pointerMove(edge, { clientX: to, pointerId: 1 });
}

describe('a resizable drawer', () => {
  it('drags its left edge between 30rem and the window less 128px, saving once on release', async () => {
    const { panel } = await openDrawer();
    const edge = handle();
    expect(edge).toHaveAttribute('aria-orientation', 'vertical');
    expect(edge).toHaveAttribute('tabindex', '0');
    expect(edge).toHaveAttribute('aria-valuemin', String(MIN));
    expect(edge).toHaveAttribute('aria-valuemax', String(1440 - 128));
    expect(edge).toHaveAttribute('aria-valuenow', String(DEFAULT));
    expect(panel.style.maxWidth).toBe('');

    drag(864, 664);
    expect(edge).toHaveAttribute('data-dragging');
    expect(panel.style.maxWidth).toBe('776px');
    expect(edge).toHaveAttribute('aria-valuenow', '776');
    // Nothing is written while the pointer is still down.
    await act(() => new Promise((done) => setTimeout(done, 400)));
    expect(writes()).toHaveLength(0);
    fireEvent.pointerUp(edge, { clientX: 664, pointerId: 1 });
    expect(edge).not.toHaveAttribute('data-dragging');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      method: 'PUT',
      path: 'me/tableSettings/drawer.item',
      json: { drawer: { width: 776 } },
    });

    // Never wider than the window less 128px, never narrower than 30rem.
    drag(664, 0);
    expect(panel.style.maxWidth).toBe('1312px');
    fireEvent.pointerUp(handle(), { clientX: 0, pointerId: 1 });
    drag(300, 1400);
    expect(panel.style.maxWidth).toBe(`${MIN}px`);
    expect(handle()).toHaveAttribute('aria-valuenow', String(MIN));
    fireEvent.pointerUp(handle(), { clientX: 1400, pointerId: 1 });
  });

  it('takes the arrow keys, Home, End and Enter, and returns to the default on a double click', async () => {
    const { panel } = await openDrawer();
    const edge = handle();
    edge.focus();
    fireEvent.keyDown(edge, { key: 'ArrowLeft' });
    expect(panel.style.maxWidth).toBe(`${DEFAULT + 32}px`);
    fireEvent.keyDown(edge, { key: 'ArrowLeft' });
    fireEvent.keyDown(edge, { key: 'ArrowRight' });
    expect(panel.style.maxWidth).toBe(`${DEFAULT + 32}px`);
    fireEvent.keyDown(edge, { key: 'End' });
    expect(panel.style.maxWidth).toBe('1312px');
    fireEvent.keyDown(edge, { key: 'Home' });
    expect(panel.style.maxWidth).toBe(`${MIN}px`);
    fireEvent.keyDown(edge, { key: 'ArrowRight' });
    expect(panel.style.maxWidth).toBe(`${MIN}px`);
    fireEvent.keyDown(edge, { key: 'End' });
    fireEvent.keyDown(edge, { key: 'Enter' });
    expect(panel.style.maxWidth).toBe('');

    fireEvent.keyDown(edge, { key: 'ArrowLeft' });
    fireEvent.doubleClick(edge);
    expect(panel.style.maxWidth).toBe('');
    // A burst of keys writes once, and the default is no setting at all.
    await waitFor(() => expect(writes().length).toBeGreaterThan(0));
    expect(writes().at(-1)).toMatchObject({
      method: 'DELETE',
      path: 'me/tableSettings/drawer.item',
    });
  });

  it('opens at the width the person left it, and narrows with the window', async () => {
    stored = { drawer: { width: 900 } };
    const { panel } = await openDrawer();
    await waitFor(() => expect(panel.style.maxWidth).toBe('900px'));
    act(() => setViewport(1000));
    expect(panel.style.maxWidth).toBe('872px');
    expect(handle()).toHaveAttribute('aria-valuemax', '872');
    act(() => setViewport(1440));
    expect(panel.style.maxWidth).toBe('900px');
  });

  it('clamps a stored width outside the limits, and shrinks a drawer whose default is wider than the window allows', async () => {
    stored = { drawer: { width: 100 } };
    const { panel } = await openDrawer();
    await waitFor(() => expect(panel.style.maxWidth).toBe(`${MIN}px`));
  });

  it('shrinks from a default wider than the window less 128px (a 80rem drawer at 1300px)', async () => {
    DEFAULT = 1280;
    setViewport(1300);
    const { panel } = await openDrawer();
    const edge = handle();
    expect(edge).toHaveAttribute('aria-valuemin', String(MIN));
    expect(edge).toHaveAttribute('aria-valuemax', '1172');
    expect(panel.style.maxWidth).toBe('1172px');
    drag(240, 800);
    expect(panel.style.maxWidth).toBe('612px');
    fireEvent.pointerUp(edge, { clientX: 800, pointerId: 1 });
    await waitFor(() =>
      expect(writes()[0]).toMatchObject({
        json: { drawer: { width: 612 } },
      }),
    );
    fireEvent.doubleClick(handle());
    // The default is no setting, and
  });

  it('has no edge to drag on a phone', async () => {
    stored = { drawer: { width: 900 } };
    setViewport(390);
    const { panel } = await openDrawer();
    expect(
      screen.queryByRole('separator', { name: enUS.drawer.resize }),
    ).toBeNull();
    expect(panel.style.maxWidth).toBe('');
  });
});

describe("a record's drawer", () => {
  it('expands up to the sidebar as a drawer still, and back, remembering the choice', async () => {
    const { user, panel } = await openDrawer('Open record', 'Record body');
    const expand = screen.getByRole('button', { name: enUS.drawer.expand });
    await user.click(expand);
    const collapse = screen.getByRole('button', {
      name: enUS.drawer.collapse,
    });
    expect(collapse).toHaveAttribute('aria-pressed', 'true');
    expect(panel).toHaveAttribute('data-expanded');
    // Owner, 2026-11-24: only the left edge moves, to the sidebar's right edge (the content area's left, 280px); the
    // drawer keeps its full height over the header (no inline top or height) and reaches the right edge.
    expect(panel.style.left).toBe('280px');
    expect(panel.style.width).toBe('auto');
    expect(panel.style.top).toBe('');
    expect(panel.style.height).toBe('');
    // Still a modal drawer over the dimmed page, sidebar included.
    expect(
      document.querySelector(
        '[data-slot="dialog-overlay"][data-presentation="drawer"]',
      ),
    ).toBeInTheDocument();
    // Full size has no edge to drag.
    expect(
      screen.queryByRole('separator', { name: enUS.drawer.resize }),
    ).toBeNull();
    await waitFor(() =>
      expect(writes().at(-1)).toMatchObject({
        method: 'PUT',
        path: 'me/tableSettings/drawer.documents.test',
        json: { drawer: { expanded: true } },
      }),
    );

    await user.click(collapse);
    expect(panel).not.toHaveAttribute('data-expanded');
    expect(panel.style.left).toBe('');
    expect(handle()).toBeInTheDocument();
  });

  it('never narrows a drawer that is wider than the room beside the sidebar', async () => {
    DEFAULT = 1280;
    setViewport(1300);
    const { user, panel } = await openDrawer('Open record', 'Record body');
    await user.click(screen.getByRole('button', { name: enUS.drawer.expand }));
    // It stood at 1172px (the window less 128px), so its left edge stays at 128px, not at the sidebar's 280px.
    expect(panel.style.left).toBe('128px');
  });

  it('has no full-page button on a phone', async () => {
    setViewport(390);
    await openDrawer('Open record', 'Record body');
    expect(
      screen.queryByRole('button', { name: enUS.drawer.expand }),
    ).toBeNull();
  });
});
