import { useTranslation } from '@nocobase/i18n/client';

import type { RecordSummaryItem } from '#components/record-page/context';
import type { RecordPageBundle } from '#components/record-page/model';

import { formatAmount, textOf } from './form-model.js';

/**
 * "Hạn mức công nợ" and "Điều khoản thanh toán" of a customer (docs/design/catalogs.md, "Ngăn bản ghi"). The limit is the
 * one row of the credit limit table (one company); the terms are the payment terms template the customer names.
 */
export function useCustomerSummary(
  bundle: RecordPageBundle | undefined,
): readonly RecordSummaryItem[] {
  const { t, i18n } = useTranslation();
  if (!bundle) return [];
  const rows = (
    bundle.record.lines as Record<string, Record<string, unknown>[]> | undefined
  )?.creditLimits;
  const limit = textOf(rows?.[0]?.creditLimit);
  const termsId = textOf(bundle.record.paymentTerms);
  const terms = termsId
    ? bundle.refs?.catalogs?.paymentTermsTemplate?.[termsId]?.name
    : undefined;
  // A number with nothing to say is left out (rule 18): no "Chưa đặt" rows, and without any the page is one column.
  const items: RecordSummaryItem[] = [];
  if (limit)
    items.push({
      label: t('catalogs.fields.creditLimit'),
      value: `${formatAmount(limit, i18n.language)} ${t('catalogs.common.currency')}`,
    });
  if (terms)
    items.push({ label: t('catalogs.fields.paymentTerms'), value: terms });
  // Plain text: the folded summary of a narrow drawer writes only strings.
  return items;
}
