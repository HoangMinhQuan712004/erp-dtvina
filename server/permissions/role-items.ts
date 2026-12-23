/**
 * "Cài đặt hệ thống" of the role page (short edition): each row is Không, Xem or Sửa over the administration rights and
 * shared catalogs it names (storage/ui-workflow/qt-bo-o/de-bai-vai-tro.md). Like a subsystem's level, a row is not
 * stored: it is read from the grants, and grants that are neither read as `custom`. A right no row names is never
 * touched.
 */
import { DATA_SCOPES } from '../documents/access.js';
import type { DocumentType } from '../documents/registry.js';
import {
  accessFromGrant,
  adminActionsOf,
  grantOfAccess,
  plainActionsOf,
  replaceAdminGrant,
  type StoredGrant,
} from './matrix.js';

export const ITEM_LEVELS = ['none', 'view', 'edit'] as const;
export type ItemLevel = (typeof ITEM_LEVELS)[number];

interface Right {
  readonly type: string;
  readonly id: string;
  /** Held at "Xem". A row where no right has any is Không or Sửa only. */
  readonly view: readonly string[];
  /** Held at "Sửa": everything the row manages on this resource; other actions of it are left as they are. */
  readonly edit: readonly string[];
}

interface Item {
  readonly rights: readonly Right[];
  /** Shared catalogs, read for the whole company. */
  readonly catalogs?: readonly string[];
}

const setting = (
  id: string,
  view: readonly string[],
  write: readonly string[] = [],
): Right => ({ type: 'settings', id, view, edit: [...view, ...write] });

const only = (id: string, edit: readonly string[]): Right => ({
  type: 'settings',
  id,
  view: [],
  edit,
});

const read = (id: string, ...write: string[]) => setting(id, ['read'], write);

const USER_WRITES = [
  'create',
  'update',
  'delete',
  'reset-password',
  'revoke-session',
  'set-status',
];

/** The report and settings rows under a subsystem's types ("Báo cáo và thiết lập"). */
export const SUBSYSTEM_ITEM_KEYS = [
  'salesReports',
  'salesSettings',
  'purchasingReports',
  'purchasingSettings',
  'reconcile',
  'unreconcile',
  'stockLedger',
  'stockSettings',
  'warehouseTypes',
  'manufacturingSettings',
  'assetsReports',
] as const;

export const ITEM_KEYS = [
  ...SUBSYSTEM_ITEM_KEYS,
  'company',
  'features',
  'organization',
  'users',
  'roles',
  'approvals',
  'numbering',
  'printing',
  'notifications',
  'audit',
  'agents',
  'system',
  'personalKeys',
  'catalogs',
  'assistant',
] as const;
export type ItemKey = (typeof ITEM_KEYS)[number];

const report = (id: string): Item => ({
  rights: [setting(id, ['view'])],
});

export const ROLE_ITEMS: Readonly<Record<ItemKey, Item>> = {
  salesReports: report('sales.reports'),
  salesSettings: { rights: [read('sales.settings', 'update')] },
  purchasingReports: report('purchasing.reports'),
  purchasingSettings: { rights: [read('purchasing.settings', 'update')] },
  reconcile: { rights: [only('purchasing.reconciliation', ['reconcile'])] },
  unreconcile: { rights: [only('purchasing.reconciliation', ['unreconcile'])] },
  stockLedger: { rights: [read('stock.ledger')] },
  // Part of the "Danh sách kho" row, beside the warehouse type.
  warehouseTypes: {
    rights: [read('stock.warehouseTypes', 'create', 'update')],
  },
  stockSettings: {
    rights: [
      read('stock.settings', 'update'),
      read('stock.closing', 'create', 'update'),
      read('stock.repost', 'update'),
      read('stock.standardCosts', 'create', 'update', 'delete'),
    ],
    catalogs: ['stockEntryType'],
  },
  manufacturingSettings: {
    rights: [read('manufacturing.settings', 'update')],
  },
  assetsReports: report('assets.reports'),
  company: {
    rights: [
      read('erp.companyType', 'update'),
      read('erp.systemSettings', 'update'),
    ],
  },
  features: { rights: [read('erp.features', 'update')] },
  organization: { rights: [read('org.units', 'update')] },
  users: {
    rights: [
      {
        type: 'user',
        id: '*',
        view: ['read'],
        edit: ['read', ...USER_WRITES],
      },
    ],
  },
  roles: {
    rights: [
      read('authorization.permission-sets', 'create', 'update', 'delete', 'assign'),
      read('erp.permissionLog'),
      { type: 'user', id: '*', view: [], edit: ['assign-role'] },
    ],
  },
  approvals: {
    rights: [
      read(
        'process',
        'parameters',
        'approvalFlows',
        'delegations',
        'assignment',
      ),
    ],
  },
  numbering: { rights: [read('numbering.series', 'update')] },
  printing: { rights: [only('erp.print', ['manage'])] },
  notifications: {
    rights: [
      read('notification', 'manage'),
      read('notification.settings', 'update', 'test'),
    ],
  },
  audit: { rights: [read('audit.events', 'export')] },
  agents: {
    rights: [
      read('agents.agents', 'manage'),
      read('agents.services', 'manage'),
      read('agents.runners', 'manage'),
      read('agents.skills', 'manage'),
      read('agents.prices', 'manage'),
      { type: 'agents', id: 'agents.agents', view: [], edit: ['edit.all'] },
    ],
  },
  system: {
    rights: [
      read('jobs.backend', 'retry'),
      read('erp.excel', 'undo', 'update'),
      setting('file-storage', ['check']),
      read('audit.retention', 'update'),
      read('scheduler.schedules', 'manage'),
      read('foundation.plugins'),
      read('apiKeys', 'manage'),
      read('authentication.settings'),
    ],
  },
  personalKeys: { rights: [only('personalApiKeys', ['create'])] },
  catalogs: {
    rights: [],
    catalogs: [
      'paymentTerm',
      'paymentTermsTemplate',
      'salesTaxesAndChargesTemplate',
      'purchaseTaxesAndChargesTemplate',
      'itemTaxTemplate',
      'letterHead',
      'termsAndConditions',
      'country',
      'language',
    ],
  },
  assistant: { rights: [only('erp.assistant', ['use'])] },
};

/** What of the application is switched off: its permission items and its types. */
export interface ClosedRights {
  readonly permissions: ReadonlySet<string>;
  readonly types: ReadonlySet<string>;
}

const NOTHING_CLOSED: ClosedRights = {
  permissions: new Set(),
  types: new Set(),
};

const openParts = (
  item: Item,
  list: readonly DocumentType[],
  closed: ClosedRights,
) => ({
  rights: item.rights.filter(
    (right) =>
      !(right.type === 'settings' && closed.permissions.has(right.id)),
  ),
  catalogs: (item.catalogs ?? []).flatMap((key) => {
    const type = list.find((entry) => entry.key === key);
    return type && !closed.types.has(key) ? [type] : [];
  }),
});

const actionsHeld = (type: DocumentType, grants: readonly StoredGrant[]) =>
  accessFromGrant(
    type,
    grants.find((grant) => grant.resource.id === type.compositeId),
  ).actions;

export interface ItemState {
  readonly level: ItemLevel | 'custom';
  /** The levels this row can be set to. */
  readonly levels: readonly ItemLevel[];
}

/**
 * Each row with anything open. `floor` is what the subsystem levels give a catalog, which a row at "Không" does not
 * take away.
 */
export function deriveItems(
  list: readonly DocumentType[],
  grants: readonly StoredGrant[],
  floor: (type: DocumentType) => readonly string[],
  closed: ClosedRights = NOTHING_CLOSED,
): Partial<Record<ItemKey, ItemState>> {
  const result: Partial<Record<ItemKey, ItemState>> = {};
  for (const key of ITEM_KEYS) {
    const { rights, catalogs } = openParts(ROLE_ITEMS[key], list, closed);
    if (!rights.length && !catalogs.length) continue;
    const viewable =
      rights.some((right) => right.view.length) || catalogs.length > 0;
    const writable =
      catalogs.length > 0 ||
      rights.some((right) => right.edit.length > right.view.length);
    const levels: ItemLevel[] = [
      'none',
      ...(viewable ? (['view'] as const) : []),
      ...(writable ? (['edit'] as const) : []),
    ];
    const is = (level: ItemLevel) =>
      rights.every((right) => {
        const held = adminActionsOf(grants, right).filter((action) =>
          right.edit.includes(action),
        );
        const wanted = level === 'none' ? [] : right[level];
        return (
          held.length === wanted.length &&
          wanted.every((action) => held.includes(action))
        );
      }) &&
      catalogs.every((type) => {
        const held = actionsHeld(type, grants);
        if (level === 'edit')
          return plainActionsOf(type).every((action) => held.includes(action));
        const wanted = new Set([
          ...floor(type),
          ...(level === 'view' ? ['view'] : []),
        ]);
        return (
          held.length === wanted.size &&
          held.every((action) => wanted.has(action))
        );
      });
    result[key] = {
      level: levels.find(is) ?? 'custom',
      levels,
    };
  }
  return result;
}

/** The grants with each row named set to its level. */
export function applyItems(
  list: readonly DocumentType[],
  grants: readonly StoredGrant[],
  change: Partial<Record<ItemKey, ItemLevel>>,
  floor: (type: DocumentType) => readonly string[],
  role: string,
  closed: ClosedRights = NOTHING_CLOSED,
): StoredGrant[] {
  let next = [...grants];
  for (const key of ITEM_KEYS) {
    const level = change[key];
    if (!level) continue;
    const { rights, catalogs } = openParts(ROLE_ITEMS[key], list, closed);
    for (const right of rights) {
      const kept = adminActionsOf(next, right).filter(
        (action) => !right.edit.includes(action),
      );
      next = replaceAdminGrant(
        right,
        [...kept, ...(level === 'none' ? [] : right[level])],
        next,
      );
    }
    for (const type of catalogs) {
      const actions =
        level === 'edit'
          ? [...plainActionsOf(type)]
          : [...new Set([...floor(type), ...(level === 'view' ? ['view'] : [])])];
      const grant = actions.length
        ? grantOfAccess(
            type,
            { actions, scope: DATA_SCOPES.all, groups: {} },
            role,
          )
        : undefined;
      next = next.filter((item) => item.resource.id !== type.compositeId);
      if (grant) next.push(grant);
    }
  }
  return next;
}
