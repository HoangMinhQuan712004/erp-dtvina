import type {
  AppClientRegisteredRoute,
  AppClientRouteComponentLoader,
} from '@nocobase/app-client/plugins';
import { createElement, Fragment } from 'react';

import { underTest } from '../../../server/features/project.js';
import { DTV_FEATURES } from '../../../server/project/feature-items.js';
import { registerSlipEntries } from './create-menu.js';
import { crmRoutes } from './crm/index.js';
import { slipRoutes } from './goods/routes.js';
import { MACHINE_PAGES } from './machines/pages.js';
import { planPart } from './plan/index.js';
import { qualityPart } from './quality/index.js';
import type { HiddenVoucher } from './slip-forward.js';
import { ISSUE_KEY, RECEIPT_KEY, type SlipType } from './slip-paths.js';

/**
 * Some thirty screens of the core build the address of a paper by hand, and `client/routing/feature-routes.ts` takes the pages
 * of the closed ones out. At each address a screen still offers stands a page of ours in their place: a voucher opens its slip,
 * a list and a create page open the slips' own, and what DT Vina has no page for says so.
 */

type Loader = AppClientRouteComponentLoader;

const page = () => import('./slip-forward.js');
const voucher =
  (type: HiddenVoucher): Loader =>
  () =>
    page().then((loaded) => ({
      default: () => createElement(loaded.SlipForward, { type }),
    }));
const slips =
  (type: SlipType, at: '' | '/new' = ''): Loader =>
  () =>
    page().then((loaded) => ({
      default: () => createElement(loaded.SlipPage, { type, at }),
    }));
const none: Loader = () =>
  page().then((loaded) => ({ default: loaded.NoPage }));

/** By the name of the closed page. */
const FORWARDS: Readonly<Record<string, Loader | undefined>> = {
  salesInvoicesRecord: voucher('salesInvoice'),
  purchaseInvoicesRecord: voucher('purchaseInvoice'),
  salesPartyLedgerSalesInvoice: voucher('salesInvoice'),
  salesPartyLedgerPurchaseInvoice: voucher('purchaseInvoice'),
  salesInvoices: slips(ISSUE_KEY),
  salesInvoicesNew: slips(ISSUE_KEY, '/new'),
  salesDeliveryNotes: slips(ISSUE_KEY),
  salesDeliveryNotesNew: slips(ISSUE_KEY, '/new'),
  purchaseInvoices: slips(RECEIPT_KEY),
  purchaseInvoicesNew: slips(RECEIPT_KEY, '/new'),
  purchaseReceipts: slips(RECEIPT_KEY),
  purchaseReceiptsNew: slips(RECEIPT_KEY, '/new'),
  // The history of a price, from the page of a supplier: the goods themselves say what was paid for them.
  reportBuyingPrices: () =>
    page().then((loaded) => ({ default: loaded.PricesOfItem })),
};
/** Every other page closed by name says that it is not used here, whoever still holds its address. */
const CLOSED_PAGES: ReadonlySet<string> = new Set(
  DTV_FEATURES.find(({ key }) => key === 'dtvPapers')?.routes,
);
const forwardName = (name: string): string =>
  `dtvForward${name[0].toUpperCase()}${name.slice(1)}`;

/** The drawers of the pages of opening debts: a debt from before the application has no slip, and its paper is closed. */
const OPENING: ReadonlySet<string> = new Set([
  'salesOpeningDebtsInvoice',
  'purchasingOpeningDebtsInvoice',
]);

/** The first page: the core's address, rights and place in the menu, with our page (`home/`). */
const HOME = 'home';

/** Money in and out are the core's pages, reached from a slip (`cash/forward.tsx`). */
const cash = () => import('./cash/forward.js');
const MONEY: Readonly<Record<string, ((core: Loader) => Loader) | undefined>> =
  {
    salesReceiptsNew: (core) => async () => {
      const [{ default: Page }, { MoneyNew }] = await Promise.all([
        core(),
        cash(),
      ]);
      return {
        default: () =>
          createElement(MoneyNew, { side: 'collect' }, createElement(Page)),
      };
    },
    purchasingPaymentsNew: (core) => async () => {
      const [{ default: Page }, { MoneyNew }] = await Promise.all([
        core(),
        cash(),
      ]);
      return {
        default: () =>
          createElement(MoneyNew, { side: 'pay' }, createElement(Page)),
      };
    },
    purchasingPaymentsRecord: (core) => async () => {
      const [{ default: Page }, { PaymentOut }] = await Promise.all([
        core(),
        cash(),
      ]);
      return {
        default: () => createElement(PaymentOut, null, createElement(Page)),
      };
    },
  };

/** New papers of a work order: the draft already there, or what the workshop lacks, before the form (`work-order/paper-new.tsx`). */
const PAPERS_NEW: Readonly<
  Record<string, 'manufactureEntry' | 'manufactureTransfer' | undefined>
> = {
  manufacturingEntriesNew: 'manufactureEntry',
  manufacturingTransfersNew: 'manufactureTransfer',
};

/** The core's name of the list of machines, in the menu, the trail and the head of a drawer: said as our menu says it. */
const MACHINES_NAMED: ReadonlySet<unknown> = new Set([
  'accounting.asset.title',
  'stockShort.board.add',
]);
function machinesNamed(
  route: AppClientRegisteredRoute,
): AppClientRegisteredRoute {
  let named = route;
  for (const part of ['navigation', 'breadcrumb', 'presentation'] as const) {
    const at = named[part] as { readonly title?: unknown } | undefined;
    if (MACHINES_NAMED.has(at?.title))
      named = { ...named, [part]: { ...at, title: 'dtvMenu.rows.machines' } };
  }
  return named;
}

/** A new order made from a contract belongs to it (`contract/order-for-contract.tsx`). */
const ORDER_NEW = 'salesOrdersNew';

/** Over the list of requests to buy: what is missing, before anybody looks for it (`order/shortages.tsx`). */
const REQUESTS = 'materialRequests';

/** Over the list of the other papers of the warehouse: what they are for (`goods/entries-note.tsx`). */
const ENTRIES = 'stockEntries';

/** The type stays open: only the record of a slip forwards. */
const STOCK_ENTRY = 'stockEntriesRecord';

function flat(
  routes: readonly AppClientRegisteredRoute[],
): AppClientRegisteredRoute[] {
  return routes.flatMap((route) => [route, ...flat(route.children ?? [])]);
}

function forwarding(
  route: AppClientRegisteredRoute,
): AppClientRegisteredRoute | undefined {
  const componentLoader =
    FORWARDS[route.name] ??
    (CLOSED_PAGES.has(route.name) && route.path ? none : undefined);
  return (
    componentLoader && {
      id: `${route.id}.dtvForward`,
      packageName: route.packageName,
      source: route.source,
      name: forwardName(route.name),
      path: route.path,
      auth: 'required',
      authz: 'skip',
      componentLoader,
    }
  );
}

function guarded(
  routes: readonly AppClientRegisteredRoute[],
): AppClientRegisteredRoute[] {
  return routes.map((route) => {
    const load = route.componentLoader;
    if (route.name === HOME)
      return { ...route, componentLoader: () => import('./home/index.js') };
    const money = MONEY[route.name];
    if (money && load) return { ...route, componentLoader: money(load) };
    const paper = PAPERS_NEW[route.name];
    if (paper && load)
      return {
        ...route,
        componentLoader: async () => {
          const [form, { PaperNew }] = await Promise.all([
            load(),
            import('./work-order/paper-new.js'),
          ]);
          return {
            default: () =>
              createElement(
                PaperNew,
                { type: paper },
                createElement(form.default),
              ),
          };
        },
      };
    if (route.name === ORDER_NEW && load)
      return {
        ...route,
        componentLoader: async () => {
          const [form, { OrderForContract }] = await Promise.all([
            load(),
            import('./contract/order-for-contract.js'),
          ]);
          return {
            default: () =>
              createElement(
                OrderForContract,
                null,
                createElement(form.default),
              ),
          };
        },
      };
    if (route.name === REQUESTS && load)
      return {
        ...route,
        componentLoader: async () => {
          const [list, { ShortagePanel }] = await Promise.all([
            load(),
            import('./order/shortages.js'),
          ]);
          return {
            default: () =>
              createElement(
                Fragment,
                null,
                createElement(ShortagePanel),
                createElement(list.default),
              ),
          };
        },
      };
    if (route.name === ENTRIES && load)
      return {
        ...route,
        componentLoader: async () => {
          const [list, { EntriesNote }] = await Promise.all([
            load(),
            import('./goods/entries-note.js'),
          ]);
          return {
            default: () =>
              createElement(
                Fragment,
                null,
                createElement(EntriesNote),
                createElement(list.default),
              ),
          };
        },
        ...(route.children ? { children: guarded(route.children) } : {}),
      };
    if (route.name === STOCK_ENTRY && load)
      return {
        ...route,
        componentLoader: async () => {
          const [record, forward] = await Promise.all([load(), page()]);
          return {
            default: () =>
              createElement(
                forward.UnlessSlip,
                { type: 'stockEntry' },
                createElement(record.default),
              ),
          };
        },
      };
    if (OPENING.has(route.name))
      return {
        ...route,
        presentation: {
          kind: 'drawer',
          title: 'purchasingPay.payables.openingDebts',
        },
        componentLoader: () =>
          page().then((loaded) => ({ default: loaded.OpeningDebt })),
      };
    const machines = MACHINE_PAGES[route.name];
    return route.children || machines
      ? {
          ...(machines ? machinesNamed(route) : route),
          ...(machines ? { componentLoader: machines } : {}),
          ...(route.children ? { children: guarded(route.children) } : {}),
        }
      : route;
  });
}

/** Our own pages by the module they stand in: the slips with the stock entries, the CRM with Bán hàng. */
const OWN: readonly {
  readonly feature: string;
  readonly module: string;
  readonly pages: typeof slipRoutes;
}[] = [
  { feature: 'dtvGoods', module: 'stock', pages: slipRoutes },
  { feature: 'dtvCrm', module: 'sales', pages: crmRoutes },
  { feature: 'manufacturing', module: 'manufacturing', pages: planPart.routes },
  { feature: 'dtvQuality', module: 'manufacturing', pages: qualityPart.routes },
];

function withOwnPages(
  routes: readonly AppClientRegisteredRoute[],
  disabled: readonly string[] = [],
): readonly AppClientRegisteredRoute[] {
  const open = OWN.filter(({ feature }) => !disabled.includes(feature));
  return routes.map((route) => {
    const own = open
      .filter(({ module }) => module === route.name)
      .flatMap(({ pages }) => pages(route));
    return own.length
      ? { ...route, children: [...own, ...(route.children ?? [])] }
      : route;
  });
}

/**
 * The routes before the application knows what is off: an address that is not there then is sent to the first page, so a link to a
 * page of ours, or a reload on one, needs it already. It waits for the answer as every page a switch could remove does
 * (`isSwitchableRoute`). The core's tests read the core's tree.
 */
export const withEarlySlips = (
  routes: readonly AppClientRegisteredRoute[],
): readonly AppClientRegisteredRoute[] =>
  underTest ? routes : withOwnPages(routes);

/** `open`, the routes of what is on, with our first page and the way from a closed paper to the slips. Nothing changes in the core's edition. */
export function withSlipForwards(
  open: readonly AppClientRegisteredRoute[],
  all: readonly AppClientRegisteredRoute[],
  disabled: readonly string[],
): readonly AppClientRegisteredRoute[] {
  if (!disabled.includes('dtvPapers')) return open;
  // The core has registered its entries by now: every module of pages is loaded with the tree.
  registerSlipEntries();
  return [
    ...withOwnPages(guarded(open), disabled),
    ...flat(all).flatMap((route) => forwarding(route) ?? []),
  ];
}
