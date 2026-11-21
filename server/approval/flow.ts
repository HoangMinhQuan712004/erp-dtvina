import type { DocumentType } from '../documents/registry.js';
import { isWithin, type OrgSnapshot } from '../organization/tree.js';

/**
 * An approval flow as an administrator saves it (approval.md, "Chọn luồng theo điều kiện", "Cấu hình một cấp duyệt",
 * "Nhóm trong cấp", "Nguồn người duyệt"). The shape is stored as JSON in `approvalFlowVersions.definition` and in the
 * snapshot of every run, so a field added later must have a default here: older versions keep running.
 */
export type DecisionMode = 'one' | 'all' | 'sequential' | 'quorum';
/** "Khi từ chối thì trả về": the submitter, the level before, a passed level the rejecter picks, or the end. */
export type ReturnTarget = 'submitter' | 'previous' | 'choose' | 'end';
/** "Sau khi sửa và gửi lại": from level 1, or straight to the level that rejected, keeping the levels before. */
export type ResubmitMode = 'restart' | 'resume';
export type OverdueAction = 'none' | 'escalate' | 'approve' | 'reject';

export const CONDITION_OPS = [
  'eq',
  'ne',
  'in',
  'gt',
  'gte',
  'lt',
  'lte',
  'within',
  'empty',
  'notEmpty',
] as const;
export type ConditionOp = (typeof CONDITION_OPS)[number];

/** "Số tiền > 50.000.000", "Trường K = X", "Đơn vị = Phòng 2" (within: the unit or below it). All must hold. */
export interface FlowCondition {
  readonly field: string;
  readonly op: ConditionOp;
  readonly value?: string | number | boolean | readonly (string | number)[];
}

/** One source of approvers; `alsoRole` keeps only the people who also hold that role ("đồng thời giữ vai trò"). */
export type ApproverSource = (
  | { readonly kind: 'user'; readonly userIds: readonly string[] }
  | { readonly kind: 'role'; readonly role: string }
  | { readonly kind: 'field'; readonly field: string }
  | { readonly kind: 'head'; readonly level: number }
  | { readonly kind: 'deputy'; readonly level: number }
  | {
      readonly kind: 'headChain';
      readonly levels?: number;
      readonly stopAt?: string;
    }
  | { readonly kind: 'unitHead'; readonly unitId: string }
  | { readonly kind: 'unitDeputies'; readonly unitId: string }
) & { readonly alsoRole?: string };
export type ApproverSourceKind = ApproverSource['kind'];
export const SOURCE_KINDS: readonly ApproverSourceKind[] = [
  'user',
  'role',
  'field',
  'head',
  'deputy',
  'headChain',
  'unitHead',
  'unitDeputies',
];

export interface FlowGroup {
  readonly title?: string;
  readonly sources: readonly ApproverSource[];
  readonly mode: DecisionMode;
  /** N of "Đủ số" (N trên tổng số). */
  readonly quorum?: number;
  /** "Không tìm được người duyệt": skip the group (default), or refuse Gửi duyệt. */
  readonly whenEmpty: 'skip' | 'error';
}

export interface FlowLevel {
  /** Stable within the flow across versions; a run names levels by index, the page by key. */
  readonly key: string;
  readonly title: string;
  readonly conditions: readonly FlowCondition[];
  readonly groups: readonly FlowGroup[];
  readonly returnTo: ReturnTarget;
  readonly resubmit: ResubmitMode;
  readonly allowAdd: boolean;
  readonly allowTransfer: boolean;
  /** Hours on the clock (approval.md, "Thời hạn"): a reminder after N, the overdue action after M. */
  readonly remindAfterHours: number | null;
  readonly dueAfterHours: number | null;
  readonly onOverdue: OverdueAction;
  /** "Không có nhóm nào còn người": refuse Gửi duyệt (default), or skip the level. */
  readonly whenEmpty: 'error' | 'skip';
}

export interface FlowDefinition {
  readonly conditions: readonly FlowCondition[];
  readonly levels: readonly FlowLevel[];
}

export const FLOW_LIMITS = {
  levels: 20,
  groups: 10,
  sources: 10,
  users: 50,
  conditions: 10,
  hours: 24 * 365,
} as const;

/** A flow that does not hold together; `field` is the path in the definition, such as `levels.1.groups.0.quorum`. */
export class FlowDefinitionError extends Error {
  constructor(
    message: string,
    readonly field: string,
  ) {
    super(message);
    this.name = 'FlowDefinitionError';
  }
}

/** Fields a condition may read: the type's own (not its lines) and the common ones a form shows. */
export function conditionFields(
  type: DocumentType,
): Readonly<
  Record<string, { readonly kind: string; readonly ref?: 'user' | 'unit' }>
> {
  const fields: Record<string, { kind: string; ref?: 'user' | 'unit' }> = {
    unitId: { kind: 'string', ref: 'unit' },
    ownerId: { kind: 'string', ref: 'user' },
    createdById: { kind: 'string', ref: 'user' },
    referenceNo: { kind: 'string' },
  };
  for (const [name, field] of Object.entries(type.fields))
    fields[name] = {
      kind: field.type,
      ...(field.ref ? { ref: field.ref } : {}),
    };
  return fields;
}

const ORDERED = new Set(['integer', 'decimal', 'date', 'datetime']);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const fail = (field: string, message: string): never => {
  throw new FlowDefinitionError(message, field);
};
const text = (value: unknown, field: string, max: number): string => {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    fail(field, `A text of 1 to ${max} characters.`);
  return (value as string).trim();
};
const optionalText = (value: unknown, field: string, max: number) =>
  value === undefined || value === null || value === ''
    ? undefined
    : text(value, field, max);
const integer = (value: unknown, field: string, min: number, max: number) => {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  )
    fail(field, `A whole number from ${min} to ${max}.`);
  return value as number;
};
const oneOf = <T extends string>(
  value: unknown,
  field: string,
  allowed: readonly T[],
  fallback: T,
): T => {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'string' || !allowed.includes(value as T))
    fail(field, `One of ${allowed.join(', ')}.`);
  return value as T;
};
const flag = (value: unknown, field: string, fallback: boolean) => {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'boolean') fail(field, 'true or false.');
  return value as boolean;
};
const ID = /^[A-Za-z0-9][A-Za-z0-9._@-]{0,63}$/u;
const id = (value: unknown, field: string) => {
  if (typeof value !== 'string' || !ID.test(value)) fail(field, 'An id.');
  return value as string;
};

function normalizeConditions(
  value: unknown,
  type: DocumentType,
  path: string,
): FlowCondition[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > FLOW_LIMITS.conditions)
    fail(path, `At most ${FLOW_LIMITS.conditions} conditions.`);
  const fields = conditionFields(type);
  return (value as unknown[]).map((raw, index) => {
    const at = `${path}.${index}`;
    if (!isRecord(raw)) fail(at, 'A condition.');
    const item = raw as Record<string, unknown>;
    const field = text(item.field, `${at}.field`, 64);
    const target = fields[field];
    if (!target) fail(`${at}.field`, `${type.key} has no field ${field}.`);
    const op = oneOf(item.op, `${at}.op`, CONDITION_OPS, 'eq');
    if (['gt', 'gte', 'lt', 'lte'].includes(op) && !ORDERED.has(target.kind))
      fail(`${at}.op`, `${field} is not a number or a date.`);
    if (op === 'within' && target.ref !== 'unit')
      fail(`${at}.op`, `${field} does not hold a unit.`);
    if (op === 'empty' || op === 'notEmpty') return { field, op };
    const scalar = (candidate: unknown, where: string): string | number => {
      if (target.kind === 'integer' || target.kind === 'decimal') {
        const number =
          typeof candidate === 'string' ? Number(candidate) : candidate;
        if (typeof number !== 'number' || !Number.isFinite(number))
          fail(where, 'A number.');
        return number as number;
      }
      if (target.kind === 'boolean') {
        if (typeof candidate === 'boolean') return String(candidate);
        if (candidate === 'true' || candidate === 'false') return candidate;
        fail(where, 'true or false.');
      }
      if (
        (typeof candidate !== 'string' && typeof candidate !== 'number') ||
        String(candidate).length > 200
      )
        fail(where, 'A value of at most 200 characters.');
      return String(candidate);
    };
    if (op === 'in') {
      if (
        !Array.isArray(item.value) ||
        !item.value.length ||
        item.value.length > 50
      )
        fail(`${at}.value`, 'A list of 1 to 50 values.');
      return {
        field,
        op,
        value: (item.value as unknown[]).map((entry, i) =>
          scalar(entry, `${at}.value.${i}`),
        ),
      };
    }
    return { field, op, value: scalar(item.value, `${at}.value`) };
  });
}

function normalizeSource(
  raw: unknown,
  type: DocumentType,
  path: string,
): ApproverSource {
  if (!isRecord(raw)) fail(path, 'An approver source.');
  const item = raw as Record<string, unknown>;
  const kind = oneOf(item.kind, `${path}.kind`, SOURCE_KINDS, 'user');
  const alsoRole = optionalText(item.alsoRole, `${path}.alsoRole`, 64);
  const extra = alsoRole ? { alsoRole } : {};
  switch (kind) {
    case 'user': {
      if (
        !Array.isArray(item.userIds) ||
        !item.userIds.length ||
        item.userIds.length > FLOW_LIMITS.users
      )
        fail(`${path}.userIds`, `1 to ${FLOW_LIMITS.users} people.`);
      const userIds = [
        ...new Set(
          (item.userIds as unknown[]).map((user, i) =>
            id(user, `${path}.userIds.${i}`),
          ),
        ),
      ];
      return { kind, userIds, ...extra };
    }
    case 'role':
      return { kind, role: text(item.role, `${path}.role`, 64), ...extra };
    case 'field': {
      const field = text(item.field, `${path}.field`, 64);
      if (conditionFields(type)[field]?.ref !== 'user')
        fail(`${path}.field`, `${field} does not hold a person.`);
      return { kind, field, ...extra };
    }
    case 'head':
    case 'deputy':
      return {
        kind,
        level: integer(item.level ?? 1, `${path}.level`, 1, 20),
        ...extra,
      };
    case 'headChain':
      return {
        kind,
        ...(item.levels === undefined || item.levels === null
          ? {}
          : { levels: integer(item.levels, `${path}.levels`, 1, 20) }),
        ...(item.stopAt === undefined || item.stopAt === null
          ? {}
          : { stopAt: id(item.stopAt, `${path}.stopAt`) }),
        ...extra,
      };
    case 'unitHead':
    case 'unitDeputies':
      return { kind, unitId: id(item.unitId, `${path}.unitId`), ...extra };
  }
}

function normalizeGroup(
  raw: unknown,
  type: DocumentType,
  path: string,
): FlowGroup {
  if (!isRecord(raw)) fail(path, 'A group.');
  const item = raw as Record<string, unknown>;
  if (
    !Array.isArray(item.sources) ||
    !item.sources.length ||
    item.sources.length > FLOW_LIMITS.sources
  )
    fail(`${path}.sources`, `1 to ${FLOW_LIMITS.sources} sources.`);
  const sources = (item.sources as unknown[]).map((source, index) =>
    normalizeSource(source, type, `${path}.sources.${index}`),
  );
  let mode = oneOf(
    item.mode,
    `${path}.mode`,
    ['one', 'all', 'sequential', 'quorum'] as const,
    'one',
  );
  // "Chuỗi trưởng đi lên ... phải đứng một mình trong nhóm, và nhóm đó luôn quyết theo kiểu Lần lượt."
  if (sources.some((source) => source.kind === 'headChain')) {
    if (sources.length > 1)
      fail(`${path}.sources`, 'The chain of heads stands alone in its group.');
    mode = 'sequential';
  }
  const title = optionalText(item.title, `${path}.title`, 200);
  return {
    ...(title ? { title } : {}),
    sources,
    mode,
    ...(mode === 'quorum'
      ? { quorum: integer(item.quorum, `${path}.quorum`, 1, 50) }
      : {}),
    whenEmpty: oneOf(
      item.whenEmpty,
      `${path}.whenEmpty`,
      ['skip', 'error'] as const,
      'skip',
    ),
  };
}

const hours = (value: unknown, field: string): number | null =>
  value === undefined || value === null
    ? null
    : integer(value, field, 1, FLOW_LIMITS.hours);

/** Checks and fills in a flow definition; the default flow has no conditions (approval.md). */
export function normalizeFlow(
  input: unknown,
  type: DocumentType,
  options: { readonly isDefault: boolean },
): FlowDefinition {
  if (!isRecord(input)) fail('', 'A flow definition.');
  const raw = input as Record<string, unknown>;
  const conditions = normalizeConditions(raw.conditions, type, 'conditions');
  if (options.isDefault && conditions.length)
    fail('conditions', 'The default flow has no conditions.');
  const levelsInput = raw.levels ?? [];
  if (!Array.isArray(levelsInput) || levelsInput.length > FLOW_LIMITS.levels)
    fail('levels', `At most ${FLOW_LIMITS.levels} levels.`);
  const keys = new Set<string>();
  const levels = (levelsInput as unknown[]).map((rawLevel, index) => {
    const at = `levels.${index}`;
    if (!isRecord(rawLevel)) fail(at, 'A level.');
    const level = rawLevel as Record<string, unknown>;
    const key =
      level.key === undefined || level.key === null || level.key === ''
        ? `L${index + 1}`
        : id(level.key, `${at}.key`);
    if (keys.has(key)) fail(`${at}.key`, `Two levels use the key ${key}.`);
    keys.add(key);
    if (
      !Array.isArray(level.groups) ||
      !level.groups.length ||
      level.groups.length > FLOW_LIMITS.groups
    )
      fail(`${at}.groups`, `1 to ${FLOW_LIMITS.groups} groups.`);
    const remindAfterHours = hours(
      level.remindAfterHours,
      `${at}.remindAfterHours`,
    );
    const dueAfterHours = hours(level.dueAfterHours, `${at}.dueAfterHours`);
    if (
      remindAfterHours !== null &&
      dueAfterHours !== null &&
      remindAfterHours >= dueAfterHours
    )
      fail(`${at}.remindAfterHours`, 'The reminder comes before the deadline.');
    const onOverdue = oneOf(
      level.onOverdue,
      `${at}.onOverdue`,
      ['none', 'escalate', 'approve', 'reject'] as const,
      'none',
    );
    if (onOverdue !== 'none' && dueAfterHours === null)
      fail(`${at}.dueAfterHours`, 'An overdue action needs a deadline.');
    return {
      key,
      title: text(level.title, `${at}.title`, 200),
      conditions: normalizeConditions(
        level.conditions,
        type,
        `${at}.conditions`,
      ),
      groups: (level.groups as unknown[]).map((group, i) =>
        normalizeGroup(group, type, `${at}.groups.${i}`),
      ),
      returnTo: oneOf(
        level.returnTo,
        `${at}.returnTo`,
        ['submitter', 'previous', 'choose', 'end'] as const,
        'submitter',
      ),
      resubmit: oneOf(
        level.resubmit,
        `${at}.resubmit`,
        ['restart', 'resume'] as const,
        'restart',
      ),
      allowAdd: flag(level.allowAdd, `${at}.allowAdd`, false),
      allowTransfer: flag(level.allowTransfer, `${at}.allowTransfer`, false),
      remindAfterHours,
      dueAfterHours,
      onOverdue,
      whenEmpty: oneOf(
        level.whenEmpty,
        `${at}.whenEmpty`,
        ['error', 'skip'] as const,
        'error',
      ),
    } satisfies FlowLevel;
  });
  return { conditions, levels };
}

/** Reads a stored definition back; a stored one was checked when saved, so only the shape is trusted. */
export function parseFlow(value: unknown): FlowDefinition {
  const parsed: unknown =
    typeof value === 'string' ? (JSON.parse(value) as unknown) : value;
  const raw = isRecord(parsed) ? parsed : {};
  return {
    conditions: Array.isArray(raw.conditions)
      ? (raw.conditions as FlowCondition[])
      : [],
    levels: Array.isArray(raw.levels) ? (raw.levels as FlowLevel[]) : [],
  };
}

/** A stored value as text: scalars as themselves, anything else as JSON (never "[object Object]"). */
const asText = (value: unknown): string =>
  value === null || value === undefined
    ? ''
    : typeof value === 'string'
      ? value
      : typeof value === 'number' ||
          typeof value === 'boolean' ||
          typeof value === 'bigint'
        ? String(value)
        : JSON.stringify(value);
const comparable = (value: unknown): number | string | undefined => {
  if (value === null || value === undefined || value === '') return undefined;
  if (typeof value === 'number') return value;
  if (value instanceof Date) return value.getTime();
  const text = asText(value);
  const number = Number(text);
  if (text.trim() !== '' && Number.isFinite(number)) return number;
  const time = Date.parse(text);
  return Number.isNaN(time) ? text : time;
};
const same = (actual: unknown, expected: unknown): boolean => {
  const a = comparable(actual);
  const b = comparable(expected);
  if (typeof a === 'number' && typeof b === 'number') return a === b;
  return asText(actual) === asText(expected);
};

/** Whether every condition holds on the document as submitted. Pure: the snapshot answers `within`. */
export function conditionsHold(
  conditions: readonly FlowCondition[],
  record: Readonly<Record<string, unknown>>,
  snapshot: OrgSnapshot,
): boolean {
  return conditions.every((condition) => {
    const actual = record[condition.field];
    switch (condition.op) {
      case 'empty':
        return actual === null || actual === undefined || actual === '';
      case 'notEmpty':
        return !(actual === null || actual === undefined || actual === '');
      case 'eq':
        return same(actual, condition.value);
      case 'ne':
        return !same(actual, condition.value);
      case 'in':
        return (
          Array.isArray(condition.value) &&
          condition.value.some((value) => same(actual, value))
        );
      case 'within':
        return (
          typeof actual === 'string' &&
          typeof condition.value === 'string' &&
          isWithin(snapshot, actual, condition.value)
        );
      default: {
        const a = comparable(actual);
        const b = comparable(condition.value);
        if (a === undefined || b === undefined || typeof a !== typeof b)
          return false;
        if (condition.op === 'gt') return a > b;
        if (condition.op === 'gte') return a >= b;
        if (condition.op === 'lt') return a < b;
        return a <= b;
      }
    }
  });
}
