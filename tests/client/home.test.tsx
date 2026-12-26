import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';

import packageMetadata from '../../package.json' with { type: 'json' };
import enUS from '../../client/locales/en-US.js';
import HomePage from '../../client/pages/home/index.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import { routeKey } from '../../client/routing/route-navigation.js';

function renderHome() {
  return renderWithApp(<HomePage />, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(() => new Response(null, { status: 404 })),
  });
}

describe('home page', () => {
  it('opens on its own header with the day', async () => {
    await renderHome();
    expect(
      screen.getByRole('heading', { level: 1, name: enUS.navigation.home }),
    ).toBeInTheDocument();
  });

  // Removed at the owner's request (2026-11-22): both speak to whoever builds the application, not to its users.
  it('has no template introduction to building with an agent', async () => {
    await renderHome();
    expect(
      screen.queryByRole('heading', { name: enUS.home.title }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: enUS.home.prompt.copy }),
    ).not.toBeInTheDocument();
  });
});

function page(
  name: string,
  children: AppClientRegisteredRoute[] = [],
): AppClientRegisteredRoute {
  return {
    name,
    id: name,
    path: `/${name}`,
    auth: 'required',
    packageName: packageMetadata.name,
    source: 'application',
    navigation: { title: name },
    componentLoader: async () => ({ default: () => null }),
    children,
  };
}

const customers = page('salesCustomers');
const accounts = page('accountingAccounts');
// A list of papers too: someone with catalogs only has no overview of the subsystem (#286).
const orders = page('salesOrders');
const sales = page('sales', [customers, orders]);
const accounting = page('accounting', [accounts]);

function renderHomeFor(refused: AppClientRegisteredRoute[], loading = false) {
  return renderWithApp(
    <RouteTreeProvider
      routes={[sales, accounting]}
      access={{ denied: new Set(refused.map(routeKey)), loading }}
    >
      <Routes>
        <Route path='/' element={<HomePage />} />
        <Route path='/sales' element={<p>Sales overview</p>} />
      </Routes>
    </RouteTreeProvider>,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(() => new Response(null, { status: 404 })),
    },
  );
}

const homeHeading = () =>
  screen.queryByRole('heading', { level: 1, name: enUS.navigation.home });

// docs/design/quy-hoach-erp.md, L8.
describe('home page for a person with one subsystem', () => {
  it('goes straight to the overview of that subsystem', async () => {
    await renderHomeFor([accounting, accounts]);
    expect(await screen.findByText('Sales overview')).toBeInTheDocument();
    expect(homeHeading()).not.toBeInTheDocument();
  });

  it('stays home with two subsystems', async () => {
    await renderHomeFor([]);
    expect(homeHeading()).toBeInTheDocument();
    expect(screen.queryByText('Sales overview')).not.toBeInTheDocument();
  });

  it('stays home with none', async () => {
    await renderHomeFor([sales, customers, orders, accounting, accounts]);
    expect(homeHeading()).toBeInTheDocument();
  });

  it('shows neither while the permissions are still unknown', async () => {
    await renderHomeFor([accounting, accounts], true);
    expect(homeHeading()).not.toBeInTheDocument();
    expect(screen.queryByText('Sales overview')).not.toBeInTheDocument();
  });
});
