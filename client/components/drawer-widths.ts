/**
 * The default widths of the drawers wider than the standard one (`sm:max-w-xl`), by route name. The application opens
 * a route's drawer before the page module or its data arrive, so the width must be known from the route alone: the
 * drawer then slides in once, at its final width, instead of opening at the standard width and jumping when the page
 * loads (owner, 2026-11-22: "mở 2 nấc"). Each page passes the same class to its `RouteDrawer`.
 */
export const DRAWER_WIDTH = {
  notificationType: 'sm:max-w-2xl xl:max-w-5xl',
  userProfile: 'sm:max-w-3xl xl:max-w-5xl',
  processDefinition: 'sm:max-w-3xl xl:max-w-6xl',
  processRun: 'sm:max-w-3xl lg:max-w-5xl',
  // A record's drawer opens at least 65rem wide (the panel's ring and border take 2px, so 64rem of drawer is 1022px of page, under the 64rem where the wide layout starts) where the window allows (record-layout.md rule 38, owner 2026-12-08: at 1166px a 768px
  // drawer fell to the narrow layout, the body starting at 42% of the height), while it leaves 8rem of the list beside it. Never
  // narrower than 48rem; a person who drags it narrower keeps their width (rule 34).
  record: 'sm:max-w-[max(48rem,min(65rem,calc(100vw-8rem)))] xl:max-w-[65rem]',
  // The invoices: a reading table of seven columns beside the 20rem side column needs about 780px of its own.
  invoice: 'sm:max-w-[max(48rem,min(65rem,calc(100vw-8rem)))] xl:max-w-6xl',
  // A short document with a line table (`useShortLineWidth`): nearly the whole screen.
  shortLines: 'sm:max-w-[min(95vw,100rem)] xl:max-w-[min(95vw,100rem)]',
  // The catalogs that hold only a code, a name and an address (docs/design/catalogs.md).
  catalogSimple: 'sm:max-w-2xl',
  // A numbering pattern: the form on the left, the number it issues next on the right (the owner's sketch 10).
  numberingSeries: 'sm:max-w-3xl',
} as const;

/** The catalogs' record drawers, and the add drawers of those too long for a dialog, by route name. */
const CATALOG_DRAWERS: Readonly<Record<string, string>> = Object.fromEntries([
  ...[
    'salesItemGroups',
    'stockItemGroups',
    'stockWarehouses',
    'stockUoms',
    'stockBatches',
    'salesCustomerGroups',
    'salesTerritories',
  ].map((list): [string, string] => [
    `${list}Record`,
    DRAWER_WIDTH.catalogSimple,
  ]),
  ...[
    'salesItemsRecord',
    'stockItemsRecord',
    'salesPriceListsRecord',
    'salesCustomersRecord',
    'salesPriceListsNew',
    'salesCustomersNew',
  ].map((route): [string, string] => [route, DRAWER_WIDTH.record]),
]);

const BY_ROUTE: Readonly<Record<string, string>> = {
  ...CATALOG_DRAWERS,
  notificationType: DRAWER_WIDTH.notificationType,
  numberingSeriesNew: DRAWER_WIDTH.numberingSeries,
  numberingSeriesEdit: DRAWER_WIDTH.numberingSeries,
  settingsUser: DRAWER_WIDTH.userProfile,
  settingsPermissionUser: DRAWER_WIDTH.userProfile,
  settingsOrganizationUser: DRAWER_WIDTH.userProfile,
  processDefinition: DRAWER_WIDTH.processDefinition,
  processRun: DRAWER_WIDTH.processRun,
  salesInvoicesRecord: DRAWER_WIDTH.invoice,
  salesInvoicesNew: DRAWER_WIDTH.invoice,
  purchaseInvoicesRecord: DRAWER_WIDTH.invoice,
  purchaseInvoicesNew: DRAWER_WIDTH.invoice,
  materialRequestsRecord: DRAWER_WIDTH.invoice,
  materialRequestsNew: DRAWER_WIDTH.invoice,
  purchasingRfqsRecord: DRAWER_WIDTH.invoice,
  purchasingRfqsNew: DRAWER_WIDTH.invoice,
  purchasingQuotationsRecord: DRAWER_WIDTH.invoice,
  purchasingQuotationsNew: DRAWER_WIDTH.invoice,
  purchaseOrdersRecord: DRAWER_WIDTH.invoice,
  purchaseOrdersNew: DRAWER_WIDTH.invoice,
  purchaseReceiptsRecord: DRAWER_WIDTH.invoice,
  purchaseReceiptsNew: DRAWER_WIDTH.invoice,
  purchasingLandedRecord: DRAWER_WIDTH.invoice,
  purchasingLandedNew: DRAWER_WIDTH.invoice,
  // The workstation's drawer will carry the job card table beside the side column (san-xuat-mau.md).
  manufacturingWorkstationsRecord: DRAWER_WIDTH.invoice,
  manufacturingWorkstationsNew: DRAWER_WIDTH.invoice,
  manufacturingBomsRecord: DRAWER_WIDTH.invoice,
  manufacturingBomsNew: DRAWER_WIDTH.invoice,
  manufacturingWorkOrdersRecord: DRAWER_WIDTH.invoice,
  manufacturingWorkOrdersNew: DRAWER_WIDTH.invoice,
  manufacturingJobCardsRecord: DRAWER_WIDTH.invoice,
  manufacturingCostingsRecord: DRAWER_WIDTH.invoice,
  manufacturingCostingsNew: DRAWER_WIDTH.invoice,
  manufacturingTransfersRecord: DRAWER_WIDTH.invoice,
  manufacturingTransfersNew: DRAWER_WIDTH.invoice,
  manufacturingEntriesRecord: DRAWER_WIDTH.invoice,
  manufacturingEntriesNew: DRAWER_WIDTH.invoice,
  manufacturingJobCardsNew: DRAWER_WIDTH.invoice,
  manufacturingConsumptionsRecord: DRAWER_WIDTH.invoice,
  manufacturingConsumptionsNew: DRAWER_WIDTH.invoice,
};

/** Widths pages configured in this session, for routes not listed above, such as a document type's record drawer. */
const seen = new Map<string, string>();

/** The width class a route's drawer opens at before its page configures it. */
export function drawerWidthOf(
  routeName: string | undefined,
): string | undefined {
  if (!routeName) return undefined;
  return BY_ROUTE[routeName] ?? seen.get(routeName);
}

/** Remembers the width class a route's page gave its drawer. */
export function rememberDrawerWidth(
  routeName: string | undefined,
  className: string | undefined,
): void {
  if (routeName && className) seen.set(routeName, className);
}
