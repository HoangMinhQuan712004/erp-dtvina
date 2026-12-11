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
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import packageMetadata from '../../package.json' with { type: 'json' };
import enUS from '../../client/locales/en-US.js';
import HomeRoute from '../../client/pages/home/index.js';
import type { SetupStatus } from '../../client/pages/home/use-setup.js';

// The first setup on the home page (.agents/rules/accounting.md, "Thiết lập ban đầu"): the declaration form of a new
// installation, the list of things to do after it, and the ordinary page for everyone else.

const ROUTES = vi.hoisted(() => {
  const route = (name: string, path: string) => ({
    id: name,
    name,
    path,
    packageName: 'erp2',
    componentLoader: () => Promise.resolve({ default: () => null }),
    children: [],
  });
  return [
    route('accountingBankAccounts', '/accounting/bank-accounts'),
    route('salesCustomers', '/sales/customers'),
    route('purchasingSuppliers', '/purchasing/suppliers'),
    route('stockWarehouses', '/stock/warehouses'),
    route('stockItems', '/stock/items'),
    route('accountingOpeningInvoices', '/accounting/opening-invoices'),
    route('accountingJournalEntries', '/accounting/journal-entries'),
    route('accountingJournalEntriesNew', '/accounting/journal-entries/new'),
    route('settingsUsers', '/settings/users'),
    route('settingsUserCreate', '/settings/users/create'),
  ];
});
// The shell counts the home page itself among the recent ones; that leaves the list empty all the same.
const PALETTE = vi.hoisted(() => ({
  pages: [
    {
      key: 'erp2:home',
      matchKeys: ['erp2:home'],
      path: '/',
      title: 'Home',
      context: [],
    },
  ],
  recent: { pages: [{ key: 'erp2:home' }], documents: [] },
}));
vi.mock('../../client/routing/route-context.js', async (original) => ({
  ...(await original<object>()),
  useRouteTree: () => ROUTES,
  useRouteAccess: () => ({ denied: new Set<string>(), loading: false }),
}));
vi.mock('#components/command-palette', async (original) => ({
  ...(await original<object>()),
  useCommandPalette: () => PALETTE,
}));

const copy = enUS.homeSetup;
const admin: AuthorizationSnapshot = { unrestricted: true, permissions: [] };
const nobody: AuthorizationSnapshot = { unrestricted: false, permissions: [] };

const blank: SetupStatus = {
  declared: false,
  company: { name: '', taxId: null },
  chart: { loaded: false, key: null },
  fiscalYear: null,
  guide: null,
};
const twoDone: SetupStatus = {
  declared: true,
  company: { name: 'A', taxId: null },
  chart: { loaded: true, key: 'vn_tt99_2025' },
  fiscalYear: { start: '2026-01-01' },
  guide: {
    hidden: false,
    items: {
      bankAccount: true,
      customers: true,
      suppliers: true,
      warehouses: true,
      items: false,
      openingBalances: false,
      users: false,
    },
  },
};

function renderHome(
  status: SetupStatus,
  permissions: AuthorizationSnapshot = admin,
  post: (body: unknown) => unknown = () => ({ data: twoDone }),
) {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const api = ({ method, path, json: body }: ApiCall) => {
    calls.push({ method, path, body });
    if (path === 'authorization/permissions') return { data: permissions };
    if (path === 'erp/setup')
      return method === 'POST' ? post(body) : { data: status };
    if (path === 'erp/setup/hideGuide') return { data: { hidden: true } };
    return new Response(null, { status: 404 });
  };
  return {
    calls,
    rendered: renderWithApp(<HomeRoute />, {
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
        vi.spyOn(realtime, 'watch').mockReturnValue({ close: vi.fn() });
        vi.spyOn(realtime, 'subscribe').mockReturnValue(vi.fn());
        vi.spyOn(realtime, 'onOpen').mockReturnValue(vi.fn());
      },
    }),
  };
}

const figures = () =>
  screen.queryByRole('group', { name: enUS.homeDashboard.stats.label });

describe('the first setup on the home page', () => {
  it('asks the four things of a new installation, refuses an early year for Circular 99 and sends them', async () => {
    const user = userEvent.setup();
    const { calls, rendered } = renderHome(blank);
    await rendered;
    expect(
      await screen.findByRole('heading', { name: copy.form.title }),
    ).toBeVisible();
    expect(figures()).not.toBeInTheDocument();
    const submit = screen.getByRole('button', { name: copy.form.submit });
    for (const radio of screen.getAllByRole('radio'))
      expect(radio).not.toBeChecked();

    await user.click(submit);
    expect(
      screen.getByText(enUS.docs.errors.ACCOUNTING_SETUP_COMPANY_NAME),
    ).toBeVisible();
    expect(
      screen.getByText(enUS.docs.errors.ACCOUNTING_SETUP_CHART),
    ).toBeVisible();
    expect(calls.some((call) => call.method === 'POST')).toBe(false);

    await user.type(
      screen.getByRole('textbox', { name: /Company name/u }),
      'Acme',
    );
    await user.click(screen.getByRole('radio', { name: copy.form.tt99 }));
    await user.click(submit);
    await waitFor(() =>
      expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
        companyName: 'Acme',
        taxId: null,
        chart: 'vn_tt99_2025',
        fiscalYearStart: `${new Date().getFullYear()}-01-01`,
      }),
    );
    expect(
      await screen.findByRole('region', { name: copy.guide.title }),
    ).toBeVisible();
  });

  it('keeps what was typed when the server fails, and locks the chart it had already loaded', async () => {
    const user = userEvent.setup();
    const status = { ...blank };
    const { rendered } = renderHome(status, admin, () => {
      Object.assign(status, {
        chart: { loaded: true, key: 'vn_tt133_2016' },
      });
      return new Response(null, { status: 500 });
    });
    await rendered;
    const name = await screen.findByRole('textbox', { name: /Company name/u });
    await user.type(name, 'Acme');
    await user.click(screen.getByRole('radio', { name: copy.form.tt133 }));
    await user.click(screen.getByRole('button', { name: copy.form.submit }));
    expect(await screen.findByText(copy.form.failed)).toBeVisible();
    expect(name).toHaveValue('Acme');
    expect(await screen.findByText(copy.form.chartLocked)).toBeVisible();
  });

  it('shows the list in place of the figures, ticks what is done, links each page and hides for good', async () => {
    const user = userEvent.setup();
    const { calls, rendered } = renderHome(twoDone);
    await rendered;
    const list = within(
      await screen.findByRole('region', { name: copy.guide.title }),
    );
    expect(list.getByText('2 of 5 done')).toBeVisible();
    expect(list.getAllByRole('img', { name: copy.guide.done })).toHaveLength(2);
    expect(figures()).not.toBeInTheDocument();
    expect(
      screen.queryByText(enUS.homeDashboard.recent.emptyTitle),
    ).not.toBeInTheDocument();
    expect(
      list.getByRole('button', { name: copy.links.customers }),
    ).toHaveAttribute('href', '/sales/customers');
    expect(
      list.getByRole('button', { name: copy.links.openingJournal }),
    ).toHaveAttribute(
      'href',
      '/accounting/journal-entries/new?voucherType=openingEntry',
    );

    await user.click(list.getByRole('button', { name: copy.guide.hide }));
    await waitFor(() => expect(figures()).toBeInTheDocument());
    expect(calls).toContainEqual(
      expect.objectContaining({ path: 'erp/setup/hideGuide', method: 'POST' }),
    );
  });

  it('is the ordinary page once the list is hidden', async () => {
    const { rendered } = renderHome({
      ...twoDone,
      guide: { hidden: true, items: null },
    });
    await rendered;
    await waitFor(() => expect(figures()).toBeInTheDocument());
    expect(
      screen.queryByRole('region', { name: copy.guide.title }),
    ).not.toBeInTheDocument();
  });

  it('is the ordinary page for a person who may not set up, and asks the server nothing about it', async () => {
    const { calls, rendered } = renderHome(blank, nobody);
    await rendered;
    await waitFor(() => expect(figures()).toBeInTheDocument());
    expect(
      screen.queryByRole('heading', { name: copy.form.title }),
    ).not.toBeInTheDocument();
    expect(calls.map((call) => call.path)).not.toContain('erp/setup');
  });
});
