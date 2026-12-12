import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { notificationSettingsToken } from '../../server/notification-settings/service.js';
import AgentPage from '../../client/pages/me/agent.js';
import PersonalKeysPage from '../../client/pages/me/api-keys/list.js';
import NotificationsPage from '../../client/pages/me/notifications.js';
import PushDevicesPage from '../../client/pages/me/push-devices.js';
import SecurityPage from '../../client/pages/me/security.js';
import agents from '@nocobase/app-plugin-agents/client';
import { createAuthenticatedClientRenderer } from '../helpers/authenticated-client.js';

const agentsPlugin = agents();
const renderAuthenticatedClient = createAuthenticatedClientRenderer();

// The pages of Personal settings (docs/design/vong-2-ca-nhan.md) run against the real in-process server, which answers
// only the signed-in person's own keys, devices and preferences.

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }));
});

describe('Account and security', () => {
  it('shows who is signed in, the password row and this device, and opens the change-password dialog', async () => {
    await renderAuthenticatedClient(<SecurityPage />);
    const user = userEvent.setup();
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Account and security',
      }),
    ).toBeVisible();
    // The session the test signed in with is the one marked as this device, and it has no sign-out button.
    const rows = await screen.findAllByTestId('device-session');
    expect(within(rows[0]!).getByText('This device')).toBeVisible();
    expect(within(rows[0]!).queryByRole('button')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Current password')).toBeVisible();
    // Two different new passwords are refused before any request.
    await user.type(within(dialog).getByLabelText('Current password'), 'a');
    await user.type(within(dialog).getByLabelText('New password'), 'abc12345');
    await user.type(
      within(dialog).getByLabelText('Repeat the new password'),
      'abc1234',
    );
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'The two passwords differ',
    );
  });
});

describe('API keys', () => {
  it('says there are no keys yet and offers a new one to a person whose role may create keys', async () => {
    await renderAuthenticatedClient(<PersonalKeysPage />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'API keys' }),
    ).toBeVisible();
    await waitFor(() => expect(screen.getByText('No keys yet')).toBeVisible());
    // The header action opens the create page, a child route of this list.
    expect(
      screen.getAllByRole('button', { name: 'New key' })[0],
    ).toHaveAttribute('href', expect.stringContaining('create'));
    expect(screen.queryByTestId('api-key-row')).toBeNull();
  });

  it('lists a key made through the server, asks before revoking it and removes it', async () => {
    await renderAuthenticatedClient(<PersonalKeysPage />, {
      async prepare(_server, session) {
        // One permission the administrator holds, taken from what the server says it may give a key.
        const grantable = (await (
          await session.fetch('/apiKeys/grantable')
        ).json()) as {
          data: {
            grants: {
              resource: unknown;
              actions: { action: string; humanOnly: unknown; risk?: string }[];
            }[];
          };
        };
        const grant = grantable.data.grants.find((entry) =>
          entry.actions.some(
            (action) => action.humanOnly === null && action.risk !== 'high',
          ),
        )!;
        const action = grant.actions.find(
          (item) => item.humanOnly === null && item.risk !== 'high',
        )!;
        const response = await session.fetch('/apiKeys', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: 'http://localhost',
          },
          body: JSON.stringify({
            name: 'Report sync',
            description: null,
            expiresInDays: 30,
            permissions: {
              grants: [
                {
                  resource: grant.resource,
                  actions: [{ action: action.action }],
                },
              ],
            },
          }),
        });
        if (response.status >= 400) throw new Error(await response.text());
      },
    });
    const user = userEvent.setup();
    const row = await screen.findByTestId('api-key-row');
    expect(within(row).getByText('Report sync')).toBeVisible();
    expect(within(row).getByText('1 permission')).toBeVisible();
    await user.click(within(row).getByRole('button', { name: 'Revoke' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Revoke key Report sync?')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: /^Revoke/ }));
    await waitFor(() => expect(screen.queryByTestId('api-key-row')).toBeNull());
  });
});

describe('Notifications', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists the kinds with the channels the administrator allows and turns one off for the signed-in person', async () => {
    // The test server has no channel configured, so the service's two calls are answered here; the routes have their own server tests.
    const kind = (enabled: boolean) => ({
      id: 'erp2.approval.reminder',
      group: 'approval',
      category: 'Approvals',
      name: 'Approval reminder',
      trigger: 'A task waits for you',
      channels: {
        inbox: { required: false, enabled },
        push: { required: false, enabled: true },
        email: { required: true, enabled: true },
      },
    });
    const puts: string[] = [];
    const user = userEvent.setup();
    await renderAuthenticatedClient(<NotificationsPage />, {
      async prepare(server) {
        const service = server.application.container.resolve(
          notificationSettingsToken,
        );
        vi.spyOn(service, 'personalKinds').mockResolvedValue([
          kind(true),
        ] as never);
        vi.spyOn(service, 'setPersonalChoice').mockImplementation(
          async (_user, id, channel) => {
            puts.push(`${id}/${channel}`);
            return kind(false) as never;
          },
        );
      },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Notifications' }),
    ).toBeVisible();
    // The push devices are listed on Browser notifications only: one place for them.
    expect(screen.queryByTestId('push-device')).toBeNull();
    const row = await screen.findByTestId('notification-kind');
    expect(within(row).getByText('Approval reminder')).toBeVisible();
    // The required channel is a lock, not a switch.
    const switches = within(row).getAllByRole('switch');
    expect(switches).toHaveLength(2);
    expect(switches[0]).toBeChecked();
    await user.click(switches[0]!);
    await waitFor(() => expect(switches[0]).not.toBeChecked());
    expect(puts).toEqual(['erp2.approval.reminder/inbox']);
  });

  it('says so when no kind of notice reaches the person', async () => {
    await renderAuthenticatedClient(<NotificationsPage />);
    expect(
      await screen.findByText('No kinds of notice to choose yet'),
    ).toBeVisible();
  });
});

describe('Agent', () => {
  it('shows the two choices and no empty machines or usage block', async () => {
    await renderAuthenticatedClient(<AgentPage />, {
      namespaces: { [agentsPlugin.packageName]: agentsPlugin.locales! },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Agent' }),
    ).toBeVisible();
    expect(await screen.findByText('Reasoning level')).toBeVisible();
    expect(screen.queryByText('My machines')).toBeNull();
    expect(screen.queryByText('Last 30 days')).toBeNull();
  });
});

describe('Browser notifications', () => {
  it('says why a browser cannot be turned on instead of leaving an active button', async () => {
    await renderAuthenticatedClient(<PushDevicesPage />);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Browser notifications',
      }),
    ).toBeVisible();
    // jsdom has no service worker, so the page names the reason and keeps the button off.
    expect(
      await screen.findByText(
        'This browser does not support push notifications',
      ),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Turn on in this browser' }),
    ).toBeDisabled();
  });
});
