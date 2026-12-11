// docs/design/cai-dat-gon.md, "Công ty": the number settings are a group of the company's page, so their old address
// forwards there; someone who may open them and not the company keeps the old page.
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import GeneralSystemSettings from '../../client/pages/settings/general/system.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import { routeKey } from '../../client/routing/route-navigation.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const company = {
  id: 'test:accountingCompany',
  name: 'accountingCompany',
  path: '/settings/accounting/company',
  auth: 'required',
  authz: 'skip',
  packageName: packageMetadata.name,
  source: 'application',
  componentLoader: async () => ({ default: () => null }),
} as AppClientRegisteredRoute;

const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

function Where() {
  const { pathname, hash } = useLocation();
  return <p data-testid='where'>{pathname + hash}</p>;
}

async function show(denied: boolean) {
  return renderWithApp(
    <RouteTreeProvider
      routes={[company]}
      access={{
        denied: new Set(denied ? [routeKey(company)] : []),
        loading: false,
      }}
    >
      <Where />
      <Routes>
        <Route
          path='/settings/general/system'
          element={<GeneralSystemSettings />}
        />
        <Route
          path='/settings/accounting/company'
          element={<p>Company page</p>}
        />
      </Routes>
    </RouteTreeProvider>,
    {
      route: '/settings/general/system#numberFormat',
      namespace: packageMetadata.name,
      namespaces: {
        [packageMetadata.name]: { 'en-US': async () => ({ default: enUS }) },
      },
      services,
      fetch: answerApi((call) =>
        call.path === 'settings/system'
          ? { data: { roundingMethod: 'bankers', numberFormat: 'commaDot2' } }
          : undefined,
      ),
    },
  );
}

describe('/settings/general/system', () => {
  it('forwards to the company, keeping the setting it points at', async () => {
    await show(false);
    expect(await screen.findByText('Company page')).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/settings/accounting/company#numberFormat',
    );
  });

  it('keeps its own page for someone who may not open the company', async () => {
    await show(true);
    await waitFor(() =>
      expect(screen.getByTestId('where')).toHaveTextContent(
        '/settings/general/system',
      ),
    );
    expect(screen.queryByText('Company page')).toBeNull();
  });
});
