import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import {
  AuthenticationProvider,
  authenticationClientToken,
} from '@nocobase/app-plugin-authentication/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Routes, Route } from 'react-router';
import UsersPage from '../../client/pages/settings/users.js';
import { ListRecoveryError } from '../../client/hooks/use-table-url-state.js';
import { SettingsError } from '../../client/pages/settings/shared.js';
import enUS from '../../client/locales/en-US.js';
import zhCN from '../../client/locales/zh-CN.js';

const namespace = '@nocobase/settings-feedback-test';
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
const userRow = {
  id: 'alice',
  name: 'Alice',
  email: 'alice@example.test',
  disabledAt: null as string | null,
  roleScopes: {},
};
const options = { data: { roleScopes: [] } };
/** What "Khoá tài khoản" reads before it may be confirmed: nothing waits for the person. */
const lockReads: Record<string, unknown> = {
  'erp/settingsFigures/lockPreview': {
    data: {
      approvals: { total: 0, destinations: [], samples: [] },
      work: { assigned: 0, units: [] },
    },
  },
  'erp/users/alice/sessions': { data: [] },
};
const locked = { data: { moved: { total: 0, destinations: [] }, kept: 0 } };

describe.each([
  ['en-US', enUS],
  ['zh-CN', zhCN],
] as const)('%s', (language, copy) => {
  // The template's generic Roles list was removed (access-redesign.md); Users keeps these checks.
  it.each(['users'] as const)(
    'keeps the compact empty status and hides creation for a read-only %s list',
    async (kind) => {
      await renderWithApp(
        <Routes>
          <Route path={`/settings/${kind}`} element={<UsersPage />} />
        </Routes>,
        {
          route: `/settings/${kind}`,
          locale: language,
          namespace,
          namespaces,
          services,
          fetch: answerApi(({ path }) => {
            if (path === 'authorization/permissions')
              return { data: { unrestricted: false, permissions: [] } };
            if (path === 'users/options') return options;
            return { data: [], meta: { total: 0 } };
          }),
        },
      );
      // Users shows its own empty state (redo 2026-11-21); Roles keeps the compact list status.
      if (kind === 'users')
        expect(
          await screen.findByText(copy.userAdmin.empty.title),
        ).toBeVisible();
      else
        expect((await screen.findByRole('status')).textContent).toBe(
          copy.listFeedback.empty,
        );
      expect(
        screen.queryByRole('button', {
          name: copy.userAdmin.addPerson.title,
        }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText(copy.settings.noResults),
      ).not.toBeInTheDocument();
    },
  );

  // The template's generic Roles list was removed (access-redesign.md); Users keeps these checks.
  it.each(['users'] as const)(
    'keeps a single creation entry for an authorized empty %s list',
    async (kind) => {
      await renderWithApp(
        // The "Tạo tài khoản ngay" form of the dialog reads the session.
        <AuthenticationProvider>
          <Routes>
            <Route path={`/settings/${kind}`} element={<UsersPage />} />
          </Routes>
        </AuthenticationProvider>,
        {
          route: `/settings/${kind}`,
          locale: language,
          namespace,
          namespaces,
          services: (app: ClientApplication) => {
            services(app);
            app.container.instance(authenticationClientToken, {
              getSession: async () => ({
                data: { user: { id: 'admin' }, session: { id: 'session-1' } },
              }),
            } as never);
          },
          fetch: answerApi(({ path }) => {
            if (path === 'authorization/permissions')
              return { data: { unrestricted: true, permissions: [] } };
            if (path === 'users/options') return options;
            return { data: [], meta: { total: 0 } };
          }),
        },
      );
      // One "Thêm người" since 2026-12-13 (users-permissions.md): one dialog holding the invitation and the account.
      const entry = (
        await screen.findAllByRole('button', {
          name: copy.userAdmin.addPerson.title,
        })
      )[0];
      // The page header's phone button is the same entry shown only below `sm`.
      expect(
        screen
          .getAllByRole('button', { name: copy.userAdmin.addPerson.title })
          .filter(
            (element) =>
              element.getAttribute('data-slot') !==
              'page-primary-action-compact',
          ),
      ).toHaveLength(1);
      if (kind === 'users')
        expect(screen.getByText(copy.userAdmin.empty.title)).toBeVisible();
      else
        expect(screen.getByRole('status').textContent).toBe(
          copy.listFeedback.empty,
        );
      await userEvent.click(entry);
      const dialog = await screen.findByRole('dialog', {
        name: copy.userAdmin.addPerson.title,
      });
      expect(within(dialog).getAllByRole('radio')).toHaveLength(2);
      for (const way of ['invite', 'create'] as const)
        expect(
          within(dialog).getByText(copy.userAdmin.addPerson[way].title),
        ).toBeVisible();
    },
  );

  it('guides correction of invalid input without replaying it or exposing raw errors', async () => {
    const retry = vi.fn();
    await renderWithApp(
      <SettingsError
        error={{ status: 400, message: 'secret database details' }}
        retry={retry}
      />,
      {
        locale: language,
        namespace,
        namespaces,
      },
    );
    expect(screen.getByText(copy.settings.invalidRequest)).toBeVisible();
    expect(
      screen.queryByRole('button', { name: copy.settings.retry }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText('secret database details'),
    ).not.toBeInTheDocument();
    expect(retry).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    'preserves bounded recovery feedback with inline=%s',
    async (inline) => {
      const retry = vi.fn();
      const message = 'The list changed repeatedly. Refresh to try again.';
      await renderWithApp(
        <SettingsError
          error={new ListRecoveryError(message)}
          retry={retry}
          inline={inline}
        />,
        { locale: language, namespace, namespaces },
      );
      expect(screen.getByText(message)).toBeVisible();
      expect(screen.queryByText(copy.settings.failed)).not.toBeInTheDocument();
      expect(screen.queryAllByRole('alert')).toHaveLength(inline ? 0 : 1);
      expect(retry).not.toHaveBeenCalled();
      await userEvent.click(
        screen.getByRole('button', { name: copy.settings.retry }),
      );
      expect(retry).toHaveBeenCalledTimes(1);
    },
  );

  it('keeps a retry for temporary failures and performs it only on demand', async () => {
    const retry = vi.fn();
    await renderWithApp(
      <SettingsError error={{ status: 503 }} retry={retry} />,
      {
        locale: language,
        namespace,
        namespaces,
      },
    );
    expect(screen.getByText(copy.settings.failed)).toBeVisible();
    expect(retry).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole('button', { name: copy.settings.retry }),
    );
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('does not describe every conflict as a role edit or offer a blind retry', async () => {
    await renderWithApp(
      <SettingsError error={{ status: 409 }} retry={vi.fn()} />,
      {
        locale: language,
        namespace,
        namespaces,
      },
    );
    expect(screen.getByText(copy.settings.conflict)).toBeVisible();
    expect(
      screen.queryByRole('button', { name: copy.settings.retry }),
    ).not.toBeInTheDocument();
  });
});

it.each(['disable', 'enable', 'revokeSessions'] as const)(
  'reports a completed %s action only after the server succeeds',
  async (action) => {
    let complete!: (value: unknown) => void;
    const response = new Promise((resolve) => {
      complete = resolve;
    });
    // "Disable" locks the account through the application's own route, after its preview.
    const endpoint =
      action === 'disable' ? 'erp/users/alice/lock' : `users/alice/${action}`;
    const calls = vi.fn(({ path }: { path: string }) => {
      if (path === 'authorization/permissions')
        return { data: { unrestricted: true, permissions: [] } };
      if (path === 'users/options') return options;
      if (path === endpoint) return response;
      if (path in lockReads) return lockReads[path];
      return {
        data: [
          {
            ...userRow,
            disabledAt: action === 'enable' ? '2026-10-21T00:00:00Z' : null,
          },
        ],
        meta: { total: 1 },
      };
    });
    const view = await renderWithApp(<UsersPage />, {
      route: '/settings/users',
      namespace,
      namespaces,
      services,
      fetch: answerApi(calls),
    });
    // Account actions sit in the row's "⋮" menu (T1.5).
    await userEvent.click(
      await screen.findByRole('button', {
        name: 'Actions for Alice',
        expanded: false,
      }),
    );
    const label =
      action === 'revokeSessions'
        ? enUS.settings.revokeSessions
        : enUS.userAdmin.actions[action];
    await userEvent.click(
      await screen.findByRole('menuitem', { name: label, exact: true }),
    );
    const dialog = await screen.findByRole('alertdialog');
    const confirm = within(dialog).getByRole('button', {
      name: action === 'disable' ? enUS.usersRedo.lock.confirm : label,
      exact: true,
    });
    await waitFor(() => expect(confirm).toBeEnabled());
    await userEvent.click(confirm);
    await waitFor(() =>
      expect(calls).toHaveBeenCalledWith(
        expect.objectContaining({ path: endpoint }),
      ),
    );
    expect(view.toasts()).toHaveLength(0);
    expect(confirm).toBeDisabled();
    expect(
      within(dialog).getByRole('button', { name: enUS.settings.cancel }),
    ).toBeDisabled();
    complete(
      action === 'disable'
        ? locked
        : action === 'revokeSessions'
          ? { data: null }
          : {
              data: {
                ...userRow,
                disabledAt: null,
              },
            },
    );
    await waitFor(() =>
      expect(view.toasts()).toMatchObject([
        {
          type: 'success',
          title: (action === 'disable'
            ? enUS.usersRedo.lock.done
            : enUS.settings.userActionSaved[action]
          ).replace('{{name}}', 'Alice'),
        },
      ]),
    );
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    );
    expect(
      calls.mock.calls.filter(([call]) => call.path === endpoint),
    ).toHaveLength(1);
  },
);

it('keeps a failed account action in its dialog with no success toast', async () => {
  const view = await renderWithApp(<UsersPage />, {
    route: '/settings/users',
    namespace,
    namespaces,
    services,
    fetch: answerApi(({ path }) => {
      if (path === 'authorization/permissions')
        return { data: { unrestricted: true, permissions: [] } };
      if (path === 'users/options') return options;
      if (path in lockReads) return lockReads[path];
      if (path === 'erp/users/alice/lock')
        return Response.json(
          { error: { code: 'FORBIDDEN', message: 'internal details' } },
          { status: 403 },
        );
      return { data: [userRow], meta: { total: 1 } };
    }),
  });
  await userEvent.click(
    await screen.findByRole('button', {
      name: 'Actions for Alice',
      expanded: false,
    }),
  );
  await userEvent.click(
    await screen.findByRole('menuitem', { name: 'Disable', exact: true }),
  );
  const dialog = await screen.findByRole('alertdialog');
  const confirm = within(dialog).getByRole('button', {
    name: enUS.usersRedo.lock.confirm,
  });
  await waitFor(() => expect(confirm).toBeEnabled());
  await userEvent.click(confirm);
  expect(await within(dialog).findByText(enUS.settings.denied)).toBeVisible();
  expect(view.toasts()).toHaveLength(0);
  expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeEnabled();
  expect(screen.queryByText('internal details')).not.toBeInTheDocument();
});
