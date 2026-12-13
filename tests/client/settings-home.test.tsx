import packageMetadata from '../../package.json' with { type: 'json' };
import { createAuthenticatedClientRenderer } from '../helpers/authenticated-client.js';
import { resolveAppClientContributions } from '@nocobase/app-client/plugins';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { expect, it, vi } from 'vitest';
import { Breadcrumbs } from '../../client/components/breadcrumbs.js';
import { findRoute } from '../../client/pages/settings/find-route.js';
import {
  attentionItems,
  splitLead,
} from '../../client/pages/settings/settings-attention.js';
import {
  Attention,
  GroupBlock,
} from '../../client/pages/settings/settings-home-parts.js';
import type {
  SettingsEntry,
  SettingsGroup,
} from '../../client/lib/settings-arrangement.js';
import SettingsHomePage from '../../client/pages/settings/settings-home.js';
import settingsRoutes from '../../client/pages/settings/routes.js';
import shellRoutes from '../../client/pages/settings/shell-routes.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import { useRouteNavigation } from '../../client/routing/route-navigation.js';

const renderAuthenticatedClient = createAuthenticatedClientRenderer();

const { routes } = resolveAppClientContributions([
  {
    packageName: packageMetadata.name,
    source: 'application',
    routes: [shellRoutes, settingsRoutes],
  },
]);

function Shell({ children }: { children: ReactNode }) {
  const { denied, loading } = useRouteNavigation(routes);
  return (
    <RouteTreeProvider routes={routes} access={{ denied, loading }}>
      <Breadcrumbs denied={denied} />
      {children}
    </RouteTreeProvider>
  );
}

function Where() {
  return <output aria-label='Route'>{useLocation().pathname}</output>;
}

function mount(
  options: Parameters<typeof renderAuthenticatedClient>[1] = {},
  route = '/settings',
) {
  return renderAuthenticatedClient(
    <Shell>
      <Routes>
        <Route path='/settings' element={<SettingsHomePage />} />
        <Route path='*' element={<Where />} />
      </Routes>
    </Shell>,
    { route, ...options },
  );
}

it('lists the pages an administrator may open as short rows that open by keyboard', async () => {
  const user = userEvent.setup();
  await mount();
  const company = await screen.findByRole('region', {
    name: 'Company and people',
  });
  const rows = within(company).getAllByRole('link');
  // A row is its name: the line of description under it went (cai-dat-5-man-v2, 00).
  expect(rows.map((row) => row.textContent)).toEqual(['Users', 'Roles']);
  expect(rows[0]).toHaveAttribute('href', '/main/settings/users');
  expect(rows[1]).toHaveAttribute('href', '/main/settings/permissions');
  // Groups without a page this viewer may open are not shown.
  expect(screen.getAllByRole('region')).toHaveLength(1);
  rows[1]!.focus();
  await user.keyboard('{Enter}');
  await waitFor(() =>
    expect(screen.getByRole('status', { name: 'Route' })).toHaveTextContent(
      '/settings/permissions',
    ),
  );
});

it('finds a setting as it is typed, after "/", and opens it with Enter', async () => {
  const user = userEvent.setup();
  await mount();
  const box = await screen.findByRole('searchbox', { name: /^Find a setting/ });
  expect(box).not.toHaveFocus();
  await user.keyboard('/');
  expect(box).toHaveFocus();
  expect(box).toHaveValue('');
  // By what the page is for, not only by its name.
  await user.keyboard('invitations');
  const results = await screen.findByRole('list', { name: 'Search results' });
  expect(
    within(results)
      .getAllByRole('link')
      .map((link) => link.textContent),
  ).toEqual(['UsersCompany and people']);
  expect(screen.queryByRole('region')).toBeNull();
  await user.keyboard('{Escape}');
  expect(box).toHaveValue('');
  expect(await screen.findByRole('region')).toBeVisible();
  await user.keyboard('zzzz');
  expect(await screen.findByText('No setting matches “zzzz”.')).toBeVisible();
  await user.clear(box);
  await user.keyboard('roles');
  await screen.findByRole('list', { name: 'Search results' });
  await user.keyboard('{Enter}');
  await waitFor(() =>
    expect(screen.getByRole('status', { name: 'Route' })).toHaveTextContent(
      '/settings/permissions',
    ),
  );
});

it('shows a restricted viewer only what they may open', async () => {
  await mount({
    member: true,
    grants: [
      {
        resource: { type: 'settings', id: 'authorization.permission-sets' },
        actions: [{ action: 'read' }],
      },
    ],
  });
  const company = await screen.findByRole('region', {
    name: 'Company and people',
  });
  expect(screen.getAllByRole('region')).toHaveLength(1);
  const rows = within(company).getAllByRole('link');
  expect(rows).toHaveLength(1);
  expect(rows[0]).toHaveAttribute('href', '/main/settings/permissions');
});

it('explains when there is nothing to manage', async () => {
  await mount({ member: true, locale: 'zh-CN' });
  expect(await screen.findByText('暂时没有你可以管理的设置。')).toBeVisible();
  expect(screen.getByRole('heading', { name: '系统设置' })).toBeVisible();
});

it('links the System settings breadcrumb back to the home from a module view', async () => {
  await mount({}, '/settings/permissions');
  const trail = await screen.findByRole('navigation', { name: 'Breadcrumb' });
  expect(
    await within(trail).findByRole('link', { name: 'System settings' }),
  ).toHaveAttribute('href', '/main/settings');
  expect(within(trail).getByText('Roles')).toBeVisible();
});

it('has nothing to say when nothing needs a look', async () => {
  await mount();
  expect(await screen.findByText('Nothing needs a look.')).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Start here' })).toBeNull();
});

function usersEntry(): SettingsEntry {
  const route = findRoute(routes, 'settingsUsers')!;
  return {
    route,
    module: route,
    also: [],
    key: 'settingsUsers',
    tone: 'green',
    description: '',
  };
}

it('shows the block at the top with its consequence, a button that goes there and, for a fault but not for a first step, a way to put it off', async () => {
  const user = userEvent.setup();
  const items = attentionItems({
    to: {
      organization: '/settings/organization',
      company: '/settings/accounting/company',
    },
    company: { companyName: 'Công ty của tôi' },
    users: { total: 1, withoutUnit: 1 },
  });
  const { lead } = splitLead(items);
  const later = vi.fn();
  await renderAuthenticatedClient(
    <Shell>
      <Attention
        lead={lead}
        extra={2}
        calm={false}
        unknown={false}
        onRetry={vi.fn()}
        onPostpone={later}
      />
    </Shell>,
  );
  const block = await screen.findByRole('region', { name: 'Start here' });
  expect(
    within(block).getByText(
      'Enter the company’s real name, tax ID and address',
    ),
  ).toBeVisible();
  expect(
    within(block).getByText(
      'These print on every invoice, payment voucher and tax return.',
    ),
  ).toBeVisible();
  expect(within(block).getByText('and 2 more below')).toBeVisible();
  expect(within(block).getByRole('link', { name: 'Fill in' })).toHaveAttribute(
    'href',
    '/main/settings/accounting/company',
  );
  // The first step of a new installation is information, not a fault: it has no way to put it off.
  expect(
    within(block).queryByRole('button', { name: 'Later' }),
  ).not.toBeInTheDocument();
  expect(block).toHaveAttribute('data-kind', 'todo');
  expect(later).not.toHaveBeenCalled();
});

it('says the page does not know when a count could not be read, and asks again on Try again', async () => {
  const user = userEvent.setup();
  const retry = vi.fn();
  await renderAuthenticatedClient(
    <Shell>
      <Attention
        extra={0}
        calm={false}
        unknown
        onRetry={retry}
        onPostpone={vi.fn()}
      />
    </Shell>,
  );
  expect(await screen.findByText(/could not be read/u)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(retry).toHaveBeenCalledOnce();
});

it('puts a sentence and a button on a row that needs a look, and only the name on one that does not', async () => {
  const entry = usersEntry();
  const group: SettingsGroup = {
    key: 'people',
    title: 'settingsHome.groups.people',
    entries: [entry],
  };
  const item = attentionItems({
    to: { users: '/settings/users' },
    users: { total: 12, withoutUnit: 0 },
    expiredInvitations: 2,
  })[0]!;
  await renderAuthenticatedClient(
    <Shell>
      <GroupBlock group={group} rows={new Map([['settingsUsers', item]])} />
      <GroupBlock group={group} rows={new Map()} />
    </Shell>,
  );
  const [withIssue, plain] = await screen.findAllByRole('region', {
    name: 'Company and people',
  });
  const row = within(withIssue!)
    .getByText('2 invitations expired and nobody accepted them')
    .closest('[data-slot="settings-issue"]') as HTMLElement;
  expect(row).toHaveAttribute('data-kind', 'warn');
  expect(within(row).getByRole('link', { name: 'Send again' })).toHaveAttribute(
    'href',
    '/main/settings/users/invitations',
  );
  expect(within(row).getByRole('link', { name: 'Users' })).toHaveAttribute(
    'href',
    '/main/settings/users',
  );
  expect(within(plain!).queryByText('Send again')).toBeNull();
  expect(
    within(plain!)
      .getAllByRole('link')
      .map((link) => link.textContent),
  ).toEqual(['Users']);
});

it('gives the Notifications row a "Send reminder" button that asks the server, not a link to the channels', async () => {
  const user = userEvent.setup();
  const entry = usersEntry();
  const group: SettingsGroup = {
    key: 'people',
    title: 'settingsHome.groups.people',
    entries: [entry],
  };
  const item = attentionItems({
    to: { channels: '/settings/notifications/channels' },
    push: { withoutDevice: 78, configured: true },
  })[0]!;
  expect(item.action).toBe('pushReminder');
  const posts: string[] = [];
  await renderAuthenticatedClient(
    <Shell>
      <GroupBlock group={group} rows={new Map([['settingsUsers', item]])} />
    </Shell>,
    {
      beforeRequest: (request) => {
        if (request.method === 'POST' && request.url.includes('/push/reminder'))
          posts.push(request.headers.get('Idempotency-Key') ?? '');
      },
    },
  );
  const row = (
    await screen.findByText('78 people have not turned on push on any device')
  ).closest('[data-slot="settings-issue"]') as HTMLElement;
  expect(
    within(row).queryByRole('link', { name: 'See channels' }),
  ).not.toBeInTheDocument();
  await user.click(
    await within(row).findByRole('button', { name: 'Send reminder' }),
  );
  // One request, with its operation key. The test server has no Web Push, so it answers that there is nothing to send.
  await waitFor(() => expect(posts).toHaveLength(1));
  expect(posts[0]).toBeTruthy();
  expect(
    await screen.findByText(/Nobody needs a reminder, or push is not set up/u),
  ).toBeInTheDocument();
});
