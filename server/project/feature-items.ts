import type { FeatureDefinition } from '../features/manifest.js';
import { CRM_KEYS } from './dtvina/keys.js';
import { QUALITY_KEYS } from './dtvina/quality/keys.js';

/**
 * The keys of this project (DT Vina, `.agents/rules/project.md`) in the list of what can be switched off. `manifest.ts` joins
 * them to the core's own. Pure data, as that file is.
 */
export const DTV_KEYS = [
  'dtvGoods',
  'dtvCrm',
  'dtvQuality',
  'dtvPapers',
] as const;

export const DTV_FEATURES: readonly FeatureDefinition[] = [
  // Phiếu nhập kho and, with it, Phiếu xuất kho: the only papers through which goods of an order move here.
  {
    key: 'dtvGoods',
    kind: 'item',
    parent: 'stock',
    projectOnly: true,
    needs: ['stock'],
    types: ['dtvGoodsReceipt', 'dtvGoodsIssue'],
    apiPaths: [],
    permissions: [],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],
  },
  // The CRM of DT Vina beside the core's quotations and orders. Each part says what is its own (`server/project/dtvina/keys.ts`).
  // It needs nothing by key, as `dtvPapers`: the core's tests list what goes off with Bán hàng. Its types close with Bán hàng by
  // `typesNeeding`, its pages because they are in that module; its paths under `dtv/` close with this key alone.
  {
    key: 'dtvCrm',
    kind: 'item',
    parent: 'sales',
    projectOnly: true,
    needs: [],
    types: CRM_KEYS.flatMap((part) => part.types),
    typesNeeding: Object.fromEntries(
      CRM_KEYS.flatMap((part) => part.types).map((type) => [
        type,
        ['sales'] as const,
      ]),
    ),
    apiPaths: CRM_KEYS.flatMap((part) => part.apiPaths),
    routes: CRM_KEYS.flatMap((part) => part.routes),
    permissions: [],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],
  },
  // Kiểm soát chất lượng: the inspections of work orders. As `dtvCrm`, it needs nothing by key and closes with Sản xuất by its type.
  {
    key: 'dtvQuality',
    kind: 'item',
    parent: 'manufacturing',
    projectOnly: true,
    needs: [],
    types: QUALITY_KEYS.types,
    typesNeeding: Object.fromEntries(
      QUALITY_KEYS.types.map((type) => [type, ['manufacturing'] as const]),
    ),
    apiPaths: QUALITY_KEYS.apiPaths,
    routes: QUALITY_KEYS.routes,
    permissions: [],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],
  },
  // The papers of the core that DT Vina does not show; `PROJECT_CEILING` keeps the key off. The slips above stand in for the
  // first four: the server still writes those types, by itself (`server/project/dtvina/goods/hidden.ts`).
  {
    key: 'dtvPapers',
    kind: 'item',
    parent: 'stock',
    projectOnly: true,
    needs: [],
    types: [],
    typesNeeding: Object.fromEntries(
      [
        'deliveryNote',
        'salesInvoice',
        'purchaseReceipt',
        'purchaseInvoice',
        'manufactureConsumption',
      ].map((type) => [type, ['dtvPapers'] as const]),
    ),
    // What makes, returns, bills or matches those papers without naming the type in its path.
    apiPaths: [
      'sales/returns',
      'sales/deliveryNotes',
      'sales/invoiceSources',
      'sales/invoiceNotices',
      'sales/invoicePaymentSources',
      'purchasing/receipts',
      'purchasing/invoices',
      'purchasing/reconciliation',
      'purchasing/unreconcile',
    ],
    // The pages of job cards and of money in and out: only the pages, their types stay open (the work order makes the cards, and
    // money gets screens of its own later), and those of asset movements and places: a machine's card needs both. The report of goods "not invoiced yet" is always empty: a slip does both at once.
    routes: [
      'manufacturingJobCards',
      'manufacturingJobCardsNew',
      'manufacturingJobCardsRecord',
      'accountingAssetMovements',
      'accountingAssetMovementsNew',
      'accountingAssetMovementsRecord',
      'accountingLocations',
      'accountingLocationsNew',
      'accountingLocationsRecord',
      'salesReceipts',
      'salesReceiptsNew',
      'salesReceiptsRecord',
      'purchasingPayments',
      'purchasingPaymentsNew',
      'purchasingPaymentsRecord',
      'salesReturns',
      'salesReturnsNew',
      'salesReturnsRecord',
      'salesPartyLedgerSalesInvoice',
      'salesPartyLedgerPurchaseInvoice',
      'reportBuyingUnbilled',
      'movedBuyingUnbilled',
    ],
    permissions: ['purchasing.reconciliation'],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],
  },
];
