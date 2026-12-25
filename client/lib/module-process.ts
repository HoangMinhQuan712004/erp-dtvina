import type { AppClientRouteIcon } from '@nocobase/app-client/plugins';
import { Banknote, GitCompare, PackageMinus, PackagePlus } from 'lucide-react';

import type { Tone } from '#components/tone';

import type { ModuleKey } from './module-map.js';

/**
 * Application change (docs/design/dieu-huong-phan-he.md, "Sơ đồ từng phân hệ"): the process diagram on a subsystem's
 * overview. Each step stands once, on a grid (`col` left to right, `row` top to bottom). An arrow is drawn only where the
 * application really hands one record or figure to the next; each was checked in the code before it was added:
 *
 * - a subscription run creates the invoices (`server/accounting/subscription-service.ts`);
 * - an invoice creates its payment, payment request and (sales) dunning, and a request its payment
 *   (`invoices/record-drawer.tsx`, `payment-request/fields.tsx`);
 * - a statement import creates bank transactions, which the reconciliation matches with payment entries;
 * - a capitalisation books into an asset card; the card opens its movement, repair and value adjustment, and a
 *   maintenance its log;
 * - an item takes its defaults from its group (`server/accounting/items.ts`, `ITEM_DEFAULT_FIELDS`), carries its unit
 *   and its default warehouse (`server/catalogs/types.ts`, `defaultWarehouse`), fills an invoice line
 *   (`server/accounting/invoice-rules.ts`, `row.uom = item.uom`) and is what an asset card is made of
 *   (`server/accounting/asset-rules.ts`, `readAssetItem`);
 * - the VAT return and the statement by tax rate are both read from the approved invoices
 *   (`server/accounting/reports/vat-return.ts`), so neither points at the other;
 * - closing the books to a date is its own setting: it stands alone, with no arrow.
 */
export interface ProcessNode {
  /** Route names; the first one the viewer may open is linked (the statements differ by accounting regime). */
  readonly route: string | readonly string[];
  /** A translation key, when the step is not called by the page's own name. */
  readonly label?: string;
  readonly col: number;
  readonly row: number;
  /** A step done by period, not by voucher: drawn with a dashed outline though it has an arrow (Cuối kỳ kho). */
  readonly periodic?: boolean;
  /** Its own icon, when the step is not the page it opens. */
  readonly icon?: AppClientRouteIcon;
  /** The page narrowed to the step, by the route that is open (`?tab=…`): such a step is read out by its own `label`. */
  readonly search?: Readonly<Record<string, string>>;
}

export interface ProcessLane {
  /** The translation key of the card's title. */
  readonly title: string;
  /** The title when the step is not offered (a closed part): the card must not name what is not there. */
  readonly titleWithout?: { readonly node: string; readonly title: string };
  /** Its own colour, when it is not the subsystem's. */
  readonly tone?: Tone;
  readonly nodes: Readonly<Record<string, ProcessNode>>;
  /** From a step to the one it hands over to; always left to right. */
  readonly edges: readonly (readonly [string, string])[];
}

const step = (name: string): string => `moduleMap.process.steps.${name}`;
const lane = (name: string): string => `moduleMap.process.lanes.${name}`;
const at = (
  col: number,
  row: number,
  route: ProcessNode['route'],
  label?: string,
  periodic = false,
): ProcessNode => ({
  route,
  col,
  row,
  ...(label ? { label } : {}),
  ...(periodic ? { periodic } : {}),
});

const RETURN_INVOICES = `?${new URLSearchParams({
  filter: JSON.stringify([{ field: 'isReturn', op: 'eq', value: true }]),
}).toString()}`;

export const MODULE_PROCESSES: Partial<
  Record<ModuleKey, readonly ProcessLane[]>
> = {
  sales: [
    // The approved mock's chain (ban-hang-mau.md, trang-chu): Báo giá, Đơn bán hàng, Hoá đơn bán hàng, then the money. The delivery note
    // stands between the order and the invoice (đợt 2). Each step closes with its own switch (features/manifest.ts).
    {
      title: lane('quoteToCash'),
      nodes: {
        quotation: at(0, 0, 'salesQuotations'),
        order: at(1, 0, 'salesOrders'),
        // The delivery note closes with Kho; without it the order hands over to the invoice (the bridge in `openProcess`).
        delivery: at(2, 0, 'salesDeliveryNotes'),
        invoice: at(3, 0, 'salesInvoices'),
        receive: at(4, 0, 'salesReceipts', step('receive')),
        receivables: at(
          4,
          1,
          ['salesReceivables', 'reportSalesDebt'],
          step('receivables'),
        ),
      },
      edges: [
        ['quotation', 'order'],
        ['order', 'delivery'],
        ['delivery', 'invoice'],
        ['invoice', 'receive'],
        ['invoice', 'receivables'],
      ],
    },
    // The mock's second flow (docs/design/mockups/ban-hang/trang-chu.html). It starts at the delivery note, or at the invoice when
    // Kho is off. The return invoices are the sales invoices narrowed to returns; what is still to pay back or to take off
    // the next payment is the tab "Còn nợ khách" of the returns.
    {
      title: lane('salesReturn'),
      nodes: {
        sold: at(0, 0, ['salesDeliveryNotes', 'salesInvoices']),
        returned: at(1, 0, 'salesReturns'),
        credit: {
          ...at(2, 0, 'salesInvoices', step('returnInvoice')),
          search: { salesInvoices: RETURN_INVOICES },
        },
        settle: {
          ...at(3, 0, 'salesReturns', step('refundOrOffset')),
          icon: Banknote,
          search: { salesReturns: '?tab=owed' },
        },
      },
      edges: [
        ['sold', 'returned'],
        ['returned', 'credit'],
        ['credit', 'settle'],
      ],
    },
    {
      title: lane('subscriptionToCash'),
      // Subscriptions close with Kế toán: without them the flow starts at the invoice.
      titleWithout: { node: 'plan', title: lane('invoiceToCash') },
      nodes: {
        plan: at(0, 1, 'accountingSubscriptions'),
        run: at(
          1,
          1,
          'accountingProcessSubscriptions',
          step('runSubscriptions'),
        ),
        invoice: at(2, 1, 'salesInvoices'),
        receive: at(3, 0, 'salesReceipts', step('receive')),
        request: at(3, 1, 'accountingPaymentRequests'),
        dunning: at(3, 2, 'accountingDunnings'),
      },
      edges: [
        ['plan', 'run'],
        ['run', 'invoice'],
        ['invoice', 'receive'],
        ['invoice', 'request'],
        ['invoice', 'dunning'],
      ],
    },
  ],
  purchasing: [
    // The approved mock's flow (storage/ui-workflow/mua-hang/mau/trang-chu-*) with the request it starts from in front: with the
    // quotations closed the flow below is not drawn, and the request had no place at all (owner 2026-12-22). The payment request
    // stays in the menu.
    {
      title: lane('requestToPayment'),
      titleWithout: { node: 'request', title: lane('orderToPayment') },
      nodes: {
        request: at(0, 0, 'materialRequests'),
        order: at(1, 0, 'purchaseOrders'),
        receive: at(2, 0, 'purchaseReceipts'),
        invoice: at(3, 0, 'purchaseInvoices'),
        pay: at(4, 0, 'purchasingPayments'),
        payables: at(4, 1, 'purchasingPayables'),
      },
      edges: [
        ['request', 'order'],
        ['order', 'receive'],
        ['receive', 'invoice'],
        ['invoice', 'pay'],
        ['invoice', 'payables'],
      ],
    },
    // Goods sent back, the same four steps as Bán hàng's customer returns.
    {
      title: lane('purchaseReturn'),
      nodes: {
        bought: at(0, 0, ['purchaseReceipts', 'purchaseInvoices']),
        returned: at(1, 0, 'purchasingReturns'),
        credit: {
          ...at(2, 0, 'purchaseInvoices', step('returnInvoice')),
          search: { purchaseInvoices: RETURN_INVOICES },
        },
        settle: {
          ...at(3, 0, 'purchasingReturns', step('refundFromSupplier')),
          icon: Banknote,
          search: { purchasingReturns: '?tab=owed' },
        },
      },
      edges: [
        ['bought', 'returned'],
        ['returned', 'credit'],
        ['credit', 'settle'],
      ],
    },
    // Each step closes with its own switch (features/manifest.ts). So sánh báo giá is a page of one request, so its step
    // opens the list of requests: the one page named twice.
    {
      title: lane('beforeOrder'),
      nodes: {
        request: at(0, 0, 'materialRequests'),
        rfq: at(1, 0, 'purchasingRfqs'),
        quotation: at(2, 0, 'purchasingQuotations', step('quotation')),
        compare: {
          ...at(3, 0, 'purchasingRfqs', step('compare')),
          icon: GitCompare,
        },
      },
      edges: [
        ['request', 'rfq'],
        ['rfq', 'quotation'],
        ['quotation', 'compare'],
      ],
    },
  ],
  stock: [
    // Receipts, issues and stock (docs/design/kho-ui.md, mục 5; mock trang-chu). The mock's one step "Phiếu kho" stands as the three
    // things people come to do (owner 2026-12-22); each opens the list on its own tab. A count starts from the balance the book gives
    // and writes the difference back; the month close (done by period, dashed) re-prices the issues.
    {
      title: lane('stockFlow'),
      nodes: {
        receipt: {
          ...at(0, 0, 'stockEntries', step('stockIn')),
          icon: PackagePlus,
          search: { stockEntries: '?tab=receipt' },
        },
        issue: {
          ...at(0, 1, 'stockEntries', step('stockOut')),
          icon: PackageMinus,
          search: { stockEntries: '?tab=issue' },
        },
        transfer: {
          ...at(0, 2, 'stockEntries', step('stockMove')),
          search: { stockEntries: '?tab=transfer' },
        },
        ledger: at(1, 1, 'reportStockLedger'),
        balance: at(2, 1, 'reportStockSummary'),
        count: at(3, 1, 'stockCounts'),
        period: at(3, 2, 'stockPeriods', undefined, true),
      },
      edges: [
        ['receipt', 'ledger'],
        ['issue', 'ledger'],
        ['transfer', 'ledger'],
        ['ledger', 'balance'],
        ['balance', 'count'],
        ['balance', 'period'],
      ],
    },
    {
      title: lane('stockCatalog'),
      nodes: {
        group: at(0, 0, 'stockItemGroups'),
        uom: at(0, 1, 'stockUoms'),
        item: at(1, 0, 'stockItems'),
        batch: at(2, 0, 'stockBatches'),
        warehouse: at(2, 1, 'stockWarehouses'),
        entry: at(3, 0, 'stockEntries'),
      },
      edges: [
        ['group', 'item'],
        ['uom', 'item'],
        ['item', 'batch'],
        ['batch', 'entry'],
        ['warehouse', 'entry'],
      ],
    },
  ],
  // An order is made from the sales order or from a BOM; its approval makes the job cards, "Tạo ▾" on it makes the issue, the
  // consumption and the receipt of finished goods, which takes what was issued to the workshop and what the cards completed, and
  // enters the stock. The costing is done by period.
  manufacturing: [
    {
      title: lane('orderToGoods'),
      nodes: {
        salesOrder: at(0, 0, 'salesOrders'),
        bom: at(0, 2, 'manufacturingBoms'),
        order: at(1, 1, 'manufacturingWorkOrders'),
        transfer: at(2, 0, 'manufacturingTransfers'),
        jobCard: at(2, 1, 'manufacturingJobCards'),
        consumption: at(2, 2, 'manufacturingConsumptions'),
        entry: at(3, 1, 'manufacturingEntries'),
        balance: at(4, 1, 'reportStockSummary'),
        costing: at(4, 2, 'manufacturingCostings', undefined, true),
      },
      edges: [
        ['salesOrder', 'order'],
        ['bom', 'order'],
        ['order', 'transfer'],
        ['order', 'jobCard'],
        ['order', 'consumption'],
        ['transfer', 'entry'],
        ['jobCard', 'entry'],
        ['consumption', 'entry'],
        ['entry', 'balance'],
        ['entry', 'costing'],
      ],
    },
    {
      title: lane('workshopSetup'),
      nodes: {
        workstation: at(0, 0, 'manufacturingWorkstations'),
        operation: at(1, 0, 'manufacturingOperations'),
        routing: at(2, 0, 'manufacturingRoutings'),
        bom: at(3, 0, 'manufacturingBoms'),
      },
      edges: [
        ['workstation', 'operation'],
        ['operation', 'routing'],
        ['routing', 'bom'],
      ],
    },
  ],
  // Two cards, so the card of an asset fans out three ways and not six (owner 2026-12-11: too tall). The upkeep card
  // draws only the arrow inside it; the shift allocation and the register stand dashed there.
  fixedAssets: [
    {
      title: lane('assetChanges'),
      nodes: {
        category: at(0, 0, 'accountingAssetCategories'),
        capitalization: at(0, 1, 'accountingAssetCapitalizations'),
        location: at(0, 2, 'accountingLocations'),
        asset: at(1, 1, 'accountingAssets'),
        movement: at(2, 0, 'accountingAssetMovements'),
        adjustment: at(2, 1, 'accountingAssetValueAdjustments'),
        repair: at(2, 2, 'accountingAssetRepairs'),
        whereabouts: at(3, 0, 'reportAssetsPlace'),
      },
      edges: [
        ['category', 'asset'],
        ['location', 'asset'],
        ['movement', 'whereabouts'],
        ['capitalization', 'asset'],
        ['asset', 'movement'],
        ['asset', 'adjustment'],
        ['asset', 'repair'],
      ],
    },
    {
      title: lane('assetUpkeep'),
      tone: 'blue',
      nodes: {
        maintenance: at(0, 0, 'accountingAssetMaintenances'),
        log: at(1, 0, 'accountingMaintenanceLogs'),
        shift: at(2, 0, 'accountingAssetShifts'),
        register: at(3, 0, 'accountingAssetRegister'),
      },
      edges: [['maintenance', 'log']],
    },
  ],
  accounting: [
    {
      title: lane('periodEnd'),
      nodes: {
        journal: at(0, 0, 'accountingJournalEntries'),
        deferred: at(0, 1, 'accountingProcessDeferred'),
        revaluation: at(0, 2, 'accountingRevaluations'),
        closing: at(1, 1, 'accountingPeriodClosings'),
        statements: at(
          2,
          1,
          [
            'accountingTt99B01',
            'accountingTt133B01a',
            'accountingBalanceSheet',
          ],
          step('statements'),
        ),
        lock: at(3, 1, 'accountingClosing', step('lockBooks')),
      },
      edges: [
        ['journal', 'closing'],
        ['deferred', 'closing'],
        ['revaluation', 'closing'],
        ['closing', 'statements'],
      ],
    },
    {
      title: lane('bank'),
      tone: 'blue',
      nodes: {
        statement: at(
          0,
          0,
          'accountingBankStatements',
          step('importStatement'),
        ),
        transaction: at(1, 0, 'accountingBankTransactions'),
        reconcile: at(2, 0, 'accountingBankReconciliation', step('reconcile')),
        report: at(
          3,
          0,
          'accountingBankReconciliationStatement',
          step('reconcileReport'),
        ),
        payment: at(1, 1, 'accountingPaymentEntries', step('receiveAndPay')),
      },
      edges: [
        ['statement', 'transaction'],
        ['transaction', 'reconcile'],
        ['reconcile', 'report'],
        ['payment', 'reconcile'],
      ],
    },
  ],
};

export interface OpenStep<T> {
  readonly id: string;
  readonly label?: string;
  readonly col: number;
  readonly row: number;
  /** The definition gives it no arrow at all: it is done on its own. */
  readonly alone: boolean;
  /** Done by period: the same dashed outline as a step done on its own. */
  readonly periodic: boolean;
  readonly page: T;
  readonly icon?: AppClientRouteIcon;
  /** What narrows the page to this step. */
  readonly search?: string;
}

export interface OpenLane<T> {
  readonly title: string;
  readonly tone?: Tone;
  /** Left to right, then top to bottom: the order the Tab key takes. */
  readonly steps: readonly OpenStep<T>[];
  readonly edges: readonly (readonly [string, string])[];
  readonly columns: number;
  readonly rows: number;
}

/**
 * The lanes as one viewer sees them: a step they may not open is left out and its neighbours join up, the grid closes
 * over the columns and rows left empty, a lane left with a single connected step goes, and a diagram with fewer than two
 * steps is not drawn at all.
 */
export function openProcess<T>(
  lanes: readonly ProcessLane[],
  pageOf: (route: string) => T | undefined,
): OpenLane<T>[] {
  // Pages an earlier lane already draws: a lane left with nothing else (the subscription lane once Kế toán closes its own steps,
  // leaving the invoice and the receipt of the first lane) is not drawn twice.
  const drawn = new Set<string>();
  const open = lanes.flatMap((definition): OpenLane<T>[] => {
    let edges = [...definition.edges];
    const found: OpenStep<T>[] = [];
    const names: string[] = [];
    let title = definition.title;
    for (const [id, node] of Object.entries(definition.nodes)) {
      let page: T | undefined;
      let named = '';
      for (const name of [node.route].flat()) {
        page = pageOf(name);
        named = name;
        if (page !== undefined) break;
      }
      if (page === undefined) {
        if (definition.titleWithout?.node === id)
          title = definition.titleWithout.title;
        const before = edges.filter(([, to]) => to === id);
        const after = edges.filter(([from]) => from === id);
        edges = edges.filter(([from, to]) => from !== id && to !== id);
        for (const [from] of before)
          for (const [, to] of after)
            if (!edges.some(([a, b]) => a === from && b === to))
              edges.push([from, to]);
        continue;
      }
      names.push(named);
      found.push({
        id,
        label: node.label,
        icon: node.icon,
        search: node.search?.[named],
        col: node.col,
        row: node.row,
        alone: !definition.edges.some((edge) => edge.includes(id)),
        periodic: node.periodic === true,
        page,
      });
    }
    if (!found.length || (found.length === 1 && !found[0].alone)) return [];
    if (names.every((name) => drawn.has(name))) return [];
    for (const name of names) drawn.add(name);
    const used = (values: number[]) =>
      [...new Set(values)].sort((a, b) => a - b);
    const columns = used(found.map((item) => item.col));
    // A step left alone in its column stands level with the one step that hands over to it, so closing its neighbours leaves a
    // straight arrow and not a crooked one.
    const level = new Map(found.map((item) => [item.id, item.row]));
    for (const col of columns) {
      const inColumn = found.filter((item) => item.col === col);
      const before = edges.filter(([, to]) => to === inColumn[0].id);
      if (inColumn.length === 1 && before.length === 1)
        level.set(inColumn[0].id, level.get(before[0][0])!);
    }
    const rows = used([...level.values()]);
    return [
      {
        title,
        tone: definition.tone,
        steps: found
          .map((item) => ({
            ...item,
            col: columns.indexOf(item.col),
            row: rows.indexOf(level.get(item.id)!),
          }))
          .sort((a, b) => a.col - b.col || a.row - b.row),
        edges,
        columns: columns.length,
        rows: rows.length,
      },
    ];
  });
  return open.flatMap((item) => item.steps).length < 2 ? [] : open;
}

/** Every route a diagram names, to look their addresses up at once. */
export function processRoutes(lanes: readonly ProcessLane[]): string[] {
  return [
    ...new Set(
      lanes.flatMap((item) =>
        Object.values(item.nodes).flatMap((node) => node.route),
      ),
    ),
  ];
}
