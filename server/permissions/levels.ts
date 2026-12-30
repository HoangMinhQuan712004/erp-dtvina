/**
 * The four levels a role has in a subsystem (owner, 23/12/2026; storage/ui-workflow/qt-bo-o/de-bai-kiem-quyen.md):
 * Không, Xem, Làm, Quản lý. A level is not stored: it is read from the grants every time, and applying one writes grants.
 * Two rules hold here. Reading never widens: grants that are not exactly what a level writes read as `custom`. Applying a
 * level and reading it back gives the same level.
 *
 * Money is one answer for the whole role ("Thấy giá nào"): `sell` is the group `price`, `buy` the group `cost`. Other
 * information groups are not part of any level and are left as they are, except that writing a Mua hàng type gives its
 * identity group (a supplier's and a seller's identity number), read back as no difference either way.
 */
import { DATA_SCOPES, RECORDS_SCOPE } from '../documents/access.js';
import type { DocumentType } from '../documents/registry.js';
import {
  grantOfAccess,
  plainActionsOf,
  scopeOptionsOf,
  type DataScopeValue,
  type GroupLevel,
  type StoredGrant,
} from './matrix.js';

export const LEVELS = ['none', 'view', 'work', 'manage'] as const;
export type Level = (typeof LEVELS)[number];

export const LEVEL_SUBSYSTEMS = [
  'sales',
  'purchasing',
  'stock',
  'manufacturing',
  'assets',
  'money',
] as const;
export type LevelSubsystem = (typeof LEVEL_SUBSYSTEMS)[number];

/** Collecting from customers and paying suppliers: two rights on a payment entry. */
export const MONEY_SIDES = ['collect', 'pay'] as const;
export type MoneySide = (typeof MONEY_SIDES)[number];
const PAYMENT_ENTRY = 'paymentEntry';

/**
 * A side of a payment at a strength of its own ("thu Làm, trả Xem"): the right `collect` gives the side every action the
 * role has on payments, `collect_view` and its siblings only the action named (documents/service.ts, `sided`).
 */
export const SIDE_ACTION = /^(collect|pay)_/u;
export const sideAction = (side: MoneySide, action: string) =>
  `${side}_${action}`;

/** The actions of a type the role table shows: a payment's sides are rows of their own. */
export const tableActionsOf = (type: DocumentType): readonly string[] =>
  plainActionsOf(type).filter(
    (name) =>
      !SIDE_ACTION.test(name) &&
      !(
        type.key === PAYMENT_ENTRY &&
        (MONEY_SIDES as readonly string[]).includes(name)
      ),
  );

/** "In": held from "Xem" up in any subsystem. */
const PRINT = { id: 'erp.print', action: 'print' } as const;

interface SubsystemTable {
  /** Created, edited and submitted at "Làm". */
  readonly work: readonly string[];
  /** Catalogs added and edited at "Làm": `own` follows the role's scope, `all` is a lookup everybody shares. */
  readonly addEdit: Readonly<Record<string, 'own' | 'all'>>;
  readonly viewOnly: readonly string[];
  /** Another subsystem's documents, read for the whole company to make this one's from them. */
  readonly sources: readonly string[];
  /**
   * The subsystem's reports, a settings item held at every level from "Xem" up. An `optional` one is written with a
   * level but not needed to read it (roles saved before it was part of the level).
   */
  readonly reports?: {
    readonly id: string;
    readonly action: string;
    readonly optional?: boolean;
  };
  /** The types whose view scope is the subsystem's: the first one registered and open. None is another's source. */
  readonly anchors: readonly string[];
}

export const LEVEL_TABLE: Readonly<Record<LevelSubsystem, SubsystemTable>> = {
  sales: {
    // Project edition: dtvina, the goods slips (here, in Mua hàng and in Kho) and the papers of the CRM.
    work: ['quotation', 'salesOrder', 'deliveryNote', 'salesInvoice', 'dtvGoodsIssue', 'dtvCosting', 'dtvContract'],
    addEdit: { customer: 'own' },
    viewOnly: [
      'customerGroup',
      'priceList',
      'salesTaxesAndChargesTemplate',
    ],
    sources: [],
    reports: { id: 'sales.reports', action: 'view' },
    anchors: ['quotation', 'salesInvoice'],
  },
  purchasing: {
    work: [
      'materialRequest',
      'purchaseOrder',
      'purchaseReceipt',
      'purchaseInvoice',
      'dtvGoodsReceipt',
    ],
    addEdit: { supplier: 'own' },
    viewOnly: [
      'supplierGroup',
      'priceList',
      'purchaseTaxesAndChargesTemplate',
    ],
    sources: [],
    reports: { id: 'purchasing.reports', action: 'view' },
    anchors: ['materialRequest', 'purchaseInvoice'],
  },
  stock: {
    work: [
      'stockEntry',
      'stockReconciliation',
      'dtvGoodsReceipt',
      'dtvGoodsIssue',
      'deliveryNote',
      'purchaseReceipt',
      'manufactureTransfer',
      'manufactureEntry',
    ],
    addEdit: { batch: 'all' },
    viewOnly: [
      'item',
      'itemGroup',
      'itemAttribute',
      'uom',
      'warehouse',
      'stockEntryType',
    ],
    sources: ['salesOrder', 'purchaseOrder', 'workOrder'],
    reports: { id: 'stock.ledger', action: 'read' },
    anchors: ['stockEntry'],
  },
  manufacturing: {
    work: [
      'workOrder',
      'jobCard',
      'manufactureTransfer',
      'manufactureConsumption',
      'manufactureEntry',
      // Project edition: dtvina, the inspections of a work order.
      'dtvInspection',
    ],
    addEdit: {},
    viewOnly: ['bom', 'workstation', 'operation', 'routing'],
    sources: [],
    anchors: ['jobCard'],
  },
  assets: {
    // Project edition: dtvina, the repair, the maintenance and its log.
    work: ['asset', 'assetMovement', 'assetRepair', 'assetMaintenanceLog'],
    addEdit: { assetMaintenance: 'all' },
    viewOnly: ['location', 'maintenanceTeam'],
    sources: [],
    reports: { id: 'assets.reports', action: 'view', optional: true },
    anchors: ['asset'],
  },
  money: {
    work: [PAYMENT_ENTRY],
    addEdit: {},
    viewOnly: ['modeOfPayment'],
    sources: [],
    anchors: [PAYMENT_ENTRY],
  },
};

/** The subsystem a type is listed under: a type two tables name belongs to the first. */
const HOME_ORDER: readonly LevelSubsystem[] = [
  'sales',
  'purchasing',
  'manufacturing',
  'stock',
  'assets',
  'money',
];
const HOME_OVERRIDES: Readonly<Record<string, LevelSubsystem>> = {
  batch: 'stock',
};

const listed = (table: SubsystemTable) => [
  ...table.work,
  ...Object.keys(table.addEdit),
  ...table.viewOnly,
];

export function homeOf(typeKey: string): LevelSubsystem | undefined {
  return (
    HOME_OVERRIDES[typeKey] ??
    HOME_ORDER.find((key) => listed(LEVEL_TABLE[key]).includes(typeKey))
  );
}

export interface Prices {
  readonly sell: boolean;
  readonly buy: boolean;
}

export interface SubsystemLevel {
  readonly level: Level;
  /** Null at "Không". */
  readonly scope: DataScopeValue | null;
  /** Money only: which of collecting and paying. */
  readonly sides?: readonly MoneySide[];
  /** Money only, when the two sides differ: each side's level. `level` is then the higher of the two. */
  readonly sideLevels?: Partial<Record<MoneySide, Level>>;
}

/** One row of "Từng loại": what the role holds of a type, and what its levels would write. */
export interface TypeRow {
  readonly actions: readonly string[];
  readonly expected: readonly string[];
}

export interface DerivedSubsystem extends Omit<SubsystemLevel, 'level'> {
  readonly level: Level | 'custom';
  /** The highest level the grants cover: where a `custom` one starts. */
  readonly base: Level;
  /** The types whose grants are not what the levels would write. */
  readonly differing: readonly string[];
}

export interface RoleLevels {
  readonly prices: Prices;
  readonly subsystems: Readonly<Record<LevelSubsystem, DerivedSubsystem>>;
  /** By type key; a payment has `paymentEntry:collect` and `paymentEntry:pay`. */
  readonly types: Readonly<Record<string, TypeRow>>;
}

/** A type set by itself, over its subsystem's level; a payment's side is `paymentEntry:collect` or `:pay`. */
export interface TypeOverride {
  readonly actions: readonly string[];
  /** For a type the role did not see yet. */
  readonly scope?: DataScopeValue;
}

export interface LevelChange {
  readonly prices?: Prices;
  readonly subsystems?: Partial<Record<LevelSubsystem, SubsystemLevel>>;
  /** Applied after the levels. */
  readonly types?: Readonly<Record<string, TypeOverride>>;
}

export class LevelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LevelError';
  }
}

const RANK: Readonly<Record<string, number>> = {
  [DATA_SCOPES.personal]: 1,
  [DATA_SCOPES.unit]: 2,
  [DATA_SCOPES.all]: 3,
};

/** What a level wants of one type: each action with the scope of the records it reaches (null for `create`). */
type Wanted = Map<string, DataScopeValue | null>;

const addWanted = (
  into: Wanted,
  action: string,
  scope: DataScopeValue | null,
) => {
  const current = into.get(action);
  if (current === undefined || (RANK[scope ?? ''] ?? 0) > (RANK[current ?? ''] ?? 0))
    into.set(action, scope);
};

const WORK_ACTIONS = ['view', 'create', 'update', 'duplicate', 'submit'];
const ADD_EDIT_ACTIONS = ['view', 'create', 'update'];

const rankOf = (level: Level) => LEVELS.indexOf(level);

/** The actions a level gives on one type of its subsystem's lists. */
function actionsAt(
  level: Level,
  list: 'work' | 'addEdit' | 'viewOnly',
  all: readonly string[],
): readonly string[] {
  if (level === 'none') return [];
  if (level === 'manage') return all;
  const wanted =
    level === 'work' && list === 'work'
      ? WORK_ACTIONS
      : level === 'work' && list === 'addEdit'
        ? ADD_EDIT_ACTIONS
        : ['view'];
  return all.filter((action) => wanted.includes(action));
}

/**
 * A payment from what each side may do: the type's actions are both sides together, and a side that does less than that
 * is given action by action.
 */
function paymentWanted(
  all: readonly string[],
  sides: Readonly<Partial<Record<MoneySide, readonly string[]>>>,
  scope: DataScopeValue,
): Wanted {
  const together = all.filter((action) =>
    MONEY_SIDES.some((side) => sides[side]?.includes(action)),
  );
  const result: Wanted = new Map();
  const scopeOf = (action: string) => (action === 'create' ? null : scope);
  for (const action of together) result.set(action, scopeOf(action));
  for (const side of MONEY_SIDES) {
    const own = sides[side];
    if (!own?.length) continue;
    if (together.every((action) => own.includes(action)))
      result.set(side, scope);
    else
      for (const action of own)
        result.set(sideAction(side, action), scopeOf(action));
  }
  return result;
}

/** What each side of a payment may do at its level. */
function sideActionsAt(
  state: SubsystemLevel,
  all: readonly string[],
): Partial<Record<MoneySide, readonly string[]>> {
  const result: Partial<Record<MoneySide, readonly string[]>> = {};
  for (const side of state.sides ?? []) {
    const level = state.sideLevels?.[side] ?? state.level;
    result[side] = actionsAt(level, 'work', all);
  }
  return result;
}

/** What one subsystem at one level gives, per registered type. */
function contribution(
  types: ReadonlyMap<string, DocumentType>,
  key: LevelSubsystem,
  state: SubsystemLevel,
): Map<string, Wanted> {
  const result = new Map<string, Wanted>();
  if (state.level === 'none') return result;
  const table = LEVEL_TABLE[key];
  const scope = state.scope ?? DATA_SCOPES.personal;
  const give = (
    typeKey: string,
    list: 'work' | 'addEdit' | 'viewOnly',
    level: Level,
    follows: boolean,
  ) => {
    const type = types.get(typeKey);
    if (!type) return;
    const chosen: DataScopeValue =
      follows && scopeOptionsOf(type).includes(scope) ? scope : DATA_SCOPES.all;
    const into = result.get(typeKey) ?? new Map();
    const all = tableActionsOf(type);
    if (typeKey === PAYMENT_ENTRY && list === 'work')
      for (const [action, reach] of paymentWanted(
        all,
        sideActionsAt(state, all),
        chosen,
      ))
        addWanted(into, action, reach);
    else
      for (const action of actionsAt(level, list, all))
        addWanted(into, action, action === 'create' ? null : chosen);
    result.set(typeKey, into);
  };
  for (const typeKey of table.work) give(typeKey, 'work', state.level, true);
  for (const [typeKey, follows] of Object.entries(table.addEdit))
    give(typeKey, 'addEdit', state.level, follows === 'own');
  for (const typeKey of table.viewOnly)
    give(typeKey, 'viewOnly', state.level, false);
  if (rankOf(state.level) >= rankOf('work'))
    for (const typeKey of table.sources)
      give(typeKey, 'viewOnly', 'view', false);
  return result;
}

function union(parts: Iterable<Map<string, Wanted>>): Map<string, Wanted> {
  const result = new Map<string, Wanted>();
  for (const part of parts)
    for (const [typeKey, wanted] of part) {
      const into = result.get(typeKey) ?? new Map();
      for (const [action, scope] of wanted) addWanted(into, action, scope);
      result.set(typeKey, into);
    }
  return result;
}

/** One type's grant read back: actions with their scopes, and the information groups. */
interface Held {
  readonly actions: Wanted;
  readonly groups: Map<string, GroupLevel>;
}

const reportHeld = (
  grants: readonly StoredGrant[],
  report: NonNullable<SubsystemTable['reports']>,
) =>
  grants.some(
    (grant) =>
      grant.resource.type === 'settings' &&
      grant.resource.id === report.id &&
      grant.actions.some((item) => item.action === report.action),
  );

function heldOf(type: DocumentType, grants: readonly StoredGrant[]): Held {
  const actions: Wanted = new Map();
  const groups = new Map<string, GroupLevel>();
  const known = new Set(plainActionsOf(type));
  for (const grant of grants) {
    if (
      grant.resource.type !== 'composite' ||
      grant.resource.id !== type.compositeId
    )
      continue;
    for (const item of grant.actions) {
      const group = /^group\.([^.]+)\.(view|edit)$/u.exec(item.action);
      if (group) {
        const key = String(group[1]);
        if (groups.get(key) !== 'edit')
          groups.set(key, group[2] === 'edit' ? 'edit' : 'view');
        continue;
      }
      if (!known.has(item.action)) continue;
      const value = (
        item.policy as { scopes?: Record<string, unknown> } | undefined
      )?.scopes?.[RECORDS_SCOPE];
      const scope =
        typeof value === 'string'
          ? value
          : ((value as { key?: string } | undefined)?.key ?? null);
      addWanted(
        actions,
        item.action,
        item.action === 'create'
          ? null
          : ((scope as DataScopeValue | null) ?? DATA_SCOPES.personal),
      );
    }
  }
  return { actions, groups };
}

const priceGroups = (prices: Prices): Readonly<Record<string, boolean>> => ({
  price: prices.sell,
  cost: prices.buy,
});

/** A role that gets a Mua hàng type gets its identity numbers with it. A grant already there stays as it is. */
function withIdentity(
  type: DocumentType,
  actions: Wanted,
  groups: Map<string, GroupLevel>,
): void {
  if (homeOf(type.key) !== 'purchasing' || !actions.size) return;
  if (!type.fieldGroups.some((item) => item.key === 'identity')) return;
  if (!groups.has('identity'))
    groups.set('identity', groupLevelFor(actions));
}

/** "Sửa" where the person writes the type, "Xem" where they only read it. */
const groupLevelFor = (actions: Wanted): GroupLevel =>
  actions.has('create') || actions.has('update') ? 'edit' : 'view';

function matches(
  type: DocumentType,
  held: Held,
  wanted: Wanted | undefined,
  prices: Prices,
): boolean {
  const expected: Wanted = wanted ?? new Map();
  if (held.actions.size !== expected.size) return false;
  for (const [action, scope] of expected)
    if (!held.actions.has(action) || held.actions.get(action) !== scope)
      return false;
  for (const [group, sees] of Object.entries(priceGroups(prices))) {
    if (!type.fieldGroups.some((item) => item.key === group)) continue;
    const level = held.groups.get(group);
    if (!sees || !expected.size) {
      if (level) return false;
      continue;
    }
    if (!level) return false;
    // "Sửa" on a type one cannot write is the same as "Xem".
    if (groupLevelFor(expected) === 'edit' && level !== 'edit') return false;
  }
  return true;
}

/**
 * Whether a subsystem is the one a mismatched type counts against. A type two subsystems share (Phiếu nhận hàng) that only
 * lacks actions counts against those whose level asks for them; one with actions nobody asks for counts against both.
 */
function answersFor(
  held: Wanted,
  wanted: Wanted | undefined,
  own: Wanted | undefined,
): boolean {
  const lacking = [...(wanted ?? [])].filter(
    ([action, scope]) => !held.has(action) || held.get(action) !== scope,
  );
  const extra = [...held.keys()].some((action) => !wanted?.has(action));
  if (extra || !lacking.length) return true;
  return lacking.some(
    ([action, scope]) => own?.has(action) && own.get(action) === scope,
  );
}

function covers(held: Held, wanted: Wanted): boolean {
  return [...wanted.keys()].every((action) => held.actions.has(action));
}

/** What one side of a payment may do: everything the role does on payments, or the actions given one by one. */
function sideHeld(
  type: DocumentType,
  held: Held,
  side: MoneySide,
): readonly string[] {
  return tableActionsOf(type).filter((action) =>
    held.actions.has(side)
      ? held.actions.has(action)
      : held.actions.has(sideAction(side, action)),
  );
}

/** The level whose actions on a payment are closest to what a side may do; the lower one on a tie. */
function sideLevel(
  held: readonly string[],
  all: readonly string[],
): { level: Level; exact: boolean } {
  let best: Level = 'none';
  let distance = Number.POSITIVE_INFINITY;
  for (const level of LEVELS) {
    const wanted = actionsAt(level, 'work', all);
    const differs =
      wanted.filter((action) => !held.includes(action)).length +
      held.filter((action) => !wanted.includes(action)).length;
    if (differs < distance) [best, distance] = [level, differs];
  }
  return { level: best, exact: distance === 0 };
}

/** The money column: which sides, and each side's level. */
function moneyState(
  types: ReadonlyMap<string, DocumentType>,
  held: ReadonlyMap<string, Held>,
): SubsystemLevel {
  const type = types.get(PAYMENT_ENTRY);
  const own = held.get(PAYMENT_ENTRY);
  if (!type || !own) return { level: 'none', scope: null, sides: [] };
  const all = tableActionsOf(type);
  const sideLevels: Partial<Record<MoneySide, Level>> = {};
  for (const side of MONEY_SIDES) {
    const actions = sideHeld(type, own, side);
    if (actions.length) sideLevels[side] = sideLevel(actions, all).level;
  }
  const sides = MONEY_SIDES.filter((side) => sideLevels[side] !== undefined);
  const level = sides.reduce<Level>(
    (high, side) =>
      rankOf(sideLevels[side]!) > rankOf(high) ? sideLevels[side]! : high,
    'none',
  );
  // With neither side, the highest level the type's own actions reach: it reads as `custom`.
  const base = sides.length
    ? level
    : sideLevel(
        all.filter((action) => own.actions.has(action)),
        all,
      ).level;
  const differ = sides.some((side) => sideLevels[side] !== base);
  return {
    level: base,
    scope:
      base === 'none' ? null : (own.actions.get('view') ?? DATA_SCOPES.all),
    sides,
    ...(differ ? { sideLevels } : {}),
  };
}

/** How many types of a subsystem are not what `given` writes. */
function distanceFrom(
  key: LevelSubsystem,
  held: ReadonlyMap<string, Held>,
  given: ReadonlyMap<string, Wanted>,
): number {
  const own = [...held.keys()].filter((typeKey) => homeOf(typeKey) === key);
  return [...new Set([...own, ...given.keys()])].filter((typeKey) => {
    const actions = held.get(typeKey)!.actions;
    const wanted: Wanted = given.get(typeKey) ?? new Map();
    return (
      actions.size !== wanted.size ||
      [...wanted.keys()].some((action) => !actions.has(action))
    );
  }).length;
}

/** `list` is the open types: what a switched-off part holds is neither read nor written. */
export function deriveLevels(
  list: readonly DocumentType[],
  grants: readonly StoredGrant[],
): RoleLevels {
  const types = new Map(list.map((type) => [type.key, type]));
  const inTables = list.filter((type) => homeOf(type.key) !== undefined);
  const held = new Map(
    inTables.map((type) => [type.key, heldOf(type, grants)]),
  );
  const prices: Prices = {
    sell: [...held.values()].some((item) => item.groups.has('price')),
    buy: [...held.values()].some((item) => item.groups.has('cost')),
  };
  const registered = (key: LevelSubsystem) =>
    inTables.some((type) => homeOf(type.key) === key);
  const states = {} as Record<LevelSubsystem, SubsystemLevel>;
  for (const key of LEVEL_SUBSYSTEMS) {
    if (key === 'money') {
      states[key] = moneyState(types, held);
      continue;
    }
    const anchor = LEVEL_TABLE[key].anchors
      .map((typeKey) => held.get(typeKey))
      .find((item) => item !== undefined);
    const scope = anchor?.actions.get('view') ?? DATA_SCOPES.all;
    let level: Level = 'none';
    if (registered(key)) {
      const report = LEVEL_TABLE[key].reports;
      const givenAt = (candidate: Level) =>
        contribution(types, key, { level: candidate, scope });
      const covered = [...LEVELS].reverse().find((candidate) => {
        if (candidate === 'none') return true;
        return (
          (!report || report.optional || reportHeld(grants, report)) &&
          [...givenAt(candidate)].every(([typeKey, wanted]) =>
            covers(held.get(typeKey)!, wanted),
          )
        );
      }) as Level;
      // One action taken from a level leaves it that level with one type of its own, not the level below.
      let distance = distanceFrom(key, held, givenAt(covered));
      level = covered;
      for (const candidate of LEVELS) {
        const next = distanceFrom(key, held, givenAt(candidate));
        if (next < distance) [level, distance] = [candidate, next];
      }
    }
    states[key] = { level, scope: level === 'none' ? null : scope };
  }
  const given = new Map(
    LEVEL_SUBSYSTEMS.map((key) => [
      key,
      contribution(types, key, states[key]),
    ]),
  );
  const expected = union(given.values());
  const subsystems = {} as Record<LevelSubsystem, DerivedSubsystem>;
  for (const key of LEVEL_SUBSYSTEMS) {
    const state = states[key];
    const checked = new Set([
      ...inTables
        .filter((type) => homeOf(type.key) === key)
        .map((type) => type.key),
      ...given.get(key)!.keys(),
    ]);
    const differing = [...checked].filter(
      (typeKey) =>
        !matches(
          types.get(typeKey)!,
          held.get(typeKey)!,
          expected.get(typeKey),
          prices,
        ) &&
        answersFor(
          held.get(typeKey)!.actions,
          expected.get(typeKey),
          given.get(key)!.get(typeKey),
        ),
    );
    const report = LEVEL_TABLE[key].reports;
    if (
      report &&
      !report.optional &&
      registered(key) &&
      reportHeld(grants, report) !== (state.level !== 'none')
    )
      differing.push(report.id);
    // A payment right with neither side reaches no record, so it is no level of the table.
    const sideless =
      key === 'money' && state.level !== 'none' && !state.sides?.length;
    subsystems[key] = {
      ...state,
      level: differing.length || sideless ? 'custom' : state.level,
      base: state.level,
      differing,
    };
  }
  const rows: Record<string, TypeRow> = {};
  for (const type of inTables) {
    const own = held.get(type.key)!;
    const wanted: Wanted = expected.get(type.key) ?? new Map();
    const all = tableActionsOf(type);
    if (type.key === PAYMENT_ENTRY) {
      for (const side of MONEY_SIDES)
        rows[`${type.key}:${side}`] = {
          actions: sideHeld(type, own, side),
          expected: sideHeld(type, { actions: wanted, groups: own.groups }, side),
        };
      continue;
    }
    rows[type.key] = {
      actions: all.filter((action) => own.actions.has(action)),
      expected: all.filter((action) => wanted.has(action)),
    };
  }
  return { prices, subsystems, types: rows };
}

/**
 * The grants after applying levels and prices. Only the subsystems named in `change` are rewritten; the others keep what
 * they give. A type shared with an unchanged `custom` subsystem keeps what it had there too. Grants of types no table
 * names, and administration items, are never touched.
 */
export function applyLevels(
  list: readonly DocumentType[],
  grants: readonly StoredGrant[],
  change: LevelChange,
  role: string,
): StoredGrant[] {
  const types = new Map(list.map((type) => [type.key, type]));
  const current = deriveLevels(list, grants);
  const prices = change.prices ?? current.prices;
  const changed = change.subsystems ?? {};
  for (const [key, state] of Object.entries(changed)) {
    if (!(LEVEL_SUBSYSTEMS as readonly string[]).includes(key))
      throw new LevelError(`No subsystem ${key}.`);
    if (state.level === 'none') continue;
    if (!state.scope) throw new LevelError(`${key} needs a scope.`);
    if (key === 'money' && !state.sides?.length)
      throw new LevelError('Money needs collect, pay or both.');
    if (state.sideLevels && Object.values(state.sideLevels).includes('none'))
      throw new LevelError('A side of money with no level is left out.');
  }
  const given: Map<string, Wanted>[] = [];
  const keptCustom = new Set<string>();
  for (const key of LEVEL_SUBSYSTEMS) {
    const state = changed[key];
    if (state) {
      given.push(contribution(types, key, state));
      continue;
    }
    const derived = current.subsystems[key];
    if (derived.level !== 'custom') {
      given.push(
        contribution(types, key, { ...derived, level: derived.level }),
      );
      continue;
    }
    const table = LEVEL_TABLE[key];
    for (const typeKey of [...listed(table), ...table.sources])
      keptCustom.add(typeKey);
  }
  const expected = union(given);
  const affected = new Set<string>();
  for (const key of Object.keys(changed) as LevelSubsystem[]) {
    const table = LEVEL_TABLE[key];
    for (const typeKey of [...listed(table), ...table.sources])
      affected.add(typeKey);
  }
  const result: StoredGrant[] = [];
  const written = new Set<string>();
  for (const type of list) {
    const home = homeOf(type.key);
    if (!home) continue;
    const held = heldOf(type, grants);
    const rewrite =
      affected.has(type.key) &&
      // A type that is only custom subsystems' and another's source stays as it was.
      !(
        keptCustom.has(type.key) &&
        !changed[home] &&
        current.subsystems[home].level === 'custom' &&
        !expected.has(type.key)
      );
    const groupsChange =
      change.prices !== undefined &&
      type.fieldGroups.some((group) => group.key in priceGroups(prices));
    if (!rewrite && !groupsChange) continue;
    let actions: Wanted;
    if (!rewrite) actions = held.actions;
    else {
      actions = new Map(expected.get(type.key) ?? []);
      // Shared with a custom subsystem that stays: what it had is kept, and nothing is taken from it.
      if (keptCustom.has(type.key) && !changed[home])
        for (const [action, scope] of held.actions)
          addWanted(actions, action, scope);
    }
    const groups = new Map(held.groups);
    for (const [group, sees] of Object.entries(priceGroups(prices))) {
      groups.delete(group);
      if (sees && type.fieldGroups.some((item) => item.key === group))
        groups.set(group, groupLevelFor(actions));
    }
    if (rewrite) withIdentity(type, actions, groups);
    written.add(type.compositeId);
    const grant = writtenGrant(type, actions, groups, role);
    if (grant) result.push(grant);
  }
  let next: StoredGrant[] = [
    ...grants.filter(
      (grant) =>
        grant.resource.type !== 'composite' || !written.has(grant.resource.id),
    ),
    ...result,
  ];
  for (const [key, state] of Object.entries(changed)) {
    const report = LEVEL_TABLE[key as LevelSubsystem].reports;
    if (report) next = withReport(next, report, state.level !== 'none');
  }
  if (Object.keys(changed).length) {
    const after = deriveLevels(list, next);
    next = withReport(
      next,
      PRINT,
      LEVEL_SUBSYSTEMS.some((key) => after.subsystems[key].base !== 'none'),
    );
  }
  return change.types
    ? applyTypes(list, next, change.types, prices, role)
    : next;
}

/** "Từng loại": each type named gets exactly these actions; its other information groups stay. */
function applyTypes(
  list: readonly DocumentType[],
  grants: readonly StoredGrant[],
  overrides: Readonly<Record<string, TypeOverride>>,
  prices: Prices,
  role: string,
): StoredGrant[] {
  const types = new Map(list.map((type) => [type.key, type]));
  const derived = deriveLevels(list, grants);
  const byType = new Map<string, Map<string, TypeOverride>>();
  for (const [name, override] of Object.entries(overrides)) {
    const [typeKey = '', side = ''] = name.split(':');
    const type = types.get(typeKey);
    const sided = typeKey === PAYMENT_ENTRY;
    if (
      !type ||
      !homeOf(typeKey) ||
      sided !== (MONEY_SIDES as readonly string[]).includes(side)
    )
      throw new LevelError(`No row ${name}.`);
    const all = tableActionsOf(type);
    for (const action of override.actions)
      if (!all.includes(action))
        throw new LevelError(`${typeKey} has no action ${action}.`);
    if (override.actions.length && !override.actions.includes('view'))
      throw new LevelError(`Every action on ${typeKey} needs view.`);
    for (const dependent of ['duplicate', 'import'])
      if (
        override.actions.includes(dependent) &&
        !override.actions.includes('create')
      )
        throw new LevelError(`${dependent} on ${typeKey} needs create.`);
    const rows = byType.get(typeKey) ?? new Map<string, TypeOverride>();
    rows.set(side, override);
    byType.set(typeKey, rows);
  }
  const written = new Set<string>();
  const result: StoredGrant[] = [];
  for (const [typeKey, rows] of byType) {
    const type = types.get(typeKey)!;
    const home = homeOf(typeKey)!;
    const held = heldOf(type, grants);
    const follows =
      LEVEL_TABLE[home].work.includes(typeKey) ||
      LEVEL_TABLE[home].addEdit[typeKey] === 'own';
    const asked =
      [...rows.values()].find((row) => row.scope)?.scope ??
      derived.subsystems[home].scope ??
      DATA_SCOPES.personal;
    const scope =
      held.actions.get('view') ??
      (follows && scopeOptionsOf(type).includes(asked)
        ? asked
        : DATA_SCOPES.all);
    let actions: Wanted;
    if (typeKey === PAYMENT_ENTRY) {
      const sides: Partial<Record<MoneySide, readonly string[]>> = {};
      for (const side of MONEY_SIDES)
        sides[side] = rows.get(side)?.actions ?? sideHeld(type, held, side);
      actions = paymentWanted(tableActionsOf(type), sides, scope);
    } else
      actions = new Map(
        rows.get('')!.actions.map((action) => [
          action,
          action === 'create' ? null : scope,
        ]),
      );
    const groups = new Map(held.groups);
    for (const [group, sees] of Object.entries(priceGroups(prices))) {
      groups.delete(group);
      if (sees && type.fieldGroups.some((item) => item.key === group))
        groups.set(group, groupLevelFor(actions));
    }
    withIdentity(type, actions, groups);
    written.add(type.compositeId);
    const grant = writtenGrant(type, actions, groups, role);
    if (grant) result.push(grant);
  }
  return [
    ...grants.filter(
      (grant) =>
        grant.resource.type !== 'composite' || !written.has(grant.resource.id),
    ),
    ...result,
  ];
}

/** The grants with a report's action held or not; the item's other actions stay. */
function withReport(
  grants: readonly StoredGrant[],
  report: { readonly id: string; readonly action: string },
  held: boolean,
): StoredGrant[] {
  const same = (grant: StoredGrant) =>
    grant.resource.type === 'settings' && grant.resource.id === report.id;
  const actions = grants
    .filter(same)
    .flatMap((grant) => grant.actions)
    .filter((item) => item.action !== report.action);
  if (held) actions.push({ action: report.action });
  return [
    ...grants.filter((grant) => !same(grant)),
    ...(actions.length
      ? [{ resource: { type: 'settings', id: report.id }, actions }]
      : []),
  ];
}

/** A grant with one scope per action: two subsystems may give one type different scopes, and neither may widen. */
function writtenGrant(
  type: DocumentType,
  actions: Wanted,
  groups: ReadonlyMap<string, GroupLevel>,
  role: string,
): StoredGrant | undefined {
  if (!actions.size) return undefined;
  const items = [...actions].flatMap(
    ([action, scope]) =>
      grantOfAccess(type, { actions: [action], scope, groups: {} }, role)!
        .actions,
  );
  return {
    resource: { type: 'composite', id: type.compositeId },
    actions: [
      ...items,
      ...[...groups].map(([key, level]) => ({
        action: `group.${key}.${level}`,
        policy: {
          type: 'composite',
          scopes: { [RECORDS_SCOPE]: DATA_SCOPES.all },
        },
      })),
    ],
  };
}
