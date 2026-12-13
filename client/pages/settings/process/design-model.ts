/**
 * The flow of a type as the design drawer holds it (docs/design/vong-3-day-dan.md, principle 18;
 * storage/ui-workflow/vong-3/quy-trinh-danh-so/v4 to v6). A type's saved flows are its lanes: the cases in the order
 * they are tried and the default last. A lane is one condition shape on the field the flow splits by, so the splitter
 * can show a scale, chips or two lanes instead of a list of conditions. Everything here is pure.
 */
import {
  isDateField,
  isNumberField,
  newGroup,
  newLevel,
  type FlowCondition,
  type FlowDefinition,
  type FlowField,
  type FlowLevel,
  type FlowListItem,
} from './flow-model.js';

/** How a field splits the flow: the shape of the splitter (the kind of the field decides it). */
export type SplitMode =
  /** Numbers and dates: thresholds on a scale, each lane "from X". */
  | 'scale'
  /** A list of fixed values: one chip per value, moved between lanes. */
  | 'choice'
  /** Yes and no: two lanes. */
  | 'yesno'
  /** A unit, a person or a catalog record: each lane names its own, through the condition editor. */
  | 'generic';

export interface Lane {
  /** Client key, stable while the drawer is open. */
  readonly key: string;
  /** The saved flow this lane comes from; absent for a lane added in the drawer. */
  readonly id?: string;
  readonly version?: number;
  readonly active: boolean;
  /** The name the person gave; empty means the machine writes it from the conditions. */
  readonly name: string;
  readonly isDefault: boolean;
  readonly conditions: readonly FlowCondition[];
  readonly levels: readonly FlowLevel[];
}

export interface Draft {
  /** The field the lanes split by; null when the flow is not split (one lane). */
  readonly field: string | null;
  readonly lanes: readonly Lane[];
}

let counter = 0;
export const laneKey = (): string =>
  `lane${Date.now().toString(36)}${counter++}`;

export function splitModeOf(field: FlowField | undefined): SplitMode | null {
  if (!field) return null;
  if (isNumberField(field) || isDateField(field)) return 'scale';
  if (field.kind === 'boolean') return 'yesno';
  if (field.kind === 'choice') return 'choice';
  if (field.ref === 'unit' || field.ref === 'user' || field.kind === 'catalog')
    return 'generic';
  return null;
}

/** The fields a flow can be split by, grouped as the select lists them. */
export const SPLIT_GROUPS = [
  'scale',
  'date',
  'choice',
  'yesno',
  'unit',
  'person',
] as const;
export type SplitGroup = (typeof SPLIT_GROUPS)[number];

export function groupOf(field: FlowField): SplitGroup | null {
  if (isDateField(field)) return 'date';
  if (isNumberField(field)) return 'scale';
  if (field.kind === 'boolean') return 'yesno';
  if (field.kind === 'choice' || field.kind === 'catalog') return 'choice';
  if (field.ref === 'unit') return 'unit';
  if (field.ref === 'user') return 'person';
  return null;
}

/** The fields the "Chia theo" select offers. */
export const splittable = (fields: readonly FlowField[]): FlowField[] =>
  fields.filter((field) => groupOf(field) !== null);

const same = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/** Values a lane takes on a choice field: `eq` one, or `in` several. */
export function laneValues(lane: Lane, field: string): string[] | null {
  if (lane.conditions.length !== 1) return null;
  const [condition] = lane.conditions;
  if (condition.field !== field) return null;
  if (condition.op === 'eq' && condition.value !== undefined)
    return [String(condition.value)];
  if (condition.op === 'in' && Array.isArray(condition.value))
    return condition.value.map(String);
  return null;
}

/** The threshold of a lane on a scale: `gte X`. */
export function laneThreshold(
  lane: Lane,
  field: string,
): number | string | null {
  if (lane.conditions.length !== 1) return null;
  const [condition] = lane.conditions;
  if (
    condition.field !== field ||
    (condition.op !== 'gte' && condition.op !== 'gt')
  )
    return null;
  const value = condition.value;
  return typeof value === 'number' || typeof value === 'string' ? value : null;
}

/** Whether every case of the draft has the shape its splitter edits; otherwise the lanes are edited as conditions. */
function fitsMode(
  mode: SplitMode,
  field: string,
  lanes: readonly Lane[],
): boolean {
  const cases = lanes.filter((lane) => !lane.isDefault);
  if (mode === 'generic') return true;
  if (mode === 'scale')
    return cases.every((lane) => laneThreshold(lane, field) !== null);
  if (mode === 'choice')
    return cases.every((lane) => laneValues(lane, field) !== null);
  return cases.every((lane) => {
    const values = laneValues(lane, field);
    return (
      values?.length === 1 && (values[0] === 'true' || values[0] === 'false')
    );
  });
}

/** The lanes of the saved flows, and the field they split by. */
export function draftFromFlows(
  flows: readonly FlowListItem[],
  fields: readonly FlowField[],
): { draft: Draft; custom: boolean } {
  const ordered = [
    ...flows.filter((flow) => !flow.isDefault && flow.active),
    ...flows.filter((flow) => flow.isDefault),
  ];
  const lanes: Lane[] = ordered.map((flow) => ({
    key: flow.id,
    id: flow.id,
    version: flow.version,
    active: flow.active,
    name: '',
    isDefault: flow.isDefault,
    conditions: flow.definition.conditions,
    levels: flow.definition.levels,
  }));
  const named = lanes.map((lane, index) => ({
    ...lane,
    name: ordered[index]?.title ?? '',
  }));
  const used = new Set(
    named
      .filter((lane) => !lane.isDefault)
      .flatMap((lane) => lane.conditions.map((condition) => condition.field)),
  );
  if (used.size === 0)
    return { draft: { field: null, lanes: named }, custom: false };
  if (used.size > 1)
    return { draft: { field: null, lanes: named }, custom: true };
  const [field] = [...used];
  const mode = splitModeOf(fields.find((item) => item.name === field));
  const custom = !mode || !fitsMode(mode, field, named);
  return { draft: { field, lanes: named }, custom };
}

/** The mode the splitter takes for a draft: `generic` when the lanes do not fit the field's own shape. */
export function modeOf(
  draft: Draft,
  fields: readonly FlowField[],
  custom: boolean,
): SplitMode | null {
  if (!draft.field) return null;
  const mode = splitModeOf(fields.find((item) => item.name === draft.field));
  if (!mode) return 'generic';
  if (custom) return 'generic';
  return fitsMode(mode, draft.field, draft.lanes) ? mode : 'generic';
}

const emptyDefault = (): Lane => ({
  key: laneKey(),
  active: true,
  name: '',
  isDefault: true,
  conditions: [],
  levels: [],
});

/** Switching the field: the default lane's steps stay; the cases are rebuilt for the new field. */
export function splitBy(
  draft: Draft,
  field: FlowField | null,
  seed: { numberThresholds?: readonly number[] } = {},
): Draft {
  const rest = draft.lanes.find((lane) => lane.isDefault) ?? emptyDefault();
  if (!field) {
    // Not split: the first case's steps, if the default has none, become the only lane's.
    const first = draft.lanes.find((lane) => !lane.isDefault);
    return {
      field: null,
      lanes: [
        rest.levels.length || !first ? rest : { ...rest, levels: first.levels },
      ],
    };
  }
  const mode = splitModeOf(field);
  const template = rest.levels.length
    ? rest.levels
    : (draft.lanes.find((lane) => !lane.isDefault)?.levels ?? []);
  const copy = (): FlowLevel[] =>
    template.map((level, index) => ({
      ...level,
      key: `L${Date.now().toString(36)}${index}${counter++}`,
    }));
  if (mode === 'yesno')
    return {
      field: field.name,
      lanes: [
        {
          key: laneKey(),
          active: true,
          name: '',
          isDefault: false,
          conditions: [{ field: field.name, op: 'eq', value: 'true' }],
          levels: copy(),
        },
        {
          key: laneKey(),
          active: true,
          name: '',
          isDefault: false,
          conditions: [{ field: field.name, op: 'eq', value: 'false' }],
          levels: copy(),
        },
      ],
    };
  if (mode === 'scale' && seed.numberThresholds?.length)
    return {
      field: field.name,
      lanes: [
        ...[...seed.numberThresholds]
          .sort((a, b) => b - a)
          .map<Lane>((value) => ({
            key: laneKey(),
            active: true,
            name: '',
            isDefault: false,
            conditions: [{ field: field.name, op: 'gte', value }],
            levels: copy(),
          })),
        { ...rest, levels: rest.levels.length ? rest.levels : copy() },
      ],
    };
  // Choice, unit, person, catalog: no case yet; the person adds lanes.
  return { field: field.name, lanes: [{ ...rest, levels: rest.levels }] };
}

/** A case lane for the field: a threshold, a value set or an empty condition to fill. */
export function newCase(
  draft: Draft,
  mode: SplitMode,
  field: string,
  fill?: { values?: readonly string[]; threshold?: number | string },
): Lane {
  const base = draft.lanes.find((lane) => lane.isDefault);
  const levels = (base?.levels ?? []).map((level, index) => ({
    ...level,
    key: `L${Date.now().toString(36)}${index}${counter++}`,
  }));
  const condition: FlowCondition =
    mode === 'scale'
      ? { field, op: 'gte', value: fill?.threshold ?? 0 }
      : mode === 'choice'
        ? fill?.values && fill.values.length > 1
          ? { field, op: 'in', value: [...fill.values] }
          : { field, op: 'eq', value: fill?.values?.[0] ?? '' }
        : { field, op: 'within', value: '' };
  return {
    key: laneKey(),
    active: true,
    name: '',
    isDefault: false,
    conditions: [condition],
    levels,
  };
}

/** Keeps the cases first (scale lanes from the highest threshold down) and the default last. */
export function orderLanes(draft: Draft, mode: SplitMode | null): Draft {
  const cases = draft.lanes.filter((lane) => !lane.isDefault);
  const rest = draft.lanes.filter((lane) => lane.isDefault);
  if (mode === 'scale' && draft.field) {
    const field = draft.field;
    cases.sort((a, b) => {
      const x = Number(laneThreshold(a, field) ?? 0);
      const y = Number(laneThreshold(b, field) ?? 0);
      return y - x || 0;
    });
  }
  return { ...draft, lanes: [...cases, ...rest] };
}

export function replaceLane(
  draft: Draft,
  key: string,
  change: Partial<Lane>,
): Draft {
  return {
    ...draft,
    lanes: draft.lanes.map((lane) =>
      lane.key === key ? { ...lane, ...change } : lane,
    ),
  };
}

export function removeLane(draft: Draft, key: string): Draft {
  return { ...draft, lanes: draft.lanes.filter((lane) => lane.key !== key) };
}

/** The steps of a lane in short: the signature two lanes share when they say the same. */
export const stepsSignature = (lane: Pick<Lane, 'levels'>): string =>
  JSON.stringify(
    lane.levels.map((level) =>
      level.groups.map((group) => [group.mode, group.quorum, group.sources]),
    ),
  );

export interface IssueFix {
  readonly code:
    | 'mergeLanes'
    | 'removeLane'
    | 'reorder'
    | 'mergeSteps'
    | 'setDeadline'
    | 'addApprover'
    | 'openStep'
    | 'pickRole';
  readonly laneKey: string;
  readonly index?: number;
  readonly other?: string;
  readonly days?: number;
}

export interface Issue {
  readonly id: string;
  readonly severity: 'error' | 'hint';
  readonly laneKey: string;
  /** Translation key and its figures. */
  readonly text: {
    readonly key: string;
    readonly values: Record<string, unknown>;
  };
  readonly fix?: { readonly label: string; readonly fix: IssueFix };
}

/** What a saved version looks like: a lane compared with the one it comes from. */
export function laneChanged(
  lane: Lane,
  saved: ReadonlyMap<string, FlowListItem>,
): boolean {
  if (!lane.id) return true;
  const was = saved.get(lane.id);
  if (!was) return true;
  return !same(
    {
      conditions: was.definition.conditions,
      levels: was.definition.levels,
      name: was.title,
    },
    {
      conditions: lane.conditions,
      levels: lane.levels,
      name: lane.name || was.title,
    },
  );
}

export function stepChanged(
  lane: Lane,
  index: number,
  saved: ReadonlyMap<string, FlowListItem>,
): boolean {
  const was = lane.id
    ? saved.get(lane.id)?.definition.levels[index]
    : undefined;
  return !was || !same(was, lane.levels[index]);
}

/** Whether the draft differs from what is saved. */
export function draftDirty(
  draft: Draft,
  saved: readonly FlowListItem[],
): boolean {
  const byId = new Map(saved.map((flow) => [flow.id, flow]));
  const savedLanes = saved.filter((flow) => flow.active || flow.isDefault);
  if (draft.lanes.length !== savedLanes.length) return true;
  return draft.lanes.some((lane, index) => {
    if (laneChanged(lane, byId)) return true;
    const want = [
      ...savedLanes.filter((f) => !f.isDefault),
      ...savedLanes.filter((f) => f.isDefault),
    ][index];
    return want?.id !== lane.id;
  });
}

/** The definition a lane saves. */
export function definitionOf(lane: Lane): FlowDefinition {
  return {
    conditions: lane.isDefault ? [] : lane.conditions,
    levels: lane.levels,
  };
}

/** A first step for an empty lane: the head of the submitter's unit, as the first turn-on writes it. */
export function firstStep(title: string): FlowLevel {
  return { ...newLevel(0, title), groups: [newGroup()] };
}

/** The draft as the API takes it for `impact` and `resolve`. */
export function draftPayload(draft: Draft, titles: (lane: Lane) => string) {
  return draft.lanes.map((lane) => ({
    key: lane.key,
    ...(lane.id ? { id: lane.id } : {}),
    title: titles(lane),
    isDefault: lane.isDefault,
    definition: {
      conditions: lane.isDefault ? [] : lane.conditions,
      levels: lane.levels.map((level) => ({ ...level })),
    },
  }));
}

/**
 * Moves one value of a choice field to another lane (dragged, or tapped then the lane): out of the case that holds it,
 * into the target case's values. The default lane takes whatever no case holds, so moving to it only removes.
 */
export function moveChoice(
  draft: Draft,
  field: string,
  value: string,
  toKey: string,
): Draft {
  const valuesOf = (lane: Lane): string[] => laneValues(lane, field) ?? [];
  const conditionOf = (values: readonly string[]): FlowCondition[] =>
    values.length > 1
      ? [{ field, op: 'in', value: [...values] }]
      : [{ field, op: 'eq', value: values[0] ?? '' }];
  return {
    ...draft,
    lanes: draft.lanes.map((lane) => {
      if (lane.isDefault) return lane;
      const values = valuesOf(lane);
      if (lane.key === toKey)
        return values.includes(value)
          ? lane
          : {
              ...lane,
              conditions: conditionOf([...values.filter(Boolean), value]),
            };
      return values.includes(value)
        ? {
            ...lane,
            conditions: conditionOf(values.filter((item) => item !== value)),
          }
        : lane;
    }),
  };
}

/** Two lanes of a choice field that do the same become one: the second's values join the first, the second goes. */
export function mergeChoiceLanes(
  draft: Draft,
  field: string,
  keepKey: string,
  dropKey: string,
): Draft {
  const keep = draft.lanes.find((lane) => lane.key === keepKey);
  const drop = draft.lanes.find((lane) => lane.key === dropKey);
  if (!keep || !drop) return draft;
  const values = [
    ...new Set([
      ...(laneValues(keep, field) ?? []),
      ...(laneValues(drop, field) ?? []),
    ]),
  ];
  return removeLane(
    replaceLane(draft, keepKey, {
      conditions:
        values.length > 1
          ? [{ field, op: 'in', value: values }]
          : [{ field, op: 'eq', value: values[0] ?? '' }],
    }),
    dropKey,
  );
}
