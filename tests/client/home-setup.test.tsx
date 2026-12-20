import { apiClientToken, realtimeClientToken } from '@nocobase/app-client';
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
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import packageMetadata from '../../package.json' with { type: 'json' };
import enUS from '../../client/locales/en-US.js';
import HomeRoute from '../../client/pages/home/index.js';
import type {
  SetupStatus,
  SetupStep,
  SetupStepKey,
} from '../../client/pages/home/use-setup.js';

// The first setup on the home page (.agents/rules/accounting.md, "Thiết lập ban đầu"): the declaration form of a new
// installation, the seven steps after it (the first one still to do is shown, skip, later and continue, adding without
// leaving), and the ordinary page for everyone else.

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
    route('accountingCompany', '/settings/accounting/company'),
    route('accountingChartLoader', '/settings/accounting/chart'),
    route('accountingFiscalYears', '/accounting/fiscal-years'),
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

// The add dialog is the catalogs' own and has its tests; here only what happens after it saves matters.
vi.mock('../../client/pages/home/setup-add.js', () => ({
  default: ({ target, onSaved }: { target: string; onSaved: () => void }) => (
    <button type='button' onClick={onSaved}>
      save {target}
    </button>
  ),
}));

const copy = enUS.homeSetup;
const copy_ = enUS.companySetup;
const admin: AuthorizationSnapshot = { unrestricted: true, permissions: [] };
const nobody: AuthorizationSnapshot = { unrestricted: false, permissions: [] };

const blank: SetupStatus = {
  declared: false,
  company: { name: '', taxId: null },
  chart: { loaded: false, key: null },
  fiscalYear: null,
  guide: null,
  setup: { state: 'none', busy: false, regime: null, parts: [] },
};
const PARTS = ['declare', 'features', 'masters', 'choices', 'location'] as const;
const partsOf = (failed?: (typeof PARTS)[number]) => {
  let broken = false;
  return PARTS.map((key) => {
    if (key === failed) broken = true;
    return {
      key,
      state: key === failed ? ('failed' as const) : broken ? ('waiting' as const) : ('done' as const),
      ...(key === failed
        ? { error: { code: 'SETUP_PART_FAILED', message: 'offline' } }
        : {}),
    };
  });
};
const step = (
  key: SetupStepKey,
  count = 0,
  more: Partial<SetupStep> = {},
): SetupStep => ({
  key,
  done: count > 0,
  skipped: false,
  count,
  capped: false,
  ...more,
});
/** The company and the bank accounts are done: two of seven. */
const twoDone: SetupStatus = {
  declared: true,
  company: { name: 'Acme', taxId: null },
  chart: { loaded: true, key: 'vn_tt133_2016' },
  fiscalYear: { start: '2026-01-01' },
  guide: {
    state: 'open',
    steps: [
      step('bank', 2),
      step('customers'),
      step('suppliers'),
      step('stock'),
      step('opening'),
      step('users', 1, { done: false }),
    ],
  },
};
const withStep = (status: SetupStatus, next: SetupStep): SetupStatus => ({
  ...status,
  guide: {
    ...status.guide!,
    steps: status.guide!.steps!.map((item) =>
      item.key === next.key ? next : item,
    ),
  },
});

function renderHome(
  status: SetupStatus,
  permissions: AuthorizationSnapshot = admin,
  post: (body: unknown) => unknown = () => ({ data: twoDone }),
) {
  const server = { status, hasEntries: false };
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const api = ({ method, path, json: body }: ApiCall) => {
    calls.push({ method, path, body });
    if (path === 'authorization/permissions') return { data: permissions };
    if (path === 'accounting/charts/status')
      return { data: { hasEntries: server.hasEntries } };
    if (path === 'erp/setup')
      return method === 'POST' ? post(body) : { data: server.status };
    if (path === 'erp/setup/guideState') {
      const { state } = body as { state: 'open' | 'later' };
      server.status = {
        ...server.status,
        guide: { ...server.status.guide!, state },
      };
      return { data: server.status };
    }
    if (path === 'erp/setup/skippedSteps') {
      const key = (body as { step: SetupStepKey }).step;
      server.status = withStep(server.status, step(key, 0, { skipped: true }));
      return { data: server.status };
    }
    if (path === 'documents/bankAccount/records')
      return {
        data: {
          items: [
            {
              id: 'a1',
              name: 'Payment account Vietcombank',
              bank: 'k1',
              bankAccountNo: '0071 0001 2345',
              companyAccount: 'l1',
            },
          ],
          hasMore: false,
          refs: {
            users: {},
            units: {},
            catalogs: {
              bank: { k1: { name: 'Vietcombank' } },
              account: { l1: { name: '1121 Cash in bank' } },
            },
          },
        },
      };
    if (path === 'excel/types')
      return {
        data: [
          { key: 'customer', import: true },
          { key: 'supplier', import: false },
        ],
      };
    return new Response(null, { status: 404 });
  };
  return {
    calls,
    server,
    rendered: renderWithApp(
      <AuthenticationProvider>
        <HomeRoute />
      </AuthenticationProvider>,
      {
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: enUS },
        fetch: answerApi(api),
        services: (app) => {
          app.container.instance(authenticationClientToken, {
            getSession: async () => ({
              data: {
                user: {
                  id: 'u1',
                  name: 'Nguyễn Thị Lan',
                  email: 'l@e.x',
                  image: null,
                },
                session: { id: 's1' },
              },
            }),
          });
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
      },
    ),
  };
}

const figures = () =>
  screen.queryByRole('group', { name: enUS.homeDashboard.stats.label });
const block = () => screen.queryByRole('region', { name: copy.guide.title });
/** The step shown on the right, by its heading. */
const shown = () => screen.getByRole('heading', { level: 3 }).textContent;
const line = (name: SetupStepKey | 'company') =>
  within(
    document.querySelector<HTMLElement>(`li[data-step="${name}"]`)!,
  ).getAllByRole('button')[0]!;

describe('the first setup on the home page', () => {
  it('covers the shell with the three steps for a new installation and shows the guide once the setup is applied', async () => {
    const user = userEvent.setup();
    const applied: SetupStatus = {
      ...twoDone,
      setup: { state: 'applied', busy: false, regime: 'tt133', parts: partsOf() },
    };
    const { calls, rendered } = renderHome(blank, admin, () => ({
      data: applied,
    }));
    await rendered;
    expect(
      await screen.findByRole('heading', { name: copy_.industry.heading }),
    ).toBeVisible();
    expect(figures()).not.toBeInTheDocument();
    // Only the industries whose modules are all built are offered.
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    await user.click(screen.getByRole('checkbox', { name: /Trading/u }));
    await user.click(screen.getByRole('button', { name: copy_.nav.next }));
    await user.click(
      await screen.findByRole('radio', { name: copy_.scale.over10 }),
    );
    await user.click(screen.getByRole('button', { name: copy_.nav.next }));
    await user.click(screen.getByRole('button', { name: copy_.nav.finish }));
    // The name is asked before anything is sent.
    expect(screen.getByText(copy_.company.nameRequired)).toBeVisible();
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
    await user.type(
      screen.getByRole('textbox', { name: /Company name/u }),
      'Acme',
    );
    await user.click(screen.getByRole('button', { name: copy_.nav.finish }));
    await waitFor(() =>
      expect(calls.find((call) => call.method === 'POST')?.body).toMatchObject({
        companyName: 'Acme',
        industries: ['trade'],
        employeesBand: 'over10',
        regime: 'tt133',
        valuationMethod: 'FIFO',
        vatMethod: 'deduction',
        enable: ['purchasing', 'stock', 'sales', 'accounting', 'purchaseOrdering'],
      }),
    );
    expect(
      await screen.findByRole('region', { name: copy.guide.title }),
    ).toBeVisible();
  });

  it('waits for "Continue loading" when a setup stopped half way, and goes on with the stored one', async () => {
    const user = userEvent.setup();
    const stopped: SetupStatus = {
      ...blank,
      company: { name: 'Acme', taxId: null },
      setup: {
        state: 'pending',
        busy: false,
        regime: 'tt133',
        parts: partsOf('features'),
      },
    };
    const applied: SetupStatus = {
      ...twoDone,
      setup: { state: 'applied', busy: false, regime: 'tt133', parts: partsOf() },
    };
    const { calls, rendered } = renderHome(stopped, admin, () => ({
      data: applied,
    }));
    await rendered;
    expect(
      await screen.findByRole('heading', {
        name: /not loaded yet/u,
      }),
    ).toBeVisible();
    expect(screen.getByText('offline')).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: copy_.loading.retry }),
    );
    await waitFor(() =>
      expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
        resume: true,
      }),
    );
    expect(
      await screen.findByRole('region', { name: copy.guide.title }),
    ).toBeVisible();
  });

  it('opens on the first step still to do, in place of the figures, and shows whichever step is clicked', async () => {
    const user = userEvent.setup();
    const { calls, rendered } = renderHome(twoDone);
    await rendered;
    expect(await screen.findByText('2 of 7 done')).toBeVisible();
    expect(figures()).not.toBeInTheDocument();
    expect(shown()).toBe(copy.steps.customers.title);
    expect(line('bank')).toHaveTextContent('2 accounts');
    expect(line('company')).toHaveTextContent('TT133, year 2026');
    // Excel first where the person may import it; the template is beside it.
    expect(
      await screen.findByRole('button', { name: copy.excel.upload }),
    ).toHaveAttribute('href', '/excel/import/customer');
    expect(
      screen.getByRole('button', { name: copy.excel.template }),
    ).toBeVisible();

    const reads = calls.filter((call) => call.path === 'erp/setup').length;
    await user.click(line('suppliers'));
    expect(shown()).toBe(copy.steps.suppliers.title);
    expect(
      screen.queryByRole('button', { name: copy.excel.upload }),
    ).not.toBeInTheDocument();
    await user.click(line('bank'));
    expect(
      screen.getByRole('link', { name: copy.guide.viewList }),
    ).toHaveAttribute('href', '/accounting/bank-accounts');
    expect(
      screen.queryByRole('button', { name: copy.guide.skip }),
    ).not.toBeInTheDocument();
    await user.click(line('company'));
    expect(screen.getByText('Acme')).toBeVisible();
    // Every line opens the page where it is edited; the tax code is empty, so its link asks to fill it and aims at that row.
    expect(
      screen.getByRole('link', { name: copy.company.fillTaxId }),
    ).toHaveAttribute('href', '/settings/accounting/company#taxId');
    const links = screen
      .getAllByRole('link', { name: copy.company.editRow })
      .map((link) => link.getAttribute('href'));
    expect(links).toEqual([
      '/settings/accounting/company#name',
      '/settings/accounting/chart',
      '/accounting/fiscal-years',
    ]);
    expect(
      screen.queryByText(copy.company.chartLocked),
    ).not.toBeInTheDocument();
    await user.click(line('opening'));
    expect(
      screen.getByRole('button', { name: copy.ways.openingJournal.action }),
    ).toHaveAttribute(
      'href',
      '/accounting/journal-entries/new?voucherType=openingEntry',
    );
    expect(calls.filter((call) => call.path === 'erp/setup')).toHaveLength(
      reads,
    );
  });

  it('gives the accounting regime no link once entries name the accounts, and says why', async () => {
    const user = userEvent.setup();
    const { server, rendered } = renderHome({
      ...twoDone,
      company: { name: 'Acme', taxId: '0312345678' },
    });
    server.hasEntries = true;
    await rendered;
    await screen.findByRole('region', { name: copy.guide.title });
    await user.click(line('company'));
    expect(await screen.findByText(copy.company.chartLocked)).toBeVisible();
    expect(
      screen.queryByRole('link', { name: copy.company.fillTaxId }),
    ).not.toBeInTheDocument();
    expect(
      screen
        .getAllByRole('link', { name: copy.company.editRow })
        .map((link) => link.getAttribute('href')),
    ).toEqual([
      '/settings/accounting/company#name',
      '/settings/accounting/company#taxId',
      '/accounting/fiscal-years',
    ]);
  });

  it('lists the bank accounts of the company in a table on the bank step and offers to add one', async () => {
    const user = userEvent.setup();
    const { rendered } = renderHome(twoDone);
    await rendered;
    await screen.findByText('2 of 7 done');
    await user.click(line('bank'));
    const table = await screen.findByRole('table');
    expect(
      await within(table).findByText('Payment account Vietcombank'),
    ).toBeVisible();
    expect(within(table).getByText('Vietcombank')).toBeVisible();
    expect(within(table).getByText('0071 0001 2345')).toBeVisible();
    expect(within(table).getByText('1121 Cash in bank')).toBeVisible();
    expect(screen.getByRole('button', { name: copy.bank.add })).toBeVisible();
  });

  it('shows the bank accounts as cards at 390, each with its bank, number and ledger account, and no table', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    onTestFinished(() => vi.unstubAllGlobals());
    const user = userEvent.setup();
    const { rendered } = renderHome(twoDone);
    await rendered;
    await screen.findByText('2 of 7 done');
    await user.click(line('bank'));
    const card = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(
        '[data-slot="data-table-card"]',
      );
      expect(found).not.toBeNull();
      return found!;
    });
    expect(screen.queryByRole('table')).toBeNull();
    expect(within(card).getByText('Payment account Vietcombank')).toBeVisible();
    expect(within(card).getByText('Vietcombank')).toBeVisible();
    expect(within(card).getByText('0071 0001 2345')).toBeVisible();
    expect(within(card).getByText('1121 Cash in bank')).toBeVisible();
  });

  it('has no "skip this step" button: the sketch offers only "later" (owner, 2026-12-13)', async () => {
    const { rendered } = renderHome(twoDone);
    await rendered;
    expect(
      await screen.findByRole('button', { name: copy.guide.later }),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: copy.guide.skip }),
    ).not.toBeInTheDocument();
  });

  it('folds into one strip above the everyday page, and opens again', async () => {
    const user = userEvent.setup();
    const { calls, rendered } = renderHome(twoDone);
    await rendered;
    await user.click(
      await screen.findByRole('button', { name: copy.guide.later }),
    );
    await waitFor(() => expect(figures()).toBeInTheDocument());
    expect(screen.getByText('Initial setup, 2 of 7 done')).toBeVisible();
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: copy.guide.resume }));
    expect(shown()).toBe(copy.steps.customers.title);
    expect(figures()).not.toBeInTheDocument();
    expect(
      calls
        .filter((call) => call.path === 'erp/setup/guideState')
        .map((call) => call.body),
    ).toEqual([{ state: 'later' }, { state: 'open' }]);
  });

  it('adds without leaving, stays on the step and counts what was added', async () => {
    const user = userEvent.setup();
    const { server, rendered } = renderHome(twoDone);
    await rendered;
    await user.click(
      await screen.findByRole('button', { name: copy.ways.customer.action }),
    );
    server.status = withStep(twoDone, step('customers', 1));
    await user.click(
      await screen.findByRole('button', { name: 'save customer' }),
    );
    await waitFor(() =>
      expect(line('customers')).toHaveTextContent('1 customer'),
    );
    expect(shown()).toBe(copy.steps.customers.title);
    expect(screen.getByText('3 of 7 done')).toBeVisible();
  });

  it('is the ordinary page once the setup is over', async () => {
    const { rendered } = renderHome({
      ...twoDone,
      guide: { state: 'finished', steps: null },
    });
    await rendered;
    await waitFor(() => expect(figures()).toBeInTheDocument());
    expect(block()).not.toBeInTheDocument();
  });

  it('is the ordinary page for a person who may not set up, and asks the server nothing about it', async () => {
    const { calls, rendered } = renderHome(blank, nobody);
    await rendered;
    await waitFor(() => expect(figures()).toBeInTheDocument());
    expect(
      screen.queryByRole('heading', { name: copy_.industry.heading }),
    ).not.toBeInTheDocument();
    expect(calls.map((call) => call.path)).not.toContain('erp/setup');
  });
});
