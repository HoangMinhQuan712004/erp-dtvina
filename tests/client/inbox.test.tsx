import { realtimeClientToken } from '@nocobase/app-client';
import {
  AuthenticationProvider,
  authenticationClientToken,
} from '@nocobase/app-plugin-authentication/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import packageMetadata from '../../package.json' with { type: 'json' };
import locales from '../../client/locales/index.js';
import { TooltipProvider } from '../../client/components/ui/tooltip';
import InboxPage from '../../client/pages/inbox.tsx';

const messages = [
  {
    id: 'm1',
    deliveryId: 'd1',
    notificationId: 'n1',
    title: 'Weekly report is ready',
    body: 'The sales report for week 40 is ready.',
    createdAt: '2026-10-01T08:00:00.000Z',
  },
  {
    id: 'm2',
    deliveryId: 'd2',
    notificationId: 'n2',
    title: 'Backup finished',
    body: 'All databases were backed up.',
    readAt: '2026-10-01T09:00:00.000Z',
    createdAt: '2026-10-01T07:00:00.000Z',
  },
  {
    id: 'm3',
    deliveryId: 'd3',
    notificationId: 'n3',
    title: 'Mai mentioned you',
    body: 'Mai mentioned you in KH00002.',
    createdAt: '2026-10-01T06:00:00.000Z',
    target: { type: 'route', path: '/records/customer/c9?comment=k1' },
  },
];

const calls: ApiCall[] = [];
const api = vi.fn((call: ApiCall) => {
  calls.push(call);
  const { path } = call;
  if (path === 'notificationInApp/messages/unreadCount')
    return { data: { count: 1 } };
  if (path === 'notificationInApp/messages')
    return { data: messages, meta: {} };
  if (path === 'notificationInApp/messages/m1/markRead') {
    return { data: { ...messages[0], readAt: '2026-10-01T10:00:00.000Z' } };
  }
  if (path.startsWith('documents/customer/records/c9/comments'))
    return {
      data: {
        items: [
          {
            id: 'k1',
            author: { id: 'u2', name: 'Mai' },
            body: 'Please check the credit limit @Linh',
            mentions: [{ id: 'user-1', name: 'Linh' }],
            files: [],
            replyTo: null,
            editedAt: null,
            createdAt: '2026-10-01T06:00:00.000Z',
            updatedAt: '2026-10-01T06:00:00.000Z',
            mine: false,
          },
        ],
        nextCursor: null,
      },
    };
  if (path.startsWith('documents/customer/records/c9/page'))
    return {
      data: {
        record: {
          id: 'c9',
          code: 'KH00002',
          name: 'Acme Trading',
          status: 'active',
        },
        type: {
          key: 'customer',
          kind: 'catalog',
          title: 'catalogs.customer.title',
          tone: 'teal',
        },
      },
    };
  if (path.startsWith('approvals/tasks/count')) return { data: { pending: 0 } };
  if (path.startsWith('approvals/tasks')) return { data: [], meta: {} };
  if (path.startsWith('work/count')) return { data: { mine: 0, queue: 0 } };
  if (path.startsWith('work/items')) return { data: [], meta: {} };
  return new Response(null, { status: 404 });
});

function renderInbox() {
  return renderWithApp(
    <AuthenticationProvider>
      <TooltipProvider>
        <InboxPage />
      </TooltipProvider>
    </AuthenticationProvider>,
    {
      route: '/inbox',
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: locales },
      fetch: answerApi(api),
      services: (app) => {
        app.container.instance(authenticationClientToken, {
          getSession: async () => ({
            data: { user: { id: 'user-1' }, session: { id: 'session-1' } },
          }),
        });
        // Keep realtime hooks real while preventing a WebSocket connection in this page test.
        const realtime = app.container.resolve(realtimeClientToken);
        vi.spyOn(realtime, 'watch').mockReturnValue({ close: vi.fn() });
        vi.spyOn(realtime, 'subscribe').mockReturnValue(vi.fn());
        vi.spyOn(realtime, 'onOpen').mockReturnValue(vi.fn());
      },
    },
  );
}

it('lists the plugin messages as rows in one list and opens one in the drawer', async () => {
  await renderInbox();
  expect(
    await screen.findByRole('heading', { name: 'Inbox', level: 1 }),
  ).toBeInTheDocument();
  expect(await screen.findByText('Weekly report is ready')).toBeInTheDocument();
  // The unread number and the tab count come from the same source.
  expect(await screen.findByTestId('inbox-tab-count-unread')).toHaveTextContent(
    '1',
  );
  fireEvent.click(screen.getByText('Weekly report is ready'));
  expect(
    await screen.findByText('The sales report for week 40 is ready.'),
  ).toBeInTheDocument();
});

it('the drawer wraps a long title instead of cutting it', async () => {
  await renderInbox();
  await screen.findByText('Weekly report is ready');
  fireEvent.click(screen.getByText('Weekly report is ready'));
  await screen.findByText('The sales report for week 40 is ready.');
  const title = document.querySelector('[data-slot=inbox-drawer-title]')!;
  expect(title).toHaveTextContent('Weekly report is ready');
  // The title has the whole width under the thin row of buttons and wraps freely (inbox.md rules 25 and 26): no
  // `truncate`, no line clamp.
  expect(title.className).not.toContain('truncate');
  expect(title.className).not.toContain('line-clamp');
});

it('selecting rows shows the selection bar and clearing hides it', async () => {
  await renderInbox();
  await screen.findByText('Weekly report is ready');
  fireEvent.click(
    screen.getByRole('checkbox', { name: 'Select Weekly report is ready' }),
  );
  const bar = await screen.findByTestId('inbox-selection-bar');
  expect(bar).toHaveTextContent('1 selected');
  fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
  await waitFor(() =>
    expect(screen.queryByTestId('inbox-selection-bar')).toBeNull(),
  );
});

it('typing in the search box narrows the list after the pause', async () => {
  await renderInbox();
  await screen.findByText('Backup finished');
  const box = await screen.findByRole('searchbox', {
    name: 'Search every message',
  });
  fireEvent.change(box, { target: { value: 'weekly' } });
  await waitFor(
    () => expect(screen.queryByText('Backup finished')).toBeNull(),
    { timeout: 3000 },
  );
  expect(screen.getByText('Weekly report is ready')).toBeInTheDocument();
});

/** Laptop and wider: the list and a reading pane side by side (inbox.md rule 19), the drawer left for narrower screens. */
function wideScreen(): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width: 1024px'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

it('on a wide screen arrives with the first message open beside the list, then shows the one picked, with no drawer', async () => {
  wideScreen();
  try {
    await renderInbox();
    await waitFor(
      () => expect(screen.queryByTestId('inbox-pane-summary')).toBeNull(),
      { timeout: 3000 },
    );
    await waitFor(() =>
      expect(
        document.querySelector('[data-inbox-row][data-selected="true"]'),
      ).not.toBeNull(),
    );
    fireEvent.click((await screen.findAllByText('Weekly report is ready'))[0]);
    const pane = await screen.findByTestId('inbox-pane');
    expect(
      await within(pane).findByText('The sales report for week 40 is ready.'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('inbox-pane-summary')).toBeNull();
    // No overlay: the list stays reachable.
    expect(
      document.querySelector('[data-slot="route-overlay-content"]'),
    ).toBeNull();
    // The row is the selected one.
    expect(
      document.querySelector('[data-inbox-row][data-selected="true"]'),
    ).toHaveTextContent('Weekly report is ready');
  } finally {
    vi.unstubAllGlobals();
  }
});

it('on a wide screen a mention shows the comment, the record summary and a button to open it', async () => {
  wideScreen();
  try {
    await renderInbox();
    fireEvent.click(await screen.findByText('Mai mentioned you'));
    const pane = await screen.findByTestId('inbox-pane');
    await waitFor(() =>
      expect(pane).toHaveTextContent('Please check the credit limit'),
    );
    expect(pane).toHaveTextContent('Mai');
    await waitFor(() => expect(pane).toHaveTextContent('Acme Trading'));
    expect(pane.querySelector('[data-action="open-target"]')).toHaveTextContent(
      'Open Customers KH00002',
    );
    expect(pane.querySelector('[data-action="open-target"]')).toHaveAttribute(
      'href',
      '/records/customer/c9?comment=k1',
    );
  } finally {
    vi.unstubAllGlobals();
  }
});

it('below 1024 px there is no pane: a row opens the drawer as before', async () => {
  await renderInbox();
  await screen.findByText('Weekly report is ready');
  expect(screen.queryByTestId('inbox-pane')).toBeNull();
});
