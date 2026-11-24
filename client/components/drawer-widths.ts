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
  record: 'sm:max-w-3xl xl:max-w-5xl',
} as const;

const BY_ROUTE: Readonly<Record<string, string>> = {
  notificationType: DRAWER_WIDTH.notificationType,
  settingsUser: DRAWER_WIDTH.userProfile,
  settingsPermissionUser: DRAWER_WIDTH.userProfile,
  settingsOrganizationUser: DRAWER_WIDTH.userProfile,
  processDefinition: DRAWER_WIDTH.processDefinition,
  processRun: DRAWER_WIDTH.processRun,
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
