import packageMetadata from '../../package.json' with { type: 'json' };
import { createAuthenticatedClientRenderer } from '../helpers/authenticated-client.js';
import { resolveAppClientContributions } from '@nocobase/app-client/plugins';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { expect, it } from 'vitest';
import { Breadcrumbs } from '../../client/components/breadcrumbs.js';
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
  expect(rows.map((row) => row.textContent)).toEqual([
    'UsersSign-in accounts and invitations',
    'RolesAccess by job, and who holds it',
  ]);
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
  const box = await screen.findByRole('searchbox', { name: 'Find a setting' });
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
