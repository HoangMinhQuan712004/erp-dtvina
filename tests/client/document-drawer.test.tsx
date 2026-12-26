// A record of a document type opens in the right-hand drawer over its list, and the drawer is the record's page
// (docs/design/drawer.md, "Chứng từ và danh mục: ngăn là trang của bản ghi"). The application registers no document
// type yet, so the test declares a fake one, `orders`, as a real type would: the list route, and the record's drawer as
// its child route at the address `recordHref` gives. Started from tests/client/page-harness.test.tsx.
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
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { Routes, useLocation, useParams } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  DocumentListPage,
  type DocumentTypeDescription,
} from '../../client/components/document-list.js';
import type { RecordPageBundle } from '../../client/components/record-page/model.js';
import { DocumentRecordDrawer } from '../../client/components/record-page/record-drawer.js';
import { clearDrawerSettingsCache } from '../../client/hooks/use-drawer-settings.js';
import enUS from '../../client/locales/en-US.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import { renderRouteTree } from '../../client/routing/route-tree.js';
import { SignedIn, signedInServices } from './signed-in.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const LOAD = { timeout: 10_000 };
const copy = { ...enUS, orders: { title: 'Orders', customer: 'Customer' } };

const description: DocumentTypeDescription = {
  key: 'orders',
  kind: 'document',
  title: 'orders.title',
  subsystem: 'sales',
  statuses: ['draft', 'review', 'approved'],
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
      name: 'status',
      type: 'string',
      title: 'documents.columns.status',
      common: true,
      filterable: true,
      searchable: false,
    },
    {
      name: 'customerName',
      type: 'string',
      title: 'orders.customer',
      common: false,
      filterable: true,
      searchable: true,
    },
  ],
  lines: [],
};

const bundle: RecordPageBundle = {
  record: {
    id: 'r1',
    number: 'SO-001',
    status: 'draft',
    ownerId: 'u-1',
    createdById: 'u-1',
    updatedById: 'u-1',
    createdAt: '2026-11-20T03:00:00.000Z',
    updatedAt: '2026-11-21T03:00:00.000Z',
  },
  refs: { users: { 'u-1': 'Lan Tran' }, units: {} },
  type: {
    key: 'orders',
    kind: 'document',
    title: 'orders.title',
    tone: 'sky',
    subsystem: 'sales',
  },
  permissions: {
    update: true,
    delete: false,
    duplicate: false,
    changeOwner: false,
    cancel: false,
    comment: true,
  },
  process: { status: 'draft', version: 1, transitions: [], history: [] },
  related: { ancestors: [], descendants: [], pending: [] },
  approval: { taskId: null, hasRuns: false },
  commentCount: 0,
};

let stored: unknown = null;
const api = vi.fn((call: ApiCall) => {
  const { method, path } = call;
  if (path.startsWith('me/tableSettings/')) {
    if (method === 'GET') return { data: stored };
    return new Response(null, { status: 204 });
  }
  if (method === 'GET' && path === 'documents/orders')
    return { data: description };
  if (method === 'GET' && path === 'documents/orders/records')
    return {
      data: {
        items: [
          {
            id: 'r1',
            number: 'SO-001',
            status: 'draft',
            customerName: 'ACME Steel',
          },
        ],
        total: 1,
        totalCapped: false,
        refs: { users: {}, units: {} },
      },
    };
  if (method === 'GET' && path === 'documents/orders/records/r1/page')
    return { data: bundle };
  if (method === 'GET' && path === 'documents/orders/records/r1/process')
    return { data: bundle.process };
  if (method === 'GET' && path.startsWith('documents/orders/records/r1/'))
    return { data: { items: [], nextCursor: null } };
  return new Response(null, { status: 404 });
});

const recordHref = (id: string) => `/orders/${id}`;

function OrdersList(): ReactElement {
  return (
    <DocumentListPage
      type='orders'
      recordHref={(record) => recordHref(record.id)}
    />
  );
}

/** The fake type's record drawer, its form state lifted as a real type's page would. */
function OrderDrawer(): ReactElement {
  const { id = '' } = useParams();
  const [note, setNote] = useState('');
  return (
    <DocumentRecordDrawer
      type='orders'
      recordId={id}
      recordHref={recordHref}
      list={{ label: 'Orders', to: '/orders' }}
      dirty={note !== ''}
      onSave={async () => setNote('')}
      onDiscard={() => setNote('')}
      tabs={[
        {
          value: 'details',
          label: 'Details',
          content: (
            <label>
              Delivery note
              <input
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
          ),
        },
      ]}
    />
  );
}

function LocationProbe(): ReactElement {
  const location = useLocation();
  return (
    <output data-testid='location'>{`${location.pathname}${location.search}`}</output>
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
  route('orders', '/orders', OrdersList, {
    children: [
      route('order', '/orders/:id', OrderDrawer, {
        presentation: { kind: 'drawer', title: 'recordPage.drawerTitle' },
      }),
    ],
  }),
];

function setViewport(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: width,
  });
  window.dispatchEvent(new Event('resize'));
}

beforeEach(() => {
  stored = null;
  api.mockClear();
  clearDrawerSettingsCache();
  setViewport(1440);
  // jsdom has no media queries: a `max-width` query matches below the window's width, nothing else does.
  vi.stubGlobal('matchMedia', (query: string) => {
    const max = /max-width:\s*(\d+)/u.exec(query);
    return {
      matches: max ? window.innerWidth <= Number(max[1]) : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    };
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function renderAt(path = '/orders?q=ACME') {
  const user = userEvent.setup();
  await renderWithApp(
    <SignedIn>
      <RouteTreeProvider routes={routes}>
        <LocationProbe />
        <Routes>{renderRouteTree(routes)}</Routes>
      </RouteTreeProvider>
    </SignedIn>,
    {
      route: path,
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: copy },
      fetch: answerApi(api),
      services(app) {
        signedInServices(app);
        app.container.singleton(
          authorizationClientToken,
          (resolver) =>
            new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
      },
    },
  );
  await screen.findByRole('heading', { name: 'Orders' }, LOAD);
  return user;
}

const location = () => screen.getByTestId('location').textContent;
const row = async () =>
  (await screen.findByRole('cell', { name: 'ACME Steel' }, LOAD)).closest(
    'tr',
  )!;

describe("a document's record drawer", () => {
  it('opens the record page over the list from a click on its row, at one address per record', async () => {
    const user = await renderAt();
    const number = within(await row()).getByRole('link', { name: 'SO-001' });
    // The number links to the record's address, the list's query kept for closing back to it.
    expect(number).toHaveAttribute('href', '/orders/r1?q=ACME');
    await user.click(await screen.findByRole('cell', { name: 'ACME Steel' }));
    expect(location()).toBe('/orders/r1?q=ACME');
    const drawer = await screen.findByRole('dialog', { name: 'Orders' }, LOAD);
    // The drawer is the record's page: its own header, tabs and the type's form.
    expect(
      await within(drawer).findByRole('heading', { name: 'SO-001' }, LOAD),
    ).toBeInTheDocument();
    expect(within(drawer).getByRole('tab', { name: 'Details' })).toBeVisible();
    expect(within(drawer).getByLabelText('Delivery note')).toBeInTheDocument();
    // The full-size button sits in the record's head, off by default.
    expect(
      within(drawer).getByRole('button', { name: enUS.drawer.expand }),
    ).toHaveAttribute('aria-pressed', 'false');
    // The list stays behind it.
    expect(
      screen.getByRole('cell', { name: 'ACME Steel', hidden: true }),
    ).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(location()).toBe('/orders?q=ACME'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens the record in a new tab on Ctrl or Cmd + click and on a middle click', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await renderAt();
    const cell = await screen.findByRole('cell', { name: 'ACME Steel' });
    fireEvent.click(cell, { ctrlKey: true });
    fireEvent.click(cell, { metaKey: true });
    fireEvent(cell, new MouseEvent('auxclick', { bubbles: true, button: 1 }));
    expect(open).toHaveBeenCalledTimes(3);
    for (const [href, target] of open.mock.calls) {
      expect(String(href)).toMatch(/\/orders\/r1\?q=ACME$/u);
      expect(target).toBe('_blank');
    }
    expect(location()).toBe('/orders?q=ACME');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens straight from a link to the record, over its list', async () => {
    await renderAt('/orders/r1');
    const drawer = await screen.findByRole('dialog', { name: 'Orders' }, LOAD);
    expect(
      await within(drawer).findByRole('heading', { name: 'SO-001' }, LOAD),
    ).toBeInTheDocument();
  });

  it('asks before closing with unsaved changes, by Escape and by the close button', async () => {
    const user = await renderAt('/orders/r1');
    const drawer = await screen.findByRole('dialog', { name: 'Orders' }, LOAD);
    await user.type(
      await within(drawer).findByLabelText('Delivery note', {}, LOAD),
      'Call first',
    );
    await user.keyboard('{Escape}');
    // The record page's own question (record-page.md), asked once for every way of closing.
    const question = await screen.findByRole('alertdialog', {
      name: /discard/i,
    });
    expect(location()).toBe('/orders/r1');
    await user.click(
      within(question).getByRole('button', { name: 'Keep editing' }),
    );
    expect(within(drawer).getByLabelText('Delivery note')).toHaveValue(
      'Call first',
    );

    await user.click(
      within(drawer).getByRole('button', {
        name: enUS.routeOverlay?.close ?? 'Close',
      }),
    );
    const again = await screen.findByRole('alertdialog', { name: /discard/i });
    await user.click(within(again).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(location()).toBe('/orders'));
  });

  it('remembers the full-size choice per person and type', async () => {
    const user = await renderAt('/orders/r1');
    const drawer = await screen.findByRole('dialog', { name: 'Orders' }, LOAD);
    // The frame comes first and the record after it: wait for the record's own head.
    await within(drawer).findByRole('heading', { name: 'SO-001' }, LOAD);
    await user.click(
      within(drawer).getByRole('button', { name: enUS.drawer.expand }),
    );
    expect(
      within(drawer).getByRole('button', { name: enUS.drawer.collapse }),
    ).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() =>
      expect(
        api.mock.calls
          .map(([call]) => call)
          .filter(
            (call) =>
              call.path.startsWith('me/tableSettings/') &&
              call.method === 'PUT',
          )
          .at(-1),
      ).toMatchObject({
        path: 'me/tableSettings/drawer.documents.orders',
        json: { drawer: { expanded: true } },
      }),
    );
  });

  it("shows the drawer's expand and close buttons in the record's head, with no bar of their own above it", async () => {
    await renderAt('/orders/r1');
    const drawer = await screen.findByRole('dialog', { name: 'Orders' }, LOAD);
    await within(drawer).findByRole('heading', { name: 'SO-001' }, LOAD);
    const head = drawer.querySelector<HTMLElement>(
      '[data-slot="record-header"]',
    )!;
    const close = enUS.routeOverlay?.close ?? 'Close';
    // One of each, in the head's first row: expand before the title, × after the actions (owner, 2026-11-24).
    expect(within(drawer).getAllByRole('button', { name: close })).toHaveLength(
      1,
    );
    expect(within(head).getByRole('button', { name: close })).toBeVisible();
    expect(
      within(head).getByRole('button', { name: enUS.drawer.expand }),
    ).toBeVisible();
    expect(
      head.firstElementChild?.contains(
        within(head).getByRole('button', { name: enUS.drawer.expand }),
      ),
    ).toBe(true);
    // The × has its own column after the actions (`record-header-close`), so the actions can drop to their own row on a phone.
    const closeColumn = head.querySelector('[data-slot="record-header-close"]');
    expect(closeColumn).toBe(
      head.querySelector('[data-slot="record-header-actions"]')
        ?.nextElementSibling,
    );
    expect(
      within(closeColumn as HTMLElement).getByRole('button'),
    ).toHaveAccessibleName(close);
    // The drawer's own head is only read out.
    expect(
      drawer.querySelector('[data-slot="route-overlay-header"]'),
    ).toHaveClass('sr-only');
  });

  it('has neither the full-size button nor the edge on a phone', async () => {
    setViewport(390);
    await renderAt('/orders/r1');
    const drawer = await screen.findByRole('dialog', { name: 'Orders' }, LOAD);
    await within(drawer).findByRole('heading', { name: 'SO-001' }, LOAD);
    expect(
      within(drawer).queryByRole('button', { name: enUS.drawer.expand }),
    ).toBeNull();
    expect(
      screen.queryByRole('separator', { name: enUS.drawer.resize }),
    ).toBeNull();
    // × ends the title's row instead of a bar of its own.
    expect(
      within(
        drawer.querySelector<HTMLElement>('[data-slot="record-header"]')!,
      ).getByRole('button', { name: enUS.routeOverlay?.close ?? 'Close' }),
    ).toBeVisible();
  });
});
