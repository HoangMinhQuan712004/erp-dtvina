import { useTranslation } from '@nocobase/i18n/client';
import { fieldLabel } from '#components/approval/field-label';
import { useMemo, type ReactElement } from 'react';

import {
  ConditionSentences,
  type SentenceField,
} from '#components/condition-sentences';

import { UserPicker } from '../organization/user-picker.js';
import {
  FLOW_LIMITS,
  isDateField,
  isNumberField,
  type FlowCondition,
} from './flow-model.js';
import type { EditorContext } from './flow-parts.js';

const MONEYISH =
  /total|amount|price|value|cost|paid|outstanding|balance|money/iu;

/** The fields most approvals depend on, offered first under their own heading (docs/design/lam-lai-chung-tu.md, mục 2.2). */
const COMMON_FIELDS = [
  'grandTotal',
  'total',
  'netTotal',
  'supplier',
  'customer',
  'unitId',
  'createdById',
  'ownerId',
  'currency',
] as const;

/**
 * The conditions of a flow, a level or a case (docs/design/lam-lai-5-module.md, "Điều kiện"). The sentence editor is
 * shared (`#components/condition-sentences`); this wrapper describes the fields of an approval type to it.
 */
export function ConditionsEditor({
  conditions,
  onChange,
  context,
  path,
  emptyText,
  autoFocus,
}: {
  readonly conditions: readonly FlowCondition[];
  readonly onChange: (conditions: readonly FlowCondition[]) => void;
  readonly context: EditorContext;
  /** `conditions` or `levels.2.conditions`. */
  readonly path: string;
  readonly emptyText: string;
  /** Puts the cursor in the first row's value box (a drawer that has just opened on a ready-made condition). */
  readonly autoFocus?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { fields, readOnly, names, problem, typeKey } = context;
  const sentenceFields = useMemo<readonly SentenceField[]>(() => {
    const grouped =
      fields.length >= 12 &&
      fields.some((f) => (COMMON_FIELDS as readonly string[]).includes(f.name));
    const base = fields.map((item): SentenceField => {
      const common = (COMMON_FIELDS as readonly string[]).includes(item.name);
      return {
        name: item.name,
        title: fieldLabel(item, t),
        family: isNumberField(item)
          ? 'num'
          : isDateField(item)
            ? 'date'
            : item.kind === 'boolean'
              ? 'bool'
              : 'text',
        ref: item.ref,
        money:
          item.kind === 'money' ||
          (isNumberField(item) && MONEYISH.test(item.name)),
        optionsSource:
          item.kind === 'catalog' && typeKey
            ? `documents/${encodeURIComponent(typeKey)}/options/${encodeURIComponent(item.name)}`
            : undefined,
        group: grouped
          ? t(
              common
                ? 'chungTu.process.step.commonFields'
                : 'chungTu.process.step.allFields',
            )
          : undefined,
      };
    });
    if (!grouped) return base;
    const rank = (item: SentenceField): number =>
      (COMMON_FIELDS as readonly string[]).indexOf(item.name);
    const common = base
      .filter((item) => rank(item) >= 0)
      .sort((a, b) => rank(a) - rank(b));
    return [...common, ...base.filter((item) => rank(item) < 0)];
  }, [fields, t, typeKey]);
  return (
    <ConditionSentences
      conditions={conditions}
      onChange={(next) => onChange(next)}
      fields={sentenceFields}
      names={names}
      readOnly={readOnly}
      problem={problem}
      path={path}
      emptyText={emptyText}
      autoFocus={autoFocus}
      maxConditions={FLOW_LIMITS.conditions}
      ranges
      renderPeople={(props) => (
        <UserPicker source='approvals/userOptions' {...props} />
      )}
    />
  );
}
