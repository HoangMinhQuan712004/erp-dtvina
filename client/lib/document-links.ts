import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { generatePath } from 'react-router';

import { EMPTY_ARRAY } from '#lib/constants';

import { CATALOG_CONFIGS, type CatalogKey } from '../pages/catalogs/config.js';
import { placesOf } from '../pages/catalogs/modules.js';
import { SLIP_LINKS } from '../project/dtvina/slip-paths.js';

/**
 * Where a document type's pages live, for global search (docs/design/sidebar.md, "Tìm kiếm chung"): the palette's
 * "Mở chứng từ", "Tạo …" and result rows, and the search page's "Mở trong danh sách". This is the one place that turns
 * a type and a record id into a URL.
 *
 * A type's entry names its routes rather than their paths so that page permission still decides: a route the viewer
 * may not open (`denied`, from the shell's single check) yields no link, and callers fall back to the search page's tab
 * of that type. A type shown in two modules (the item) names both, its own subsystem's first, and the first route the
 * viewer may open wins. The catalogs' entries come from their configuration; a document type adds its entry here.
 */
export interface DocumentTypeRoutes {
  /** The registered type's key, as `GET /api/search` and `GET /api/documents/:type` name it. */
  readonly type: string;
  /** The type's title, a translation key in the application namespace, for "Tạo …". */
  readonly title: string;
  /** The name of the type's list route. It reads `q` from its URL (`DocumentListPage`). */
  readonly list?: string | readonly string[];
  /** The name of the type's create route. */
  readonly create?: string | readonly string[];
  /** The name of the type's record route; its path holds one `:id` parameter. */
  readonly record?: string | readonly string[];
}

export const DOCUMENT_TYPE_ROUTES: readonly DocumentTypeRoutes[] = [
  ...(Object.keys(CATALOG_CONFIGS) as CatalogKey[]).map((key) => {
    const names = placesOf(key).map((place) => place.name);
    return {
      type: key,
      title: `catalogs.${key}.new`,
      list: names,
      create: names.map((name) => `${name}New`),
      record: names.map((name) => `${name}Record`),
    };
  }),
  // Project edition: dtvina, the goods slips.
  ...SLIP_LINKS,
  // The vouchers of the Kho module (docs/design/kho-ui.md, mục 1 và 2).
  {
    type: 'stockEntry',
    title: 'stockScreens.entry.new',
    list: 'stockEntries',
    create: 'stockEntriesNew',
    record: 'stockEntriesRecord',
  },
  {
    type: 'stockReconciliation',
    title: 'stockScreens.count.new',
    list: 'stockCounts',
    create: 'stockCountsNew',
    record: 'stockCountsRecord',
  },
  {
    type: 'qualityInspection',
    title: 'stockQuality.screens.new',
    list: 'stockQualityInspections',
    create: 'stockQualityInspectionsNew',
    record: 'stockQualityInspectionsRecord',
  },
  // Sản xuất: the home page's card of the module lists these four (`WELCOME_PAGES.manufacturing`), and a row with no list link is
  // dropped, so a module whose types are missing here shows no card. They have a list and a record, and no `create`: a new one is
  // made on its own page (a work order, a card) or from an order (an entry), not from the shared "Tạo" menu.
  {
    type: 'workOrder',
    title: 'manufacturingScreens.workOrder.newTitle',
    list: 'manufacturingWorkOrders',
    record: 'manufacturingWorkOrdersRecord',
  },
  {
    type: 'jobCard',
    title: 'manufacturingScreens.jobCard.create.title',
    list: 'manufacturingJobCards',
    record: 'manufacturingJobCardsRecord',
  },
  {
    type: 'bom',
    title: 'manufacturingScreens.bom.newTitle',
    list: 'manufacturingBoms',
    record: 'manufacturingBomsRecord',
  },
  {
    type: 'manufactureEntry',
    title: 'manufacturingScreens.paper.new.entry',
    list: 'manufacturingEntries',
    record: 'manufacturingEntriesRecord',
  },
  // The accounting documents (docs/design/accounting-ui.md 4): a type adds its entry here.
  {
    type: 'journalEntry',
    title: 'accountingDocument.journal.new',
    list: 'accountingJournalEntries',
    create: 'accountingJournalEntriesNew',
    record: 'accountingJournalEntriesRecord',
  },
  {
    type: 'salesInvoice',
    title: 'accountingInvoice.sales.new',
    list: 'salesInvoices',
    create: 'salesInvoicesNew',
    // Project edition: dtvina, a voucher behind a goods slip opens the slip.
    record: ['salesInvoicesRecord', 'dtvForwardSalesInvoicesRecord'],
  },
  // Documents reached from a notice, a work item or a related document; each has its record page.
  {
    type: 'quotation',
    title: 'sales.docs.quotation.title',
    list: 'salesQuotations',
    record: 'salesQuotationsRecord',
  },
  {
    type: 'salesOrder',
    title: 'sales.docs.salesOrder.title',
    list: 'salesOrders',
    record: 'salesOrdersRecord',
  },
  {
    type: 'deliveryNote',
    title: 'sales.docs.deliveryNote.title',
    list: 'salesDeliveryNotes',
    record: 'salesDeliveryNotesRecord',
  },
  {
    type: 'manufactureTransfer',
    title: 'manufacturing.docs.manufactureTransfer.title',
    list: 'manufacturingTransfers',
    record: 'manufacturingTransfersRecord',
  },
  {
    type: 'manufactureConsumption',
    title: 'manufacturing.docs.manufactureConsumption.title',
    list: 'manufacturingConsumptions',
    record: 'manufacturingConsumptionsRecord',
  },
  {
    type: 'productionCosting',
    title: 'manufacturing.docs.productionCosting.title',
    list: 'manufacturingCostings',
    record: 'manufacturingCostingsRecord',
  },
  {
    type: 'paymentEntry',
    title: 'accounting.paymentEntry.title',
    list: ['accountingPaymentEntries', 'purchasingPayments'],
    record: ['accountingPaymentEntriesRecord', 'purchasingPaymentsRecord'],
  },
  {
    type: 'paymentRequest',
    title: 'accounting.paymentRequest.title',
    list: 'accountingPaymentRequests',
    record: 'accountingPaymentRequestsRecord',
  },
  {
    type: 'unreconcilePayment',
    title: 'accounting.unreconcilePayment.title',
    list: 'accountingUnreconcilePayments',
    record: 'accountingUnreconcilePaymentsRecord',
  },
  {
    type: 'processPaymentReconciliation',
    title: 'accounting.processPaymentReconciliation.title',
    list: 'accountingAutoReconciliations',
    record: 'accountingAutoReconciliationsRecord',
  },
  {
    type: 'processSubscription',
    title: 'accounting.processSubscription.title',
    list: 'accountingProcessSubscriptions',
    record: 'accountingProcessSubscriptionsRecord',
  },
  {
    type: 'costCenterAllocation',
    title: 'accounting.costCenterAllocation.title',
    list: 'accountingCostCenterAllocations',
    record: 'accountingCostCenterAllocationsRecord',
  },
  {
    type: 'periodClosingVoucher',
    title: 'accounting.periodClosingVoucher.title',
    list: 'accountingPeriodClosings',
    record: 'accountingPeriodClosingsRecord',
  },
  {
    type: 'repostAccountingLedger',
    title: 'accounting.repostAccountingLedger.title',
    list: 'accountingRepostAccountingLedgers',
    record: 'accountingRepostAccountingLedgersRecord',
  },
  {
    type: 'repostPaymentLedger',
    title: 'accounting.repostPaymentLedger.title',
    list: 'accountingRepostPaymentLedgers',
    record: 'accountingRepostPaymentLedgersRecord',
  },
  {
    type: 'exchangeRateRevaluation',
    title: 'accounting.exchangeRateRevaluation.title',
    list: 'accountingRevaluations',
    record: 'accountingRevaluationsRecord',
  },
  {
    type: 'bankGuarantee',
    title: 'accounting.bankGuarantee.title',
    list: 'accountingBankGuarantees',
    record: 'accountingBankGuaranteesRecord',
  },
  {
    type: 'bankTransaction',
    title: 'accounting.bankTransaction.title',
    list: 'accountingBankTransactions',
    record: 'accountingBankTransactionsRecord',
  },
  {
    type: 'budget',
    title: 'accounting.budget.title',
    list: 'accountingBudgets',
    record: 'accountingBudgetsRecord',
  },
  {
    type: 'dunning',
    title: 'accounting.dunning.title',
    list: 'accountingDunnings',
    record: 'accountingDunningsRecord',
  },
  {
    type: 'materialRequest',
    title: 'purchasingScreens.request.new',
    list: 'materialRequests',
    create: 'materialRequestsNew',
    record: 'materialRequestsRecord',
  },
  {
    type: 'requestForQuotation',
    title: 'purchasingQuotes.rfq.new',
    list: 'purchasingRfqs',
    create: 'purchasingRfqsNew',
    record: 'purchasingRfqsRecord',
  },
  {
    type: 'supplierQuotation',
    title: 'purchasingQuotes.quotation.new',
    list: 'purchasingQuotations',
    create: 'purchasingQuotationsNew',
    record: 'purchasingQuotationsRecord',
  },
  {
    type: 'purchaseOrder',
    title: 'purchasingScreens.order.new',
    list: 'purchaseOrders',
    create: 'purchaseOrdersNew',
    record: 'purchaseOrdersRecord',
  },
  {
    type: 'purchaseReceipt',
    title: 'purchasingScreens.receipt.new',
    list: 'purchaseReceipts',
    create: 'purchaseReceiptsNew',
    record: 'purchaseReceiptsRecord',
  },
  {
    type: 'landedCostVoucher',
    title: 'purchasingLanded.make',
    list: 'purchasingLanded',
    create: 'purchasingLandedNew',
    record: 'purchasingLandedRecord',
  },
  {
    type: 'purchaseInvoice',
    title: 'accountingInvoice.purchase.new',
    list: 'purchaseInvoices',
    create: 'purchaseInvoicesNew',
    record: ['purchaseInvoicesRecord', 'dtvForwardPurchaseInvoicesRecord'],
  },
  // B19: the run document; the notice of a run that left rows unbooked and an invoice's "Lịch phân bổ" tab open it by this entry.
  {
    type: 'processDeferredAccounting',
    title: 'accounting.deferred.process.new',
    list: 'accountingProcessDeferred',
    create: 'accountingProcessDeferredNew',
    record: 'accountingProcessDeferredRecord',
  },
  // B20: the fixed-asset card, its movement and the shift allocation; the journal entries, the invoices and the schedule link to them.
  {
    type: 'asset',
    title: 'accounting.assetScreen.new',
    list: 'accountingAssets',
    create: 'accountingAssetsNew',
    record: 'accountingAssetsRecord',
  },
  {
    type: 'assetMovement',
    title: 'accounting.assetMovementScreen.new',
    list: 'accountingAssetMovements',
    create: 'accountingAssetMovementsNew',
    record: 'accountingAssetMovementsRecord',
  },
  // U-B20-3: the three documents that change a card's value or cost.
  {
    type: 'assetValueAdjustment',
    title: 'accounting.assetValueAdjustmentScreen.new',
    list: 'accountingAssetValueAdjustments',
    create: 'accountingAssetValueAdjustmentsNew',
    record: 'accountingAssetValueAdjustmentsRecord',
  },
  {
    type: 'assetRepair',
    title: 'accounting.assetRepairScreen.new',
    list: 'accountingAssetRepairs',
    create: 'accountingAssetRepairsNew',
    record: 'accountingAssetRepairsRecord',
  },
  {
    type: 'assetCapitalization',
    title: 'accounting.assetCapitalizationScreen.new',
    list: 'accountingAssetCapitalizations',
    create: 'accountingAssetCapitalizationsNew',
    record: 'accountingAssetCapitalizationsRecord',
  },
  {
    type: 'assetShiftAllocation',
    title: 'accounting.assetShiftScreen.new',
    list: 'accountingAssetShifts',
    create: 'accountingAssetShiftsNew',
    record: 'accountingAssetShiftsRecord',
  },
  {
    type: 'assetMaintenanceLog',
    title: 'accounting.assetMaintenanceLogScreen.new',
    list: 'accountingMaintenanceLogs',
    create: 'accountingMaintenanceLogsNew',
    record: 'accountingMaintenanceLogsRecord',
  },
];

export interface DocumentLinks {
  /** The type's list, with `q` filled in when given. */
  readonly listPath: (type: string, q?: string) => string | undefined;
  /** One record's page. */
  readonly recordPath: (type: string, id: string) => string | undefined;
  /** "Tạo …" entries for the types whose create page the viewer may open, in declaration order. */
  readonly creates: readonly {
    readonly type: string;
    readonly title: string;
    readonly path: string;
  }[];
}

/**
 * Application change (.agents/rules/performance.md, browser item 15): each tree is indexed by route name once. A
 * page resolves the links of some sixty types, several times over, and walking the tree for each name cost 17 ms.
 */
const byName = new WeakMap<
  readonly AppClientRegisteredRoute[],
  ReadonlyMap<string, AppClientRegisteredRoute>
>();

function findRoute(
  routes: readonly AppClientRegisteredRoute[],
  name: string,
): AppClientRegisteredRoute | undefined {
  let found = byName.get(routes);
  if (!found) {
    const index = new Map<string, AppClientRegisteredRoute>();
    const walk = (list: readonly AppClientRegisteredRoute[]) => {
      for (const route of list) {
        if (route.name && !index.has(route.name)) index.set(route.name, route);
        walk(route.children ?? EMPTY_ARRAY);
      }
    };
    walk(routes);
    byName.set(routes, (found = index));
  }
  return found.get(name);
}

/**
 * The links available to the viewer. `routeKeyOf` is the shell's route key (`routeKey`), passed in so this module stays
 * free of the routing layer; `denied` holds the keys the viewer may not open.
 */
export function resolveDocumentLinks(
  routes: readonly AppClientRegisteredRoute[],
  denied: ReadonlySet<string>,
  routeKeyOf: (route: AppClientRegisteredRoute) => string,
  catalogue: readonly DocumentTypeRoutes[] = DOCUMENT_TYPE_ROUTES,
): DocumentLinks {
  const openable = (name: string) => {
    const route = findRoute(routes, name);
    if (!route?.componentLoader || denied.has(routeKeyOf(route)))
      return undefined;
    return route;
  };
  /** The first of the type's routes the viewer may open; a child page needs its list page open too. */
  const open = (names: string | readonly string[] | undefined) => {
    for (const name of typeof names === 'string' ? [names] : (names ?? [])) {
      const parent = name.replace(/(New|Record)$/u, '');
      if (parent !== name && findRoute(routes, parent) && !openable(parent))
        continue;
      const route = openable(name);
      if (route) return route;
    }
    return undefined;
  };
  const byType = new Map(catalogue.map((entry) => [entry.type, entry]));
  return {
    listPath: (type, q) => {
      const route = open(byType.get(type)?.list);
      if (!route) return undefined;
      return q ? `${route.path}?${new URLSearchParams({ q })}` : route.path;
    },
    recordPath: (type, id) => {
      const route = open(byType.get(type)?.record);
      return route ? generatePath(route.path, { id }) : undefined;
    },
    creates: catalogue.flatMap((entry) => {
      const route = open(entry.create);
      return route
        ? [{ type: entry.type, title: entry.title, path: route.path }]
        : [];
    }),
  };
}

/** The search page, on one type's tab when `type` is given: the fallback while a type has no list or record route. */
export function searchPagePath(q: string, type?: string): string {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (type) params.set('type', type);
  const search = params.toString();
  return search ? `/search?${search}` : '/search';
}

/** Whether the viewer has a page that opens documents of this type: a search never lists a row that opens nothing (#305). */
export function canOpen(links: DocumentLinks, type: string): boolean {
  return (
    links.recordPath(type, '-') !== undefined ||
    links.listPath(type) !== undefined
  );
}

/** A search answer with the rows the viewer cannot open left out. */
export function openableResult<
  T extends {
    readonly exact: readonly { readonly type: string }[];
    readonly groups: readonly { readonly type: string }[];
  },
>(links: DocumentLinks, result: T): T {
  return {
    ...result,
    exact: result.exact.filter((item) => canOpen(links, item.type)),
    groups: result.groups.filter((group) => canOpen(links, group.type)),
  };
}
