import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NotificationFigures } from '../../server/me/notification-figures.js';
import { notificationSettingsToken } from '../../server/notification-settings/service.js';
import NotificationsPage from '../../client/pages/me/notifications.js';
import PushDevicesForward from '../../client/pages/me/push-devices.js';
import { createAuthenticatedClientRenderer } from '../helpers/authenticated-client.js';

const renderAuthenticatedClient = createAuthenticatedClientRenderer();

// Personal settings › Thông báo (storage/ui-workflow/vong-3/ca-nhan-v4/ghi-chu.md) against the real in-process server. The test
// server has no channel configured and no delivery history, so the service's calls and the 30-day figures are
// answered here; the routes have their own server tests (tests/server/me-figures.test.ts).

const on = { required: false, enabled: true };
const must = { required: true, enabled: true };

function makeKinds() {
  return [
    {
      id: 'erp2.assign.waiting',
      group: 'assignment',
      category: 'Work',
      name: 'Work waiting',
      trigger: 'Work is waiting for you',
      channels: { inbox: { ...on }, push: { ...on }, email: { ...on } },
    },
    {
      id: 'erp2.record.comment',
      group: 'record',
      category: 'Comments',
      name: 'Comment on your record',
      trigger: 'Someone comments',
      channels: { inbox: { ...on }, push: { ...on }, email: { ...must } },
    },
  ];
}

const figure = (kind: string, pushSent: number, pushOpened: number) => ({
  kind,
  inbox: { sent: pushSent, opened: pushOpened },
  push: { sent: pushSent, opened: pushOpened },
  email: { sent: 0, opened: null },
});

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(() => vi.restoreAllMocks());

describe('Notifications', () => {
  async function render(figures = true) {
    const puts: string[] = [];
    const kinds = makeKinds();
    await renderAuthenticatedClient(<NotificationsPage />, {
      async prepare(server) {
        const service = server.application.container.resolve(
          notificationSettingsToken,
        );
        vi.spyOn(service, 'personalKinds').mockImplementation(
          async () => structuredClone(kinds) as never,
        );
        vi.spyOn(service, 'setPersonalChoice').mockImplementation(
          async (_user, id, channel, enabled) => {
            puts.push(`${id}/${channel}/${enabled}`);
            const kind = kinds.find((item) => item.id === id)!;
            (kind.channels as Record<string, { enabled: boolean }>)[
              channel
            ]!.enabled = enabled;
            return structuredClone(kind) as never;
          },
        );
        vi.spyOn(NotificationFigures.prototype, 'kinds').mockResolvedValue(
          (figures
            ? [
                figure('erp2.assign.waiting', 60, 45),
                figure('erp2.record.comment', 186, 9),
              ]
            : []) as never,
        );
      },
    });
    return { puts, user: userEvent.setup() };
  }

  it('suggests the one kind that pushed most and was opened least, and does it with one tap', async () => {
    const { puts, user } = await render();
    expect(
      await screen.findByRole('heading', { level: 1, name: /^Notifications/ }),
    ).toBeVisible();
    const suggestion = await screen.findByTestId('suggestion');
    expect(suggestion).toHaveTextContent(
      '“Comment on your record” pushed 186 notices to your phone in the last 30 days and you opened 9.',
    );
    // The effect is a figure from the person's own 30 days, not a promise.
    expect(suggestion).toHaveTextContent(/about \d+ notices a day left/u);
    await user.click(
      within(suggestion).getByRole('button', { name: 'Inbox only' }),
    );
    await waitFor(() =>
      expect(puts).toEqual(['erp2.record.comment/push/false']),
    );
    // Only the Inbox was kept for that kind and the person's way of receiving is now "Only my work".
    await waitFor(() =>
      expect(screen.getByTestId('notify-mode-mine')).toHaveAttribute(
        'aria-checked',
        'true',
      ),
    );
    expect(screen.queryByTestId('suggestion')).toBeNull();
  });

  it('shows no suggestion and no forecast figures when there is no history to judge by', async () => {
    await render(false);
    await screen.findByTestId('notify-mode-everything');
    expect(screen.queryByTestId('suggestion')).toBeNull();
    // Nothing known yet: no number is invented for a mode.
    expect(screen.getByTestId('notify-mode-everything')).not.toHaveTextContent(
      'notices/day',
    );
  });

  it('lists the groups with the state of each channel and opens the table of kinds on that group', async () => {
    const { puts, user } = await render();
    const groups = await screen.findAllByTestId('notification-group');
    expect(groups).toHaveLength(2);
    const comments = groups.find((item) =>
      within(item).queryByText('Comments'),
    )!;
    expect(comments).toBeDefined();
    await user.click(
      within(comments).getByRole('button', { name: 'Edit each kind' }),
    );
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText('Notices kind by kind')).toBeVisible();
    expect(within(sheet).getByText('Rarely opened')).toBeVisible();
    // The channel the company requires is a lock; the others are switches.
    const inbox = within(sheet).getByRole('switch', {
      name: 'Comment on your record: Inbox',
    });
    expect(
      within(sheet).queryByRole('switch', {
        name: 'Comment on your record: Email',
      }),
    ).toBeNull();
    await user.click(inbox);
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(puts).toEqual(['erp2.record.comment/inbox/false']),
    );
  });

  it('names the three channels Inbox, Push notifications and Email, and lists the places a notice goes', async () => {
    await render();
    const places = await screen.findByRole('region', { name: 'Where it goes' });
    expect(within(places).getByText('Inbox')).toBeVisible();
    expect(within(places).getByText('Email')).toBeVisible();
    // jsdom has no service worker, so the page says why this device cannot be turned on.
    expect(
      await within(places).findByText(
        'This browser does not support push notifications',
      ),
    ).toBeVisible();
  });
});

describe('The old Browser notifications page', () => {
  it('forwards to Notifications', async () => {
    await renderAuthenticatedClient(<PushDevicesForward />);
    // The forward leaves nothing of its own on screen.
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  });
});
