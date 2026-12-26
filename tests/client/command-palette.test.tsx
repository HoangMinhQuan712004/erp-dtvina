// Phase 6l (docs/design/sidebar.md, "Tìm kiếm chung"): the command palette and the /search page. Built from
// tests/client/page-harness.test.tsx: real authentication and authorization hooks, the API answered by the fixture.
import { apiClientToken } from '@nocobase/app-client';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import {
  AuthenticationProvider,
  authenticationClientToken,
} from '@nocobase/app-plugin-authentication/client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import {
  CommandPaletteProvider,
  SEARCH_DEBOUNCE_MS,
  useRegisterListSearch,
} from '#components/command-palette';
import {
  bestDocuments,
  documentTypeTone,
  matchPages,
  type SearchGroup,
  type SearchResult,
} from '#components/command-palette-model';
import { registerSettingsIndex } from '#components/settings-form';
import { useTableFilterUrlState } from '#hooks/use-table-url-state';
import { toneOf } from '#components/tone';
import { foldSearchText, searchMatchRanges } from '#lib/search-text';

import packageMetadata from '../../package.json' with { type: 'json' };
import enUS from '../../client/locales/en-US.js';
import SearchPage from '../../client/pages/search/index.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import { routeKey } from '../../client/routing/route-navigation.js';

// The document routes a later phase registers (`#lib/document-links`): one type with a list, a create and a record page.
const catalogue = vi.hoisted(() => [
  {
    type: 'salesOrder',
    title: 'test.salesOrder',
    list: 'orders',
    create: 'orderNew',
    record: 'order',
  },
  // A second type the viewer may open, whose search does not answer in time.
  {
    type: 'invoice',
    title: 'test.invoice',
    list: 'invoices',
    create: 'invoiceNew',
    record: 'invoice',
  },
]);
vi.mock('#lib/document-links', async (importOriginal) => {
  const actual = await importOriginal<typeof import('#lib/document-links')>();
  return {
    ...actual,
    resolveDocumentLinks: (
      ...args: Parameters<typeof actual.resolveDocumentLinks>
    ) => actual.resolveDocumentLinks(args[0], args[1], args[2], catalogue),
  };
});

const loader = async () => ({ default: () => null });
function route(
  name: string,
  path: string,
  overrides: Partial<AppClientRegisteredRoute> = {},
): AppClientRegisteredRoute {
  return {
    name,
    id: name,
    path,
    auth: 'required',
    authz: 'skip',
    packageName: packageMetadata.name,
    source: 'application',
    componentLoader: loader,
    ...overrides,
  };
}
const customers = route('customers', '/customers', {
  navigation: { title: 'test.customerOrders' },
});
const routes: AppClientRegisteredRoute[] = [
  route('home', '/', { navigation: { title: 'test.home' } }),
  route('inbox', '/inbox'),
  {
    // Not named `sales`: the application's business roots are rearranged into subsystems (`#lib/module-map`).
    ...route('selling', '/sales', { componentLoader: undefined }),
    navigation: { title: 'test.sales' },
    children: [
      route('orders', '/sales/orders', {
        navigation: { title: 'test.salesOrders' },
        children: [
          route('orderNew', '/sales/orders/new'),
          route('order', '/sales/orders/:id'),
        ],
      }),
      route('reports', '/sales/reports', {
        navigation: { title: 'test.orderReports' },
      }),
      route('invoices', '/sales/invoices', {
        children: [route('invoice', '/sales/invoices/:id')],
      }),
    ],
  },
  customers,
];
// The viewer may not open "Customer orders": the palette must not offer it.
const access = { denied: new Set([routeKey(customers)]), loading: false };

const searchResult: SearchResult = {
  exact: [
    {
      type: 'salesOrder',
      // The tone the server resolved for the type (its own, else its subsystem's): it wins over the hash.
      tone: 'orange',
      id: '7',
      number: 'ORDER-7',
      label: 'Exact order',
      status: 'approved',
      createdAt: '2026-11-20T00:00:00Z',
    },
  ],
  groups: [
    {
      type: 'salesOrder',
      kind: 'document',
      title: 'test.salesOrder',
      subsystem: 'sales',
      tone: 'orange',
      state: 'ok',
      items: [
        {
          id: '1',
          number: 'SO-1',
          label: 'First order',
          status: 'draft',
          createdAt: '2026-11-19T00:00:00Z',
        },
      ],
      total: 1,
      totalCapped: false,
    },
    {
      type: 'invoice',
      kind: 'document',
      title: 'test.invoice',
      subsystem: 'sales',
      state: 'timeout',
      items: [],
      total: 0,
      totalCapped: false,
    },
  ],
};

let session: unknown;
let result: SearchResult = searchResult;
const getSession = vi.fn(async () => ({ data: session }));
/** A test's own answer to the sales order list, by its query; the one-row answer otherwise. */
let salesOrdersFor: ((query: Record<string, unknown>) => unknown) | undefined;
const api = vi.fn(({ method, path, query }: ApiCall) => {
  if (method === 'GET' && path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (method === 'GET' && path === 'search') return { data: result };
  if (method === 'GET' && path === 'documents/salesOrder')
    return {
      data: {
        key: 'salesOrder',
        kind: 'document',
        title: 'test.salesOrder',
        subsystem: 'sales',
        statuses: ['draft'],
        fields: [
          {
            name: 'number',
            type: 'string',
            title: 'documents.columns.number',
            common: true,
            filterable: true,
            searchable: true,
          },
          {
            name: 'customerName',
            type: 'string',
            title: 'test.customer',
            common: false,
            filterable: true,
            searchable: true,
          },
        ],
        lines: [],
      },
    };
  if (
    method === 'GET' &&
    path === 'documents/salesOrder/records' &&
    salesOrdersFor
  )
    return { data: salesOrdersFor((query ?? {}) as Record<string, unknown>) };
  if (method === 'GET' && path === 'documents/salesOrder/records')
    return {
      data: {
        items: [
          {
            id: '1',
            number: 'SO-1',
            customerName: 'Order King',
            status: 'draft',
            createdAt: '2026-11-19T00:00:00Z',
          },
        ],
        total: 1,
        totalCapped: false,
        refs: { users: {}, units: {} },
      },
    };
  if (method === 'GET' && path.startsWith('me/tableSettings/'))
    return { data: null };
  return new Response(null, { status: 404 });
});

function LocationProbe(): ReactElement {
  const location = useLocation();
  return (
    <span
      data-testid='location'
      data-origin={JSON.stringify(
        (location.state as { origin?: unknown } | null)?.origin ?? null,
      )}
    >
      {location.pathname + location.search}
    </span>
  );
}

/** A list page with a search box, as `DocumentListPage` registers itself. */
function OrdersPage(): ReactElement {
  const { q, setSearch } = useTableFilterUrlState();
  useRegisterListSearch({ title: 'Sales orders', search: setSearch });
  return <p>Orders list, search: {q || 'none'}</p>;
}

async function renderShell(at: string) {
  return renderWithApp(
    <AuthenticationProvider>
      <RouteTreeProvider routes={routes} access={access}>
        <CommandPaletteProvider>
          <LocationProbe />
          <button type='button'>Before</button>
          <Routes>
            <Route path='/' element={<p>Home page</p>} />
            <Route path='/sales/orders' element={<OrdersPage />} />
            <Route path='/sales/orders/new' element={<p>New order</p>} />
            <Route path='/sales/orders/:id' element={<p>Order record</p>} />
            <Route path='/sales/reports' element={<p>Reports</p>} />
            <Route path='/search' element={<SearchPage />} />
          </Routes>
        </CommandPaletteProvider>
      </RouteTreeProvider>
    </AuthenticationProvider>,
    {
      route: at,
      namespace: packageMetadata.name,
      namespaces: {
        [packageMetadata.name]: {
          ...enUS,
          test: {
            home: 'Home',
            sales: 'Sales',
            salesOrders: 'Sales orders',
            orderReports: 'Order reports',
            customerOrders: 'Customer orders',
            salesOrder: 'Sales order',
            invoice: 'Invoice',
            customer: 'Customer',
          },
        },
      },
      fetch: answerApi(api),
      services: (app) => {
        app.container.instance(authenticationClientToken, { getSession });
        app.container.singleton(
          authorizationClientToken,
          (resolver) =>
            new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
      },
    },
  );
}

const headings = (): string[] =>
  Array.from(document.querySelectorAll('[cmdk-group-heading]')).map(
    (heading) => heading.textContent ?? '',
  );
/** An option's text without its hidden parts (the icon tile and the Enter hint on the selected row). */
function optionText(option: Element | null): string {
  if (!option) return '';
  const copy = option.cloneNode(true) as Element;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => {
    hidden.remove();
  });
  return copy.textContent ?? '';
}
const selectedItem = (): string =>
  optionText(document.querySelector('[cmdk-item][data-selected="true"]'));

async function openPalette(user: ReturnType<typeof userEvent.setup>) {
  await user.keyboard('{Control>}k{/Control}');
  return screen.findByRole('combobox', {
    name: 'Search pages, documents and catalogs',
  });
}

beforeAll(() => {
  // cmdk keeps the selected row in view and measures its list; jsdom has no layout.
  Element.prototype.scrollIntoView ??= () => undefined;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
});

beforeEach(() => {
  api.mockClear();
  localStorage.clear();
  result = searchResult;
  session = {
    user: { id: 'u1', name: 'Lan', email: 'lan@example.com', image: null },
    session: { id: 's1' },
  };
});
afterEach(() => vi.useRealTimers());

describe('command palette', () => {
  it('lists its groups in the designed order, with pages filtered by permission and matches in bold', async () => {
    const user = userEvent.setup();
    await renderShell('/sales/orders');
    await screen.findByText('Orders list, search: none');
    const input = await openPalette(user);
    await user.type(input, 'order');

    await waitFor(() =>
      expect(headings()).toEqual([
        'Open document',
        'Pages',
        'Create',
        'Documents and catalogs',
        'In this list',
        'All results',
      ]),
    );
    const pages = screen.getByRole('group', { name: 'Pages' });
    expect(
      within(pages)
        .getAllByRole('option')
        .map((option) => optionText(option)),
    ).toEqual(['Order reportsSales', 'Sales ordersSales']);
    // Denied by page permission: never offered.
    expect(screen.queryByText('Customer orders')).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('group', { name: 'Create' })).getByRole('option'),
    ).toHaveTextContent('New Sales order');
    const documents = screen.getByRole('group', {
      name: 'Documents and catalogs',
    });
    expect(
      within(documents).getByRole('option', { name: /First order/u }),
    ).toBeInTheDocument();
    // A type that ran out of time says so and links to its list.
    expect(within(documents).getByText('Not loaded yet')).toBeInTheDocument();
    // Matched text is bold (strong), not coloured.
    const match = within(pages).getAllByText('Order')[0];
    expect(match.tagName).toBe('STRONG');
    expect(match.className).not.toMatch(/text-(primary|blue)/u);
    expect(api).toHaveBeenCalledWith({
      method: 'GET',
      path: 'search',
      query: { q: 'order', limit: '5' },
    });
  });

  it('searches documents only from 2 characters', async () => {
    const user = userEvent.setup();
    await renderShell('/');
    const input = await openPalette(user);
    await user.type(input, 'o');
    await new Promise((resolve) => setTimeout(resolve, 300));
    // Pages and "Create" filter on the device at once; documents wait for a second character.
    expect(headings()).toEqual(['Pages', 'Create']);
    expect(api.mock.calls.some(([call]) => call.path === 'search')).toBe(false);
  });

  // Speed guards (.agents/rules/performance.md, browser item 16).
  const searches = () =>
    api.mock.calls
      .map(([call]) => call)
      .filter((call) => call.path === 'search')
      .map((call) => (call.query as { q: string }).q);

  it('sends one search for text typed without a pause', async () => {
    const user = userEvent.setup({ delay: null });
    await renderShell('/');
    const input = await openPalette(user);
    await user.type(input, 'first order');
    // Pages are matched on the device, with no wait for the server.
    expect(headings()).toContain('All results');
    expect(searches()).toEqual([]);
    await screen.findByRole('option', { name: /First order/u });
    expect(searches()).toEqual(['first order']);
  });

  it('builds the settings catalogue once, not on every key', async () => {
    const build = vi.fn(() => []);
    const remove = registerSettingsIndex({
      id: 'speed-test',
      build,
      pathOf: () => '/sales/orders',
    });
    try {
      const user = userEvent.setup({ delay: null });
      await renderShell('/');
      const input = await openPalette(user);
      await user.type(input, 'sales orders');
      await screen.findByRole('option', { name: /Sales orders/u });
      expect(build).toHaveBeenCalledTimes(1);
    } finally {
      remove();
    }
  });

  it('keeps the rows that still match on screen while the next answer is on its way', async () => {
    const user = userEvent.setup();
    await renderShell('/');
    const input = await openPalette(user);
    await user.type(input, 'first');
    await screen.findByRole('option', { name: /First order/u });
    await user.type(input, ' o');
    // Before the next answer: the matching row is still there, with no waiting row in its place.
    expect(searches()).toEqual(['first']);
    expect(
      screen.getByRole('option', { name: /First order/u }),
    ).toBeInTheDocument();
    // A row the new text no longer matches leaves at once, so Enter can never open it.
    await user.type(input, 'zz');
    expect(screen.queryByRole('option', { name: /First order/u })).toBeNull();
  });

  it('does not search an unfinished syllable of an input method, and keeps the text', async () => {
    const user = userEvent.setup();
    await renderShell('/');
    const input = await openPalette(user);
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: 'hoa' } });
    fireEvent.change(input, { target: { value: 'hoá' } });
    await new Promise((resolve) => setTimeout(resolve, SEARCH_DEBOUNCE_MS * 2));
    expect(searches()).toEqual([]);
    expect(input).toHaveValue('hoá');
    fireEvent.compositionEnd(input);
    await waitFor(() => expect(searches()).toEqual(['hoá']));
    expect(input).toHaveValue('hoá');
  });

  it('selects the first row once an input method hands over the text', async () => {
    const user = userEvent.setup();
    // Two recent pages: with two rows leaving at once, cmdk by itself selects nothing.
    localStorage.setItem(
      'nocobase:search:recent:app:/:u1',
      JSON.stringify({
        pages: [
          { key: routeKey(routes[0]) },
          { key: routeKey(customers) },
          { key: routeKey(routes[2].children![1]) },
        ],
        documents: [],
      }),
    );
    await renderShell('/');
    const input = await openPalette(user);
    // Recent pages are on screen, one of them selected, while the word is being composed.
    const recent = await screen.findByRole('group', { name: 'Recent pages' });
    expect(within(recent).getAllByRole('option')).toHaveLength(2);
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: 'sales' } });
    fireEvent.compositionEnd(input);
    await waitFor(() => expect(selectedItem()).toBe('Sales ordersSales'));
  });

  it('moves with the arrow keys, opens with Enter and returns focus on Escape', async () => {
    const user = userEvent.setup();
    await renderShell('/');
    const before = screen.getByRole('button', { name: 'Before' });
    before.focus();
    const input = await openPalette(user);
    expect(input).toHaveFocus();
    await user.type(input, 'sales');
    await waitFor(() => expect(selectedItem()).toBe('Sales ordersSales'));
    await user.keyboard('{ArrowDown}');
    expect(selectedItem()).not.toBe('Sales ordersSales');
    await user.keyboard('{ArrowUp}');
    expect(selectedItem()).toBe('Sales ordersSales');

    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(before).toHaveFocus());

    await openPalette(user);
    await user.keyboard('sales');
    await waitFor(() => expect(selectedItem()).toBe('Sales ordersSales'));
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/sales/orders'),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("fills the open list's search with \"Search '…' in <list>\"", async () => {
    const user = userEvent.setup();
    await renderShell('/sales/orders');
    await screen.findByText('Orders list, search: none');
    const input = await openPalette(user);
    await user.type(input, 'king');
    await user.click(
      await screen.findByRole('option', {
        name: "Search 'king' in Sales orders",
      }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/sales/orders?q=king',
      ),
    );
    expect(screen.getByText('Orders list, search: king')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps recent pages and documents per user', async () => {
    const user = userEvent.setup();
    const first = await renderShell('/sales/reports');
    await screen.findByText('Reports');
    let input = await openPalette(user);
    // Opening a document from the results makes it recent.
    await user.type(input, 'first');
    await user.click(
      await screen.findByRole('option', { name: /First order/u }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/sales/orders/1',
      ),
    );
    await openPalette(user);
    const recentPages = await screen.findByRole('group', {
      name: 'Recent pages',
    });
    expect(within(recentPages).getByText('Order reports')).toBeInTheDocument();
    const recentDocuments = screen.getByRole('group', {
      name: 'Recent documents',
    });
    expect(
      within(recentDocuments).getByText('First order'),
    ).toBeInTheDocument();
    // The name alone, without the number in front (owner, 2026-11-25).
    expect(within(recentDocuments).queryByText('SO-1')).toBeNull();
    expect(
      Object.keys(localStorage).filter((key) => key.includes('search:recent')),
    ).toEqual([expect.stringMatching(/:u1$/u)]);
    first.unmount();

    // Another person in the same browser starts with nothing.
    session = {
      user: { id: 'u2', name: 'Minh', email: 'minh@example.com', image: null },
      session: { id: 's2' },
    };
    await renderShell('/');
    await screen.findByText('Home page');
    input = await openPalette(user);
    expect(input).toBeVisible();
    expect(
      screen.queryByRole('group', { name: 'Recent documents' }),
    ).toBeNull();
    const pages = await screen.findByRole('group', { name: 'Recent pages' });
    expect(within(pages).queryByText('Order reports')).toBeNull();
    expect(within(pages).getByText('Home')).toBeInTheDocument();
  });

  it('opens a record with the page it was opened from as its origin, so closing it returns there (inbox.md rule 16)', async () => {
    const user = userEvent.setup();
    // The memory router keeps no `history.state.idx`; the opener's index is read from the browser's own entry.
    const state = vi
      .spyOn(window.history, 'state', 'get')
      .mockReturnValue({ idx: 4 });
    try {
      await renderShell('/sales/reports');
      await screen.findByText('Reports');
      const input = await openPalette(user);
      await user.type(input, 'first');
      await user.click(
        await screen.findByRole('option', { name: /First order/u }),
      );
      await waitFor(() =>
        expect(screen.getByTestId('location')).toHaveTextContent(
          '/sales/orders/1',
        ),
      );
      expect(
        JSON.parse(screen.getByTestId('location').dataset.origin ?? 'null'),
      ).toEqual({ to: '/sales/reports', label: 'Previous page', idx: 4 });
    } finally {
      state.mockRestore();
    }
  });

  it('opens the search page with "See all results"', async () => {
    const user = userEvent.setup();
    await renderShell('/');
    const input = await openPalette(user);
    await user.type(input, 'order');
    await user.click(
      await screen.findByRole('option', {
        name: "See all results for 'order'",
      }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/search?q=order',
      ),
    );
  });
});

describe('search page', () => {
  it('keeps q and the type tab from the URL, as on a reload', async () => {
    const user = userEvent.setup();
    const view = await renderShell('/search?q=order&type=salesOrder');
    expect(
      await screen.findByRole('searchbox', {
        name: 'Search documents and catalogs',
      }),
    ).toHaveValue('order');
    const tab = await screen.findByRole('tab', { name: /Sales order/u });
    expect(tab).toHaveAttribute('aria-selected', 'true');
    // The type's own list, read with q.
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'GET',
        path: 'documents/salesOrder/records',
        // A search lists cancelled documents too (the shared list toolbar's `includeCancelled`).
        query: {
          includeCancelled: 'true',
          limit: '20',
          offset: '0',
          q: 'order',
        },
      }),
    );
    const name = await screen.findAllByText('Order', { selector: 'strong' });
    expect(name.length).toBeGreaterThan(0);
    // "Open in list" carries q.
    // A link drawn as a button (Base UI gives it the button role).
    expect(
      await screen.findByRole('button', { name: 'Open in list' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(/\/sales\/orders\?q=order$/u),
    );
    view.unmount();

    // A reload: the same URL brings back the same search and tab. With several papers of exactly that number the list
    // stays; one alone would be opened at once (#305).
    result = { ...searchResult, exact: [] };
    await renderShell('/search?q=order&type=salesOrder');
    expect(
      await screen.findByRole('tab', { name: /Sales order/u }),
    ).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('tab', { name: 'All' }));
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        /^\/search\?q=order$/u,
      ),
    );
    // "All": the type's five rows, each number linking to its record.
    expect(await screen.findByRole('link', { name: 'SO-1' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/sales\/orders\/1$/u),
    );
    expect(screen.getByText('This type did not answer in time.')).toBeVisible();
  });

  it('pages a type tab past the first page with the kept total and “next” from hasMore', async () => {
    const user = userEvent.setup();
    salesOrdersFor = (query) => {
      const offset = Number(query.offset ?? 0);
      const items = Array.from(
        { length: Math.min(20, 45 - offset) },
        (_, index) => ({
          id: String(offset + index + 1),
          number: `SO-${offset + index + 1}`,
          customerName: 'Order King',
          status: 'draft',
          createdAt: '2026-11-19T00:00:00Z',
        }),
      );
      return {
        items,
        hasMore: offset + items.length < 45,
        refs: { users: {}, units: {} },
        // The server counts on the first page only, unless asked (perf-database.md 1a).
        ...(offset === 0 || query.count === 'true'
          ? { total: 45, totalCapped: false }
          : {}),
      };
    };
    try {
      await renderShell('/search?q=order&type=salesOrder');
      expect(await screen.findByText('Page 1 of 3')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Go to next page' }));
      expect(
        await screen.findByRole('link', { name: 'SO-21' }),
      ).toBeInTheDocument();
      expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Go to next page' }),
      ).toBeEnabled();
      const second = api.mock.calls
        .map(([call]) => call)
        .filter(
          (call) =>
            call.path === 'documents/salesOrder/records' &&
            call.query?.offset === '20',
        );
      expect(second.map((call) => call.query?.count)).toEqual([undefined]);
      await user.click(screen.getByRole('button', { name: 'Go to next page' }));
      expect(
        await screen.findByRole('link', { name: 'SO-41' }),
      ).toBeInTheDocument();
      expect(screen.getByText('Page 3 of 3')).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Go to next page' }),
      ).toBeDisabled();
    } finally {
      salesOrdersFor = undefined;
    }
  });

  it("draws each section in the tone the server resolved for its type, else the type's hash", async () => {
    await renderShell('/search?q=order');
    const tiles = async (name: RegExp) =>
      (await screen.findByRole('heading', { name }))
        .querySelector('[data-slot="icon-tile"]')
        ?.getAttribute('data-tone');
    expect(await tiles(/^Sales order/u)).toBe('orange');
    // The invoice group did not answer: the warning pair, not an identity tone.
    expect(await tiles(/^Invoice/u)).toBeUndefined();
  });

  it('says what was not found', async () => {
    result = { exact: [], groups: [] };
    await act(async () => {
      await renderShell('/search?q=zz');
    });
    expect(await screen.findByText("Nothing found for 'zz'.")).toBeVisible();
  });
});

describe('palette model', () => {
  it('folds each letter once, however often it is compared', () => {
    const normalize = vi.spyOn(String.prototype, 'normalize');
    try {
      expect(foldSearchText('Ưu đãi ƯU ĐÃI ưu đãi 1')).toBe(
        'uu dai uu dai uu dai 1',
      );
      // Six accented letters (Ư ư đ Đ ã Ã); plain ones need no work at all.
      expect(normalize.mock.calls.length).toBeLessThanOrEqual(6);
      normalize.mockClear();
      foldSearchText('ưu đãi ưu đãi, lần nữa');
      foldSearchText('ưu đãi ưu đãi, lần nữa');
      // Only the letters not met above (ầ, ữ).
      expect(normalize.mock.calls.length).toBeLessThanOrEqual(2);
    } finally {
      normalize.mockRestore();
    }
  });

  it('prefers the tone the server resolved for a type and hashes the key only without one', () => {
    expect(documentTypeTone('salesOrder', 'violet')).toBe('violet');
    expect(documentTypeTone('salesOrder', undefined)).toBe(
      documentTypeTone('salesOrder', 'not-a-tone'),
    );
    expect(documentTypeTone('salesOrder', null)).toBe(toneOf('salesOrder'));
  });

  it('matches pages without accents, every word, starts first', () => {
    const pages = ['Người dùng', 'Tổ chức', 'Danh sách người dùng'].map(
      (title) => ({
        key: title,
        matchKeys: [title],
        path: '/',
        title,
        context: [],
      }),
    );
    expect(matchPages(pages, 'nguoi dung').map((page) => page.title)).toEqual([
      'Người dùng',
      'Danh sách người dùng',
    ]);
    expect(matchPages(pages, 'to chuc').map((page) => page.title)).toEqual([
      'Tổ chức',
    ]);
    expect(searchMatchRanges('Công ty Đông', 'cong dong')).toEqual([
      [0, 4],
      [8, 12],
    ]);
  });

  it('takes the best documents rank by rank across types, at most 8', () => {
    const group = (type: string, count: number): SearchGroup => ({
      type,
      kind: 'document',
      title: type,
      subsystem: 's',
      state: 'ok',
      total: count,
      totalCapped: false,
      items: Array.from({ length: count }, (_, index) => ({
        id: `${type}${index}`,
        number: null,
        label: null,
        status: null,
        createdAt: null,
      })),
    });
    expect(
      bestDocuments([group('a', 5), group('b', 5)]).map((row) => row.item.id),
    ).toEqual(['a0', 'b0', 'a1', 'b1', 'a2', 'b2', 'a3', 'b3']);
  });
});
