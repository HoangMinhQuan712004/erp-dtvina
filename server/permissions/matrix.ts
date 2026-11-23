import {
  DATA_SCOPES,
  RECORDS_SCOPE,
  roleOfUnitScope,
  unitScopeSelection,
} from '../documents/access.js';
import type { DocumentType } from '../documents/registry.js';

/**
 * A role as the Phân quyền page shows it (permissions.md, "Tab Vai trò"): per document type the ticked actions, one
 * record scope and a level per information group; per administration item the ticked actions. Pure functions convert
 * it to and from the Permission Set grants the authorization plugin stores, so every rule of the page has one home.
 */
export type DataScopeValue = (typeof DATA_SCOPES)[keyof typeof DATA_SCOPES];
export type GroupLevel = 'view' | 'edit';

export interface TypeAccess {
  /** Standard and custom actions, never `group.*`. Empty means "Không". */
  readonly actions: readonly string[];
  /** The scope of every scoped action; null when only `create` (or nothing) is ticked. */
  readonly scope: DataScopeValue | null;
  /** Groups above "Ẩn"; a missing group is hidden. */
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

/** A grant as the plugin stores it; only the parts this module reads or writes. */
export interface StoredGrant {
  readonly resource: { readonly type: string; readonly id: string };
  readonly actions: readonly {
    readonly action: string;
    readonly policy?: unknown;
  }[];
}

export class MatrixError extends Error {
  constructor(
    readonly typeKey: string | undefined,
    message: string,
  ) {
    super(message);
    this.name = 'MatrixError';
  }
}

const SCOPE_ORDER: readonly DataScopeValue[] = [
  DATA_SCOPES.personal,
  DATA_SCOPES.unit,
  DATA_SCOPES.all,
];
const SCOPE_VALUES = new Set<string>(SCOPE_ORDER);

/** The wider of two scopes: "Tất cả" over "Cùng đơn vị" over "Cá nhân" (data-scope.md, nhiều vai trò). */
export function widerScope(
  a: DataScopeValue | null,
  b: DataScopeValue | null,
): DataScopeValue | null {
  if (!a) return b;
  if (!b) return a;
  return SCOPE_ORDER.indexOf(a) >= SCOPE_ORDER.indexOf(b) ? a : b;
}

export function scopeOptionsOf(type: DocumentType): readonly DataScopeValue[] {
  return type.kind === 'catalog'
    ? [DATA_SCOPES.all, DATA_SCOPES.personal]
    : [DATA_SCOPES.all, DATA_SCOPES.unit, DATA_SCOPES.personal];
}

/** Ordinary (non-group) action names of a type, in page order. */
export function plainActionsOf(type: DocumentType): readonly string[] {
  return type.actionNames.filter((name) => !name.startsWith('group.'));
}

const isDocumentGrant = (grant: StoredGrant) =>
  grant.resource.type === 'composite' && grant.resource.id.startsWith('doc.');

/** The record access key of a stored scope value: the key itself, or a selection `{type:'recordAccess', key, params}`. */
function scopeKeyOf(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  const selection = value as { type?: unknown; key?: unknown } | null;
  return selection &&
    typeof selection === 'object' &&
    selection.type === 'recordAccess' &&
    typeof selection.key === 'string'
    ? selection.key
    : undefined;
}

function scopeOfPolicy(policy: unknown): DataScopeValue | null {
  const scopes = (policy as { scopes?: Record<string, unknown> } | undefined)
    ?.scopes;
  const key = scopeKeyOf(scopes?.[RECORDS_SCOPE]);
  return key && SCOPE_VALUES.has(key) ? (key as DataScopeValue) : null;
}

/**
 * The stored value of a scope for `role`: "Cùng đơn vị" names the role (`unitScopeSelection`), so its resolver can
 * apply the role's "tại đơn vị" limits; the other two stay plain keys.
 */
function scopeValueFor(scope: DataScopeValue, role: string): unknown {
  return scope === DATA_SCOPES.unit ? unitScopeSelection(role) : scope;
}

/**
 * The role a "Cùng đơn vị" of one document action names (`params.role`), exactly as the record access resolver reads
 * it (server/documents/access.ts): its "tại đơn vị" limits apply to that action. Undefined when the action has no
 * "Cùng đơn vị" or it names no role (saved through the authorization plugin's own routes): then no limit applies.
 */
export function unitScopeRoleOf(
  grants: readonly StoredGrant[],
  compositeId: string,
  action: string,
): string | undefined {
  for (const grant of grants) {
    if (!isDocumentGrant(grant) || grant.resource.id !== compositeId) continue;
    for (const item of grant.actions) {
      if (item.action !== action) continue;
      const value = (
        item.policy as { scopes?: Record<string, unknown> } | undefined
      )?.scopes?.[RECORDS_SCOPE];
      if (scopeKeyOf(value) !== DATA_SCOPES.unit) continue;
      if (typeof value === 'object' && value)
        return roleOfUnitScope((value as { params?: unknown }).params);
    }
  }
  return undefined;
}

/** Whether every "Cùng đơn vị" of a role names `role`, so its "tại đơn vị" limits apply to all it sees by unit. */
export function unitScopesNameRole(
  grants: readonly StoredGrant[],
  role: string,
): boolean {
  return !bindUnitScopes(grants, role).changed;
}

/** Whether any action of a role's document grants uses "Cùng đơn vị": only then can "tại đơn vị" change anything. */
export function usesUnitScope(grants: readonly StoredGrant[]): boolean {
  return grants.some(
    (grant) =>
      isDocumentGrant(grant) &&
      grant.actions.some(
        (item) => scopeOfPolicy(item.policy) === DATA_SCOPES.unit,
      ),
  );
}

/**
 * The grants with every "Cùng đơn vị" naming `role`, and whether anything changed. For a copied role (its grants name
 * the source role) and for grants saved before roles were named (plain `erp.unit`), so "tại đơn vị" applies to them.
 */
export function bindUnitScopes(
  grants: readonly StoredGrant[],
  role: string,
): { grants: StoredGrant[]; changed: boolean } {
  let changed = false;
  const result = grants.map((grant) => {
    if (!isDocumentGrant(grant)) return grant;
    return {
      ...grant,
      actions: grant.actions.map((item) => {
        const scopes = (
          item.policy as { scopes?: Record<string, unknown> } | undefined
        )?.scopes;
        const value = scopes?.[RECORDS_SCOPE];
        if (scopeKeyOf(value) !== DATA_SCOPES.unit) return item;
        const current =
          typeof value === 'object' && value
            ? roleOfUnitScope((value as { params?: unknown }).params)
            : undefined;
        if (current === role) return item;
        changed = true;
        return {
          ...item,
          policy: {
            ...(item.policy as object),
            scopes: { ...scopes, [RECORDS_SCOPE]: unitScopeSelection(role) },
          },
        };
      }),
    };
  });
  return { grants: result, changed };
}

/** Reads one type's access out of its composite grant. Mixed scopes (written elsewhere) read as the widest. */
export function accessFromGrant(
  type: DocumentType,
  grant: StoredGrant | undefined,
): TypeAccess {
  const known = new Set(plainActionsOf(type));
  const actions: string[] = [];
  const groups: Record<string, GroupLevel> = {};
  let scope: DataScopeValue | null = null;
  for (const item of grant?.actions ?? []) {
    const group = /^group\.([^.]+)\.(view|edit)$/u.exec(item.action);
    if (group) {
      const [, key, level] = group as unknown as [string, string, GroupLevel];
      if (type.fieldGroups.some((g) => g.key === key))
        groups[key] = groups[key] === 'edit' ? 'edit' : level;
      continue;
    }
    if (!known.has(item.action)) continue;
    actions.push(item.action);
    if (item.action !== 'create')
      scope = widerScope(
        scope,
        scopeOfPolicy(item.policy) ?? DATA_SCOPES.personal,
      );
  }
  const order = plainActionsOf(type);
  return {
    actions: [...new Set(actions)].sort(
      (a, b) => order.indexOf(a) - order.indexOf(b),
    ),
    scope,
    groups,
  };
}

/**
 * Checks one type's access against the page's relations (permissions.md, "Tự giữ đúng quan hệ"): any action needs
 * Xem, Nhân bản and Nhập need Tạo, a group needs Xem, a scope must be one the type offers. Returns the normalized
 * value; throws {@link MatrixError} on what the page would never send.
 */
export function normalizeAccess(
  type: DocumentType,
  access: TypeAccess,
): TypeAccess {
  const order = plainActionsOf(type);
  const actions = [...new Set(access.actions)];
  for (const action of actions)
    if (!order.includes(action))
      throw new MatrixError(type.key, `${type.key} has no action ${action}.`);
  if (actions.length && !actions.includes('view'))
    throw new MatrixError(type.key, `Every action on ${type.key} needs view.`);
  for (const dependent of ['duplicate', 'import'])
    if (actions.includes(dependent) && !actions.includes('create'))
      throw new MatrixError(
        type.key,
        `${dependent} on ${type.key} needs create.`,
      );
  const scoped = actions.some((action) => action !== 'create');
  let scope = access.scope;
  if (!scoped) scope = null;
  else if (!scope) scope = DATA_SCOPES.personal;
  if (scope && !scopeOptionsOf(type).includes(scope))
    throw new MatrixError(type.key, `${type.key} has no scope ${scope}.`);
  const groups: Record<string, GroupLevel> = {};
  for (const [key, level] of Object.entries(access.groups)) {
    if (!type.fieldGroups.some((group) => group.key === key))
      throw new MatrixError(type.key, `${type.key} has no group ${key}.`);
    if (level !== 'view' && level !== 'edit')
      throw new MatrixError(type.key, `Group level ${String(level)}.`);
    if (!actions.includes('view'))
      throw new MatrixError(
        type.key,
        `Group ${key} of ${type.key} needs view.`,
      );
    groups[key] = level;
  }
  return {
    actions: actions.sort((a, b) => order.indexOf(a) - order.indexOf(b)),
    scope,
    groups,
  };
}

/** The composite grant of one type, or undefined for "Không". Group actions carry "Tất cả": the record scope is Xem's. */
export function grantOfAccess(
  type: DocumentType,
  access: TypeAccess,
  role: string,
): StoredGrant | undefined {
  if (!access.actions.length) return undefined;
  return {
    resource: { type: 'composite', id: type.compositeId },
    actions: [
      ...access.actions.map((action) => ({
        action,
        policy: {
          type: 'composite',
          scopes:
            action === 'create' || !access.scope
              ? {}
              : { [RECORDS_SCOPE]: scopeValueFor(access.scope, role) },
        },
      })),
      ...Object.entries(access.groups).map(([key, level]) => ({
        action: `group.${key}.${level}`,
        policy: {
          type: 'composite',
          scopes: { [RECORDS_SCOPE]: DATA_SCOPES.all },
        },
      })),
    ],
  };
}

/** A grant with no policy on any action: an administration checkbox rather than a business permission. */
const isPlainGrant = (grant: StoredGrant) =>
  grant.actions.every(
    (item) =>
      item.policy === undefined ||
      item.policy === null ||
      (typeof item.policy === 'object' &&
        Object.keys(item.policy).length === 0),
  );

export function matrixFromGrants(
  types: readonly DocumentType[],
  grants: readonly StoredGrant[],
): RoleMatrix {
  const documents: Record<string, TypeAccess> = {};
  for (const type of types)
    documents[type.key] = accessFromGrant(
      type,
      grants.find(
        (grant) =>
          grant.resource.type === 'composite' &&
          grant.resource.id === type.compositeId,
      ),
    );
  return {
    documents,
    admin: grants
      .filter((grant) => !isDocumentGrant(grant) && isPlainGrant(grant))
      .map((grant) => ({
        resource: { type: grant.resource.type, id: grant.resource.id },
        actions: [...new Set(grant.actions.map((item) => item.action))],
      })),
  };
}

/**
 * The grants to store for a matrix. Types the matrix leaves out and grants this page does not own (a grant of an
 * unregistered `doc.*`, or any grant carrying a policy outside the documents) are kept exactly as they were.
 */
export function grantsOfMatrix(
  types: readonly DocumentType[],
  matrix: RoleMatrix,
  current: readonly StoredGrant[],
  /** The role these grants belong to; "Cùng đơn vị" names it. */
  role: string,
): StoredGrant[] {
  const byComposite = new Map(types.map((type) => [type.compositeId, type]));
  const typed = new Map(types.map((type) => [type.key, type]));
  for (const key of Object.keys(matrix.documents))
    if (!typed.has(key)) throw new MatrixError(key, `No document type ${key}.`);
  const result: StoredGrant[] = [];
  for (const grant of current) {
    if (isDocumentGrant(grant)) {
      const type = byComposite.get(grant.resource.id);
      if (!type || !(type.key in matrix.documents)) result.push(grant);
      continue;
    }
    if (!isPlainGrant(grant)) result.push(grant);
  }
  for (const [key, access] of Object.entries(matrix.documents)) {
    const type = typed.get(key)!;
    const grant = grantOfAccess(type, normalizeAccess(type, access), role);
    if (grant) result.push(grant);
  }
  const seen = new Set<string>();
  for (const item of matrix.admin) {
    const id = `${item.resource.type}:${item.resource.id}`;
    if (seen.has(id) || !item.actions.length) continue;
    if (isDocumentGrant({ resource: item.resource, actions: [] }))
      throw new MatrixError(undefined, 'Documents belong in documents.');
    seen.add(id);
    result.push({
      resource: { type: item.resource.type, id: item.resource.id },
      actions: [...new Set(item.actions)].map((action) => ({ action })),
    });
  }
  return result;
}

export interface TypeChange {
  readonly type: string;
  readonly before: TypeAccess;
  readonly after: TypeAccess;
}

export interface AdminChange {
  readonly resource: { readonly type: string; readonly id: string };
  readonly before: readonly string[];
  readonly after: readonly string[];
}

const sameAccess = (a: TypeAccess, b: TypeAccess) =>
  a.scope === b.scope &&
  a.actions.join() === b.actions.join() &&
  JSON.stringify(Object.entries(a.groups).sort()) ===
    JSON.stringify(Object.entries(b.groups).sort());

/** What changed between two matrices, old → new, for the permission trail (permissions.md, mục 7). */
export function diffMatrix(
  before: RoleMatrix,
  after: RoleMatrix,
): { documents: TypeChange[]; admin: AdminChange[] } {
  const empty: TypeAccess = { actions: [], scope: null, groups: {} };
  const documents: TypeChange[] = [];
  for (const key of new Set([
    ...Object.keys(before.documents),
    ...Object.keys(after.documents),
  ])) {
    const from = before.documents[key] ?? empty;
    const to = after.documents[key] ?? empty;
    if (!sameAccess(from, to))
      documents.push({ type: key, before: from, after: to });
  }
  const admin: AdminChange[] = [];
  const keyOf = (item: AdminAccess) =>
    `${item.resource.type}:${item.resource.id}`;
  const beforeAdmin = new Map(before.admin.map((item) => [keyOf(item), item]));
  const afterAdmin = new Map(after.admin.map((item) => [keyOf(item), item]));
  for (const key of new Set([...beforeAdmin.keys(), ...afterAdmin.keys()])) {
    const from = [...(beforeAdmin.get(key)?.actions ?? [])].sort();
    const to = [...(afterAdmin.get(key)?.actions ?? [])].sort();
    if (from.join() !== to.join())
      admin.push({
        resource: (afterAdmin.get(key) ?? beforeAdmin.get(key))!.resource,
        before: from,
        after: to,
      });
  }
  return { documents, admin };
}

/**
 * The grants of a role with one type replaced by `access` and every other grant kept exactly as it was ("Theo module",
 * roles-page-ui.md mục 7). Checks the access like a whole matrix save; throws {@link MatrixError}.
 */
export function replaceTypeGrant(
  type: DocumentType,
  access: TypeAccess,
  current: readonly StoredGrant[],
  role: string,
): StoredGrant[] {
  const result = current.filter(
    (grant) =>
      !(isDocumentGrant(grant) && grant.resource.id === type.compositeId),
  );
  const grant = grantOfAccess(type, normalizeAccess(type, access), role);
  if (grant) result.push(grant);
  return result;
}

/**
 * The grants of a role with the plain grant on one administration resource replaced by `actions`; grants carrying a
 * policy and every other resource stay as they were, as a whole matrix save keeps them.
 */
export function replaceAdminGrant(
  resource: { readonly type: string; readonly id: string },
  actions: readonly string[],
  current: readonly StoredGrant[],
): StoredGrant[] {
  if (isDocumentGrant({ resource, actions: [] }))
    throw new MatrixError(undefined, 'Documents belong in documents.');
  const result = current.filter(
    (grant) =>
      !(
        grant.resource.type === resource.type &&
        grant.resource.id === resource.id &&
        isPlainGrant(grant)
      ),
  );
  const names = [...new Set(actions)];
  if (names.length)
    result.push({
      resource: { type: resource.type, id: resource.id },
      actions: names.map((action) => ({ action })),
    });
  return result;
}

/** The actions a role holds on one administration resource, from its plain grants. */
export function adminActionsOf(
  grants: readonly StoredGrant[],
  resource: { readonly type: string; readonly id: string },
): string[] {
  const actions = new Set<string>();
  for (const grant of grants)
    if (
      grant.resource.type === resource.type &&
      grant.resource.id === resource.id &&
      !isDocumentGrant(grant) &&
      isPlainGrant(grant)
    )
      for (const item of grant.actions) actions.add(item.action);
  return [...actions];
}

/** The module of "Theo module": a document type or catalog by key, or one administration resource. */
export type ModuleRef =
  | { readonly type: string }
  | { readonly resource: { readonly type: string; readonly id: string } };

/** One role's row of "Theo module". */
export interface ModuleRoleAccess {
  readonly key: string;
  readonly title: string | { key: string; ns?: string } | undefined;
  readonly tone: string | null;
  readonly revision: string | null;
  readonly recipientCount: number;
  readonly unrestricted: boolean;
  /** The viewer's right aside: false for a protected or unrestricted role. */
  readonly editable: boolean;
  /** The type's access, or the actions held on the administration resource. */
  readonly access: TypeAccess | { readonly actions: readonly string[] };
}

export interface ModuleAccessView {
  readonly module: ModuleRef;
  readonly roles: readonly ModuleRoleAccess[];
}
