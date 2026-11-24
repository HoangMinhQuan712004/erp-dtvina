import { renderSettingsClient as renderWithApp } from '../helpers/settings-client.js';
import { answerApi } from '@nocobase/app-testing/client';
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import './filter-chips.js';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import UsersPage from '../../client/pages/settings/users.js';
import InvitationsPage from '../../client/pages/settings/user-admin/invitations.js';
import enUS from '../../client/locales/en-US.js';
import zhCN from '../../client/locales/zh-CN.js';

/**
 * "Mời" and the invitation list on the Users page (build-decisions.md, "Mời người dùng", 2026-11-21): the button
 * follows the Users plugin's `invite` action, the dialog sends through the plugin's route with the default role and
 * the email language, and the list offers resend, a new link (the original inviter only) and revoke.
 */
const namespace = '@nocobase/user-invitations-test';
const namespaces = {
  [namespace]: {
    'en-US': async () => ({ default: enUS }),
    'zh-CN': async () => ({ default: zhCN }),
  },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );
const words = enUS.userAdmin;
const SELF = 'settings-test-user';

const row = (
  id: string,
  email: string,
  status: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  email,
  status,
  invitedBy: { id: SELF, name: 'Me' },
  roleScopes: { app: ['member'] },
  external: false,
  delivery: 'sent',
  sentAt: '2026-11-21T08:00:00.000Z',
  expiresAt: '2026-11-28T08:00:00.000Z',
  createdAt: '2026-11-21T08:00:00.000Z',
  locale: 'en-US',
  acceptedAt: null,
  acceptedUser: null,
  closedAt: null,
  ...extra,
});

function Location() {
  const location = useLocation();
  return <output data-testid='location'>{location.pathname}</output>;
}

async function mount(actions: readonly string[], route = '/settings/users') {
  const invitations = [
    row('i1', 'mine@example.test', 'pending'),
    row('i2', 'other@example.test', 'expired', {
      invitedBy: { id: 'someone', name: 'Someone' },
      delivery: 'failed',
      sentAt: null,
    }),
    row('i3', 'joined@example.test', 'accepted', {
      acceptedAt: '2026-11-21T09:00:00.000Z',
      closedAt: '2026-11-21T09:00:00.000Z',
      acceptedUser: { id: 'u9', name: 'Joined Person' },
    }),
  ];
  const calls = vi.fn(
    ({ path, method }: { path: string; method: string; json?: unknown }) => {
      if (path === 'authorization/permissions')
        return {
          data: {
            unrestricted: false,
            permissions: [{ resource: { type: 'user', id: '*' }, actions }],
          },
        };
      if (path === 'users/options')
        return {
          data: {
            roleScopes: [
              {
                key: 'app',
                label: 'Application',
                selection: 'multiple',
                requiredOnCreate: false,
                defaultValue: ['member'],
                options: [
                  { value: 'member', label: 'Member' },
                  { value: 'sales', label: 'Sales team' },
                ],
              },
            ],
          },
        };
      if (path === 'erp/users/invitations') return { data: invitations };
      if (path === 'users/invitations' && method === 'POST')
        return Response.json(
          {
            data: [
              {
                email: 'new@example.test',
                outcome: 'invited',
                invitationId: 'i4',
                emailSent: true,
                inviteUrl: 'https://erp.example.test/main/invite/secret-1',
              },
              {
                email: 'held@example.test',
                outcome: 'existingUser',
                userId: 'u2',
              },
            ],
          },
          { status: 201 },
        );
      if (path.startsWith('users/invitations/i1/resend'))
        return {
          data: {
            email: 'mine@example.test',
            outcome: 'invited',
            invitationId: 'i1',
            emailSent: false,
            inviteUrl: 'https://erp.example.test/main/invite/secret-2',
          },
        };
      if (path === 'users/invitations/i2' && method === 'DELETE')
        return new Response(null, { status: 204 });
      if (path === 'erp/users/summary')
        return {
          data: {
            total: 1,
            enabled: 1,
            disabled: 0,
            withoutUnit: 0,
            neverSignedIn: 0,
            createdThisWeek: 0,
            weekStart: '2026-11-16T00:00:00.000Z',
          },
        };
      return { data: [], meta: { total: 0 } };
    },
  );
  const view = await renderWithApp(
    <>
      <Routes>
        <Route path='/settings/users' element={<UsersPage />}>
          <Route path='invitations' element={<InvitationsPage />} />
        </Route>
      </Routes>
      <Location />
    </>,
    { route, namespace, namespaces, services, fetch: answerApi(calls) },
  );
  return { ...view, calls };
}

describe('user invitations', () => {
  it('hides Invite and the list from a viewer without the invite action', async () => {
    const view = await mount(['read', 'create']);
    // The header draws the primary action twice (labelled, and the phone's icon button).
    expect(
      await screen.findAllByRole('button', { name: enUS.settings.newUser }),
    ).not.toHaveLength(0);
    expect(
      screen.queryByRole('button', { name: words.invite.action }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Invitations/u }),
    ).not.toBeInTheDocument();
    expect(
      view.calls.mock.calls.some(
        ([call]) => call.path === 'erp/users/invitations',
      ),
    ).toBe(false);
  });

  it('invites from the Users page with the default role and the email language, then offers the link', async () => {
    const user = userEvent.setup();
    const view = await mount(['read', 'invite', 'assign-role']);
    // Two open invitations (pending and expired) on the button.
    // A link drawn as a button, as every header action is.
    const list = await screen.findByRole('button', {
      name: 'Invitations, 2 open',
    });
    expect(list).toHaveAttribute('href', '/settings/users/invitations');
    await user.click(screen.getByRole('button', { name: words.invite.action }));
    const dialog = await screen.findByRole('dialog', {
      name: new RegExp(words.invite.title, 'u'),
    });
    const emails = within(dialog).getByRole('textbox', {
      name: words.invite.emails,
    });
    await user.type(emails, 'new@example.test, not-an-address');
    await user.click(
      within(dialog).getByRole('button', { name: 'Send 2 invitations' }),
    );
    expect(
      await within(dialog).findByText('Not a valid address: not-an-address'),
    ).toBeVisible();
    expect(
      view.calls.mock.calls.some(([call]) => call.path === 'users/invitations'),
    ).toBe(false);
    await user.clear(emails);
    await user.type(emails, 'new@example.test\nheld@example.test');
    await user.click(
      within(dialog).getByRole('button', { name: 'Send 2 invitations' }),
    );
    expect(
      await within(dialog).findByText(words.invite.result.sent),
    ).toBeVisible();
    expect(view.calls).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'users/invitations',
        method: 'POST',
        json: {
          emails: ['new@example.test', 'held@example.test'],
          locale: 'en-US',
          roleScopes: { app: ['member'] },
        },
      }),
    );
    expect(
      within(dialog).getByText(words.invite.result.existing),
    ).toBeVisible();
    expect(
      within(dialog).getByRole('button', {
        name: 'Copy the invitation link for new@example.test',
      }),
    ).toBeVisible();
    expect(
      within(dialog).getByText('https://erp.example.test/main/invite/secret-1'),
    ).toBeVisible();
    await user.click(
      within(dialog).getByRole('button', { name: words.invite.done }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
  });

  it('lists every state and runs resend, new link and revoke through the plugin', async () => {
    const user = userEvent.setup();
    const view = await mount(
      ['read', 'invite', 'assign-role'],
      '/settings/users/invitations',
    );
    expect(
      await screen.findByRole('heading', { name: words.invitations.title }),
    ).toBeVisible();
    // The Users list stays mounted underneath; the invitation table is the one with the invitations.
    const table = (await screen.findByText('joined@example.test')).closest(
      'table',
    )!;
    for (const status of ['pending', 'expired', 'accepted'] as const)
      expect(
        within(table).getByText(words.invitations.status[status]),
      ).toBeVisible();
    expect(within(table).getByText('Account: Joined Person')).toBeVisible();

    // Someone else's invitation: resend and revoke, but no link.
    await user.click(
      within(table).getByRole('button', {
        name: 'Actions for the invitation to other@example.test',
      }),
    );
    expect(
      (await screen.findAllByRole('menuitem')).map((item) => item.textContent),
    ).toEqual([
      words.invitations.actions.resend,
      words.invitations.actions.revoke,
    ]);
    await user.click(
      screen.getByRole('menuitem', { name: words.invitations.actions.revoke }),
    );
    const confirm = await screen.findByRole('alertdialog');
    await user.click(
      within(confirm).getByRole('button', {
        name: words.invitations.actions.revoke,
      }),
    );
    await waitFor(() =>
      expect(view.calls).toHaveBeenCalledWith(
        expect.objectContaining({
          path: 'users/invitations/i2',
          method: 'DELETE',
        }),
      ),
    );

    // The viewer's own invitation: a new link, shown at once.
    await user.click(
      within(table).getByRole('button', {
        name: 'Actions for the invitation to mine@example.test',
      }),
    );
    await user.click(
      await screen.findByRole('menuitem', {
        name: words.invitations.actions.link,
      }),
    );
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: words.invitations.actions.link,
      }),
    );
    const linkDialog = await screen.findByRole('dialog', {
      name: words.invitations.linkTitle,
    });
    expect(
      within(linkDialog).getByText(
        'https://erp.example.test/main/invite/secret-2',
      ),
    ).toBeVisible();
    expect(view.calls).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'users/invitations/i1/resend',
        query: { sendEmail: 'false' },
        method: 'POST',
      }),
    );

    // The accepted one has no invitation action, only its profile.
    await user.click(
      within(linkDialog).getAllByRole('button', { name: 'Close' }).at(-1)!,
    );
    await user.click(
      within(table).getByRole('button', {
        name: 'Actions for the invitation to joined@example.test',
      }),
    );
    expect(
      (await screen.findAllByRole('menuitem')).map((item) => item.textContent),
    ).toEqual([words.invitations.actions.profile]);
  });

  it('has no figure tiles and filters by state as a condition', async () => {
    const user = userEvent.setup();
    await mount(['read', 'invite'], '/settings/users/invitations');
    await screen.findByText('mine@example.test');
    expect(document.querySelector('[data-slot="stat-tile"]')).toBeNull();
    // The invitations' own Filter button, the last one when the users list stays mounted under the child page.
    const filters = screen.getAllByRole('button', { name: 'Filter' });
    await user.click(filters.at(-1)!);
    const fields = await screen.findByRole('dialog', { name: 'Add a filter' });
    await user.click(
      within(fields).getByRole('option', {
        name: words.invitations.columns.status,
      }),
    );
    const editor = await screen.findByRole('dialog', {
      name: `Filter by ${words.invitations.columns.status}`,
    });
    // The four states, ticked one or more at a time.
    expect(within(editor).getAllByRole('option')).toHaveLength(4);
    await user.click(
      within(editor).getByRole('option', {
        name: words.invitations.status.accepted,
      }),
    );
    await waitFor(() =>
      expect(screen.queryByText('mine@example.test')).not.toBeInTheDocument(),
    );
    expect(screen.getByText('joined@example.test')).toBeVisible();
  });
});
