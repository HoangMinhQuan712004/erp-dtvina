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

let carry = true;
const permissions = (): AuthorizationSnapshot =>
  ({
    unrestricted: false,
    permissions: carry ? [{ resource: { type: 'settings', id: 'stock.periodClosing' }, actions: ['read'] }] : [],
  }) as unknown as AuthorizationSnapshot;

let method = 'perpetual';
const api = vi.fn(({ path }: ApiCall) => {
  if (path === 'authorization/permissions') return { data: permissions() };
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
  if (path === 'stock/period-closings/preview')
    return {
      data: {
        framework: 'tt133',
        accounts: { a152: { number: '152', name: 'Nguyên liệu' }, a642: { number: '642', name: 'Chi phí quản lý' } },
        totals: { openingValue: 1000, receiptValue: 2400, closingValue: 360, issueValue: 3040 },
        itemCount: 1,
        splits: [{ stockAccount: 'a152', useAccount: 'a642', amount: 3040 }],
        missing: [],
        missingCount: 0,
      },
    };
  if (path.startsWith('documents/stockPeriodClosing/records'))
    return { data: { items: [], total: 0 } };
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
    carry = true;
  });

  it('reads the preview of the oldest open month for a perpetual company', async () => {
    await renderPage(<PeriodClosePage />);
    await waitFor(() =>
      expect(called('stock/valuation/periods/2026-11/preview')).toBe(true),
    );
  });

  it('shows the carry-over card for a periodic company: the preview, the split and the button to make the closing', async () => {
    method = 'periodic';
    await renderPage(<PeriodClosePage />);
    expect(await screen.findByText('Period-end carry-over')).toBeTruthy();
    await waitFor(() => expect(called('stock/period-closings/preview')).toBe(true));
    expect(await screen.findByText('152 Nguyên liệu')).toBeTruthy();
    expect(screen.getByText(/Articles 60, 61 and 62/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create carry-over' })).toBeTruthy();
    expect(called('stock/valuation/periods/2026-11/preview')).toBe(false);
  });

  it('hides the carry-over card from a person without the closing permission, with no 403 shown', async () => {
    method = 'periodic';
    carry = false;
    await renderPage(<PeriodClosePage />);
    await waitFor(() => expect(called('accounting/company')).toBe(true));
    expect(screen.queryByText('Period-end carry-over')).toBeNull();
    expect(called('stock/period-closings/preview')).toBe(false);
  });

  it('shows no carry-over card for a perpetual company', async () => {
    await renderPage(<PeriodClosePage />);
    await waitFor(() => expect(called('stock/valuation/periods/2026-11/preview')).toBe(true));
    expect(screen.queryByText('Period-end carry-over')).toBeNull();
    expect(called('stock/period-closings/preview')).toBe(false);
  });

  it('reads the rates and the example', async () => {
    await renderPage(<RetailMarginsPage />);
    await waitFor(() => {
      expect(called('stock/valuation/retail-margins')).toBe(true);
      expect(called('stock/valuation/retail-margins/example')).toBe(true);
    });
  });
});
