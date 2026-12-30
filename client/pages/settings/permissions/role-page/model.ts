/**
 * The role page's draft (short edition): what was read, what the person changed, and the one body that saves it
 * (`PUT erp/permissions/roles/:key/levels`). The server's level tables are mirrored here only to preview a level
 * before it is saved (server/permissions/levels.ts).
 */

export const LEVELS = ['none', 'view', 'work', 'manage'] as const;
export type Level = (typeof LEVELS)[number];
export const SIDES = ['collect', 'pay'] as const;
export type Side = (typeof SIDES)[number];
export const SCOPES = ['erp.personal', 'erp.unit', 'erp.all'] as const;
export type Scope = (typeof SCOPES)[number];
export type ItemLevel = 'none' | 'view' | 'edit';

/** The seven columns of "Làm được gì": a payment's two sides are two of them. */
export const COLUMNS = [
  'sales',
  'purchasing',
  'stock',
  'manufacturing',
  'assets',
  'collect',
  'pay',
] as const;
export type Column = (typeof COLUMNS)[number];
export type Subsystem = Exclude<Column, Side> | 'money';
export const subsystemOf = (column: Column): Subsystem =>
  column === 'collect' || column === 'pay' ? 'money' : column;

/** The columns of "Từng loại", each with the actions it gives. */
export const TASKS = [
  { key: 'view', actions: ['view'] },
  { key: 'create', actions: ['create', 'duplicate'] },
  { key: 'update', actions: ['update'] },
  { key: 'submit', actions: ['submit'] },
  { key: 'cancel', actions: ['cancel'] },
  { key: 'delete', actions: ['delete'] },
  { key: 'stop', actions: ['pause', 'resume', 'close'] },
  { key: 'changeOwner', actions: ['changeOwner'] },
  { key: 'import', actions: ['import'] },
  { key: 'export', actions: ['export'] },
] as const;
export type Task = (typeof TASKS)[number]['key'];

/** How a level writes a type: a paper, a list added at "Làm", or a list only read below "Quản lý". */
export type ListKind = 'work' | 'addEdit' | 'view';

export interface TypeRowDef {
  readonly key: string;
  readonly types: readonly string[];
  readonly kind: ListKind;
  /** A settings row saved with it ("Danh sách kho"). */
  readonly item?: string;
}
export interface ItemRowDef {
  readonly key: string;
  /** Which column of the row each permission row answers. */
  readonly cells: Readonly<Partial<Record<Task, string>>>;
  /** Held by the level from "Xem" up. */
  readonly report?: boolean;
}
export interface Block {
  readonly documents: readonly TypeRowDef[];
  readonly lists: readonly TypeRowDef[];
  readonly items: readonly ItemRowDef[];
}

const paper = (key: string): TypeRowDef => ({
  key,
  types: [key],
  kind: 'work',
});
const list = (key: string, kind: ListKind = 'view'): TypeRowDef => ({
  key,
  types: [key],
  kind,
});
const report = (key: string): ItemRowDef => ({
  key,
  cells: { view: key },
  report: true,
});
const settings = (key: string): ItemRowDef => ({
  key,
  cells: { view: key, update: key },
});

export const BLOCKS: Readonly<Record<Column, Block>> = {
  sales: {
    documents: [
      paper('quotation'),
      paper('salesOrder'),
      paper('deliveryNote'),
      paper('salesInvoice'),
      // Project edition: dtvina, the goods slips (here, in Mua hàng and in Kho) and the papers of the CRM.
      paper('dtvGoodsIssue'),
      paper('dtvCosting'),
      paper('dtvContract'),
    ],
    lists: [
      list('customer', 'addEdit'),
      list('customerGroup'),
      list('priceList'),
      list('salesTaxesAndChargesTemplate'),
    ],
    items: [report('salesReports'), settings('salesSettings')],
  },
  purchasing: {
    documents: [
      paper('materialRequest'),
      paper('purchaseOrder'),
      paper('purchaseReceipt'),
      paper('purchaseInvoice'),
      paper('dtvGoodsReceipt'),
    ],
    lists: [
      list('supplier', 'addEdit'),
      list('supplierGroup'),
      list('priceList'),
      list('purchaseTaxesAndChargesTemplate'),
    ],
    items: [
      report('purchasingReports'),
      {
        key: 'reconciliation',
        cells: { create: 'reconcile', cancel: 'unreconcile' },
      },
      settings('purchasingSettings'),
    ],
  },
  stock: {
    documents: [
      paper('stockEntry'),
      paper('stockReconciliation'),
      paper('dtvGoodsReceipt'),
      paper('dtvGoodsIssue'),
      paper('deliveryNote'),
      paper('purchaseReceipt'),
      paper('manufactureTransfer'),
      paper('manufactureEntry'),
    ],
    lists: [
      list('item'),
      {
        key: 'itemGroups',
        types: ['itemGroup', 'itemAttribute', 'uom'],
        kind: 'view',
      },
      {
        key: 'warehouses',
        types: ['warehouse'],
        kind: 'view',
        item: 'warehouseTypes',
      },
      list('batch', 'addEdit'),
    ],
    items: [
      // The report's Excel is the right that reads it: one right, shown in both columns.
      {
        ...report('stockLedger'),
        cells: { view: 'stockLedger', export: 'stockLedger' },
      },
      settings('stockSettings'),
    ],
  },
  manufacturing: {
    documents: [
      paper('workOrder'),
      paper('jobCard'),
      paper('manufactureTransfer'),
      paper('manufactureConsumption'),
      paper('manufactureEntry'),
      // Project edition: dtvina, the inspections of a work order.
      paper('dtvInspection'),
    ],
    lists: [
      list('bom'),
      list('workstation'),
      { key: 'operations', types: ['operation', 'routing'], kind: 'view' },
    ],
    items: [settings('manufacturingSettings')],
  },
  assets: {
    // Project edition: dtvina, the repair, the maintenance and its log.
    documents: [
      paper('asset'),
      paper('assetMovement'),
      paper('assetRepair'),
      paper('assetMaintenanceLog'),
    ],
    lists: [
      list('location'),
      list('assetMaintenance', 'addEdit'),
      list('maintenanceTeam'),
    ],
    items: [report('assetsReports')],
  },
  collect: {
    documents: [
      { key: 'receiptEntry', types: ['paymentEntry:collect'], kind: 'work' },
    ],
    lists: [list('modeOfPayment')],
    items: [],
  },
  pay: {
    documents: [
      { key: 'paymentOut', types: ['paymentEntry:pay'], kind: 'work' },
    ],
    lists: [list('modeOfPayment')],
    items: [],
  },
};

/** Another subsystem's papers, read from "Làm" up to make this one's from them. */
const SOURCES: Readonly<Partial<Record<Column, readonly string[]>>> = {
  stock: ['salesOrder', 'purchaseOrder', 'workOrder'],
};

export interface Held {
  readonly level: Level | 'custom';
  readonly base: Level;
  readonly scope: string | null;
  readonly sides?: readonly Side[];
  readonly sideLevels?: Partial<Record<Side, Level>>;
}
export interface Levels {
  readonly prices: { readonly sell: boolean; readonly buy: boolean };
  readonly subsystems: Readonly<Partial<Record<Subsystem, Held>>>;
  readonly types: Readonly<
    Record<string, { readonly actions: readonly string[] } | undefined>
  >;
  readonly items: Readonly<
    Partial<
      Record<
        string,
        {
          readonly level: ItemLevel | 'custom';
          readonly levels: readonly ItemLevel[];
        }
      >
    >
  >;
}

export interface ReceiverPick {
  readonly on: boolean;
  readonly mode: 'dispatch' | 'pool' | 'direct';
  readonly assigneeId: string | null;
}

export interface Draft {
  readonly levels: Partial<Record<Column, Level>>;
  readonly scopes: Partial<Record<Column, Scope>>;
  readonly prices?: Levels['prices'];
  readonly types: Readonly<Record<string, readonly string[]>>;
  readonly items: Readonly<Record<string, ItemLevel>>;
  readonly receivers: Readonly<Record<string, ReceiverPick>>;
}

export const EMPTY: Draft = {
  levels: {},
  scopes: {},
  types: {},
  items: {},
  receivers: {},
};

export const savedLevel = (saved: Levels, column: Column): Level => {
  const held = saved.subsystems[subsystemOf(column)];
  if (!held) return 'none';
  if (column !== 'collect' && column !== 'pay') return held.base;
  if (!held.sides?.includes(column)) return 'none';
  return held.sideLevels?.[column] ?? held.base;
};

export const levelOf = (saved: Levels, draft: Draft, column: Column): Level =>
  draft.levels[column] ?? savedLevel(saved, column);

export const savedScope = (saved: Levels, column: Column): Scope | null =>
  (saved.subsystems[subsystemOf(column)]?.scope as Scope | null) ?? null;

/** The scope most of what the role has shares: "Thấy phiếu của ai". */
export function commonScope(
  saved: Levels,
  draft: Draft,
  columns: readonly Column[],
): Scope {
  const counts = new Map<Scope, number>();
  for (const column of columns) {
    if (levelOf(saved, draft, column) === 'none') continue;
    const scope = draft.scopes[column] ?? savedScope(saved, column);
    if (scope) counts.set(scope, (counts.get(scope) ?? 0) + 1);
  }
  return (
    [...counts].sort((left, right) => right[1] - left[1])[0]?.[0] ??
    'erp.personal'
  );
}

const WORK = ['view', 'create', 'update', 'duplicate', 'submit'];
const ADD_EDIT = ['view', 'create', 'update'];

/** What the levels of the draft write for a type, from the actions the type offers. */
export function expectedActions(
  type: string,
  all: readonly string[],
  saved: Levels,
  draft: Draft,
  columns: readonly Column[],
): readonly string[] {
  const given = new Set<string>();
  for (const column of columns) {
    const level = levelOf(saved, draft, column);
    if (level === 'none') continue;
    const block = BLOCKS[column];
    const row = [...block.documents, ...block.lists].find((entry) =>
      entry.types.includes(type),
    );
    if (row) {
      const wanted =
        level === 'manage'
          ? all
          : level === 'work' && row.kind === 'work'
            ? WORK
            : level === 'work' && row.kind === 'addEdit'
              ? ADD_EDIT
              : ['view'];
      for (const action of wanted) given.add(action);
    }
    if (level !== 'view' && SOURCES[column]?.includes(type)) given.add('view');
  }
  return all.filter((action) => given.has(action));
}

const same = (left: readonly string[], right: readonly string[]) =>
  left.length === right.length && left.every((item) => right.includes(item));

/** Whether a level was picked for a column that writes this type: its saved actions no longer stand. */
const rewritten = (draft: Draft, type: string): boolean =>
  COLUMNS.some(
    (column) => draft.levels[column] !== undefined && ownsType(column, type),
  );

/** Whether a column's own table lists this type, or settings row. */
export const ownsType = (column: Column, type: string): boolean =>
  [...BLOCKS[column].documents, ...BLOCKS[column].lists].some((row) =>
    row.types.includes(type),
  );
export const ownsItem = (column: Column, key: string): boolean =>
  BLOCKS[column].items.some((row) => Object.values(row.cells).includes(key));

/** A type's actions as the screen shows them now. */
export function actionsNow(
  type: string,
  all: readonly string[],
  saved: Levels,
  draft: Draft,
  columns: readonly Column[],
): readonly string[] {
  return (
    draft.types[type] ??
    (rewritten(draft, type)
      ? expectedActions(type, all, saved, draft, columns)
      : (saved.types[type]?.actions ?? []))
  );
}

/** One cell of "Từng loại" switched: Xem stands under every other action. */
export function toggled(
  current: readonly string[],
  all: readonly string[],
  task: Task,
  on: boolean,
): readonly string[] {
  const own = TASKS.find((entry) => entry.key === task)!.actions;
  let next = new Set(current);
  for (const action of own)
    if (all.includes(action)) {
      if (on) next.add(action);
      else next.delete(action);
    }
  if (on) {
    next.add('view');
    if (task === 'import' && all.includes('create')) next.add('create');
  } else {
    if (task === 'view') next = new Set();
    if (!next.has('create')) {
      next.delete('duplicate');
      next.delete('import');
    }
  }
  return all.filter((action) => next.has(action));
}

/** What a level gives a report or settings row by itself. */
export const expectedItem = (row: ItemRowDef, level: Level): ItemLevel =>
  row.report && level !== 'none' ? 'view' : 'none';

export function itemNow(
  key: string,
  row: ItemRowDef | undefined,
  column: Column | undefined,
  saved: Levels,
  draft: Draft,
): ItemLevel | 'custom' {
  const picked = draft.items[key];
  if (picked) return picked;
  if (row && column && draft.levels[column] !== undefined)
    return expectedItem(row, draft.levels[column]);
  return saved.items[key]?.level ?? 'none';
}

/** The types and settings rows of a column that are not what its level gives: "1 riêng". */
export function ownRows(
  column: Column,
  actionsOf: (type: string) => readonly string[] | undefined,
  saved: Levels,
  draft: Draft,
  columns: readonly Column[],
): number {
  const block = BLOCKS[column];
  let count = 0;
  for (const row of [...block.documents, ...block.lists])
    if (
      row.types.some((type) => {
        const all = actionsOf(type);
        return (
          all !== undefined &&
          !same(
            actionsNow(type, all, saved, draft, columns),
            expectedActions(type, all, saved, draft, columns),
          )
        );
      })
    )
      count++;
  const level = levelOf(saved, draft, column);
  for (const row of block.items)
    if (
      [...new Set(Object.values(row.cells))].some(
        (key) =>
          saved.items[key] !== undefined &&
          itemNow(key, row, column, saved, draft) !== expectedItem(row, level),
      )
    )
      count++;
  return count;
}

export const changeCount = (draft: Draft): number =>
  Object.keys(draft.levels).length +
  // One scope given to every column is one change.
  (new Set(Object.values(draft.scopes)).size === 1
    ? 1
    : Object.keys(draft.scopes).length) +
  (draft.prices ? 1 : 0) +
  Object.keys(draft.types).length +
  Object.keys(draft.items).length +
  Object.keys(draft.receivers).length;

interface SubsystemBody {
  readonly level: Level;
  readonly scope: string | null;
  readonly sides?: readonly Side[];
  readonly sideLevels?: Partial<Record<Side, Level>>;
}

/**
 * The body of the save. A column sent again is rewritten by the server, so what it holds of its own and was not reset
 * by picking a level is sent with it.
 */
export function bodyOf(
  saved: Levels,
  draft: Draft,
  columns: readonly Column[],
  actionsOf: (type: string) => readonly string[] | undefined,
) {
  const sent = new Set<Column>(
    columns.filter(
      (column) =>
        draft.levels[column] !== undefined ||
        draft.scopes[column] !== undefined,
    ),
  );
  if (sent.has('collect') || sent.has('pay'))
    for (const side of SIDES) if (columns.includes(side)) sent.add(side);
  const common = commonScope(saved, draft, columns);
  const scopeOf = (column: Column): Scope =>
    draft.scopes[column] ?? savedScope(saved, column) ?? common;

  const subsystems: Partial<Record<Subsystem, SubsystemBody>> = {};
  for (const column of sent) {
    if (column === 'collect' || column === 'pay') continue;
    const level = levelOf(saved, draft, column);
    subsystems[column] = {
      level,
      scope: level === 'none' ? null : scopeOf(column),
    };
  }
  if (sent.has('collect') || sent.has('pay')) {
    const sides = SIDES.filter(
      (side) => levelOf(saved, draft, side) !== 'none',
    );
    const level = [...LEVELS]
      .reverse()
      .find((entry) =>
        sides.some((side) => levelOf(saved, draft, side) === entry),
      );
    subsystems.money = sides.length
      ? {
          level: level!,
          scope: scopeOf(sides[0]),
          sides,
          sideLevels: Object.fromEntries(
            sides.map((side) => [side, levelOf(saved, draft, side)]),
          ),
        }
      : { level: 'none', scope: null, sides: [] };
  }

  const types: Record<string, { actions: readonly string[]; scope: Scope }> =
    {};
  const items: Record<string, ItemLevel> = { ...draft.items };
  for (const column of columns) {
    const block = BLOCKS[column];
    for (const row of [...block.documents, ...block.lists])
      for (const type of row.types) {
        const all = actionsOf(type);
        if (!all) continue;
        const now = actionsNow(type, all, saved, draft, columns);
        const picked = draft.types[type] !== undefined;
        const kept =
          sent.has(column) &&
          !same(now, expectedActions(type, all, saved, draft, columns));
        if (picked || kept)
          types[type] = { actions: now, scope: scopeOf(column) };
      }
    if (!sent.has(column)) continue;
    const level = levelOf(saved, draft, column);
    for (const row of block.items)
      for (const key of new Set(Object.values(row.cells))) {
        if (items[key] || saved.items[key] === undefined) continue;
        const now = itemNow(key, row, column, saved, draft);
        if (now !== 'custom' && now !== expectedItem(row, level))
          items[key] = now;
      }
  }

  return {
    ...(draft.prices ? { prices: draft.prices } : {}),
    ...(Object.keys(subsystems).length ? { subsystems } : {}),
    ...(Object.keys(types).length ? { types } : {}),
    ...(Object.keys(items).length ? { items } : {}),
  };
}
