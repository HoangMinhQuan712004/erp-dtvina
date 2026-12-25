import { ApiClientError } from '@nocobase/app-client';

/**
 * The Phân quyền page's model: the shapes `/api/erp/permissions/*` answers and pure functions for every rule the
 * matrix editor keeps (permissions.md, "Tự giữ đúng quan hệ"). The server checks the same rules
 * (server/permissions/matrix.ts) and refuses a matrix that breaks them; these keep the page from sending one.
 */
export type DataScope = 'erp.all' | 'erp.unit' | 'erp.personal';
export type GroupLevel = 'view' | 'edit';
export type AccessLevel = 'none' | 'view' | 'full' | 'custom';

export interface TypeAccess {
  readonly actions: readonly string[];
  readonly scope: DataScope | null;
  readonly groups: Readonly<Record<string, GroupLevel>>;
}

export interface AdminAccess {
  readonly resource: { readonly type: string; readonly id: string };
  readonly actions: readonly string[];
}

export interface RoleMatrix {
  readonly documents: Readonly<Record<string, TypeAccess>>;
  readonly admin: readonly AdminAccess[];
}

export type Title = string | { key: string; ns?: string } | undefined;

export interface CatalogAction {
  readonly name: string;
  readonly title?: string;
  readonly standard: boolean;
  readonly highRisk: boolean;
}

export interface CatalogType {
  readonly key: string;
  readonly title: string;
  readonly kind: 'document' | 'catalog';
  readonly subsystem: string;
  readonly actions: readonly CatalogAction[];
  readonly groups: readonly {
    readonly key: string;
    readonly title: string;
    readonly highRisk: boolean;
  }[];
  readonly scopes: readonly DataScope[];
}

export interface Catalog {
  readonly types: readonly CatalogType[];
  readonly highRiskActions: readonly string[];
  /**
   * The accounts resource (`user:*`) with its actions, which the authorization plugin's options leave out: the matrix
   * shows it as its own "Người dùng" section (UX review F18).
   */
  readonly userAccounts?: {
    readonly resource: { readonly type: string; readonly id: string };
    readonly actions: readonly {
      readonly name: string;
      readonly highRisk: boolean;
    }[];
  };
}

export interface RoleSummary {
  readonly key: string;
  readonly title: Title;
  readonly description: string | null;
  /** The identity tone picked for the role, or null (or absent) to hash it from the key. */
  readonly tone?: string | null;
  readonly revision: string | null;
  /** Assignment rows (people, units, positions, everyone). */
  readonly assignments: number;
  /** Distinct enabled people who receive the role by any way: every "người nhận" count. */
  readonly recipientCount: number;
  /** The role has "Cùng đơn vị" rows, so a direct assignment's units narrow it. */
  readonly unitScoped?: boolean;
  /** High-risk actions the role holds; the list shows a ⚠ when above zero. */
  readonly riskyActions?: number;
  readonly unrestricted: boolean;
  readonly editable: boolean;
  readonly deletable: boolean;
}

/** `GET …/roles/:key/deleteImpact`: who loses a role if it is deleted (04-xoa). */
export interface RoleDeleteImpact {
  readonly recipientCount: number;
  readonly onlyMemberCount: number;
  readonly people: readonly {
    readonly userId: string;
    readonly name: string;
    readonly onlyMember: boolean;
  }[];
}

export interface RoleDetail extends RoleSummary {
  /** The newest "role created or changed" row of the permission trail; null when it holds none. */
  readonly lastEdit?: {
    readonly at: string;
    readonly byId: string | null;
    readonly byName: string | null;
  } | null;
  readonly matrix: RoleMatrix;
}

/** A unit as the permission routes name it; `active` is false for a unit turned off or under one. */
export interface UnitRef {
  readonly id: string;
  readonly title: string;
  readonly active: boolean;
}

/**
 * One way a person receives a role, always in this order (users-permissions.md): direct (with the units it is held at,
 * none for every unit), through a unit, as head or deputy (of those units), everyone.
 */
export type AssignmentVia =
  | { readonly kind: 'direct'; readonly units?: readonly UnitRef[] }
  | {
      readonly kind: 'unit';
      readonly unitId: string;
      readonly unitTitle: string;
    }
  | { readonly kind: 'head'; readonly units?: readonly UnitRef[] }
  | { readonly kind: 'deputy'; readonly units?: readonly UnitRef[] }
  | { readonly kind: 'everyone' };

export interface RoleRecipient {
  readonly userId: string;
  readonly name: string;
  readonly email?: string | null;
  readonly via: readonly AssignmentVia[];
  /** The department, position, other roles and first day, as `…/recipients` answers them. */
  readonly unit?: string | null;
  readonly position?: 'head' | 'deputy' | 'staff' | null;
  readonly otherRoles?: readonly {
    readonly key: string;
    readonly title: string | { readonly key: string };
  }[];
  readonly since?: string | null;
}

export interface RoleAssignments {
  readonly users: readonly {
    id: string;
    name: string;
    disabled?: boolean;
    /** "Tại đơn vị" of the direct assignment; empty for every unit. */
    units?: readonly UnitRef[];
  }[];
  readonly units: readonly UnitRef[];
  readonly heads: boolean;
  readonly deputies: boolean;
  readonly everyone: boolean;
  /** The first 200 recipients; the full list pages through `…/recipients`. */
  readonly recipients: readonly RoleRecipient[];
  readonly recipientCount: number;
  readonly unitScoped?: boolean;
  readonly unrestricted?: boolean;
  /** Digest of the holders; sent back as `expectedRevision` so a change made since answers 409. */
  readonly revision?: string;
}

/** `GET /erp/permissions/roles/:key/recipients`. */
export interface RecipientPage {
  readonly items: readonly RoleRecipient[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
}

/** `GET|PUT /erp/permissions/roles/:key/everyone`. */
export interface EveryoneSource {
  readonly enabled: boolean;
  readonly recipientCount: number;
  readonly editable: boolean;
}

/** `GET|PUT|DELETE /erp/permissions/roles/:key/users/:userId`. */
export interface UserRoleUnits {
  readonly role: string;
  readonly userId: string;
  readonly assigned: boolean;
  readonly units: readonly UnitRef[];
}

export interface TrailRow {
  readonly id: string;
  readonly occurredAt: string;
  readonly actorId: string | null;
  readonly actorName: string | null;
  readonly action: string;
  readonly objectType: string | null;
  readonly objectId: string | null;
  readonly objectLabel: string | null;
  readonly changes: { details?: Record<string, unknown> } | null;
}

export const STANDARD_DOCUMENT_ACTIONS = [
  'view',
  'create',
  'update',
  'delete',
  'submit',
  'cancel',
  'duplicate',
  'changeOwner',
  'export',
  'import',
] as const;

/** Actions that need Tạo besides Xem. */
const NEEDS_CREATE = new Set(['duplicate', 'import']);
export const EMPTY_ACCESS: TypeAccess = {
  actions: [],
  scope: null,
  groups: {},
};

export function accessOf(matrix: RoleMatrix, type: string): TypeAccess {
  return matrix.documents[type] ?? EMPTY_ACCESS;
}

const ordered = (type: CatalogType, actions: Iterable<string>) => {
  const order = type.actions.map((action) => action.name);
  return [...new Set(actions)]
    .filter((name) => order.includes(name))
    .sort((a, b) => order.indexOf(a) - order.indexOf(b));
};

const scoped = (actions: readonly string[]) =>
  actions.some((action) => action !== 'create');

/** Re-applies the relations after any change: Xem under every action, Tạo under Nhân bản and Nhập, a scope when needed. */
export function normalize(type: CatalogType, access: TypeAccess): TypeAccess {
  let actions = ordered(type, access.actions);
  if (actions.length && !actions.includes('view'))
    actions = ordered(type, ['view', ...actions]);
  if (!actions.includes('create'))
    actions = actions.filter((action) => !NEEDS_CREATE.has(action));
  const groups = actions.includes('view') ? access.groups : {};
  let scope = scoped(actions) ? access.scope : null;
  if (scoped(actions) && (!scope || !type.scopes.includes(scope)))
    scope = type.scopes.includes('erp.personal')
      ? 'erp.personal'
      : type.scopes[0];
  return { actions, scope, groups };
}

/** Ticks or clears one action, keeping the relations: clearing Xem clears everything. */
export function toggleAction(
  type: CatalogType,
  access: TypeAccess,
  action: string,
  on: boolean,
): TypeAccess {
  if (!on && action === 'view') return EMPTY_ACCESS;
  const actions = on
    ? [...access.actions, action]
    : access.actions.filter((name) => name !== action);
  return normalize(type, { ...access, actions });
}

/** Why an action cannot be ticked right now, as a translation key; undefined when it can. */
export function lockedReason(
  access: TypeAccess,
  action: string,
): string | undefined {
  if (NEEDS_CREATE.has(action) && !access.actions.includes('create'))
    return 'permissionAdmin.matrix.needsCreate';
  return undefined;
}

export function levelOf(type: CatalogType, access: TypeAccess): AccessLevel {
  if (!access.actions.length) return 'none';
  if (access.actions.length === 1 && access.actions[0] === 'view')
    return 'view';
  if (access.actions.length === type.actions.length) return 'full';
  return 'custom';
}

export function withLevel(
  type: CatalogType,
  access: TypeAccess,
  level: Exclude<AccessLevel, 'custom'>,
): TypeAccess {
  if (level === 'none') return EMPTY_ACCESS;
  const actions =
    level === 'view' ? ['view'] : type.actions.map((action) => action.name);
  return normalize(type, { ...access, actions });
}

export function withScope(
  type: CatalogType,
  access: TypeAccess,
  scope: DataScope,
): TypeAccess {
  if (!scoped(access.actions) || !type.scopes.includes(scope)) return access;
  return { ...access, scope };
}

/** Ẩn → Xem → Xem và sửa → Ẩn. */
export function cycleGroup(access: TypeAccess, group: string): TypeAccess {
  if (!access.actions.includes('view')) return access;
  const current = access.groups[group];
  const groups = { ...access.groups };
  if (!current) groups[group] = 'view';
  else if (current === 'view') groups[group] = 'edit';
  else delete groups[group];
  return { ...access, groups };
}

export function sameAccess(a: TypeAccess, b: TypeAccess): boolean {
  if (a.scope !== b.scope || a.actions.join() !== b.actions.join())
    return false;
  const left = Object.entries(a.groups).sort();
  const right = Object.entries(b.groups).sort();
  return JSON.stringify(left) === JSON.stringify(right);
}

const adminKey = (item: AdminAccess) =>
  `${item.resource.type}:${item.resource.id}`;

export function adminActions(matrix: RoleMatrix, type: string, id: string) {
  return (
    matrix.admin.find(
      (item) => item.resource.type === type && item.resource.id === id,
    )?.actions ?? []
  );
}

export function toggleAdmin(
  matrix: RoleMatrix,
  resource: { type: string; id: string },
  action: string,
  on: boolean,
): RoleMatrix {
  const key = adminKey({ resource, actions: [] });
  const current = adminActions(matrix, resource.type, resource.id);
  const actions = on
    ? [...new Set([...current, action])]
    : current.filter((name) => name !== action);
  const rest = matrix.admin.filter((item) => adminKey(item) !== key);
  return {
    ...matrix,
    admin: actions.length ? [...rest, { resource, actions }] : rest,
  };
}

/** Changed rows: document types plus administration items, the count on the save bar. */
export function changedKeys(saved: RoleMatrix, draft: RoleMatrix): Set<string> {
  const changed = new Set<string>();
  for (const key of new Set([
    ...Object.keys(saved.documents),
    ...Object.keys(draft.documents),
  ]))
    if (!sameAccess(accessOf(saved, key), accessOf(draft, key)))
      changed.add(`doc:${key}`);
  const before = new Map(saved.admin.map((item) => [adminKey(item), item]));
  const after = new Map(draft.admin.map((item) => [adminKey(item), item]));
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const a = [...(before.get(key)?.actions ?? [])].sort().join();
    const b = [...(after.get(key)?.actions ?? [])].sort().join();
    if (a !== b) changed.add(`admin:${key}`);
  }
  return changed;
}

/** The matrix to send: every registered type, so a type the role never had is written explicitly as "Không". */
export function matrixToSave(catalog: Catalog, draft: RoleMatrix): RoleMatrix {
  const documents: Record<string, TypeAccess> = {};
  for (const type of catalog.types)
    documents[type.key] = normalize(type, accessOf(draft, type.key));
  return { documents, admin: draft.admin };
}

export interface Subsystem {
  readonly key: string;
  readonly types: readonly CatalogType[];
}

export function subsystemsOf(catalog: Catalog): Subsystem[] {
  const map = new Map<string, CatalogType[]>();
  for (const type of catalog.types) {
    const list = map.get(type.subsystem);
    if (list) list.push(type);
    else map.set(type.subsystem, [type]);
  }
  return [...map.entries()].map(([key, types]) => ({ key, types }));
}

/** "6/10": modules of the subsystem with any permission in the draft. */
export function grantedCount(subsystem: Subsystem, matrix: RoleMatrix): number {
  return subsystem.types.filter(
    (type) => accessOf(matrix, type.key).actions.length,
  ).length;
}

/** The first actions of a custom set by name, then "+N" (permissions.md, "Xem, Tạo, Sửa, Gửi +4"). */
export function summarize(
  names: readonly string[],
  limit = 3,
): { shown: readonly string[]; more: number } {
  return {
    shown: names.slice(0, limit),
    more: Math.max(names.length - limit, 0),
  };
}

export const titleKey = (title: Title, key: string): string =>
  title === undefined ? key : typeof title === 'string' ? title : title.key;

const KNOWN_REASONS = new Set([
  'ROLE_NOT_FOUND',
  'ROLE_EXISTS',
  'ROLE_NAME_EXISTS',
  'ROLE_CONFLICT',
  'ROLE_IN_USE',
  'ROLE_PROTECTED',
  'MATRIX_INVALID',
  'USER_NOT_FOUND',
  'UNIT_NOT_FOUND',
  'UNITS_NOT_ALLOWED',
  'DOC_NOT_FOUND',
  'ASSIGNMENTS_CHANGED',
  'PROTECTED_ACCOUNT',
]);

/** The translation key of a refusal the page explains; undefined for anything else (the generic error shows). */
export function errorKey(error: unknown): string | undefined {
  return error instanceof ApiClientError &&
    error.reason &&
    KNOWN_REASONS.has(error.reason)
    ? `permissionAdmin.errors.${error.reason}`
    : undefined;
}

export const isConflict = (error: unknown): boolean =>
  error instanceof ApiClientError && error.reason === 'ROLE_CONFLICT';

/** 409 of `PUT …/assignments`: the holders changed since they were read; reload, never write over it. */
export const isAssignmentsChanged = (error: unknown): boolean =>
  error instanceof ApiClientError && error.reason === 'ASSIGNMENTS_CHANGED';

export const SCOPE_LABEL: Record<DataScope, string> = {
  'erp.all': 'docs.scopes.all',
  'erp.unit': 'docs.scopes.unit',
  'erp.personal': 'docs.scopes.personal',
};
