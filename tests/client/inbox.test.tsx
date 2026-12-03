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
import { fireEvent, screen, waitFor } from '@testing-library/react';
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
