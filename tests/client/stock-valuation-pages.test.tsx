// The two valuation screens of the stock module on a fake API: the month-end close reads a preview only for a perpetual company
// and says so for a periodic one; the retail margin page reads its rates and the example from the data.
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthenticationProvider,
  authenticationClientToken,
} from '@nocobase/app-plugin-authentication/client';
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
import { screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import { PeriodClosePage } from '../../client/pages/stock/period-close.js';
import { RetailMarginsPage } from '../../client/pages/stock/retail-margins.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const permissions: AuthorizationSnapshot = {
  roles: [],
  pages: [],
  resources: [],
} as unknown as AuthorizationSnapshot;

let method = 'perpetual';
const api = vi.fn(({ path }: ApiCall) => {
  if (path === 'authorization/permissions') return { data: permissions };
  if (path === 'accounting/company')
    return { data: { inventoryAccountingMethod: method } };
  if (path === 'stock/valuation/periods')
    return {
      data: [
        {
          period: '2026-11',
          startDate: '2026-11-01',
          endDate: '2026-11-30',
          status: 'Open',
          itemsTotal: 0,
          itemsDone: 0,
          rowsTotal: 0,
          provisionalValue: 0,
          finalValue: 0,
          valueChange: null,
          closedById: null,
          closedAt: null,
          errorLog: null,
        },
      ],
    };
  if (path.startsWith('stock/valuation/periods/'))
    return {
      data: {
        period: '2026-11',
        startDate: '2026-11-01',
        endDate: '2026-11-30',
        status: 'Open',
        blockers: [],
        itemCount: 0,
        rowCount: 0,
        provisionalValue: 0,
        finalValue: 0,
        delta: 0,
        byMethod: {},
        topChanges: [],
        factors: [],
        entries: [],
        itemErrors: [],
        lawNotes: [],
      },
    };
  if (path === 'stock/valuation/retail-margins') return { data: [] };
  if (path === 'stock/valuation/retail-margins/example')
    return { data: { retailItems: 0 } };
  return { data: { total: 0, items: [] } };
});

async function renderPage(element: ReactElement) {
  return renderWithApp(
    <AuthenticationProvider>
      <Routes>
        <Route path='/page' element={element} />
      </Routes>
    </AuthenticationProvider>,
    {
      route: '/page',
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: { ...enUS } },
      fetch: answerApi(api),
      services: (app) => {
        app.container.instance(authenticationClientToken, {
          getSession: async () => ({ data: null }),
        });
        app.container.singleton(
          authorizationClientToken,
          (resolver) =>
            new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
      },
    },
  );
}

const called = (prefix: string): boolean =>
  api.mock.calls.some(([call]) => call.path.startsWith(prefix));

describe('stock valuation pages', () => {
  beforeEach(() => {
    api.mockClear();
    method = 'perpetual';
  });

  it('reads the preview of the oldest open month for a perpetual company', async () => {
    await renderPage(<PeriodClosePage />);
    await waitFor(() =>
      expect(called('stock/valuation/periods/2026-11/preview')).toBe(true),
    );
  });

  it('reads no preview and says the carry-over comes later for a periodic company', async () => {
    method = 'periodic';
    await renderPage(<PeriodClosePage />);
    expect(
      await screen.findByText(/period-end carry-over comes in the next step/i),
    ).toBeTruthy();
    expect(called('stock/valuation/periods/2026-11/preview')).toBe(false);
  });

  it('reads the rates and the example', async () => {
    await renderPage(<RetailMarginsPage />);
    await waitFor(() => {
      expect(called('stock/valuation/retail-margins')).toBe(true);
      expect(called('stock/valuation/retail-margins/example')).toBe(true);
    });
  });
});
