import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { screen, waitFor } from '@testing-library/react';
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
  type AuthorizationSnapshot,
} from '@nocobase/app-plugin-authorization/client';
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { describe, expect, it } from 'vitest';

import { ClientRoute } from '../../client/routing/client-route.tsx';
import {
  documentViewKey,
  useDocumentCan,
} from '../../client/routing/document-view-access.ts';
import {
  routeKey,
  useRouteNavigation,
} from '../../client/routing/route-navigation.ts';
import packageMetadata from '../../package.json' with { type: 'json' };
import enUS from '../../client/locales/en-US.js';

// Owner decision 2026-11-25: a catalog page opens for whoever may view the catalog, even with a record scope the
// browser's permission snapshot leaves out.
const view = (key: string) => ({
  resource: { type: 'composite', id: `doc.${key}` },
  action: 'view',
});
function page(
  name: string,
  authz: AppClientRegisteredRoute['authz'],
): AppClientRegisteredRoute {
  return {
    id: name,
    name,
    path: `/${name}`,
    packageName: 'test',
    source: 'application',
    auth: 'required',
    authz,
    navigation: { title: name },
    componentLoader: async () => ({ default: () => <h2>{name} page</h2> }),
  };
}
const items = page('Items', view('item') as never);
const customers = page('Customers', view('customer') as never);
const other = page('Other', {
  resource: { type: 'page', id: 'other' },
  action: 'access',
});
const routes = [items, customers, other];

function setup(
  permissions: AuthorizationSnapshot,
  listed: string[],
  actions: string[] = ['view'],
) {
  const calls: string[] = [];
  return {
    calls,
    options: {
      namespace: packageMetadata.name,
      namespaces: {
        [packageMetadata.name]: enUS,
        test: { Items: 'Items', Customers: 'Customers', Other: 'Other' },
      },
      fetch: answerApi(({ path }) => {
        calls.push(path);
        if (path === 'authorization/permissions') return { data: permissions };
        if (path === 'documents')
          return {
            data: listed.map((key) => ({ key, actions })),
          };
        return new Response(null, { status: 404 });
      }),
      services: (app: import('@nocobase/app-client').ClientApplication) => {
        app.container.singleton(
          authorizationClientToken,
          (resolver) =>
            new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
      },
    },
  };
}

function Names() {
  const { items: menu, loading } = useRouteNavigation(routes);
  return (
    <ul aria-busy={loading}>
      {menu.map(({ route }) => (
        <li key={routeKey(route)}>{route.name}</li>
      ))}
    </ul>
  );
}

describe('document view access', () => {
  it('reads only composite doc.* view requirements', () => {
    expect(documentViewKey(view('item') as never)).toBe('item');
    expect(documentViewKey('unrestricted')).toBeUndefined();
    expect(
      documentViewKey({
        resource: { type: 'composite', id: 'doc.item' },
        action: 'update',
      }),
    ).toBeUndefined();
    expect(
      documentViewKey({
        resource: { type: 'page', id: 'doc.item' },
        action: 'view',
      }),
    ).toBeUndefined();
  });

  it('shows a catalog the person may view only conditionally, and still hides the rest', async () => {
    const { options, calls } = setup({ unrestricted: false, permissions: [] }, [
      'item',
    ]);
    await renderWithApp(<Names />, options);
    expect(await screen.findByText('Items')).toBeInTheDocument();
    expect(screen.queryByText('Customers')).not.toBeInTheDocument();
    expect(screen.queryByText('Other')).not.toBeInTheDocument();
    // One request for every guard, however many catalogs there are.
    expect(calls.filter((path) => path === 'documents')).toHaveLength(1);
  });

  it('hides every catalog from a person who may view none, and asks nothing for an administrator', async () => {
    const none = setup({ unrestricted: false, permissions: [] }, []);
    await renderWithApp(<Names />, none.options);
    await waitFor(() =>
      expect(screen.getByRole('list')).toHaveAttribute('aria-busy', 'false'),
    );
    expect(screen.queryByText('Items')).not.toBeInTheDocument();
  });

  it('lets an administrator in without asking the list', async () => {
    const admin = setup({ unrestricted: true, permissions: [] }, []);
    await renderWithApp(<Names />, admin.options);
    expect(await screen.findByText('Customers')).toBeInTheDocument();
    expect(admin.calls).not.toContain('documents');
  });

  it('opens a catalog page for conditional view and denies it otherwise', async () => {
    const allowed = setup({ unrestricted: false, permissions: [] }, ['item']);
    await renderWithApp(<ClientRoute route={items} />, allowed.options);
    expect(await screen.findByText('Items page')).toBeInTheDocument();
  });

  it('denies a catalog page without view, and a page grant is checked as before', async () => {
    const denied = setup({ unrestricted: false, permissions: [] }, ['item']);
    await renderWithApp(<ClientRoute route={customers} />, denied.options);
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(screen.queryByText('Customers page')).not.toBeInTheDocument();
  });

  it('keeps other routes on the permission snapshot', async () => {
    const granted = setup(
      {
        unrestricted: false,
        permissions: [
          { resource: { type: 'page', id: 'other' }, actions: ['access'] },
        ],
      },
      [],
    );
    await renderWithApp(<ClientRoute route={other} />, granted.options);
    expect(await screen.findByText('Other page')).toBeInTheDocument();
    expect(granted.calls).not.toContain('documents');
  });

  describe('actions on a catalog', () => {
    function Buttons() {
      const edit = useDocumentCan('item', 'update');
      const remove = useDocumentCan('item', 'delete');
      return (
        <div>
          {edit.can ? <button>Sửa</button> : null}
          {remove.can ? <button>Xoá</button> : null}
        </div>
      );
    }

    it('shows Sửa and Xoá to a person who holds them only with a condition', async () => {
      const { options } = setup(
        { unrestricted: false, permissions: [] },
        ['item'],
        ['view', 'update', 'delete'],
      );
      await renderWithApp(<Buttons />, options);
      expect(await screen.findByText('Sửa')).toBeInTheDocument();
      expect(screen.getByText('Xoá')).toBeInTheDocument();
    });

    it('hides an action the list does not name', async () => {
      const { options, calls } = setup(
        { unrestricted: false, permissions: [] },
        ['item'],
        ['view', 'update'],
      );
      await renderWithApp(<Buttons />, options);
      expect(await screen.findByText('Sửa')).toBeInTheDocument();
      expect(screen.queryByText('Xoá')).not.toBeInTheDocument();
      expect(calls.filter((path) => path === 'documents')).toHaveLength(1);
    });

    it('hides everything from a person the list leaves out', async () => {
      const { options, calls } = setup(
        { unrestricted: false, permissions: [] },
        [],
      );
      await renderWithApp(<Buttons />, options);
      await waitFor(() => expect(calls).toContain('documents'));
      expect(screen.queryByText('Sửa')).not.toBeInTheDocument();
      expect(screen.queryByText('Xoá')).not.toBeInTheDocument();
    });

    it('asks nothing of the list for an administrator', async () => {
      const admin = setup({ unrestricted: true, permissions: [] }, []);
      await renderWithApp(<Buttons />, admin.options);
      expect(await screen.findByText('Sửa')).toBeInTheDocument();
      expect(screen.getByText('Xoá')).toBeInTheDocument();
      expect(admin.calls).not.toContain('documents');
    });
  });
});
