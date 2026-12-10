import type { ModuleKey } from './module-map.js';

/**
 * Application change (docs/design/dieu-huong-phan-he.md, "Sơ đồ từng phân hệ"): the process diagram on a subsystem's
 * home. An arrow is drawn only where the application really hands one record or figure to the next; each was checked in
 * the code before it was added:
 *
 * - a subscription run creates the invoices (`server/accounting/subscription-service.ts`);
 * - an invoice creates its payment, payment request and (sales) dunning, and a request its payment
 *   (`invoices/record-drawer.tsx`, `payment-request/fields.tsx`);
 * - a statement import creates bank transactions, which the reconciliation matches with payment entries;
 * - a capitalisation books into an asset card; the card opens its movement, repair, value adjustment, shift allocation
 *   and maintenance, and the maintenance its log;
 * - the VAT return and the statement by tax rate are both read from the approved invoices
 *   (`server/accounting/reports/vat-return.ts`), so neither points at the other;
 * - closing the books to a date is its own setting: it stands alone, with no arrow.
 */
export interface ProcessNode {
  /** Route names; the first one the viewer may open is linked (the statements differ by accounting regime). */
  readonly route: string | readonly string[];
  /** A translation key, when the step is not called by the page's own name. */
  readonly label?: string;
}

/** One chain, left to right; the nodes of a stage stand side by side as alternatives. */
export type ProcessLane = readonly (readonly ProcessNode[])[];

const step = (name: string): string => `moduleMap.process.steps.${name}`;

const SALES_INVOICE: ProcessNode = { route: 'salesInvoices' };
const PURCHASE_INVOICE: ProcessNode = { route: 'purchaseInvoices' };
const REQUEST: ProcessNode = { route: 'accountingPaymentRequests' };
const ASSET: ProcessNode = { route: 'accountingAssets' };
const RECONCILE: ProcessNode = { route: 'accountingBankReconciliation' };

export const MODULE_PROCESSES: Partial<
  Record<ModuleKey, readonly ProcessLane[]>
> = {
  sales: [
    [
      [{ route: 'accountingSubscriptions' }],
      [
        {
          route: 'accountingProcessSubscriptions',
          label: step('runSubscriptions'),
        },
      ],
      [SALES_INVOICE],
      [
        { route: 'accountingPaymentEntries', label: step('receive') },
        REQUEST,
        { route: 'accountingDunnings' },
      ],
    ],
  ],
  purchasing: [
    [
      [PURCHASE_INVOICE],
      [REQUEST],
      [{ route: 'accountingPaymentEntries', label: step('pay') }],
    ],
  ],
  funds: [
    [
      [{ route: 'accountingBankStatements', label: step('importStatement') }],
      [{ route: 'accountingBankTransactions' }],
      [RECONCILE],
      [{ route: 'accountingBankReconciliationStatement' }],
    ],
    [
      [{ route: 'accountingPaymentEntries', label: step('receiveAndPay') }],
      [RECONCILE],
    ],
  ],
  fixedAssets: [
    [
      [{ route: 'accountingAssetCapitalizations' }],
      [ASSET],
      [
        { route: 'accountingAssetMovements' },
        { route: 'accountingAssetRepairs' },
        { route: 'accountingAssetValueAdjustments' },
        { route: 'accountingAssetShifts' },
        { route: 'accountingAssetRegister' },
      ],
    ],
    [
      [ASSET],
      [{ route: 'accountingAssetMaintenances' }],
      [{ route: 'accountingMaintenanceLogs' }],
    ],
  ],
  tax: [
    [
      [SALES_INVOICE, PURCHASE_INVOICE],
      [{ route: 'accountingTaxStatement' }, { route: 'accountingVatReturn' }],
    ],
  ],
  accounting: [
    [
      [
        { route: 'accountingJournalEntries' },
        { route: 'accountingProcessDeferred' },
        { route: 'accountingRevaluations' },
      ],
      [{ route: 'accountingPeriodClosings' }],
      [
        {
          route: [
            'accountingTt99B01',
            'accountingTt133B01a',
            'accountingBalanceSheet',
          ],
          label: step('statements'),
        },
      ],
    ],
    [[{ route: 'accountingClosing', label: step('lockBooks') }]],
  ],
  budget: [
    [[{ route: 'accountingBudgets' }], [{ route: 'accountingBudgetVariance' }]],
  ],
};

export interface OpenNode<T> {
  readonly node: ProcessNode;
  readonly page: T;
}

/**
 * The lanes as one viewer sees them: a step they may not open is left out and its neighbours join up, a lane left with
 * a single step of several goes, and a diagram with fewer than two steps is not drawn at all.
 */
export function openProcess<T>(
  lanes: readonly ProcessLane[],
  pageOf: (route: string) => T | undefined,
): OpenNode<T>[][][] {
  const open = lanes.flatMap((lane) => {
    const stages = lane
      .map((stage) =>
        stage.flatMap((node): OpenNode<T>[] => {
          for (const name of [node.route].flat()) {
            const page = pageOf(name);
            if (page !== undefined) return [{ node, page }];
          }
          return [];
        }),
      )
      .filter((stage) => stage.length > 0);
    return stages.length > 1 || (stages.length === 1 && lane.length === 1)
      ? [stages]
      : [];
  });
  return open.flat(2).length < 2 ? [] : open;
}

/** Every route a diagram names, to look their addresses up at once. */
export function processRoutes(lanes: readonly ProcessLane[]): string[] {
  return [...new Set(lanes.flat(2).flatMap((node) => node.route))];
}
