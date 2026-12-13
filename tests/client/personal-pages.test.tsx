import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import AgentPage from '../../client/pages/me/agent.js';
import PersonalKeysPage from '../../client/pages/me/api-keys/list.js';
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

describe('API keys', () => {
  it('says there are no keys yet and offers a new one to a person whose role may create keys', async () => {
    await renderAuthenticatedClient(<PersonalKeysPage />);
    expect(
      await screen.findByRole('heading', { level: 1, name: /^API keys/ }),
    ).toBeVisible();
    await waitFor(() => expect(screen.getByText('No keys yet')).toBeVisible());
    // The header action opens the create page, a child route of this list.
    expect(
      screen.getAllByRole('button', { name: 'Create key' })[0],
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
    const row = await screen.findByRole('row', { name: /Report sync/ });
    expect(within(row).getByText('Report sync')).toBeVisible();
    expect(within(row).getByText('1 permission')).toBeVisible();
    // The counter answers after the list; the menu is opened once the row has settled.
    expect(await within(row).findByText(/calls? in 7 days/)).toBeVisible();
    // A healthy key has no button of its own: the row opens its menu.
    expect(within(row).getByText('Healthy')).toBeVisible();
    await user.click(
      within(row).getByRole('button', { name: 'Actions for key Report sync' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Revoke' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Revoke key Report sync?')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: /^Revoke/ }));
    await waitFor(() =>
      expect(screen.queryByRole('row', { name: /Report sync/ })).toBeNull(),
    );
  });
});

describe('Agent', () => {
  it('shows the two choices and no empty machines or usage block', async () => {
    await renderAuthenticatedClient(<AgentPage />, {
      namespaces: { [agentsPlugin.packageName]: agentsPlugin.locales! },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: /^Agent/ }),
    ).toBeVisible();
    expect(await screen.findByText('Reasoning level')).toBeVisible();
    expect(screen.queryByText('My machines')).toBeNull();
    expect(screen.queryByText('Last 30 days')).toBeNull();
  });
});
