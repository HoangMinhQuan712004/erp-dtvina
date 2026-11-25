import { useTranslation } from '@nocobase/i18n/client';

import type { RecordSummaryItem } from '#components/record-page/context';
import type { RecordPageBundle } from '#components/record-page/model';

import { formatAmount, textOf } from './form-model.js';

/** "Hạn mức công nợ" and "Số ngày được nợ" of a customer (docs/design/catalogs.md, "Ngăn bản ghi"). */
export function useCustomerSummary(
  bundle: RecordPageBundle | undefined,
): readonly RecordSummaryItem[] {
  const { t, i18n } = useTranslation();
  if (!bundle) return [];
  const limit = textOf(bundle.record.creditLimit);
  const days = textOf(bundle.record.creditDays);
  const unset = t('catalogs.common.unset');
  // Plain text: the folded summary of a narrow drawer writes only strings.
  return [
    {
      label: t('catalogs.fields.creditLimit'),
      value: limit
        ? `${formatAmount(limit, i18n.language)} ${t('catalogs.common.currency')}`
        : unset,
    },
    {
      label: t('catalogs.fields.creditDays'),
      value: days
        ? t('catalogs.common.dayCount', { count: Number(days) })
        : unset,
    },
  ];
}
