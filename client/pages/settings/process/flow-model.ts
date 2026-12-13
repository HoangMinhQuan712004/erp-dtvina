/**
 * Approval flows as the editor holds them (server/approval/flow.ts holds the rules the server checks; the shapes here
 * follow it). The editor keeps a draft with a client key per level, group, source and condition so React rows stay
 * stable while they move; `toDefinition` drops those keys before saving.
 */

import { amountWords } from '#lib/grouped-number';

export { amountWords };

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
export const SOURCE_KINDS = [
  'user',
  'role',
  'field',
  'head',
  'deputy',
  'headChain',
  'unitHead',
  'unitDeputies',
] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];
export const MODES = ['one', 'all', 'sequential', 'quorum'] as const;
export type Mode = (typeof MODES)[number];
export const RETURN_TARGETS = [
  'submitter',
  'previous',
  'choose',
  'end',
] as const;
export const RESUBMIT = ['restart', 'resume'] as const;
export const OVERDUE = ['none', 'escalate', 'approve', 'reject'] as const;

export const FLOW_LIMITS = {
  levels: 20,
  groups: 10,
  sources: 10,
  users: 50,
  conditions: 10,
  hours: 24 * 365,
} as const;

/** A field the flow may test or take people from (`GET /approvals/types/:type/fields`). */
export interface FlowField {
  readonly name: string;
  readonly kind: string;
  readonly ref?: 'user' | 'unit';
  readonly title: string;
  /** The values of a choice field, as the server lists them (`approvals/types/:type/fields`). */
  readonly options?: readonly {
    readonly value: string;
    readonly title: string;
  }[];
  /** The catalog a field points at, when it does. */
  readonly catalog?: string;
}

export interface FlowCondition {
  readonly field: string;
  readonly op: ConditionOp;
  readonly value?: string | number | boolean | readonly (string | number)[];
}

export type FlowSource = (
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

export interface FlowGroup {
  readonly title?: string;
  readonly sources: readonly FlowSource[];
  readonly mode: Mode;
  readonly quorum?: number;
  readonly whenEmpty: 'skip' | 'error';
}

export interface FlowLevel {
  readonly key: string;
  readonly title: string;
  readonly conditions: readonly FlowCondition[];
  readonly groups: readonly FlowGroup[];
  readonly returnTo: (typeof RETURN_TARGETS)[number];
  readonly resubmit: (typeof RESUBMIT)[number];
  readonly allowAdd: boolean;
  readonly allowTransfer: boolean;
  readonly remindAfterHours: number | null;
  readonly dueAfterHours: number | null;
  readonly onOverdue: (typeof OVERDUE)[number];
  readonly whenEmpty: 'error' | 'skip';
}

export interface FlowDefinition {
  readonly conditions: readonly FlowCondition[];
  readonly levels: readonly FlowLevel[];
}

export interface FlowVersionRow {
  readonly id: string;
  readonly flowId: string;
  readonly version: number;
  readonly title: string;
  readonly savedById: string | null;
  readonly savedByName?: string | null;
  readonly savedAt: string;
}

export interface FlowDetail {
  readonly id: string;
  readonly type: string;
  readonly title: string;
  readonly sort: number;
  readonly isDefault: boolean;
  readonly active: boolean;
  readonly version: number;
  readonly definition: FlowDefinition;
  readonly versions: readonly FlowVersionRow[];
  readonly used: boolean;
}

export interface FlowListItem {
  readonly id: string;
  readonly type: string;
  readonly title: string;
  readonly sort: number;
  readonly isDefault: boolean;
  readonly active: boolean;
  readonly version: number;
  readonly definition: FlowDefinition;
  readonly levelCount: number;
}

/** People and units the editor already resolved, so a sentence names them rather than their ids. */
export interface FlowNames {
  readonly user: (id: string) => string | undefined;
  readonly unit: (id: string) => string | undefined;
  readonly role: (key: string) => string;
  /** The name of a catalog record a condition names (a supplier), when it is known. */
  readonly catalog?: (id: string) => string | undefined;
}

type T = (key: string, options?: Record<string, unknown>) => string;

const NUMBER_KINDS = new Set([
  'integer',
  'decimal',
  'number',
  'float',
  'bigInt',
  'money',
]);
const DATE_KINDS = new Set(['date', 'dateOnly', 'datetime', 'timestamp']);

/** The tests a field allows, as the server allows them. */
export function opsFor(field: FlowField | undefined): readonly ConditionOp[] {
  if (!field) return ['eq'];
  if (field.ref === 'unit') return ['eq', 'ne', 'within', 'empty', 'notEmpty'];
  if (NUMBER_KINDS.has(field.kind) || DATE_KINDS.has(field.kind))
    return ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'empty', 'notEmpty'];
  if (field.kind === 'boolean') return ['eq', 'ne', 'empty', 'notEmpty'];
  return ['eq', 'ne', 'in', 'empty', 'notEmpty'];
}

export function isNumberField(field: FlowField | undefined): boolean {
  return Boolean(field && NUMBER_KINDS.has(field.kind));
}

export function isDateField(field: FlowField | undefined): boolean {
  return Boolean(field && DATE_KINDS.has(field.kind));
}

export function newLevel(index: number, title: string): FlowLevel {
  return {
    key: `L${Date.now().toString(36)}${index}`,
    title,
    conditions: [],
    groups: [newGroup()],
    returnTo: 'submitter',
    resubmit: 'restart',
    allowAdd: true,
    allowTransfer: true,
    remindAfterHours: null,
    dueAfterHours: null,
    onOverdue: 'none',
    whenEmpty: 'error',
  };
}

export function newGroup(): FlowGroup {
  return {
    sources: [{ kind: 'head', level: 1 }],
    mode: 'one',
    whenEmpty: 'skip',
  };
}

export function newSource(kind: SourceKind): FlowSource {
  switch (kind) {
    case 'user':
      return { kind, userIds: [] };
    case 'role':
      return { kind, role: '' };
    case 'field':
      return { kind, field: '' };
    case 'head':
    case 'deputy':
      return { kind, level: 1 };
    case 'headChain':
      return { kind };
    case 'unitHead':
    case 'unitDeputies':
      return { kind, unitId: '' };
  }
}

/** Moves one item of a list by `by` places; the list unchanged at either end. */
export function move<V>(
  list: readonly V[],
  index: number,
  by: -1 | 1,
): readonly V[] {
  const target = index + by;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}

export function replaceAt<V>(
  list: readonly V[],
  index: number,
  value: V,
): readonly V[] {
  return list.map((item, i) => (i === index ? value : item));
}

export function removeAt<V>(list: readonly V[], index: number): readonly V[] {
  return list.filter((_, i) => i !== index);
}

export function insertAt<V>(
  list: readonly V[],
  index: number,
  value: V,
): readonly V[] {
  return [...list.slice(0, index), value, ...list.slice(index)];
}

function valueWords(
  condition: FlowCondition,
  field: FlowField | undefined,
  t: T,
  names: FlowNames,
  locale: string,
): string {
  const one = (value: string | number | boolean): string => {
    if (typeof value === 'boolean' || value === 'true' || value === 'false')
      return t(
        value === true || value === 'true'
          ? 'approval.task.yes'
          : 'approval.task.no',
      );
    if (field?.ref === 'unit')
      return names.unit(String(value)) ?? String(value);
    if (field?.ref === 'user')
      return names.user(String(value)) ?? String(value);
    if (field?.kind === 'catalog')
      return names.catalog?.(String(value)) ?? String(value);
    if (
      typeof value === 'number' ||
      (isNumberField(field) && !Number.isNaN(Number(value)))
    )
      return amountWords(Number(value), locale, t);
    return String(value);
  };
  const value = condition.value;
  if (value === undefined) return '';
  return Array.isArray(value)
    ? value.map(one).join(', ')
    : one(value as string | number | boolean);
}

/** "Số tiền trên 50 triệu": one condition in words. */
export function conditionSentence(
  condition: FlowCondition,
  fields: readonly FlowField[],
  t: T,
  names: FlowNames,
  locale: string,
): string {
  const field = fields.find((item) => item.name === condition.field);
  const name = field
    ? t(field.title, { defaultValue: field.name })
    : condition.field;
  return t(`process.admin.flow.condition.sentence.${condition.op}`, {
    field: name,
    value: valueWords(condition, field, t, names, locale),
  });
}

/** Every condition joined, or the "always" sentence when there is none. */
export function conditionsSentence(
  conditions: readonly FlowCondition[],
  fields: readonly FlowField[],
  t: T,
  names: FlowNames,
  locale: string,
  none: string,
): string {
  if (!conditions.length) return none;
  const parts: string[] = [];
  for (let index = 0; index < conditions.length; index += 1) {
    const item = conditions[index];
    const next = conditions[index + 1];
    // "từ A" followed by "đến B" on one field reads as one range, as the editor shows it.
    if (
      item.op === 'gte' &&
      next?.op === 'lte' &&
      next.field === item.field &&
      item.value !== undefined &&
      next.value !== undefined
    ) {
      const field = fields.find((entry) => entry.name === item.field);
      parts.push(
        t('process.admin.flow.condition.sentence.between', {
          field: field
            ? t(field.title, { defaultValue: field.name })
            : item.field,
          value: valueWords(item, field, t, names, locale),
          to: valueWords(next, field, t, names, locale),
        }),
      );
      index += 1;
      continue;
    }
    parts.push(conditionSentence(item, fields, t, names, locale));
  }
  return parts.join(t('process.admin.flow.condition.and'));
}

/** "Trưởng đơn vị cấp 1": one source in words. */
export function sourceSentence(
  source: FlowSource,
  fields: readonly FlowField[],
  t: T,
  names: FlowNames,
): string {
  let words: string;
  switch (source.kind) {
    case 'user':
      words = source.userIds.length
        ? source.userIds
            .map((id) => names.user(id) ?? t('approval.progress.someone'))
            .join(', ')
        : t('process.admin.flow.source.nobody');
      break;
    case 'role':
      words = t('process.admin.flow.source.sentence.role', {
        role: source.role ? names.role(source.role) : '…',
      });
      break;
    case 'field': {
      const field = fields.find((item) => item.name === source.field);
      words = t('process.admin.flow.source.sentence.field', {
        field: field
          ? t(field.title, { defaultValue: field.name })
          : source.field || '…',
      });
      break;
    }
    case 'head':
    case 'deputy':
      words = t(`process.admin.flow.source.sentence.${source.kind}`, {
        level: source.level,
      });
      break;
    case 'headChain':
      words = source.levels
        ? t('process.admin.flow.source.sentence.headChainN', {
            count: source.levels,
          })
        : t('process.admin.flow.source.sentence.headChain');
      if (source.stopAt)
        words += ` ${t('process.admin.flow.source.sentence.stopAt', { unit: names.unit(source.stopAt) ?? source.stopAt })}`;
      break;
    case 'unitHead':
    case 'unitDeputies':
      words = t(`process.admin.flow.source.sentence.${source.kind}`, {
        unit: source.unitId
          ? (names.unit(source.unitId) ?? source.unitId)
          : '…',
      });
      break;
  }
  return source.alsoRole
    ? `${words} ${t('process.admin.flow.source.sentence.alsoRole', { role: names.role(source.alsoRole) })}`
    : words;
}

/** "Một người trong: Trưởng đơn vị cấp 1": a group in words. */
export function groupSentence(
  group: FlowGroup,
  fields: readonly FlowField[],
  t: T,
  names: FlowNames,
): string {
  const mode =
    group.mode === 'quorum'
      ? t('process.admin.flow.mode.quorumN', { count: group.quorum ?? 1 })
      : t(`process.admin.flow.mode.short.${group.mode}`);
  return t('process.admin.flow.group.sentence', {
    mode,
    sources: group.sources
      .map((source) => sourceSentence(source, fields, t, names))
      .join('; '),
  });
}

/** The definition to save: the draft as the server reads it, nothing empty sent where the server wants it left out. */
export function toDefinition(draft: FlowDefinition): FlowDefinition {
  return {
    conditions: draft.conditions,
    levels: draft.levels.map((level) => ({
      ...level,
      groups: level.groups.map((group) => {
        const { quorum, title, ...rest } = group;
        return {
          ...rest,
          ...(title?.trim() ? { title: title.trim() } : {}),
          ...(group.mode === 'quorum' ? { quorum: quorum ?? 1 } : {}),
          sources: group.sources.map((source) => {
            const { alsoRole, ...own } = source;
            return alsoRole ? { ...own, alsoRole } : own;
          }),
        };
      }),
    })),
  };
}

/**
 * A server field path (`definition.levels.1.groups.0.quorum`) as what the editor shows: which level (by index) and
 * which part, so the editor opens that level and focuses the control with the matching `data-flow-path`.
 */
export function pathOf(
  field: string | undefined,
): { readonly level: number | null; readonly path: string } | null {
  if (!field) return null;
  const path = field.replace(/^definition\.?/u, '');
  const match = /^levels\.(\d+)/u.exec(path);
  return { level: match ? Number(match[1]) : null, path };
}

/** The editor's draft: the flow's title and definition. */
export interface FlowDraft {
  readonly title: string;
  readonly definition: FlowDefinition;
}

/** What the draft breaks, by editor path, as translation keys: the checks the server makes, before it is asked. */
export function draftProblems(
  draft: FlowDraft,
  isDefault: boolean,
): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!draft.title.trim()) problems.title = 'process.admin.flow.problems.title';
  const conditions = (list: readonly FlowCondition[], at: string) =>
    list.forEach((condition, index) => {
      if (condition.op === 'empty' || condition.op === 'notEmpty') return;
      const value = condition.value;
      if (
        value === undefined ||
        value === '' ||
        (Array.isArray(value) &&
          (!value.length || value.some((item) => String(item).trim() === '')))
      )
        problems[`${at}.${index}.value`] = 'process.admin.flow.problems.value';
    });
  if (!isDefault) conditions(draft.definition.conditions, 'conditions');
  draft.definition.levels.forEach((level, index) => {
    const at = `levels.${index}`;
    if (!level.title.trim())
      problems[`${at}.title`] = 'process.admin.flow.problems.title';
    conditions(level.conditions, `${at}.conditions`);
    level.groups.forEach((group, groupIndex) => {
      const g = `${at}.groups.${groupIndex}`;
      if (!group.sources.length)
        problems[`${g}.sources`] = 'process.admin.flow.problems.sources';
      if (
        group.mode === 'quorum' &&
        (!group.quorum || group.quorum < 1 || group.quorum > 50)
      )
        problems[`${g}.quorum`] = 'process.admin.flow.problems.quorum';
      group.sources.forEach((source, sourceIndex) => {
        const s = `${g}.sources.${sourceIndex}`;
        if (source.kind === 'user' && !source.userIds.length)
          problems[`${s}.userIds`] = 'process.admin.flow.problems.people';
        if (source.kind === 'role' && !source.role)
          problems[`${s}.role`] = 'process.admin.flow.problems.role';
        if (source.kind === 'field' && !source.field)
          problems[`${s}.field`] = 'process.admin.flow.problems.field';
        if (
          (source.kind === 'head' || source.kind === 'deputy') &&
          (source.level < 1 || source.level > 20)
        )
          problems[`${s}.level`] = 'process.admin.flow.problems.headLevel';
        if (
          source.kind === 'headChain' &&
          source.levels !== undefined &&
          (source.levels < 1 || source.levels > 20)
        )
          problems[`${s}.levels`] = 'process.admin.flow.problems.headLevel';
        if (
          (source.kind === 'unitHead' || source.kind === 'unitDeputies') &&
          !source.unitId
        )
          problems[`${s}.unitId`] = 'process.admin.flow.problems.unit';
      });
    });
    const hours = (
      value: number | null,
      key: 'remindAfterHours' | 'dueAfterHours',
    ) => {
      if (value !== null && (value < 1 || value > 8760))
        problems[`${at}.${key}`] = 'process.admin.flow.problems.hours';
    };
    hours(level.remindAfterHours, 'remindAfterHours');
    hours(level.dueAfterHours, 'dueAfterHours');
    if (
      level.remindAfterHours !== null &&
      level.dueAfterHours !== null &&
      level.remindAfterHours >= level.dueAfterHours
    )
      problems[`${at}.remindAfterHours`] =
        'process.admin.flow.problems.remindBeforeDue';
  });
  return problems;
}
