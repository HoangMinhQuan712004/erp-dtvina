/**
 * The permission matrix of the Roles page (docs/design/roles-page-ui.md, mục 6 and 7). The page imports only from
 * here; everything else in this folder is the matrix's own.
 */
export { ModuleAccess } from './module-access.js';
export { PermissionOverview } from './permission-overview.js';
export { RolePermissions } from './role-permissions.js';
export type {
  ModuleAccessProps,
  PermissionLayout,
  PermissionOverviewProps,
  RolePermissionsProps,
} from './types.js';
