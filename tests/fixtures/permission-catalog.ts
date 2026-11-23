/**
 * A large fake permission catalog for the matrix tests (docs/design/roles-page-ui.md, mục 6): 50 modules like the
 * prototype's, 37 business ones in 6 subsystems (4 to 8 each, documents and catalogs) with 3 to 13 actions, 16 with own
 * actions, 17 with information groups, and 13 administration items with 1 to 10 actions. The site itself has no
 * document type yet, so the matrix must work from whatever the server sends; this is the "big" end of that range.
 * Titles are plain text: the matrix translates a title with itself as the default.
 */
import type { AdminItem } from '../../client/pages/settings/permissions/admin-item.js';
import type {
  Catalog,
  CatalogType,
  DataScope,
  RoleMatrix,
} from '../../client/pages/settings/permissions/model.js';

const STANDARD = [
  'view',
  'print',
  'create',
  'update',
  'submit',
  'duplicate',
  'changeOwner',
  'delete',
  'cancel',
  'export',
  'import',
] as const;
const RISKY = new Set(['delete', 'cancel', 'export', 'import']);

/** Subsystem keys in catalog order, with their titles for a test's `docs.subsystems`. */
export const FIXTURE_SUBSYSTEMS: Readonly<Record<string, string>> = {
  sales: 'Sales',
  purchasing: 'Purchasing',
  inventory: 'Inventory',
  accounting: 'Accounting',
  people: 'People',
  production: 'Production',
};

interface Spec {
  readonly title: string;
  readonly kind: 'document' | 'catalog';
  /** How many standard actions, taken in order from View. */
  readonly standard: number;
  readonly own?: readonly { name: string; title: string; highRisk?: boolean }[];
  readonly groups?: readonly {
    key: string;
    title: string;
    highRisk?: boolean;
  }[];
}

const doc = (
  title: string,
  standard: number,
  extra: Partial<Spec> = {},
): Spec => ({ title, kind: 'document', standard, ...extra });
const cat = (
  title: string,
  standard: number,
  extra: Partial<Spec> = {},
): Spec => ({ title, kind: 'catalog', standard, ...extra });
const prices = { key: 'prices', title: 'Prices', highRisk: true };
const notes = { key: 'notes', title: 'Internal notes' };
const pay = { key: 'pay', title: 'Pay and bank', highRisk: true };

const SPECS: Readonly<Record<string, readonly Spec[]>> = {
  sales: [
    doc('Quotation', 11, {
      own: [{ name: 'discount', title: 'Approve discount', highRisk: true }],
      groups: [prices, notes],
    }),
    doc('Sales order', 11, {
      own: [
        { name: 'closeOrder', title: 'Close order' },
        { name: 'reopen', title: 'Reopen', highRisk: true },
      ],
      groups: [prices],
    }),
    doc('Delivery note', 9, { groups: [notes] }),
    doc('Sales invoice', 11, {
      own: [
        { name: 'issueEInvoice', title: 'Issue e-invoice', highRisk: true },
      ],
      groups: [prices],
    }),
    doc('Sales return', 8),
    cat('Customer', 6, { groups: [notes] }),
    cat('Price list', 5, { groups: [prices] }),
    cat('Sales region', 3),
  ],
  purchasing: [
    doc('Purchase request', 7, {
      own: [{ name: 'merge', title: 'Merge requests' }],
    }),
    doc('Purchase order', 11, { groups: [prices] }),
    doc('Goods receipt', 9, { own: [{ name: 'qc', title: 'Quality check' }] }),
    doc('Purchase invoice', 10, { groups: [prices] }),
    doc('Supplier return', 6),
    cat('Supplier', 6, { groups: [pay] }),
    cat('Supplier price', 4, { groups: [prices] }),
  ],
  inventory: [
    doc('Stock transfer', 9),
    doc('Stock count', 8, {
      own: [{ name: 'adjust', title: 'Post adjustment', highRisk: true }],
    }),
    doc('Stock issue', 9, { own: [{ name: 'lock', title: 'Lock period' }] }),
    cat('Item', 6, { groups: [prices] }),
    cat('Warehouse', 3),
    cat('Unit of measure', 3),
  ],
  accounting: [
    doc('Journal entry', 11, {
      own: [
        { name: 'post', title: 'Post', highRisk: true },
        { name: 'unpost', title: 'Unpost', highRisk: true },
      ],
    }),
    doc('Payment', 10, { groups: [pay] }),
    doc('Receipt', 10, { own: [{ name: 'reconcile', title: 'Reconcile' }] }),
    doc('Expense claim', 7, { groups: [notes] }),
    cat('Account', 5),
    cat('Cost centre', 3),
  ],
  people: [
    doc('Leave request', 5, {
      own: [{ name: 'approveLeave', title: 'Grant leave' }],
    }),
    doc('Overtime', 5),
    doc('Payslip', 9, {
      own: [{ name: 'release', title: 'Release payslips', highRisk: true }],
      groups: [pay],
    }),
    cat('Employee', 6, { groups: [pay, notes] }),
    cat('Position', 3),
  ],
  production: [
    doc('Work order', 11, {
      own: [{ name: 'start', title: 'Start' }],
      groups: [notes],
    }),
    doc('Material issue', 8),
    doc('Production report', 6, { own: [{ name: 'finish', title: 'Finish' }] }),
    cat('Bill of materials', 6, { groups: [prices] }),
    cat('Routing', 4),
  ],
};

const ALL_SCOPES: readonly DataScope[] = [
  'erp.all',
  'erp.unit',
  'erp.personal',
];
const CATALOG_SCOPES: readonly DataScope[] = ['erp.all', 'erp.personal'];

function typeOf(subsystem: string, spec: Spec, index: number): CatalogType {
  return {
    key: `${subsystem}${index + 1}`,
    title: spec.title,
    kind: spec.kind,
    subsystem,
    actions: [
      ...STANDARD.slice(0, spec.standard).map((name) => ({
        name,
        standard: true,
        highRisk: RISKY.has(name),
      })),
      ...(spec.own ?? []).map((action) => ({
        name: action.name,
        title: action.title,
        standard: false,
        highRisk: Boolean(action.highRisk),
      })),
    ],
    groups: (spec.groups ?? []).map((group) => ({
      key: group.key,
      title: group.title,
      highRisk: Boolean(group.highRisk),
    })),
    scopes: spec.kind === 'document' ? ALL_SCOPES : CATALOG_SCOPES,
  };
}

export const BIG_CATALOG: Catalog = {
  types: Object.entries(SPECS).flatMap(([subsystem, specs]) =>
    specs.map((spec, index) => typeOf(subsystem, spec, index)),
  ),
  highRiskActions: [...RISKY],
};

const crud = (...names: string[]) =>
  names.map((name) => ({
    name,
    title: name[0]!.toUpperCase() + name.slice(1),
  }));

/** 13 administration items in 3 sections, 1 to 10 actions each. */
export const BIG_ADMIN_ITEMS: readonly AdminItem[] = [
  [
    'Accounts',
    'users',
    'Users',
    crud(
      'read',
      'create',
      'update',
      'delete',
      'export',
      'invite',
      'disable',
      'resetPassword',
      'impersonate',
      'assign',
    ),
  ],
  ['Accounts', 'roles', 'Roles', crud('read', 'create', 'update', 'delete')],
  [
    'Accounts',
    'organization',
    'Organization',
    crud('read', 'create', 'update', 'delete', 'move'),
  ],
  ['Accounts', 'apiKeys', 'API keys', crud('read', 'create', 'delete')],
  ['Records', 'audit', 'Audit trail', crud('read', 'export')],
  ['Records', 'permissionLog', 'Permission history', crud('read')],
  ['Records', 'excel', 'Excel history', crud('read', 'undo')],
  ['Settings', 'numbering', 'Document numbering', crud('read', 'update')],
  [
    'Settings',
    'process',
    'Document process',
    crud('read', 'update', 'publish'),
  ],
  [
    'Settings',
    'notifications',
    'Notifications',
    crud('read', 'update', 'test'),
  ],
  ['Settings', 'jobs', 'Background jobs', crud('read', 'retry', 'cancel')],
  ['Settings', 'files', 'File storage', crud('read', 'update')],
  [
    'Settings',
    'mail',
    'Mail accounts',
    crud('read', 'create', 'update', 'delete', 'sync'),
  ],
].map(([section, id, title, actions]) => ({
  section: section as string,
  resource: { type: 'settings', id: `erp.${id as string}` },
  title: title as string,
  actions: actions as AdminItem['actions'],
}));

/** The site today: no document type, only the administration items. */
export const EMPTY_CATALOG: Catalog = {
  types: [],
  highRiskActions: [...RISKY],
};

/** A role's matrix on the big catalog: View on every module of the first subsystems, more on a few. */
export function bigMatrix(): RoleMatrix {
  const documents: Record<string, RoleMatrix['documents'][string]> = {};
  for (const type of BIG_CATALOG.types) {
    if (type.subsystem !== 'sales' && type.subsystem !== 'purchasing') continue;
    documents[type.key] = {
      actions:
        type.key === 'sales2'
          ? ['view', 'print', 'create', 'update', 'submit', 'delete']
          : ['view'],
      scope: type.kind === 'document' ? 'erp.unit' : 'erp.all',
      groups: type.key === 'sales1' ? { prices: 'view' } : {},
    };
  }
  return {
    documents,
    admin: [
      { resource: { type: 'settings', id: 'erp.audit' }, actions: ['read'] },
    ],
  };
}

/**
 * Every plain title above, keyed by itself: a test's namespace adds these so strict translation lookups find them, as
 * the application's locale files hold the real catalog's keys.
 */
export const FIXTURE_TEXTS: Readonly<Record<string, string>> =
  Object.fromEntries(
    [
      ...BIG_CATALOG.types.flatMap((type) => [
        type.title,
        ...type.actions.flatMap((action) =>
          action.title ? [action.title] : [],
        ),
        ...type.groups.map((group) => group.title),
      ]),
      ...BIG_ADMIN_ITEMS.flatMap((item) => [
        item.section as string,
        item.title as string,
        ...item.actions.map((action) => action.title as string),
      ]),
    ].map((text) => [text, text]),
  );
