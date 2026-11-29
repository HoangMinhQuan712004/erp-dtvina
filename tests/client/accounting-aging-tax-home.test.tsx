// The U10 screens of the Kế toán module (docs/design/accounting-ui.md 8.3, 8.5 and 9): the age bar and what it filters,
// the summary that opens a party's invoices without losing the filters, the tax statement's rate groups with their total
// lines, the module home that shows a card only to a viewer who may open it, and the trial balance that nets by default.
import type {
  AppClientRegisteredRoute,
  AppClientRouteDefinition,
} from '@nocobase/app-client/plugins';
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import {
  inSlice,
  rangeLabels,
  readAgingFilters,
  slicesOf,
  totalsOf,
  type AgingDetailPage,
  type AgingRow,
  type AgingSummaryPage,
  type AgingSummaryRow,
} from '../../client/pages/accounting/reports/aging-model.js';
import { AgingReceivablePage } from '../../client/pages/accounting/reports/aging-page.js';
import {
  readTrialFilters,
  trialQuery,
} from '../../client/pages/accounting/reports/model.js';
import { ACCOUNTING_REPORT_GROUPS } from '../../client/pages/accounting/reports/routes.js';
import {
  readTaxFilters,
  sectionsOf,
  type TaxStatementPage,
  type TaxStatementRow,
} from '../../client/pages/accounting/reports/tax-model.js';
import { TaxStatementReportPage } from '../../client/pages/accounting/reports/tax-page.js';
import { AccountingHome } from '../../client/pages/accounting/home/index.js';
import { catalogModule } from '../../client/pages/catalogs/modules.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import { routeKey } from '../../client/routing/route-navigation.js';
import { renderRouteTree } from '../../client/routing/route-tree.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const NOW = new Date(2026, 10, 28);

// ---- Fixtures ----

const RANGES = [30, 60, 90, 120];

function row(
  id: number,
  party: string,
  name: string,
  buckets: number[],
  notDue = 0,
): AgingRow {
  const outstanding = buckets.reduce((sum, value) => sum + value, 0) + notDue;
  return {
    partyType: 'customer',
    party,
    partyName: name,
    account: 'acc131',
    voucherType: 'salesInvoice',
    voucherNo: `v${id}`,
    voucherNumber: `HDB-2026-0000${id}`,
    postingDate: '2026-10-01',
    dueDate: '2026-10-15',
    billNo: null,
    billDate: null,
    costCenter: null,
    remarks: null,
    invoiced: outstanding,
    paid: 0,
    creditNote: 0,
    outstanding,
    age: 40,
    notDue,
    buckets,
  };
}

const detailRows = [
  row(1, 'cA', 'Alpha Trading', [100, 0, 0, 0, 0]),
  row(2, 'cA', 'Alpha Trading', [0, 200, 0, 0, 0]),
  row(3, 'cB', 'Beta Foods', [0, 300, 0, 0, 0]),
];

function summaryRow(
  party: string,
  name: string,
  buckets: number[],
): AgingSummaryRow {
  const outstanding = buckets.reduce((sum, value) => sum + value, 0);
  return {
    partyType: 'customer',
    party,
    partyName: name,
    group: null,
    groupName: null,
    territory: null,
    territoryName: null,
    creditLimit: null,
    advance: 0,
    invoiced: outstanding,
    paid: 0,
    creditNote: 0,
    outstanding,
    notDue: 0,
    buckets,
    glBalance: outstanding,
    difference: 0,
  };
}

const base = {
  reportDate: '2026-11-28',
  ageAt: '2026-11-28',
  ageingBasedOn: 'dueDate' as const,
  ranges: RANGES,
  totals: {
    invoiced: 600,
    paid: 0,
    creditNote: 0,
    outstanding: 600,
    notDue: 0,
    buckets: [100, 500, 0, 0, 0],
  },
  sliceTotals: [
    { slice: 'notDue' as const, amount: 0, rows: 0 },
    { slice: 0, amount: 100, rows: 1 },
    { slice: 1, amount: 500, rows: 2 },
    { slice: 2, amount: 0, rows: 0 },
    { slice: 3, amount: 0, rows: 0 },
    { slice: 4, amount: 0, rows: 0 },
  ],
  page: 1,
  pageCount: 1,
  groups: [],
};
const detailPage: AgingDetailPage = { ...base, total: 3, rows: detailRows };
const summaryPage: AgingSummaryPage = {
  ...base,
  total: 2,
  rows: [
    summaryRow('cA', 'Alpha Trading', [100, 200, 0, 0, 0]),
    summaryRow('cB', 'Beta Foods', [0, 300, 0, 0, 0]),
  ],
};

function taxRow(
  seq: number,
  group: TaxStatementRow['group'],
  number: string,
  taxable: number,
  tax: number,
  isReturn = false,
): TaxStatementRow {
  return {
    group,
    seq,
    invoiceType: 'salesInvoice',
    invoiceId: `i${seq}`,
    invoiceNumber: number,
    invoiceDate: '2026-11-10',
    party: 'cA',
    partyName: 'Alpha Trading',
    taxId: '0100000001',
    billNo: null,
    billDate: null,
    isReturn,
    rate: group === 'rate10' ? 10 : group === 'rate8' ? 8 : 0,
    taxable,
    tax,
    note: null,
  };
}

// One invoice with two rates stands in both groups; a return shows as negative numbers.
const taxPage: TaxStatementPage = {
  kind: 'sales',
  from: '2026-11-01',
  to: '2026-11-30',
  groups: [
    { group: 'exempt', invoices: 0, taxable: 0, tax: 0 },
    { group: 'notDeclared', invoices: 0, taxable: 0, tax: 0 },
    { group: 'rate0', invoices: 0, taxable: 0, tax: 0 },
    { group: 'rate5', invoices: 0, taxable: 0, tax: 0 },
    { group: 'rate8', invoices: 1, taxable: 1000, tax: 80 },
    { group: 'rate10', invoices: 2, taxable: 1800, tax: 180 },
    { group: 'other', invoices: 0, taxable: 0, tax: 0 },
  ],
  total: { taxable: 2800, tax: 260, invoices: 2 },
  rows: [
    taxRow(1, 'rate8', 'HDB-2026-00001', 1000, 80),
    taxRow(2, 'rate10', 'HDB-2026-00001', 2000, 200),
    taxRow(3, 'rate10', 'HDB-2026-00002', -200, -20, true),
  ],
  count: 3,
};

// ---- The scripted API ----

let aging: (query: string) => unknown;
let tax: unknown;
let permissions: unknown;
const calls: ApiCall[] = [];
const api = vi.fn((call: ApiCall) => {
  calls.push(call);
  const { method, path } = call;
  if (path === 'authorization/permissions') return { data: permissions };
  if (method === 'GET' && path === 'accounting/reports/aging')
    return aging(JSON.stringify(call));
  if (method === 'GET' && path === 'accounting/reports/taxStatement')
    return tax;
  if (method === 'GET' && path === 'accounting/reports/trialBalance')
    return {
      data: {
        rows: [
          {
            account: 'a111',
            number: '111',
            closingDebit: 500,
            closingCredit: 0,
          },
        ],
      },
    };
  if (method === 'GET' && path.startsWith('me/')) return { data: null };
  if (path === 'documents') return { data: [] };
  if (method === 'GET' && path.endsWith('/records'))
    return { data: { items: [], total: 3, totalCapped: false } };
  return { data: [] };
});

function Probe() {
  const location = useLocation();
  return <span data-testid='where'>{location.pathname + location.search}</span>;
}

const services = (app: {
  container: {
    singleton: (token: unknown, factory: (resolver: never) => unknown) => void;
  };
}) =>
  app.container.singleton(
    authorizationClientToken,
    ((resolver: { resolve: (token: unknown) => never }) =>
      new AuthorizationClient(resolver.resolve(apiClientToken))) as never,
  );

async function renderScreen(route: string) {
  return renderWithApp(
    <>
      <Probe />
      <Routes>
        <Route
          path='/accounting/reports/aging-receivable'
          element={<AgingReceivablePage />}
        />
        <Route
          path='/accounting/reports/tax-statement'
          element={<TaxStatementReportPage />}
        />
      </Routes>
    </>,
    {
      route,
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
      services: services as never,
    },
  );
}

beforeEach(() => {
  api.mockClear();
  calls.length = 0;
  permissions = { unrestricted: true, permissions: [] };
  aging = (sent) => {
    if (sent.includes('summary')) return { data: summaryPage };
    // The server cuts the rows to the age range asked for.
    const asked = /"slice":"(\d+|notDue)"/u.exec(sent)?.[1];
    if (asked === undefined) return { data: detailPage };
    const slice = asked === 'notDue' ? 'notDue' : Number(asked);
    const rows = detailPage.rows.filter((row) => inSlice(row, slice));
    return { data: { ...detailPage, rows, total: rows.length } };
  };
  tax = { data: taxPage };
});

// ---- The models ----

describe('the age bar model', () => {
  it('lays the slices out with "not yet due" first and names the ranges', () => {
    expect(rangeLabels(RANGES)).toEqual(['0–30', '31–60', '61–90', '91–120', '121+']);
    expect(slicesOf({ ...base.totals, notDue: 50 })).toEqual([
      { key: 'notDue', amount: 50 },
      { key: 0, amount: 100 },
      { key: 1, amount: 500 },
      { key: 2, amount: 0 },
      { key: 3, amount: 0 },
      { key: 4, amount: 0 },
    ]);
  });

  it('cuts rows by slice and sums what is left for the total line', () => {
    const cut = detailRows.filter((item) => inSlice(item, 1));
    expect(cut.map((item) => item.voucherNo)).toEqual(['v2', 'v3']);
    expect(totalsOf(cut, 5)).toMatchObject({
      outstanding: 500,
      buckets: [0, 500, 0, 0, 0],
    });
  });

  it('reads the slice and the way back from the URL', () => {
    const filters = readAgingFilters(
      new URLSearchParams('mode=detail&slice=1&via=summary&was=cA'),
      'receivable',
      NOW,
    );
    expect(filters).toMatchObject({
      mode: 'detail',
      slice: 1,
      via: 'summary',
      was: ['cA'],
      reportDate: '2026-11-28',
    });
    expect(
      readAgingFilters(new URLSearchParams('slice=nope'), 'receivable', NOW)
        .slice,
    ).toBeNull();
  });
});

describe('the trial balance default', () => {
  it('nets by default, and writes the flag only when it is turned off', () => {
    const on = readTrialFilters(new URLSearchParams(), NOW);
    expect(on.showNetValues).toBe(true);
    expect(trialQuery(on)).not.toHaveProperty('showNetValues');
    const off = readTrialFilters(
      new URLSearchParams('showNetValues=false'),
      NOW,
    );
    expect(off.showNetValues).toBe(false);
    expect(trialQuery(off)).toMatchObject({ showNetValues: 'false' });
  });
});

describe('the tax statement model', () => {
  it('opens on this month of sales and splits rows into rate groups', () => {
    const filters = readTaxFilters(new URLSearchParams(), NOW);
    expect(filters).toMatchObject({
      kind: 'sales',
      from: '2026-11-01',
      to: '2026-11-30',
    });
    const sections = sectionsOf(taxPage.groups, taxPage.rows);
    expect(sections.map((section) => section.group)).toEqual(['rate8', 'rate10']);
    expect(sections.map((section) => section.whole)).toEqual([true, true]);
    const half = sectionsOf(taxPage.groups, taxPage.rows.slice(0, 2));
    expect(half[1]?.whole).toBe(false);
  });
});

// ---- The ageing screen ----

describe('the receivable ageing screen', () => {
  it('writes the age range on the URL when its legend is pressed, cuts the table, and lets go on a second press', async () => {
    const user = userEvent.setup();
    await renderScreen('/accounting/reports/aging-receivable?mode=detail');
    expect(await screen.findAllByText('HDB-2026-00001')).not.toHaveLength(0);
    const bar = document.querySelector('[data-slot=age-tabs]') as HTMLElement;
    expect(bar).toHaveTextContent('600');
    // "0–30" holds 100, "31–60" holds 500: the three invoices are all in the table before any press.
    expect(screen.getAllByText(/HDB-2026-0000\d/u).length).toBeGreaterThanOrEqual(3);

    await user.click(
      within(bar).getByRole('tab', { name: /31–60/u, selected: false }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('where')).toHaveTextContent('slice=1'),
    );
    await waitFor(() =>
      expect(screen.queryByText('HDB-2026-00001')).toBeNull(),
    );
    expect(screen.getAllByText('HDB-2026-00002').length).toBeGreaterThan(0);
    expect(screen.getAllByText('HDB-2026-00003').length).toBeGreaterThan(0);

    // The tabs are drawn again with the page that comes: take them from the page, not from the first draw.
    const again = document.querySelector('[data-slot=age-tabs]') as HTMLElement;
    await user.click(
      await within(again).findByRole('tab', { name: /31–60/u, selected: true }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).not.toContain('slice='),
    );
    expect((await screen.findAllByText('HDB-2026-00001')).length).toBeGreaterThan(0);
  });

  it('has the full columns in the detail, "Not yet due" before the ranges, and the amounts add up to the total line', async () => {
    await renderScreen('/accounting/reports/aging-receivable?mode=detail');
    await screen.findAllByText('HDB-2026-00001');
    const heads = [...document.querySelectorAll('thead th[data-leaf]')].map(
      (th) => th.textContent?.trim(),
    );
    const notDue = heads.findIndex((text) => text === 'Not yet due');
    const first = heads.findIndex((text) => text?.startsWith('0–30') ?? false);
    expect(notDue).toBeGreaterThan(-1);
    expect(first).toBe(notDue + 1);
    for (const text of ['Voucher type', 'Age (days)', 'Cost centre'])
      expect(heads).toContain(text);

    // The columns after "Still owed" are the slices: they add up to it on the total line. The label cell spans the
    // first columns, so the figures are lined up with the heads through its span.
    const total = document.querySelector('[data-line-key=total]') as HTMLElement;
    const [label, ...figures] = [...total.querySelectorAll('td')];
    const span = Number(label!.getAttribute('colspan') ?? 1);
    const at = (head: string) =>
      Number(
        (figures[heads.indexOf(head) - span]?.textContent ?? '').replace(
          /[^\d.-]/gu,
          '',
        ),
      ) || 0;
    const owed = at('Still owed');
    const slices = ['Not yet due', '0–30 days', '31–60 days', '61–90 days', '91–120 days', '121+ days'];
    expect(owed).toBe(600);
    expect(slices.reduce((sum, head) => sum + at(head), 0)).toBe(owed);
  });

  it('opens one party from the summary with the report date and ranges kept, and the way back restores the summary', async () => {
    const user = userEvent.setup();
    await renderScreen(
      '/accounting/reports/aging-receivable?mode=summary&reportDate=2026-11-20&ranges=30,60,90,120',
    );
    const open = await screen.findByRole('button', {
      name: 'Open the invoices of Alpha Trading',
    });
    await user.click(open);
    await waitFor(() => {
      const where = screen.getByTestId('where').textContent ?? '';
      expect(where).not.toContain('mode=summary');
      expect(where).toContain('via=summary');
      expect(where).toContain('parties=cA');
      expect(where).toContain('reportDate=2026-11-20');
      expect(where).toContain('ranges=30%2C60%2C90%2C120');
    });
    const back = await screen.findByRole('button', {
      name: enUS.accountingReports.aging.backToSummary,
    });
    await user.click(back);
    await waitFor(() => {
      const where = screen.getByTestId('where').textContent ?? '';
      expect(where).toContain('mode=summary');
      expect(where).not.toContain('parties=cA');
      expect(where).toContain('reportDate=2026-11-20');
    });
  });

  it('says to narrow the filters or export when the report is too large (413)', async () => {
    aging = () =>
      Response.json(
        {
          error: {
            reason: 'ACCOUNTING_REPORT_TOO_LARGE',
            message: 'Too large',
            metadata: { rows: 90000, max: 50000 },
          },
        },
        { status: 413 },
      );
    await renderScreen('/accounting/reports/aging-receivable');
    const title = await screen.findByText(
      enUS.accountingReports.states.tooLargeTitle,
    );
    const box = title.closest('[data-slot=report-too-large]') as HTMLElement;
    expect(box).toHaveTextContent('90,000');
    expect(
      within(box).getByRole('button', { name: enUS.accountingReports.export }),
    ).toBeInTheDocument();
  });
});

// ---- The tax statement screen ----

describe('the tax statement screen', () => {
  it('shows a total line under each rate group, the grand total, and a return as negative', async () => {
    await renderScreen(
      '/accounting/reports/tax-statement?kind=sales&from=2026-11-01&to=2026-11-30',
    );
    expect(
      (await screen.findAllByText(enUS.accountingReports.tax.groups.rate10))
        .length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByText(enUS.accountingReports.tax.groups.rate8).length,
    ).toBeGreaterThan(0);
    // A total line for each of the two groups, and the grand total last.
    expect(
      screen.getAllByText(
        enUS.accountingReports.tax.groupTotal.replace(
          '{{group}}',
          enUS.accountingReports.tax.groups.rate10,
        ),
      ).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByText(enUS.accountingReports.tax.total).length,
    ).toBeGreaterThan(0);
    // The one invoice with two rates stands in both groups.
    expect(screen.getAllByText('HDB-2026-00001').length).toBeGreaterThanOrEqual(2);
    // The return: a negative number, not a bare mark.
    expect(screen.getAllByText(/-200/u).length).toBeGreaterThan(0);
    // The request carried the kind and the period.
    const sent = calls.find((call) => call.path.endsWith('taxStatement'))!;
    expect(JSON.stringify(sent)).toContain('"kind":"sales"');
    expect(JSON.stringify(sent)).toContain('2026-11-01');
  });

  it('asks for the purchases when the switch is moved', async () => {
    const user = userEvent.setup();
    await renderScreen('/accounting/reports/tax-statement');
    await screen.findAllByText(enUS.accountingReports.tax.groups.rate10);
    await user.click(
      screen.getByRole('radio', { name: enUS.accountingReports.tax.purchase }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('where')).toHaveTextContent('kind=purchase'),
    );
  });
});

// ---- The module home ----

function register(
  definition: AppClientRouteDefinition,
  base: string,
): AppClientRegisteredRoute {
  const source = definition as unknown as AppClientRegisteredRoute & {
    children?: AppClientRouteDefinition[];
  };
  const path = source.path
    ? `${base}/${String(source.path).replace(/^\//u, '')}`
    : base;
  return {
    ...source,
    id: `test:${source.name}`,
    path,
    packageName: packageMetadata.name,
    source: 'application',
    children: source.children?.map((child) => register(child, path)),
  } as AppClientRegisteredRoute;
}

const homeRoutes: AppClientRegisteredRoute[] = [
  {
    id: 'test:accounting',
    name: 'accounting',
    path: '/accounting',
    auth: 'required',
    authz: 'skip',
    packageName: packageMetadata.name,
    source: 'application',
    componentLoader: async () => ({
      default: () => <AccountingHome module={catalogModule('accounting')} />,
    }),
    children: ACCOUNTING_REPORT_GROUPS.map((group) => register(group, '/accounting')),
  } as AppClientRegisteredRoute,
];

async function renderHome(closed = false) {
  const denied = new Set<string>();
  const walk = (nodes: readonly AppClientRegisteredRoute[]) => {
    for (const node of nodes) {
      if (node.authz !== 'skip') denied.add(routeKey(node));
      walk(node.children ?? []);
    }
  };
  if (closed) walk(homeRoutes);
  return renderWithApp(
    <RouteTreeProvider
      routes={homeRoutes}
      access={{ denied, loading: false }}
    >
      <Probe />
      <Routes>{renderRouteTree(homeRoutes)}</Routes>
    </RouteTreeProvider>,
    {
      route: '/accounting',
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
      services: services as never,
    },
  );
}

describe('the module home', () => {
  it('shows the figures and the reports to a viewer who may open them, each tile on its report', async () => {
    await renderHome();
    const reportsLink = await screen.findByRole('link', {
      name: new RegExp(enUS.accountingReports.taxStatement.title, 'u'),
    });
    expect(reportsLink).toBeInTheDocument();
    await waitFor(() =>
      expect(document.querySelector('[data-stat=receivable]')).not.toBeNull(),
    );
    expect(
      document.querySelector('[data-stat=receivable]')?.getAttribute('href'),
    ).toMatch(/aging-receivable\?mode=summary$/u);
    expect(document.querySelector('[data-stat=payable]')).not.toBeNull();
    // The overdue invoices are listed once, under "Cần chú ý" (R4-4): the strip carries no second figure of the same thing.
    expect(document.querySelector('[data-stat=overdue]')).toBeNull();
  });

  it('leaves out the figures and the whole reports area for a viewer without the reports right', async () => {
    // Each report route carries its own right (accounting.reports view): the shell's check closes them all.
    await renderHome(true);
    // The home itself is there (saying there is nothing to open), so an absent card is a hidden one.
    expect(await screen.findByText(enUS.catalogs.home.noAccessText)).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 300));
    // The card of a closed report goes once the viewer's rights are in; the figures go with it.
    await waitFor(() =>
      expect(
        screen.queryAllByText(enUS.accountingReports.generalLedger.title),
      ).toHaveLength(0),
    );
    await waitFor(() => {
      expect(
        screen.queryByRole('link', {
          name: new RegExp(enUS.accountingReports.taxStatement.title, 'u'),
        }),
      ).toBeNull();
      expect(document.querySelector('[data-stat]')).toBeNull();
    });
  });
});
