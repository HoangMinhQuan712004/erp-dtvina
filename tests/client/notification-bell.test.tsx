// The header's notification bell (docs/design/sidebar.md, "Chuông thông báo"): the unread badge, the panel of latest
// messages that loads only when opened, "Mark all read", opening a message in the inbox, and the empty state.
import { realtimeClientToken } from '@nocobase/app-client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { useLocation } from 'react-router';
import { expect, it, vi } from 'vitest';

import packageMetadata from '../../package.json' with { type: 'json' };
import locales from '../../client/locales/index.js';
import { NotificationBell } from '../../client/layouts/components/notification-bell.tsx';

const messages = [
  {
    id: 'm1',
    deliveryId: 'd1',
    notificationId: 'n1',
    title: 'Payment request PTT-0142 waits for you',
    body: 'Sent this morning.',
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

function Location(): ReactElement {
  const location = useLocation();
  return (
    <output data-testid='location'>
      {location.pathname + location.search}
    </output>
  );
}

async function renderBell(unread: number, api: (call: ApiCall) => unknown) {
  return renderWithApp(
    <>
      <NotificationBell inboxPath='/inbox' unread={unread} />
      <Location />
    </>,
    {
      route: '/',
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: locales },
      fetch: answerApi(api as never),
      services: (app) => {
        const realtime = app.container.resolve(realtimeClientToken);
        vi.spyOn(realtime, 'watch').mockReturnValue({
          close: vi.fn(),
        } as never);
        vi.spyOn(realtime, 'subscribe').mockReturnValue(vi.fn());
        vi.spyOn(realtime, 'onOpen').mockReturnValue(vi.fn());
      },
    },
  );
}

function answer(list: readonly unknown[]) {
  return vi.fn(({ path }: ApiCall) => {
    if (path === 'notificationInApp/messages') return { data: list, meta: {} };
    if (path === 'notificationInApp/messages/unreadCount')
      return { data: { count: 1 } };
    if (path === 'notificationInApp/messages/markAllRead')
      return { data: { count: 1 } };
    if (path === 'notificationInApp/messages/m1/markRead')
      return { data: { ...messages[0], readAt: '2026-10-01T10:00:00.000Z' } };
    return new Response(null, { status: 404 });
  });
}

it('shows the unread count, loads the latest messages only when opened, and opens one in the inbox', async () => {
  const api = answer(messages);
  await renderBell(1, api);
  const bell = await screen.findByRole('button', {
    name: 'Notifications, 1 unread',
  });
  expect(bell).toHaveTextContent('1');
  // A closed bell costs no message list request.
  expect(api).not.toHaveBeenCalledWith(
    expect.objectContaining({ path: 'notificationInApp/messages' }),
  );

  fireEvent.click(bell);
  expect(await screen.findByText('Backup finished')).toBeInTheDocument();
  expect(screen.getByText('1 unread')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'notificationInApp/messages/markAllRead',
        method: 'POST',
      }),
    ),
  );

  fireEvent.click(
    screen.getByRole('button', { name: /Payment request PTT-0142/u }),
  );
  await waitFor(() =>
    expect(screen.getByTestId('location')).toHaveTextContent('/inbox?item=m1'),
  );
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'notificationInApp/messages/m1/markRead',
        method: 'POST',
      }),
    ),
  );
});

it('caps the badge at 99+ and shows the empty state and the inbox link', async () => {
  await renderBell(120, answer([]));
  const bell = await screen.findByRole('button', {
    name: 'Notifications, 99+ unread',
  });
  expect(bell).toHaveTextContent('99+');
  fireEvent.click(bell);
  expect(await screen.findByText('No notifications yet')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Open the inbox' }));
  await waitFor(() =>
    expect(screen.getByTestId('location')).toHaveTextContent('/inbox'),
  );
});

it('has no badge when everything is read', async () => {
  await renderBell(0, answer([]));
  const bell = await screen.findByRole('button', { name: 'Notifications' });
  expect(bell).not.toHaveTextContent(/\d/u);
});

it('opens a message that has a page of its own straight on that page, and still marks it read', async () => {
  const mention = {
    ...messages[0],
    title: 'An nhắc đến bạn: khách hàng KH00001',
    target: {
      type: 'route',
      path: '/records/customer/c1?comment=k1',
    },
  };
  const api = answer([mention]);
  await renderBell(1, api);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Notifications, 1 unread' }),
  );
  fireEvent.click(
    await screen.findByRole('button', { name: /khách hàng KH00001/u }),
  );
  // One action to the record: not the inbox first and then a second click (inbox.md, "one action away").
  await waitFor(() =>
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/records/customer/c1?comment=k1',
    ),
  );
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'notificationInApp/messages/m1/markRead',
        method: 'POST',
      }),
    ),
  );
});
