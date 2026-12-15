import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import type { ConditionField, ValueLabel } from './data.js';
import { valueText, type NumberingCondition } from './model.js';

/**
 * When a pattern applies, in words: "Khi loại thanh toán là Thu tiền và …", or "Mọi chứng từ" for the default pattern.
 * Fields read as their titles and values as the names `valueLabel` knows (a unit's or person's name, Yes or No).
 * While the type's fields are still loading (`loading`), a grey bar stands where the words will be: the field's code
 * (`paymenttype`) and the choice's code (`receive`) are never shown as if they were the words.
 */
export function ConditionSummary({
  conditions,
  isDefault,
  kind,
  fields,
  valueLabel,
  loading = false,
}: {
  readonly conditions: readonly NumberingCondition[];
  readonly isDefault: boolean;
  readonly kind: 'document' | 'catalog';
  readonly fields?: readonly ConditionField[];
  readonly valueLabel?: ValueLabel;
  readonly loading?: boolean;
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
  if (loading)
    // The same grey bar as `Skeleton`, as a span: this text sits inside spans and table cells.
    return (
      <span
        data-slot='condition-summary-loading'
        aria-hidden='true'
        className='inline-block h-3.5 w-48 max-w-full animate-pulse rounded-md bg-muted align-middle'
      />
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
