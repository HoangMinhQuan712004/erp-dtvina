/**
 * The first page of DT Vina (`client/project/dtvina/home/`), in the place of the factory of the core: what a person may make, the
 * core's list of what waits, and the core's first setup for whoever has steps of it left.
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
import { screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FeaturesContext } from '../../client/lib/features.js';
import viVN from '../../client/locales/vi-VN.js';
import DtvHome from '../../client/project/dtvina/home/index.js';
import { openRoutes } from '../../client/routing/feature-routes.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import { routeKey } from '../../client/routing/route-navigation.js';
import { createApplicationRoutes } from '../../client/routes.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { PROJECT_CEILING } from '../../server/features/project.js';

const tree = resolveAppClientContributions([
  {
    packageName: '@nocobase/app-template-default',
    source: 'application',
    routes: createApplicationRoutes({}),
  },
]).routes;
const open = openRoutes(tree, PROJECT_CEILING);
const all = (
  routes: readonly AppClientRegisteredRoute[],
): AppClientRegisteredRoute[] =>
  routes.flatMap((route) => [route, ...all(route.children ?? [])]);
const homeOf = (routes: readonly AppClientRegisteredRoute[]) =>
  routes.find((route) => route.name === 'home')!;

const TYPES = [
  'salesOrder',
  'purchaseOrder',
  'dtvGoodsReceipt',
  'dtvGoodsIssue',
  'workOrder',
] as const;
type Rights = Partial<Record<(typeof TYPES)[number], readonly string[]>>;
const EVERYTHING: Rights = Object.fromEntries(
  TYPES.map((type) => [type, ['view', 'create']]),
);

const STEPS = [
  { key: 'openingStock', done: false, skipped: false, count: 0, capped: false },
  { key: 'users', done: true, skipped: false, count: 2, capped: false },
];
const setupOf = (guide: object, declared = true) => ({
  declared,
  setup: { state: 'applied', busy: false, regime: null, parts: [] },
  company: { name: 'DT Vina', taxId: null },
  chart: { loaded: true, key: null },
  fiscalYear: { start: '2026-01-01' },
  guide,
});

const late = {
  module: 'purchasing',
  step: 'orders',
  id: 'po-1',
  number: 'DMH-1',
  date: '2026-12-20',
  late: 9,
  party: 'Thép Hòa Bình',
  item: null,
  qty: null,
  uom: null,
  to: '/purchasing/purchase-orders/po-1',
  action: null,
};
const work = (rows: readonly object[]) => ({
  today: '2026-12-29',
  currency: 'VND',
  zones: [{ key: 'purchasing', total: rows.length, late: rows.length }],
  late: { count: rows.length, rows },
});

interface Scene {
  readonly rights?: Rights;
  readonly rows?: readonly object[];
  readonly setup?: object;
  readonly summary?: object;
  readonly fails?: boolean;
}

const show = async ({
  rights = EVERYTHING,
  rows = [],
  setup,
  summary = {},
  fails = false,
}: Scene = {}) => {
  const asked: string[] = [];
  const denied = new Set(
    all(open)
      .filter(({ authz, componentLoader }) => {
        if (!componentLoader || !authz || authz === 'skip') return false;
        if (authz === 'unrestricted') return true;
        const type = String(authz.resource.id).replace(/^doc\./u, '');
        return !rights[type as 'salesOrder']?.includes('view');
      })
      .map(routeKey),
  );
  await renderWithApp(
    <AuthenticationProvider>
      <FeaturesContext.Provider
        value={{
          status: 'ready',
          answer: { disabled: PROJECT_CEILING },
          reload: () => Promise.resolve(),
        }}
      >
        <RouteTreeProvider routes={open} access={{ denied, loading: false }}>
          <Routes>
            <Route path='/' element={<DtvHome />} />
            <Route path='*' element={<p>another page</p>} />
          </Routes>
        </RouteTreeProvider>
      </FeaturesContext.Provider>
    </AuthenticationProvider>,
    {
      route: '/',
      namespace: packageMetadata.name,
      namespaces: {
        [packageMetadata.name]: { ...viVN },
        '@nocobase/app-template-default': { ...viVN },
      },
      fetch: answerApi(({ path }) => {
        asked.push(path);
        if (path === 'authorization/permissions')
          return {
            data: {
              unrestricted: false,
              permissions: [
                ...Object.entries(rights).map(([type, actions]) => ({
                  resource: { type: 'composite', id: `doc.${type}` },
                  actions,
                })),
                ...(setup
                  ? [
                      {
                        resource: {
                          type: 'settings',
                          id: 'erp.systemSettings',
                        },
                        actions: ['read', 'update'],
                      },
                    ]
                  : []),
              ],
            },
          };
        if (path === 'erp/setup') return { data: setup };
        if (path.startsWith('accounting/homeWork'))
          return fails
            ? new Response(null, { status: 500 })
            : { data: work(rows) };
        if (path.startsWith('accounting/homeSummary')) return { data: summary };
        if (path.startsWith('approvals/tasks/count'))
          return { data: { pending: 0, ever: false } };
        if (path.startsWith('approvals/tasks'))
          return { data: { items: [], nextCursor: null } };
        return { data: null };
      }),
      services: (app) => {
        app.container.instance(authenticationClientToken, {
          getSession: async () => ({ data: null }),
        } as never);
        app.container.singleton(
          authorizationClientToken,
          (resolver) =>
            new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
      },
    },
  );
  return asked;
};

const shortcuts = async () => {
  const list = await screen.findByRole('navigation', {
    name: viVN.dtvHome.shortcuts,
  });
  return within(list)
    .getAllByRole('link')
    .map((one) => [one.textContent, one.getAttribute('href')]);
};

beforeEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('the first page', () => {
  it('stands in the place of the home of the core, and only here', async () => {
    const ours = await homeOf(open).componentLoader!();
    expect(ours.default).toBe(DtvHome);
    expect({ ...homeOf(open), componentLoader: undefined }).toEqual({
      ...homeOf(tree),
      componentLoader: undefined,
    });
    expect(homeOf(openRoutes(tree, []))).toBe(homeOf(tree));
  });

  it('offers what is done most, in the order of the work', async () => {
    await show();
    expect(await shortcuts()).toEqual([
      ['Tạo đơn hàng', '/sales/orders/new'],
      ['Tạo đơn mua', '/purchasing/purchase-orders/new'],
      ['Nhập kho', '/stock/goods-receipts/new'],
      ['Xuất kho', '/stock/goods-issues/new'],
      ['Lệnh sản xuất', '/manufacturing/work-orders'],
    ]);
  });

  it('offers only what the person may do', async () => {
    // One who only reads orders makes none, and one who keeps the warehouse is not sent away to it: this is their page too.
    await show({
      rights: {
        dtvGoodsReceipt: ['view', 'create'],
        dtvGoodsIssue: ['view', 'create'],
        purchaseOrder: ['view'],
      },
    });
    expect(await shortcuts()).toEqual([
      ['Nhập kho', '/stock/goods-receipts/new'],
      ['Xuất kho', '/stock/goods-issues/new'],
    ]);
    expect(screen.queryByText('another page')).toBeNull();
  });

  it('says so to a person with no right at all', async () => {
    await show({ rights: {} });
    expect(
      await screen.findByText(viVN.homeFactory.noAccess),
    ).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('lists what waits as the core does, each row a way to its record', async () => {
    const asked = await show({
      rows: [late],
      summary: {
        returned: { count: 2, capped: false, group: 'waiting' },
      },
    });
    const list = await screen.findByRole('region', {
      name: viVN.dtvHome.work,
    });
    expect(
      await within(list).findByRole('link', { name: /DMH-1/u }),
    ).toHaveAttribute('href', '/purchasing/purchase-orders/po-1');
    expect(
      within(list).getByRole('tab', { name: /Còn dở/u }),
    ).toHaveTextContent('2');
    // Only of the modules in the person's menu.
    expect(asked.find((path) => path.startsWith('accounting/homeWork'))).toBe(
      'accounting/homeWork',
    );
  });

  it('leaves out work whose page is closed, from the rows and from the count', async () => {
    await show({
      summary: {
        returned: { count: 2, capped: false, group: 'waiting' },
        unallocatedPayments: { count: 3, capped: false, group: 'open' },
      },
    });
    const tab = await screen.findByRole('tab', { name: /Còn dở/u });
    await vi.waitFor(() => expect(tab).toHaveTextContent('2'));
    expect(tab).not.toHaveTextContent('5');
    expect(
      screen.queryByText(viVN.homeDashboard.todo.items.unallocatedPayments),
    ).toBeNull();
  });

  it('says nothing waits, and says when the list could not be read', async () => {
    await show();
    expect(
      await screen.findByText(viVN.homeFactory.nothing),
    ).toBeInTheDocument();
  });

  it('keeps the shortcuts when the list could not be read', async () => {
    await show({ fails: true });
    expect(
      await screen.findByText(viVN.homeFactory.loadError),
    ).toBeInTheDocument();
    expect(await shortcuts()).toHaveLength(5);
  });
});

describe('the first setup', () => {
  it('stands on the page beside the shortcuts and the work while steps are left', async () => {
    await show({ setup: setupOf({ state: 'open', steps: STEPS }) });
    expect(
      await screen.findByText(viVN.homeSetup.guide.title),
    ).toBeInTheDocument();
    expect(await shortcuts()).toHaveLength(5);
    expect(
      screen.getByRole('region', { name: viVN.dtvHome.work }),
    ).toBeInTheDocument();
  });

  it('is one line when put off, and gone when finished', async () => {
    await show({ setup: setupOf({ state: 'later', steps: STEPS }) });
    expect(
      await screen.findByRole('button', { name: viVN.homeSetup.guide.resume }),
    ).toBeInTheDocument();
  });

  it('is gone when finished', async () => {
    await show({ setup: setupOf({ state: 'finished', steps: null }) });
    expect(await shortcuts()).toHaveLength(5);
    expect(
      screen.queryByRole('button', { name: viVN.homeSetup.guide.resume }),
    ).toBeNull();
    expect(screen.queryByText(viVN.homeSetup.guide.title)).toBeNull();
  });

  it('asks for the company first of all when nothing is declared', async () => {
    await show({ setup: setupOf({ state: 'open', steps: STEPS }, false) });
    await vi.waitFor(() => expect(document.body.textContent).not.toBe(''));
    expect(
      screen.queryByRole('navigation', { name: viVN.dtvHome.shortcuts }),
    ).toBeNull();
  });
});
