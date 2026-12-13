import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import type { ConditionField, ValueLabel } from './data.js';
import { valueText, type NumberingCondition } from './model.js';

/**
 * When a pattern applies, in words: "Khi loại thanh toán là Thu tiền và …", or "Mọi chứng từ" for the default pattern.
 * Fields read as their titles and values as the names `valueLabel` knows (a unit's or person's name, Yes or No).
 */
export function ConditionSummary({
  conditions,
  isDefault,
  kind,
  fields,
  valueLabel,
}: {
  readonly conditions: readonly NumberingCondition[];
  readonly isDefault: boolean;
  readonly kind: 'document' | 'catalog';
  readonly fields?: readonly ConditionField[];
  readonly valueLabel?: ValueLabel;
}): ReactElement {
  const { t } = useTranslation();
  if (isDefault || !conditions.length)
    return (
      <span>
        {t(
          kind === 'catalog'
            ? 'numberingRedo.allRecords'
            : 'numberingRedo.allDocuments',
        )}
      </span>
    );
  const titleOf = (name: string) =>
    fields?.find((field) => field.name === name)?.title ??
    (name === 'unitId' || name === 'referenceNo'
      ? t(`numbering.admin.fields.${name}`)
      : name);
  return (
    <span className='min-w-0 break-words'>
      {t('numberingRedo.when')}{' '}
      {conditions.map((condition, index) => (
        <span
          key={`${condition.field}:${condition.op}:${String(condition.value)}`}
        >
          {index > 0 ? ` ${t('numbering.admin.conditionAnd')} ` : null}
          {titleOf(condition.field).toLocaleLowerCase()}{' '}
          {t(`numberingRedo.ops.${condition.op}`)}{' '}
          <span className='font-medium'>
            {(Array.isArray(condition.value)
              ? (condition.value as readonly string[])
              : [valueText(condition.value)]
            )
              .map((value) =>
                valueLabel ? valueLabel(condition.field, value) : value,
              )
              .join(', ')}
          </span>
        </span>
      ))}
    </span>
  );
}
