/**
 * The four levels a role has in a subsystem (owner, 23/12/2026; storage/ui-workflow/qt-bo-o/de-bai-kiem-quyen.md):
 * Không, Xem, Làm, Quản lý. A level is not stored: it is read from the grants every time, and applying one writes grants.
 * Two rules hold here. Reading never widens: grants that are not exactly what a level writes read as `custom`. Applying a
 * level and reading it back gives the same level.
 *
 * Money is one answer for the whole role ("Thấy giá nào"): `sell` is the group `price`, `buy` the group `cost`. Other
 * information groups (a supplier's identity number) are not part of any level and are left as they are.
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

interface SubsystemTable {
  /** Created, edited and submitted at "Làm". */
  readonly work: readonly string[];
  /** Catalogs added and edited at "Làm": `own` follows the role's scope, `all` is a lookup everybody shares. */
  readonly addEdit: Readonly<Record<string, 'own' | 'all'>>;
  readonly viewOnly: readonly string[];
  /** Another subsystem's documents, read for the whole company to make this one's from them. */
  readonly sources: readonly string[];
  /** The subsystem's reports, a settings item held at every level from "Xem" up. */
  readonly reports?: { readonly id: string; readonly action: string };
  /** The types whose view scope is the subsystem's: the first one registered and open. None is another's source. */
  readonly anchors: readonly string[];
}

export const LEVEL_TABLE: Readonly<Record<LevelSubsystem, SubsystemTable>> = {
  sales: {
    work: ['quotation', 'salesOrder', 'deliveryNote', 'salesInvoice'],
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
    ],
    addEdit: {},
    viewOnly: ['bom', 'workstation', 'operation', 'routing'],
    sources: [],
    anchors: ['jobCard'],
  },
  assets: {
    work: ['asset', 'assetMovement'],
    addEdit: {},
    viewOnly: ['location'],
    sources: [],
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
}

export interface LevelChange {
  readonly prices?: Prices;
  readonly subsystems?: Partial<Record<LevelSubsystem, SubsystemLevel>>;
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
    wanted: (all: readonly string[]) => readonly string[],
    follows: boolean,
  ) => {
    const type = types.get(typeKey);
    if (!type) return;
    const all = plainActionsOf(type);
    const chosen: DataScopeValue =
      follows && scopeOptionsOf(type).includes(scope) ? scope : DATA_SCOPES.all;
    const into = result.get(typeKey) ?? new Map();
    for (const action of wanted(all)) {
      if (!all.includes(action)) continue;
      // The sides of a payment are chosen, whatever the level.
      if (
        typeKey === PAYMENT_ENTRY &&
        (MONEY_SIDES as readonly string[]).includes(action)
      )
        continue;
      addWanted(into, action, action === 'create' ? null : chosen);
    }
    if (typeKey === PAYMENT_ENTRY)
      for (const side of state.sides ?? []) addWanted(into, side, chosen);
    result.set(typeKey, into);
  };
  const manage = state.level === 'manage';
  const work = state.level === 'work' || manage;
  const every = (all: readonly string[]) => all;
  for (const typeKey of table.work)
    give(
      typeKey,
      manage
        ? every
        : () =>
            work
              ? ['view', 'create', 'update', 'duplicate', 'submit']
              : ['view'],
      true,
    );
  for (const [typeKey, follows] of Object.entries(table.addEdit))
    give(
      typeKey,
      manage
        ? every
        : () => (work ? ['view', 'create', 'update'] : ['view']),
      follows === 'own',
    );
  for (const typeKey of table.viewOnly)
    give(typeKey, manage ? every : () => ['view'], false);
  if (work)
    for (const typeKey of table.sources) give(typeKey, () => ['view'], false);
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

function covers(held: Held, wanted: Wanted): boolean {
  return [...wanted.keys()].every((action) => held.actions.has(action));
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
    const anchor = LEVEL_TABLE[key].anchors
      .map((typeKey) => held.get(typeKey))
      .find((item) => item !== undefined);
    const scope = anchor?.actions.get('view') ?? DATA_SCOPES.all;
    const sides =
      key === 'money'
        ? MONEY_SIDES.filter((side) => anchor?.actions.has(side))
        : undefined;
    const level = registered(key)
      ? ([...LEVELS].reverse().find((candidate) => {
          if (candidate === 'none') return true;
          const given = contribution(types, key, {
            level: candidate,
            scope,
            sides: [],
          });
          const report = LEVEL_TABLE[key].reports;
          return (
            (!report || reportHeld(grants, report)) &&
            [...given].every(([typeKey, wanted]) =>
              covers(held.get(typeKey)!, wanted),
            )
          );
        }) as Level)
      : 'none';
    states[key] = {
      level,
      scope: level === 'none' ? null : scope,
      ...(sides ? { sides } : {}),
    };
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
        ),
    );
    const report = LEVEL_TABLE[key].reports;
    if (
      report &&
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
  return { prices, subsystems };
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
  return next;
}

/** The grants with a report's action held or not; the item's other actions stay. */
function withReport(
  grants: readonly StoredGrant[],
  report: NonNullable<SubsystemTable['reports']>,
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
