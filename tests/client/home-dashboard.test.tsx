import { apiClientToken, realtimeClientToken } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
  type AuthorizationSnapshot,
} from '@nocobase/app-plugin-authorization/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, within } from '@testing-library/react';
import { UsersIcon } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';

import packageMetadata from '../../package.json' with { type: 'json' };
import type { PalettePage } from '../../client/components/command-palette-model.js';
import enUS from '../../client/locales/en-US.js';
import { HomeDashboard } from '../../client/pages/home/dashboard.js';
import type { RecentItems } from '../../client/hooks/use-recent-items.js';

// Visual redo A1 (docs/design/visual-language.md, bước 3): the home page's figures and recent pages and documents.
const usersPage: PalettePage = {
  key: 'erp2:settingsUsers',
  matchKeys: ['erp2:settingsUsers'],
  path: '/settings/users',
  title: 'Users',
  context: ['System settings', 'Users and permissions'],
  icon: UsersIcon,
  tone: 'blue',
};
const homePage: PalettePage = {
  key: 'erp2:home',
  matchKeys: ['erp2:home'],
  path: '/',
  title: 'Home',
  context: [],
  tone: 'green',
};

const noAccess: AuthorizationSnapshot = {
  unrestricted: false,
  permissions: [],
};
const admin: AuthorizationSnapshot = { unrestricted: true, permissions: [] };

function renderDashboard(
  recent: RecentItems,
  permissions: AuthorizationSnapshot = noAccess,
) {
  const calls: string[] = [];
  const api = ({ path, query }: ApiCall) => {
    calls.push(path);
    if (path === 'authorization/permissions') return { data: permissions };
    if (path === 'notificationInApp/messages/unreadCount')
      return { data: { count: 3 } };
    if (path === 'erp/users')
      return {
        data: [],
        meta: { total: query?.status === 'disabled' ? 2 : 23 },
      };
    if (path === 'org/units')
      return {
        data: [
          { id: 'u1', head: { id: 'p1' } },
          { id: 'u2', head: null },
          { id: 'u3', head: null, active: false },
        ],
      };
    return new Response(null, { status: 404 });
  };
  return {
    calls,
    rendered: renderWithApp(
      <HomeDashboard pages={[homePage, usersPage]} recent={recent} />,
      {
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: enUS },
        fetch: answerApi(api),
        services: (app) => {
          app.container.singleton(
            authorizationClientToken,
            (resolver) =>
              new AuthorizationClient(resolver.resolve(apiClientToken)),
          );
          const realtime = app.container.resolve(realtimeClientToken);
          // The inbox's realtime topic acknowledges at once, so its unread count is read.
          vi.spyOn(realtime, 'watch').mockImplementation((_topic, handlers) => {
            queueMicrotask(() => handlers?.onReady?.());
            return { close: vi.fn() };
          });
          vi.spyOn(realtime, 'subscribe').mockReturnValue(vi.fn());
          vi.spyOn(realtime, 'onOpen').mockReturnValue(vi.fn());
        },
      },
    ),
  };
}

const figures = () =>
  within(screen.getByRole('group', { name: enUS.homeDashboard.stats.label }));

describe('home dashboard', () => {
  it('links the inbox figures and leaves out administration figures the viewer may not read', async () => {
    const { calls, rendered } = renderDashboard({ pages: [], documents: [] });
    await rendered;
    const unread = await figures().findByRole('link', {
      name: new RegExp(`${enUS.homeDashboard.stats.unread}.*3`, 'u'),
    });
    expect(unread).toHaveAttribute('href', '/inbox');
    expect(
      figures().getByRole('link', {
        name: new RegExp(enUS.homeDashboard.stats.todo, 'u'),
      }),
    ).toHaveAttribute('href', '/inbox?view=todo');
    expect(
      figures().queryByRole('link', { name: /Users|Units/u }),
    ).not.toBeInTheDocument();
    expect(calls).not.toContain('erp/users');
    expect(calls).not.toContain('org/units');
  });

  it('counts users and units for a viewer who may read them', async () => {
    const { rendered } = renderDashboard({ pages: [], documents: [] }, admin);
    await rendered;
    expect(
      await figures().findByRole('link', {
        name: /Users.*23.*2 disabled accounts/u,
      }),
    ).toHaveAttribute('href', '/settings/users');
    // Inactive units are not asked for a head.
    expect(
      await figures().findByRole('link', {
        name: /Units.*3.*1 without a head/u,
      }),
    ).toHaveAttribute('href', '/settings/organization');
  });

  it('lists recent pages other than home, and says where they will appear before anything is opened', async () => {
    const first = renderDashboard({
      pages: [{ key: homePage.key }, { key: usersPage.key }, { key: 'gone' }],
      documents: [],
    });
    const { unmount } = await first.rendered;
    const recent = within(
      screen.getByRole('region', { name: enUS.homeDashboard.recent.title }),
    );
    expect(
      recent.getAllByRole('link').map((link) => link.getAttribute('href')),
    ).toEqual(['/settings/users']);
    unmount();

    await renderDashboard({ pages: [], documents: [] }).rendered;
    expect(
      screen.getByText(enUS.homeDashboard.recent.emptyTitle),
    ).toBeVisible();
    // An empty list is filled by using the application, so it offers no button.
    expect(
      within(
        screen.getByRole('region', { name: enUS.homeDashboard.recent.title }),
      ).queryByRole('button'),
    ).not.toBeInTheDocument();
  });
});
