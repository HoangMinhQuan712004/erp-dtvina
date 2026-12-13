import {
  CONDITION_OPS,
  FlowDefinitionError,
  SOURCE_KINDS,
  conditionsHold as graphConditionsHold,
  fail,
  flag,
  hours,
  id,
  integer,
  isRecord,
  normalizeConditions as graphNormalizeConditions,
  normalizeSource as graphNormalizeSource,
  oneOf,
  optionalText,
  text,
  type ApproverSource,
  type ApproverSourceKind,
  type ConditionOp,
  type DecisionMode,
  type FlowCondition,
  type OverdueAction,
  type ResubmitMode,
  type ReturnTarget,
} from '@erp2/approval-graph';

import type { DocumentType } from '../documents/registry.js';
import { isWithin, type OrgSnapshot } from '../organization/tree.js';

/**
 * An approval flow of the first shape (schema 1), as an administrator saved it before the flows became diagrams
 * (approval.md, "Chọn luồng theo điều kiện", "Cấu hình một cấp duyệt", "Nhóm trong cấp", "Nguồn người duyệt"). The
 * shape is stored as JSON in `approvalFlowVersions.definition` and in the snapshot of every run, so a field added
 * later must have a default here: older versions keep running. Flows saved from 2026-12-14 are diagrams
 * (`@erp2/approval-graph`, schema 2); versions of this shape still run for the runs that took them, and a returned
 * run set to "gửi lại thì duyệt tiếp" resumes on its old version.
 *
 * The pieces both shapes share (a condition, an approver source, the types behind them) live in the package.
 */
export {
  CONDITION_OPS,
  FlowDefinitionError,
  SOURCE_KINDS,
  type ApproverSource,
  type ApproverSourceKind,
  type ConditionOp,
  type DecisionMode,
  type FlowCondition,
  type OverdueAction,
  type ResubmitMode,
  type ReturnTarget,
};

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

function normalizeConditions(
  value: unknown,
  type: DocumentType,
  path: string,
): FlowCondition[] {
  return graphNormalizeConditions(value, conditionFields(type), type.key, path);
}

function normalizeSource(
  raw: unknown,
  type: DocumentType,
  path: string,
): ApproverSource {
  return graphNormalizeSource(raw, conditionFields(type), path);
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

/** Whether every condition holds on the document as submitted. Pure: the snapshot answers `within`. */
export function conditionsHold(
  conditions: readonly FlowCondition[],
  record: Readonly<Record<string, unknown>>,
  snapshot: OrgSnapshot,
): boolean {
  return graphConditionsHold(conditions, record, (unit, root) =>
    isWithin(snapshot, unit, root),
  );
}
