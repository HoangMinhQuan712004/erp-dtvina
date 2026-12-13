import type { AdminItem } from '../data.js';
import type { Go } from '../index.js';
import type { Catalog, RoleDetail, RoleMatrix } from '../model.js';

/** The two layouts of the Quyền tab (docs/design/roles-page-ui.md, mục 6). */
export type PermissionLayout = 'grid' | 'overview';

export interface RolePermissionsProps {
  /** `GET /api/erp/permissions/catalog`. */
  readonly catalog: Catalog;
  /** `useAdminItems()`. */
  readonly adminItems: readonly AdminItem[];
  /** `GET /api/erp/permissions/roles/:key`. */
  readonly role: RoleDetail;
  readonly canEdit: boolean;
  /** `m` (the open module), `q`, `granted`, `risk`. */
  readonly params: URLSearchParams;
  /** Changes a sub-parameter and keeps the draft. */
  readonly safeGo: Go;
  /** The page hides the role list for 'grid' at 1024px and wider. */
  readonly onLayoutChange: (layout: PermissionLayout) => void;
  readonly onDirty: (dirty: boolean, busy: boolean) => void;
  readonly registerDiscard: (discard: (() => void) | undefined) => void;
  readonly onSaved: (role: RoleDetail) => void;
  readonly onReload: () => void;
  /** Whether the tab is in edit mode, so the page head can hide its "Sửa quyền" while it is. */
  readonly onEditingChange?: (editing: boolean) => void;
  /** The page head owns "Sửa quyền" (it opens this tab's edit mode with `edit=1`), so the toolbar does not show one. */
  readonly editFromHead?: boolean;
  /** "Tạo vai trò" of the hint a role with nothing shows while only a few roles exist; without it, no hint. */
  /** The head's "Sửa quyền" starts edit mode through this function, which the tab hands over (and withdraws). */
  readonly registerEditStart?: (start: (() => void) | undefined) => void;
  readonly onCreateRole?: () => void;
  /** How many roles exist, for that hint. */
  readonly roleCount?: number;
}

export interface ModuleAccessProps {
  readonly catalog: Catalog;
  readonly adminItems: readonly AdminItem[];
  readonly canEdit: boolean;
  /** `module`. */
  readonly params: URLSearchParams;
  readonly safeGo: Go;
  /** The page switches to that role, tab Quyền, `m=moduleKey`. */
  readonly onOpenRole: (roleKey: string, moduleKey: string) => void;
  readonly onDirty: (dirty: boolean, busy: boolean) => void;
  readonly registerDiscard: (discard: (() => void) | undefined) => void;
}

export interface PermissionOverviewProps {
  readonly catalog: Catalog;
  readonly adminItems: readonly AdminItem[];
  /** A role's matrix, or a person's effective access merged into one. */
  readonly matrix: RoleMatrix;
  /** "từ vai trò …" on a profile. */
  readonly sourceOf?: (moduleKey: string) => readonly string[];
}
