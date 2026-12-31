/**
 * What DT Vina does not show, in the browser (docs/superpowers/plans/2026-12-28-dtv-dot-0-nen.md, Task 6): the pages of the
 * closed papers leave the tree, the address of a hidden voucher opens its slip, no button leads to money, and no screen says
 * "hóa đơn".
 */
import { apiClientToken } from '@nocobase/app-client';
import {
  resolveAppClientContributions,
  type AppClientRegisteredRoute,
} from '@nocobase/app-client/plugins';
import {
  AuthenticationProvider,
  authenticationClientToken,
} from '@nocobase/app-plugin-authentication/client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import { Route, Routes, useLocation } from 'react-router';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';

import { FeaturesContext } from '../../client/lib/features.js';
import { useMoneySide } from '../../client/hooks/use-money-side.js';
import { createMenuEntries } from '../../client/lib/create-menu.js';
import { resolveDocumentLinks } from '../../client/lib/document-links.js';
import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';
import zhCN from '../../client/locales/zh-CN.js';
import { askedType } from '../../client/project/dtvina/asked-type.js';
import {
  plainWords,
  REAL_INVOICE,
} from '../../client/project/dtvina/locales/plain-words.js';
import {
  SlipForward,
  SlipPage,
  UnlessSlip,
} from '../../client/project/dtvina/slip-forward.js';
import {
  useCardPath,
  usePapersWithPage,
} from '../../client/project/dtvina/work-order/card-links.js';
import { openRoutes } from '../../client/routing/feature-routes.js';
import { createApplicationRoutes } from '../../client/routes.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { PROJECT_CEILING } from '../../server/features/project.js';
import { DTV_FEATURES } from '../../server/project/feature-items.js';

/** As an administrator, who holds every right: what is missing then is hidden, not refused. */
const show = (page: ReactElement, route: string, slip: object | null = null) =>
  renderWithApp(<AuthenticationProvider>{page}</AuthenticationProvider>, {
    route,
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: { ...enUS } },
    fetch: answerApi(({ path }) =>
      path === 'authorization/permissions'
        ? { data: { unrestricted: true, permissions: [] } }
        : { data: path === 'dtv/goods/slipOf' ? slip : [] },
    ),
    services: (app) => {
      app.container.instance(authenticationClientToken, {
        getSession: async () => ({ data: null }),
      } as never);
      app.container.singleton(
        authorizationClientToken,
        (resolver) => new AuthorizationClient(resolver.resolve(apiClientToken)),
      );
    },
  });

const tree = resolveAppClientContributions([
  {
    packageName: '@nocobase/app-template-default',
    source: 'application',
    routes: createApplicationRoutes({}),
  },
]).routes;

const all = (
  routes: readonly AppClientRegisteredRoute[],
): AppClientRegisteredRoute[] =>
  routes.flatMap((route) => [route, ...all(route.children ?? [])]);

const named = (routes: readonly AppClientRegisteredRoute[]) =>
  new Set(all(routes).map((route) => route.name));

describe('the pages', () => {
  const open = openRoutes(tree, PROJECT_CEILING);
  const names = named(open);

  it('of the machines are named as the menu does, in the trail too', () => {
    for (const name of ['accountingAssets', 'accountingAssetsRecord']) {
      const route = all(open).find((one) => one.name === name);
      const titles = [
        route?.navigation,
        route?.breadcrumb,
        route?.presentation,
      ].flatMap((part) => (part as { title?: unknown })?.title ?? []);
      expect(titles.length).toBeGreaterThan(0);
      for (const title of titles)
        expect([name, title]).toEqual([name, 'dtvMenu.rows.machines']);
    }
  });

  it('of the closed papers and of job cards are gone', () => {
    const before = named(tree);
    for (const name of [
      'salesDeliveryNotes',
      'salesInvoices',
      'salesInvoicesNew',
      'salesInvoicesRecord',
      'salesReturns',
      'purchaseReceipts',
      'purchaseInvoices',
      'purchaseInvoicesRecord',
      'manufacturingJobCards',
      'manufacturingConsumptions',
      'accountingAssetMovements',
      'accountingAssetMovementsNew',
      'accountingAssetMovementsRecord',
      'accountingLocations',
      'accountingLocationsNew',
      'accountingLocationsRecord',
      'salesTerritories',
      'salesTerritoriesNew',
      'salesTerritoriesRecord',
      'reportBuyingUnbilled',
      'salesPriceLists',
      'salesPriceListsRecord',
      'reportSalesProfit',
      'reportSalesDebt',
      'purchasingSupplierGroups',
      'reportBuyingMoney',
      'accountingMaintenanceTeams',
      'assetsReportMaintenanceDue',
      'reportAssetsPlace',
      'processManagement',
      'processDefinitions',
    ]) {
      // A name the core no longer has would make this test say nothing.
      expect([name, before.has(name)]).toEqual([name, true]);
      expect([name, names.has(name)]).toEqual([name, false]);
    }
  });

  it('a workshop works with stay', () => {
    for (const name of [
      'salesQuotations',
      'salesOrders',
      'salesReceivables',
      'salesReceipts',
      'salesReceiptsNew',
      'purchaseOrders',
      'purchasingPayables',
      'purchasingPayments',
      'purchasingPaymentsRecord',
      'stockEntries',
      'stockCounts',
      'manufacturingWorkOrders',
      'manufacturingTransfers',
      'manufacturingEntries',
      'accountingAssets',
      'accountingAssetMaintenances',
      'accountingMaintenanceLogs',
    ])
      expect([name, names.has(name)]).toEqual([name, true]);
  });

  it('at the address of an invoice forward to the slip, and links lead there', () => {
    const at = (path: string) => all(open).filter((r) => r.path === path);
    for (const path of [
      '/sales/sales-invoices/:id',
      '/purchasing/purchase-invoices/:id',
      '/sales/reports/customer-ledger/sales-invoices/:id',
      '/sales/reports/customer-ledger/purchase-invoices/:id',
    ]) {
      expect([path, at(path).length]).toEqual([path, 1]);
      expect(at(path)[0].name).toMatch(/^dtvForward/u);
      expect(at(path)[0].navigation).toBeUndefined();
    }
    // Where the core's own buttons and lists still lead: nothing of it ends at "page not found".
    for (const path of [
      '/sales/delivery-notes/new',
      '/purchasing/purchase-receipts/new',
      '/purchasing/purchase-invoices',
      '/manufacturing/job-cards/:id',
    ])
      expect([path, at(path).map((r) => r.navigation)]).toEqual([
        path,
        [undefined],
      ]);
    const links = resolveDocumentLinks(open, new Set(), (route) => route.id);
    expect(links.recordPath('salesInvoice', 'a')).toBe(
      '/sales/sales-invoices/a',
    );
    expect(links.recordPath('purchaseInvoice', 'a')).toBe(
      '/purchasing/purchase-invoices/a',
    );
    expect(links.listPath('salesInvoice')).toBeUndefined();
    expect(links.creates.map((entry) => entry.type)).not.toContain(
      'purchaseInvoice',
    );
  });

  it('says so at the address of a page nobody uses here', () => {
    // A settings group has no address of its own.
    const closed = DTV_FEATURES.find(({ key }) => key === 'dtvPapers')?.routes;
    const pages = all(tree).filter(
      (route) => closed?.includes(route.name) && route.componentLoader,
    );
    expect(pages.length).toBeGreaterThan(40);
    for (const { path } of pages) {
      const at = all(open).filter((route) => route.path === path);
      expect([path, at.map(({ name }) => name)]).toEqual([
        path,
        [expect.stringMatching(/^dtvForward/u)],
      ]);
      expect(at[0].navigation).toBeUndefined();
    }
  });

  it('change nothing in the edition of the core', () => {
    expect(openRoutes(tree, [])).toBe(tree);
    expect(
      [...named(openRoutes(tree, ['accounting']))].filter((name) =>
        name.startsWith('dtv'),
      ),
    ).toEqual([]);
  });
});

describe('the address of a voucher behind a slip', () => {
  const Asked = () => <p>new slip of {useLocation().search}</p>;
  const go = (path: string, slip: object | null) =>
    show(
      <Routes>
        <Route
          path='/invoice/:id'
          element={<SlipForward type='purchaseInvoice' />}
        />
        <Route
          path='/entry/:id'
          element={
            <UnlessSlip type='stockEntry'>
              <p>the stock entry itself</p>
            </UnlessSlip>
          }
        />
        <Route
          path='/notes/new'
          element={<SlipPage type='dtvGoodsIssue' at='/new' />}
        />
        <Route path='/stock/goods-issues/new' element={<Asked />} />
        <Route path='/stock/goods-receipts/r1' element={<p>the slip</p>} />
      </Routes>,
      path,
      slip,
    );
  const slip = { type: 'dtvGoodsReceipt', id: 'r1' };

  it('opens the slip', async () => {
    await go('/invoice/v1', slip);
    expect(await screen.findByText('the slip')).toBeInTheDocument();
  });

  it('says so when no slip stands for it', async () => {
    await go('/invoice/v1', null);
    expect(
      await screen.findByText(enUS.dtvGoods.forward.title),
    ).toBeInTheDocument();
  });

  it('of a new delivery note opens a new slip of the same order', async () => {
    await go('/notes/new?source=salesOrder:o1', null);
    expect(
      await screen.findByText('new slip of ?source=salesOrder:o1'),
    ).toBeInTheDocument();
  });

  it('of a stock entry shows the entry unless a slip wrote it', async () => {
    const first = await go('/entry/v1', null);
    expect(
      await screen.findByText('the stock entry itself'),
    ).toBeInTheDocument();
    first.unmount();
    await go('/entry/v1', slip);
    expect(await screen.findByText('the slip')).toBeInTheDocument();
  });
});

describe('an opening debt', () => {
  it('opens on what it is, not on an invoice nobody may read', async () => {
    const open = all(openRoutes(tree, PROJECT_CEILING));
    for (const name of [
      'salesOpeningDebtsInvoice',
      'purchasingOpeningDebtsInvoice',
    ]) {
      const load = open.find((route) => route.name === name)?.componentLoader;
      const { default: Page } = await load!();
      const shown = await show(<Page />, '/');
      expect(
        await screen.findByText(enUS.dtvGoods.opening.title),
      ).toBeInTheDocument();
      shown.unmount();
    }
  });
});

describe('buttons that move money', () => {
  const Money = () => (
    <p>{useMoneySide('pay') ? 'may pay' : 'no way to pay'}</p>
  );

  it('are there, for money has its pages', async () => {
    await show(
      <FeaturesContext.Provider
        value={{
          status: 'ready',
          answer: { disabled: PROJECT_CEILING },
          reload: () => Promise.resolve(),
        }}
      >
        <Money />
      </FeaturesContext.Provider>,
      '/',
    );
    expect(await screen.findByText('may pay')).toBeInTheDocument();
  });
});

describe('a job card', () => {
  const Card = () => {
    const pathOf = useCardPath();
    const paths = usePapersWithPage({ jobCard: '/cards', workOrder: '/wo' });
    return (
      <p>
        {`${pathOf({ id: 'c1', workOrderId: 'w 1' })} ${Object.keys(paths).join()}`}
      </p>
    );
  };

  it('has its page in the edition of the core', async () => {
    await show(<Card />, '/');
    expect(
      await screen.findByText('/manufacturing/job-cards/c1 jobCard,workOrder'),
    ).toBeInTheDocument();
  });

  it('leads to its work order while its pages are closed', async () => {
    await show(
      <FeaturesContext.Provider
        value={{
          status: 'ready',
          answer: { disabled: PROJECT_CEILING },
          reload: () => Promise.resolve(),
        }}
      >
        <Card />
      </FeaturesContext.Provider>,
      '/',
    );
    expect(
      await screen.findByText('/manufacturing/work-orders/w%201 workOrder'),
    ).toBeInTheDocument();
  });
});

describe('what an administrator may make', () => {
  const asked = (type: string, action = 'create') =>
    askedType(PROJECT_CEILING, type, action);

  it('leaves out the closed papers, and nothing else', () => {
    for (const type of ['purchaseInvoice', 'salesInvoice', 'assetMovement'])
      expect([type, asked(type)]).toEqual([type, '']);
    // The card of a machine reads its movements and names a place, new ones from the box itself.
    expect(asked('assetMovement', 'view')).toBe('assetMovement');
    expect(asked('location')).toBe('location');
    for (const action of ['view', 'create', 'collect', 'pay'])
      expect(asked('paymentEntry', action)).toBe('paymentEntry');
    // The cards a work order writes stay.
    expect(asked('jobCard')).toBe('jobCard');
    expect(asked('stockEntry')).toBe('stockEntry');
    expect(askedType([], 'salesInvoice', 'create')).toBe('salesInvoice');
  });

  it('asks for the right to take slips out where debts and reports are taken out', () => {
    expect(asked('purchaseInvoice', 'export')).toBe('dtvGoodsReceipt');
    expect(asked('purchaseReceipt', 'export')).toBe('dtvGoodsReceipt');
    expect(asked('salesInvoice', 'export')).toBe('dtvGoodsIssue');
    expect(asked('deliveryNote', 'export')).toBe('dtvGoodsIssue');
    expect(askedType([], 'salesInvoice', 'export')).toBe('salesInvoice');
  });

  it('is not offered under "Tạo" of a sales order', () => {
    openRoutes(tree, PROJECT_CEILING);
    const order = { id: 'o1', status: 'approved', progressDelivered: 0 };
    const offered = createMenuEntries('salesOrder').filter(
      (entry) => entry.visible?.(order) ?? true,
    );
    expect(offered.map((entry) => entry.creates)).not.toContain('salesInvoice');
    expect(offered.map((entry) => entry.creates)).not.toContain('deliveryNote');
  });
});

describe('the words', () => {
  const leaves = (value: unknown, path = ''): [string, string][] =>
    typeof value === 'string'
      ? [[path, value]]
      : value && typeof value === 'object'
        ? Object.entries(value).flatMap(([key, inner]) =>
            leaves(inner, path ? `${path}.${key}` : key),
          )
        : [];
  const saying = (resource: unknown, word: RegExp) =>
    leaves(resource).filter(([, text]) =>
      // What i18next fills in is a name, not a word a person reads.
      word.test(text.replace(/\{\{[^}]*\}\}|\$t\([^)]*\)/gu, '')),
    );

  /** The places that speak of a real invoice, a supplier's or an electronic one, keep the word. */
  const slipsOnly = (found: [string, string][]) =>
    found.filter(([path]) => !REAL_INVOICE.test(path));

  it('say "hóa đơn" of a real invoice only, in any language', () => {
    const vi = /h(?:oá|óa) đơn|phiếu giao|phiếu nhận/iu;
    expect(saying(viVN, vi).length).toBeGreaterThan(100);
    expect(slipsOnly(saying(plainWords(viVN, 'vi-VN'), vi))).toEqual([]);
    const en = /\b(?:un|re)?-?invoic|delivery note|purchase receipt/iu;
    expect(slipsOnly(saying(plainWords(enUS, 'en-US'), en))).toEqual([]);
    const zh = /发票|开票/u;
    expect(slipsOnly(saying(plainWords(zhCN, 'zh-CN'), zh))).toEqual([]);
  });

  it('name the pages of buying as the menu does', () => {
    const vi = plainWords(viVN, 'vi-VN');
    const { request, order } = vi.purchasingScreens;
    expect([request.title, order.title]).toEqual([
      vi.dtvMenu.rows.requests,
      vi.dtvMenu.rows.purchaseOrders,
    ]);
    expect(request.newTitle).toBe('Đề xuất mua hàng mới');
    expect(saying(vi, /yêu cầu vật tư/iu)).toEqual([]);
    const en = plainWords(enUS, 'en-US');
    expect(en.purchasingScreens.request.title).toBe(en.dtvMenu.rows.requests);
    const zh = plainWords(zhCN, 'zh-CN');
    expect(zh.purchasingScreens.request.title).toBe(zh.dtvMenu.rows.requests);
  });

  it('keep a real invoice as it is written', () => {
    for (const [resource, language] of [
      [viVN, 'vi-VN'],
      [enUS, 'en-US'],
      [zhCN, 'zh-CN'],
    ] as const) {
      const after = new Map(leaves(plainWords(resource, language)));
      const real = leaves(resource).filter(([path]) => REAL_INVOICE.test(path));
      expect(real.length).toBeGreaterThan(30);
      for (const [path, text] of real)
        expect([path, after.get(path)]).toEqual([path, text]);
    }
    const vi = plainWords(viVN, 'vi-VN');
    expect(vi.accountingInvoice.columns.billNo).toBe('Số hoá đơn NCC');
    expect(vi.purchasingScreens.invoice.buyingList.noTax).toBe(
      'Mua không có hoá đơn nên không có thuế được khấu trừ.',
    );
  });

  it('name the slip by the side of the business, and keep capitals and what is filled in', () => {
    const vi = plainWords(viVN, 'vi-VN');
    expect(vi.purchasingPay.supplierPage.types.purchaseInvoice).toBe(
      'Phiếu nhập kho',
    );
    expect(vi.stockReports.ledger.kind.salesInvoice).toBe('Phiếu xuất kho');
    expect(vi.sales.screens.order.status.toBill).toBe('Cần xuất kho');
    expect(vi.sales.screens.credit.overdue).toBe(
      '{{customer}} có {{count}} phiếu xuất quá hạn, cộng {{amount}}.',
    );
    for (const [resource, language] of [
      [viVN, 'vi-VN'],
      [enUS, 'en-US'],
      [zhCN, 'zh-CN'],
    ] as const) {
      const filled = (text: string) =>
        (text.match(/\{\{[^}]*\}\}|\$t\([^)]*\)/gu) ?? []).sort();
      const before = new Map(leaves(resource));
      for (const [path, text] of leaves(plainWords(resource, language)))
        if (path !== 'sales.screens.order.update.progress')
          expect([path, filled(text)]).toEqual([
            path,
            filled(before.get(path) ?? ''),
          ]);
    }
  });
});
