import { foldSearchText, searchWords } from '#lib/search-text';

import type { AdminItem } from '../data.js';
import {
  EMPTY_ACCESS,
  lockedReason,
  normalize,
  sameAccess,
  toggleAction,
  type Catalog,
  type CatalogType,
  type DataScope,
  type GroupLevel,
  type RoleMatrix,
  type TypeAccess,
} from '../model.js';

/**
 * The permission matrix as the Quyền tab draws it (docs/design/roles-page-ui.md, mục 6): every document type, catalog
 * and administration item is one "module" with its actions split into the eleven shared columns and its own actions,
 * whatever the catalog holds. Pure functions only; the components keep no rule of their own.
 */

export type ColumnGroup = 'read' | 'entry' | 'risk';
export type ColumnKey =
  | 'view'
  | 'print'
  | 'create'
  | 'update'
  | 'submit'
  | 'duplicate'
  | 'changeOwner'
  | 'delete'
  | 'cancel'
  | 'export'
  | 'import';

/** The shared columns in their fixed order: Đọc, Nhập liệu, Rủi ro. */
export const COLUMNS: readonly { key: ColumnKey; group: ColumnGroup }[] = [
  { key: 'view', group: 'read' },
  { key: 'print', group: 'read' },
  { key: 'create', group: 'entry' },
  { key: 'update', group: 'entry' },
  { key: 'submit', group: 'entry' },
  { key: 'duplicate', group: 'entry' },
  { key: 'changeOwner', group: 'entry' },
  { key: 'delete', group: 'risk' },
  { key: 'cancel', group: 'risk' },
  { key: 'export', group: 'risk' },
  { key: 'import', group: 'risk' },
];
const COLUMN_GROUP = new Map(COLUMNS.map((column) => [column.key, column]));

/** Administration actions that mean the same as a shared column (mục 6: Xem, Tạo, Sửa, Xoá, Xuất). */
const ADMIN_COLUMN: Readonly<Record<string, ColumnKey>> = {
  read: 'view',
  view: 'view',
  create: 'create',
  update: 'update',
  delete: 'delete',
  export: 'export',
};

export type Level = 'none' | 'view' | 'entry' | 'risk' | 'full';
export const LEVELS: readonly Level[] = [
  'none',
  'view',
  'entry',
  'risk',
  'full',
];
export type Preset = 'none' | 'view' | 'entry' | 'full';
export const PRESETS: readonly Preset[] = ['none', 'view', 'entry', 'full'];

export interface ModuleAction {
  /** The stored action name. */
  readonly name: string;
  /** The shared column it sits in; undefined for an own action. */
  readonly column?: ColumnKey;
  readonly title: string;
  readonly highRisk: boolean;
}

export interface MatrixModule {
  /** `doc:<type key>` or `admin:<resource type>:<resource id>`; the `m` of the address. */
  readonly key: string;
  readonly kind: 'document' | 'catalog' | 'admin';
  readonly title: string;
  /** The section it belongs to (a subsystem, or administration). */
  readonly section: string;
  /** Administration items only: the plugin's own subsection, a heading inside the administration card. */
  readonly heading?: string;
  readonly actions: readonly ModuleAction[];
  readonly scopes: readonly DataScope[];
  readonly groups: readonly {
    readonly key: string;
    readonly title: string;
    readonly highRisk: boolean;
  }[];
  readonly type?: CatalogType;
  readonly resource?: { readonly type: string; readonly id: string };
  /** The text the search matches, folded once (no accents or case): title, section, action titles. */
  readonly haystack: string;
}

export interface MatrixSection {
  readonly key: string;
  readonly title: string;
  readonly admin: boolean;
  readonly modules: readonly MatrixModule[];
}

export interface MatrixModel {
  readonly sections: readonly MatrixSection[];
  readonly modules: readonly MatrixModule[];
  readonly byKey: ReadonlyMap<string, MatrixModule>;
  /** The shared columns some module has, in order: the grid shows only these. */
  readonly columns: readonly { key: ColumnKey; group: ColumnGroup }[];
  /** No document type or catalog is registered yet (today's application). */
  readonly noTypes: boolean;
}

export const ADMIN_SECTION = 'admin';
export const docKey = (type: string) => `doc:${type}`;
export const adminKey = (resource: { type: string; id: string }) =>
  `admin:${resource.type}:${resource.id}`;

/** A module key as the moduleAccess endpoint names it. */
export function moduleQuery(
  key: string,
): { type: string } | { resource: { type: string; id: string } } | undefined {
  if (key.startsWith('doc:')) return { type: key.slice(4) };
  if (!key.startsWith('admin:')) return undefined;
  const rest = key.slice(6);
  const split = rest.indexOf(':');
  if (split <= 0) return undefined;
  return {
    resource: { type: rest.slice(0, split), id: rest.slice(split + 1) },
  };
}

export interface Texts {
  readonly type: (title: string) => string;
  readonly action: (type: CatalogType | undefined, name: string) => string;
  readonly subsystem: (key: string) => string;
  readonly admin: string;
  readonly adminText: (value: AdminItem['title'] | undefined) => string;
}

/** Builds the modules and sections from the catalog and the administration items, in their own order. */
export function buildModel(
  catalog: Catalog,
  adminItems: readonly AdminItem[],
  texts: Texts,
): MatrixModel {
  const sections = new Map<string, MatrixModule[]>();
  const order: string[] = [];
  const push = (section: string, module: MatrixModule) => {
    const list = sections.get(section);
    if (list) list.push(module);
    else {
      sections.set(section, [module]);
      order.push(section);
    }
  };
  for (const kind of ['document', 'catalog'] as const)
    for (const type of catalog.types) {
      if (type.kind !== kind) continue;
      const section = texts.subsystem(type.subsystem);
      const actions = type.actions.map((action): ModuleAction => ({
        name: action.name,
        column:
          action.standard && COLUMN_GROUP.has(action.name as ColumnKey)
            ? (action.name as ColumnKey)
            : undefined,
        title: texts.action(type, action.name),
        highRisk: action.highRisk,
      }));
      const title = texts.type(type.title);
      push(type.subsystem, {
        key: docKey(type.key),
        kind: type.kind,
        title,
        section: type.subsystem,
        actions,
        scopes: type.scopes,
        groups: type.groups.map((group) => ({
          key: group.key,
          title: texts.type(group.title),
          highRisk: group.highRisk,
        })),
        type,
        haystack: foldSearchText(
          [title, section, ...actions.map((action) => action.title)].join(' '),
        ),
      });
    }
  // Sections keep the catalog's subsystem order, whatever kind came first.
  const subsystemOrder = [
    ...new Set(catalog.types.map((type) => type.subsystem)),
  ];
  const result: MatrixSection[] = subsystemOrder
    .filter((key) => sections.has(key))
    .map((key) => ({
      key,
      title: texts.subsystem(key),
      admin: false,
      modules: sections.get(key)!,
    }));
  const admin = adminItems.map((item): MatrixModule => {
    const title = texts.adminText(item.title);
    const actions = item.actions.map((action): ModuleAction => {
      const column = ADMIN_COLUMN[action.name];
      const group = column ? COLUMN_GROUP.get(column)?.group : undefined;
      return {
        name: action.name,
        column,
        title: texts.adminText(action.title),
        highRisk: Boolean(action.highRisk) || group === 'risk',
      };
    });
    return {
      key: adminKey(item.resource),
      kind: 'admin',
      title,
      section: ADMIN_SECTION,
      heading: texts.adminText(item.section),
      actions,
      scopes: [],
      groups: [],
      resource: item.resource,
      haystack: foldSearchText(
        [title, texts.admin, ...actions.map((action) => action.title)].join(
          ' ',
        ),
      ),
    };
  });
  if (admin.length)
    result.push({
      key: ADMIN_SECTION,
      title: texts.admin,
      admin: true,
      modules: admin,
    });
  const modules = result.flatMap((section) => section.modules);
  const present = new Set(
    modules.flatMap((module) =>
      module.actions.flatMap((action) =>
        action.column ? [action.column] : [],
      ),
    ),
  );
  return {
    sections: result,
    modules,
    byKey: new Map(modules.map((module) => [module.key, module])),
    columns: COLUMNS.filter((column) => present.has(column.key)),
    noTypes: !catalog.types.length,
  };
}

/** A draft: every module's access by module key. Unchanged modules keep their object between edits. */
export type Draft = Readonly<Record<string, TypeAccess>>;

const adminResourceKey = (resource: { type: string; id: string }) =>
  `${resource.type}:${resource.id}`;

export function draftOf(model: MatrixModel, matrix: RoleMatrix): Draft {
  const admin = new Map(
    matrix.admin.map((item) => [adminResourceKey(item.resource), item]),
  );
  const draft: Record<string, TypeAccess> = {};
  for (const module of model.modules) {
    if (module.type)
      draft[module.key] = matrix.documents[module.type.key] ?? EMPTY_ACCESS;
    else if (module.resource) {
      const held = admin.get(adminResourceKey(module.resource))?.actions ?? [];
      const names = module.actions
        .map((action) => action.name)
        .filter((name) => held.includes(name));
      draft[module.key] = names.length
        ? { actions: names, scope: null, groups: {} }
        : EMPTY_ACCESS;
    }
  }
  return draft;
}

/**
 * The matrix to save: every registered type written explicitly (a type the role never had is "Không"), the
 * administration modules from the draft, and every administration grant the matrix does not show kept as loaded.
 */
export function matrixOf(
  model: MatrixModel,
  draft: Draft,
  saved: RoleMatrix,
): RoleMatrix {
  const documents: Record<string, TypeAccess> = {};
  const shown = new Set<string>();
  const admin: { resource: { type: string; id: string }; actions: string[] }[] =
    [];
  for (const module of model.modules) {
    const access = draft[module.key] ?? EMPTY_ACCESS;
    if (module.type)
      documents[module.type.key] = normalize(module.type, access);
    else if (module.resource) {
      shown.add(adminResourceKey(module.resource));
      // The held actions the item does not list (another plugin's) stay.
      const listed = new Set(module.actions.map((action) => action.name));
      const kept =
        saved.admin
          .find(
            (item) =>
              adminResourceKey(item.resource) ===
              adminResourceKey(module.resource!),
          )
          ?.actions.filter((name) => !listed.has(name)) ?? [];
      const actions = [...new Set([...access.actions, ...kept])];
      if (actions.length)
        admin.push({
          resource: { type: module.resource.type, id: module.resource.id },
          actions,
        });
    }
  }
  return {
    documents,
    admin: [
      ...saved.admin.filter(
        (item) => !shown.has(adminResourceKey(item.resource)),
      ),
      ...admin,
    ],
  };
}

/** The names among `names` that the module does not list. */
const unlisted = (module: MatrixModule, names: readonly string[]) =>
  names.filter((name) => !module.actions.some((item) => item.name === name));

const ordered = (module: MatrixModule, names: Iterable<string>) => {
  const set = new Set(names);
  return module.actions
    .map((action) => action.name)
    .filter((name) => set.has(name));
};

/** Why an action cannot be turned on now, as a translation key; undefined when it can. */
export function lockOf(
  module: MatrixModule,
  access: TypeAccess,
  action: string,
): string | undefined {
  if (!module.type) return undefined;
  return lockedReason(access, action)
    ? 'permissionMatrix.rules.needsCreate'
    : undefined;
}

/**
 * Turns one action on or off with the relations of permissions.md: on brings Xem, off on Xem clears everything,
 * Nhân bản and Nhập need Tạo, the first scoped action takes the default scope. Administration actions are independent
 * checkboxes, as they always were.
 */
export function setAction(
  module: MatrixModule,
  access: TypeAccess,
  action: string,
  on: boolean,
): TypeAccess {
  if (!module.actions.some((item) => item.name === action)) return access;
  if (module.type) {
    if (on && lockOf(module, access, action)) return access;
    const next = toggleAction(module.type, access, action, on);
    return sameAccess(next, access) ? access : next;
  }
  const has = access.actions.includes(action);
  if (has === on) return access;
  // Held actions the item does not list (another plugin's) stay, after the listed ones.
  const actions = [
    ...ordered(
      module,
      on
        ? [...access.actions, action]
        : access.actions.filter((name) => name !== action),
    ),
    ...unlisted(module, access.actions),
  ];
  return actions.length ? { actions, scope: null, groups: {} } : EMPTY_ACCESS;
}

export function setScope(
  module: MatrixModule,
  access: TypeAccess,
  scope: DataScope,
): TypeAccess {
  if (!access.scope || !module.scopes.includes(scope)) return access;
  return access.scope === scope ? access : { ...access, scope };
}

export function setGroup(
  access: TypeAccess,
  group: string,
  level: GroupLevel | 'hidden',
): TypeAccess {
  if (!access.actions.includes('view')) return access;
  const current = access.groups[group] ?? 'hidden';
  if (current === level) return access;
  const groups = { ...access.groups };
  if (level === 'hidden') delete groups[group];
  else groups[group] = level;
  return { ...access, groups };
}

const NEXT_GROUP = { hidden: 'view', view: 'edit', edit: 'hidden' } as const;
/** Ẩn → Xem → Xem và sửa → Ẩn, the chip of the grid. */
export function cycleGroup(access: TypeAccess, group: string): TypeAccess {
  return setGroup(access, group, NEXT_GROUP[access.groups[group] ?? 'hidden']);
}

/** Đặt nhanh: Không, Chỉ xem (Xem, In), Nhập liệu (Đọc and Nhập liệu), Đầy đủ (everything, own actions too). */
export function applyPreset(
  module: MatrixModule,
  access: TypeAccess,
  preset: Preset,
): TypeAccess {
  if (preset === 'none') return access.actions.length ? EMPTY_ACCESS : access;
  const names = module.actions
    .filter((action) =>
      preset === 'full'
        ? true
        : action.column &&
          (COLUMN_GROUP.get(action.column)!.group === 'read' ||
            (preset === 'entry' &&
              COLUMN_GROUP.get(action.column)!.group === 'entry')),
    )
    .map((action) => action.name);
  let next: TypeAccess;
  if (module.type) next = normalize(module.type, { ...access, actions: names });
  else
    next = names.length
      ? { actions: names, scope: null, groups: {} }
      : EMPTY_ACCESS;
  return sameAccess(next, access) ? access : next;
}

export function isRisk(module: MatrixModule, name: string): boolean {
  return Boolean(
    module.actions.find((action) => action.name === name)?.highRisk,
  );
}

export function levelOf(module: MatrixModule, access: TypeAccess): Level {
  const held = access.actions;
  if (!held.length) return 'none';
  if (module.actions.every((action) => held.includes(action.name)))
    return 'full';
  if (held.some((name) => isRisk(module, name))) return 'risk';
  const readOnly = held.every((name) => {
    const column = module.actions.find(
      (action) => action.name === name,
    )?.column;
    return column && COLUMN_GROUP.get(column)!.group === 'read';
  });
  return readOnly ? 'view' : 'entry';
}

export interface ModuleSummary {
  readonly level: Level;
  readonly risky: number;
  readonly own: number;
}

export function summaryOf(
  module: MatrixModule,
  access: TypeAccess,
): ModuleSummary {
  return {
    level: levelOf(module, access),
    risky: access.actions.filter((name) => isRisk(module, name)).length,
    own: access.actions.filter(
      (name) => !module.actions.find((action) => action.name === name)?.column,
    ).length,
  };
}

export interface MatrixFilter {
  readonly query: string;
  readonly granted: boolean;
  readonly risk: boolean;
}

/** Search on the module, its section and its actions ("xuất" finds every module with Xuất); Đã cấp; ⚠ Rủi ro. */
export function isVisible(
  module: MatrixModule,
  access: TypeAccess,
  filter: MatrixFilter,
): boolean {
  if (filter.granted && !access.actions.length) return false;
  if (filter.risk && !access.actions.some((name) => isRisk(module, name)))
    return false;
  if (!filter.query.trim()) return true;
  // The section's title is part of the haystack already.
  return searchWords(filter.query).every((word) =>
    module.haystack.includes(word),
  );
}

export interface VisibleSection extends MatrixSection {
  /** The modules the filter keeps, in order. */
  readonly visible: readonly MatrixModule[];
}

/** Every section with the modules the filter keeps (none for a section it hides), in order. The grid keeps them all. */
export function filteredSections(
  model: MatrixModel,
  draft: Draft,
  filter: MatrixFilter,
): VisibleSection[] {
  return model.sections.map((section) => ({
    ...section,
    visible: section.modules.filter((module) =>
      isVisible(module, draft[module.key] ?? EMPTY_ACCESS, filter),
    ),
  }));
}

/** The sections the filter keeps, each with the modules it keeps. */
export function visibleSections(
  model: MatrixModel,
  draft: Draft,
  filter: MatrixFilter,
): VisibleSection[] {
  return filteredSections(model, draft, filter).filter(
    (section) => section.visible.length,
  );
}

/** Applies `change` to each module and returns the new draft (the same object when nothing changed). */
export function mapModules(
  draft: Draft,
  modules: readonly MatrixModule[],
  change: (module: MatrixModule, access: TypeAccess) => TypeAccess,
): { draft: Draft; changed: number } {
  let next: Record<string, TypeAccess> | undefined;
  let changed = 0;
  for (const module of modules) {
    const access = draft[module.key] ?? EMPTY_ACCESS;
    const after = change(module, access);
    if (after === access) continue;
    next ??= { ...draft };
    next[module.key] = after;
    changed += 1;
  }
  return { draft: next ?? draft, changed };
}

/**
 * One shared column on or off for many modules (a column, a section's row, Hàng loạt…). Turning on Nhân bản or Nhập
 * turns Tạo on first where the module has it.
 */
export function setColumn(
  draft: Draft,
  modules: readonly MatrixModule[],
  column: ColumnKey,
  on: boolean,
): { draft: Draft; changed: number } {
  return mapModules(draft, modules, (module, access) => {
    const action = module.actions.find((item) => item.column === column);
    if (!action) return access;
    let next = access;
    if (on && lockOf(module, next, action.name)) {
      const create = module.actions.find((item) => item.column === 'create');
      if (create) next = setAction(module, next, create.name, true);
    }
    return setAction(module, next, action.name, on);
  });
}

export type TriState = 'none' | 'some' | 'all';

/** How many of the modules that have the column hold it; undefined when none has it. */
export function columnState(
  draft: Draft,
  modules: readonly MatrixModule[],
  column: ColumnKey,
): TriState | undefined {
  let has = 0;
  let on = 0;
  for (const module of modules) {
    const action = module.actions.find((item) => item.column === column);
    if (!action) continue;
    has += 1;
    if ((draft[module.key] ?? EMPTY_ACCESS).actions.includes(action.name))
      on += 1;
  }
  if (!has) return undefined;
  return on === 0 ? 'none' : on === has ? 'all' : 'some';
}

/** The scope of every module with access; a catalog has no "Cùng đơn vị" and is counted as skipped. */
export function setScopes(
  draft: Draft,
  modules: readonly MatrixModule[],
  scope: DataScope,
): { draft: Draft; changed: number; skipped: number } {
  let skipped = 0;
  const result = mapModules(draft, modules, (module, access) => {
    if (!access.scope) return access;
    if (!module.scopes.includes(scope)) {
      skipped += 1;
      return access;
    }
    return setScope(module, access, scope);
  });
  return { ...result, skipped };
}

/** The one scope the modules with access share, 'mixed' when they differ, undefined when none has one. */
export function scopeState(
  draft: Draft,
  modules: readonly MatrixModule[],
): DataScope | 'mixed' | undefined {
  const scopes = new Set<DataScope>();
  for (const module of modules) {
    const scope = (draft[module.key] ?? EMPTY_ACCESS).scope;
    if (scope) scopes.add(scope);
  }
  if (!scopes.size) return undefined;
  return scopes.size === 1 ? [...scopes][0] : 'mixed';
}

/** "Sao chép từ…": adds the source role's access to the draft, never removes what the draft holds. */
export function addFrom(
  model: MatrixModel,
  draft: Draft,
  source: Draft,
): { draft: Draft; changed: number } {
  return mapModules(draft, model.modules, (module, access) => {
    const from = source[module.key] ?? EMPTY_ACCESS;
    if (!from.actions.length) return access;
    const actions = ordered(module, [...access.actions, ...from.actions]);
    if (!module.type) {
      const held = [...actions, ...unlisted(module, access.actions)];
      return held.length === access.actions.length
        ? access
        : { actions: held, scope: null, groups: {} };
    }
    const groups: Record<string, GroupLevel> = { ...access.groups };
    for (const [key, level] of Object.entries(from.groups))
      if (!groups[key] || (groups[key] === 'view' && level === 'edit'))
        groups[key] = level;
    const next = normalize(module.type, {
      actions,
      scope: access.scope ?? from.scope,
      groups,
    });
    return sameAccess(next, access) ? access : next;
  });
}

/** Keys of the modules whose access differs between the two drafts. */
export function changedModules(
  model: MatrixModel,
  saved: Draft,
  draft: Draft,
): Set<string> {
  const changed = new Set<string>();
  if (saved === draft) return changed;
  for (const module of model.modules) {
    const a = saved[module.key] ?? EMPTY_ACCESS;
    const b = draft[module.key] ?? EMPTY_ACCESS;
    if (a !== b && !sameAccess(a, b)) changed.add(module.key);
  }
  return changed;
}

export interface ModuleChange {
  readonly added: readonly string[];
  readonly removed: readonly string[];
  readonly scope?: {
    readonly from: DataScope | null;
    readonly to: DataScope | null;
  };
  readonly groups: readonly {
    readonly key: string;
    readonly from: GroupLevel | 'hidden';
    readonly to: GroupLevel | 'hidden';
  }[];
}

/** What changed in one module, for "Xem thay đổi". */
export function changeOf(
  module: MatrixModule,
  before: TypeAccess,
  after: TypeAccess,
): ModuleChange {
  return {
    added: after.actions.filter((name) => !before.actions.includes(name)),
    removed: before.actions.filter((name) => !after.actions.includes(name)),
    ...(before.scope !== after.scope
      ? { scope: { from: before.scope, to: after.scope } }
      : {}),
    groups: module.groups
      .map((group) => ({
        key: group.key,
        from: before.groups[group.key] ?? ('hidden' as const),
        to: after.groups[group.key] ?? ('hidden' as const),
      }))
      .filter((group) => group.from !== group.to),
  };
}

/** Actions held in all, and the high-risk ones among them (the create-role dialog's "N quyền, M rủi ro"). */
export function actionCounts(
  model: MatrixModel,
  draft: Draft,
): { actions: number; risky: number } {
  let actions = 0;
  let risky = 0;
  for (const module of model.modules) {
    const held = (draft[module.key] ?? EMPTY_ACCESS).actions;
    actions += held.length;
    risky += held.filter((name) => isRisk(module, name)).length;
  }
  return { actions, risky };
}

/** Counts for the toolbar: every module, those with access, those with a high-risk action. */
export function counts(
  model: MatrixModel,
  draft: Draft,
): { all: number; granted: number; risk: number; any: boolean } {
  let granted = 0;
  let risk = 0;
  for (const module of model.modules) {
    const access = draft[module.key] ?? EMPTY_ACCESS;
    if (!access.actions.length) continue;
    granted += 1;
    if (access.actions.some((name) => isRisk(module, name))) risk += 1;
  }
  return { all: model.modules.length, granted, risk, any: granted > 0 };
}
