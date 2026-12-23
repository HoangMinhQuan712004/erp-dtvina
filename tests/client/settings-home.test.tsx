import packageMetadata from '../../package.json' with { type: 'json' };
import { renderAuthenticatedClient } from '../helpers/authenticated-client.js';
import { resolveAppClientContributions } from '@nocobase/app-client/plugins';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, it, vi } from 'vitest';

import { Scene } from '../../client/pages/settings/front/scene.js';
import SettingsHomePage from '../../client/pages/settings/settings-home.js';
import { createApplicationRoutes } from '../../client/routes.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import { useRouteNavigation } from '../../client/routing/route-navigation.js';

const { routes } = resolveAppClientContributions([
  {
    packageName: packageMetadata.name,
    source: 'application',
    routes: createApplicationRoutes({}),
  },
]);

function Shell({ children }: { children: ReactNode }) {
  const { denied, loading } = useRouteNavigation(routes);
  return (
    <RouteTreeProvider routes={routes} access={{ denied, loading }}>
      {children}
    </RouteTreeProvider>
  );
}

function mount(options: Parameters<typeof renderAuthenticatedClient>[1] = {}) {
  return renderAuthenticatedClient(
    <Shell>
      <Routes>
        <Route path='/settings' element={<SettingsHomePage />} />
        <Route path='*' element={<p>elsewhere</p>} />
      </Routes>
    </Shell>,
    { route: '/settings', ...options },
  );
}

const grant = (type: string, id: string, ...actions: string[]) => ({
  resource: { type, id },
  actions: actions.map((action) => ({ action })),
});

const jobs = () => screen.findByRole('region', { name: 'To do' });

it('draws the house, counts the jobs, finds a setting, and puts a job off and back', async () => {
  const user = userEvent.setup();
  await mount();
  const list = await jobs();
  expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(
    /to do/u,
  );
  expect(document.querySelector('[data-slot="settings-house"]')).not.toBeNull();
  expect(screen.getByRole('region', { name: 'Company' })).toBeInTheDocument();
  expect(within(list).getByText('Add users')).toBeVisible();

  const box = screen.getByRole('combobox');
  expect(box).not.toHaveFocus();
  await user.keyboard('/');
  expect(box).toHaveFocus();
  await user.keyboard('logo');
  const options = within(await screen.findByRole('listbox')).getAllByRole(
    'option',
  );
  expect(options[0]).toHaveAttribute('aria-selected', 'true');
  expect(options[0]).toHaveTextContent('Company logo');
  await user.keyboard('{Escape}');
  expect(box).toHaveValue('');
  await user.keyboard('/zzzz');
  expect(await screen.findByText('No setting matches “zzzz”.')).toBeVisible();
  await user.keyboard('{Escape}');

  await user.click(
    within(list).getByRole('button', { name: 'Later: Add users' }),
  );
  await waitFor(() =>
    expect(within(list).queryByText('Add users')).not.toBeInTheDocument(),
  );
  await user.click(
    within(list).getByRole('button', { name: 'Show 1 put off' }),
  );
  expect(await within(list).findByText('Add users')).toBeVisible();
});

it('fills in the telephone number of the letterhead on its own row', async () => {
  const user = userEvent.setup();
  const saved: unknown[] = [];
  await mount({
    beforeRequest: async (request) => {
      if (request.method === 'PUT' && request.url.endsWith('/company'))
        saved.push(await request.clone().json());
    },
  });
  const list = await jobs();
  const more = within(list).queryByRole('button', { name: /^Show \d+ more/u });
  if (more) await user.click(more);
  const row = within(list)
    .getByText('Printed letterhead')
    .closest('li') as HTMLElement;
  expect(row.textContent).toContain('phone');
  await user.click(within(row).getByRole('button', { name: 'Save' }));
  expect(within(row).getByRole('alert')).toBeVisible();
  await user.type(
    within(row).getByRole('textbox', { name: 'Phone number' }),
    '028 3790 0000',
  );
  await user.click(within(row).getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(
      within(row).queryByRole('textbox', { name: 'Phone number' }),
    ).not.toBeInTheDocument(),
  );
  expect(saved).toEqual([{ phoneNo: '028 3790 0000' }]);
  expect(document.querySelector('[data-part="phone"]')).not.toBeNull();
});

it('keeps a restricted viewer to the rooms and numbers they may open', async () => {
  const asked: string[] = [];
  await mount({
    member: true,
    grants: [grant('settings', 'authorization.permission-sets', 'read')],
    beforeRequest: (request) => {
      asked.push(new URL(request.url).pathname);
    },
  });
  const people = await screen.findByRole('region', {
    name: 'People and access',
  });
  expect(await within(people).findByText('Own roles')).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Company' })).toBeNull();
  expect(screen.queryByRole('region', { name: 'Server' })).toBeNull();
  expect(asked.some((path) => path.endsWith('/systemStatus'))).toBe(false);
  expect(asked.some((path) => path.endsWith('/erp/users'))).toBe(false);
});

it('shows who signed in when nothing is left to do', async () => {
  await mount({ member: true, grants: [grant('user', '*', 'read')] });
  expect(
    await screen.findByRole('heading', {
      level: 1,
      name: 'Nothing left to do',
    }),
  ).toBeVisible();
  const panel = await screen.findByRole('region', { name: 'Users' });
  expect(await within(panel).findAllByText('never signed in')).not.toHaveLength(
    0,
  );
  expect(
    within(panel).getByRole('link', { name: 'Open the user list' }),
  ).toHaveAttribute('href', expect.stringMatching(/\/settings\/users$/u));
  expect(within(panel).queryByRole('link', { name: 'Add a user' })).toBeNull();
});

it('says so where the numbers could not be read, without claiming there is nothing to do', async () => {
  await mount({
    beforeRequest: (request) => {
      if (request.url.includes('/erp/settingsFront'))
        throw new TypeError('offline');
    },
  });
  expect(
    await screen.findByRole('heading', {
      level: 1,
      name: /Not everything could be read|to do/u,
    }),
  ).toBeVisible();
  expect(
    await screen.findAllByRole('button', { name: /Reload/u }),
  ).not.toHaveLength(0);
  expect(screen.queryByText('Nothing left to do')).toBeNull();
});

it('explains when there is nothing to manage', async () => {
  await mount({ member: true, locale: 'zh-CN' });
  expect(await screen.findByText('暂时没有你可以管理的设置。')).toBeVisible();
});

it('greys a module that is off and draws what is missing dashed', () => {
  const lit = vi.fn();
  render(
    <MemoryRouter>
      <Scene
        width={1100}
        modules={[
          { key: 'sales', name: 'Sales', off: false },
          { key: 'fixedAssets', name: 'Assets (off)', off: true, to: '/f' },
        ]}
        rooms={[{ key: 'company', name: 'Company', to: '/c' }]}
        company={{ name: 'Công ty TNHH Quốc Thắng' }}
        state={{ people: 1, phone: false }}
        onLit={lit}
      />
    </MemoryRouter>,
  );
  expect(document.querySelectorAll('[data-part="module-off"]')).toHaveLength(1);
  expect(
    screen.getByRole('link', { name: 'Assets (off)' }),
  ).toBeInTheDocument();
  expect(document.querySelector('[data-part="logo-missing"]')).not.toBeNull();
  expect(document.querySelector('[data-part="phone-missing"]')).not.toBeNull();
  expect(screen.getByText('QUỐC')).toBeInTheDocument();
  expect(screen.getByText('THẮNG')).toBeInTheDocument();
});
