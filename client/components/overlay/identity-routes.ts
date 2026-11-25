import type { OverlaySize } from './overlay-context.js';

/**
 * The route dialogs that already use the identity dialog, by route name, with their size. `RouteOverlayHost` opens
 * such a route in the identity frame at once, at this size, before its page module or data have loaded, so it does not
 * jump from the old frame to the new one when the page configures itself. A route missing here opens in the old frame;
 * add a route when its page passes `header`, `size` or `status` to its `RouteDialog` (docs/design/dialogs.md, step 3).
 * Keep the size equal to the one the page passes.
 */
const IDENTITY_DIALOGS: Readonly<Record<string, OverlaySize>> = {
  settingsUserCreate: 'lg',
  settingsUserEdit: 'md',
  settingsRoleNew: 'md',
  numberingSeriesNew: 'lg',
  numberingSeriesEdit: 'lg',
  numberingSeriesDrawerEdit: 'lg',
  numberingSeriesNext: 'md',
  numberingSeriesDrawerNext: 'md',
  processParameters: 'lg',
  settingsOrganizationUnitNew: 'md',
  settingsOrganizationUnitEdit: 'md',
  settingsOrganizationUnitDrawerEdit: 'md',
  // The catalogs added in a dialog (docs/design/catalogs.md, "Thêm mới").
  salesItemsNew: 'md',
  stockItemsNew: 'md',
  salesItemGroupsNew: 'md',
  stockItemGroupsNew: 'md',
  stockWarehousesNew: 'md',
  stockUomsNew: 'md',
  salesCustomerGroupsNew: 'md',
  salesTerritoriesNew: 'md',
};

export function identityDialogSizeOf(
  routeName: string | undefined,
): OverlaySize | undefined {
  return routeName ? IDENTITY_DIALOGS[routeName] : undefined;
}
