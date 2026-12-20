import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useState } from 'react';

import type { RecordSummaryItem } from '#components/record-page/context';
import type { RecordPageBundle } from '#components/record-page/model';
import { companyToday } from '#lib/company-day';
import { useFeatureOff } from '#lib/features';

import { useRoutePaths } from '../accounting/home/use-route-paths.js';

import { formatAmount, textOf } from './form-model.js';

interface Debt {
  readonly outstanding: number;
  readonly originals?: readonly {
    readonly currency: string;
    readonly amount: number;
  }[];
}

/** A money row: the figure with its unit at the right edge, as every amount stands. */
const moneyItem = (label: string, words: string): RecordSummaryItem => ({
  label,
  value: <span className='w-full text-right whitespace-nowrap'>{words}</span>,
  text: words,
});

/**
 * What the customer owes today in each foreign currency, and all of it in the company's (the ageing summary of this
 * customer). Nothing for a customer with no foreign debt, without the right to the report, or with foreign currencies off.
 */
function useForeignDebt(id: string): readonly RecordSummaryItem[] {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const off = useFeatureOff('foreignCurrency');
  // With Kế toán off the same figure comes from Bán hàng's own aging (`sales.reports`).
  const paths = useRoutePaths([
    'accountingAgingReceivable',
    'salesAgingReceivable',
  ]);
  const viaSales = !paths.has('accountingAgingReceivable');
  const allowed = !viaSales || paths.has('salesAgingReceivable');
  const [read, setRead] = useState<{ id: string; rows: readonly Debt[] }>();
  const asked = allowed && !off ? id : '';
  useEffect(() => {
    if (!asked) return;
    const controller = new AbortController();
    void api
      .request<{ data: { rows: readonly Debt[] } }>({
        path: viaSales ? 'sales/reports/aging' : 'accounting/reports/aging',
        query: {
          mode: 'summary',
          accountType: 'receivable',
          reportDate: companyToday(),
          parties: asked,
        },
        signal: controller.signal,
      })
      .then(
        ({ data }) => setRead({ id: asked, rows: data.rows }),
        // The figure is extra: the record page stays as it is without it.
        () => undefined,
      );
    return () => controller.abort();
  }, [api, asked, viaSales]);
  if (!asked || read?.id !== asked) return [];
  const originals = read.rows.flatMap((row) => row.originals ?? []);
  if (!originals.length) return [];
  const total = read.rows.reduce((sum, row) => sum + row.outstanding, 0);
  return [
    ...originals.map((item) =>
      moneyItem(
        t('catalogs.fields.debtInCurrency', { currency: item.currency }),
        `${formatAmount(String(item.amount), i18n.language)} ${item.currency}`,
      ),
    ),
    moneyItem(
      t('catalogs.fields.debtTotal'),
      `${formatAmount(String(total), i18n.language)} ${t('purchasingScreens.currency')}`,
    ),
  ];
}

/**
 * "Hạn mức công nợ" and "Điều khoản thanh toán" of a customer (docs/design/catalogs.md, "Ngăn bản ghi"). The limit is the
 * one row of the credit limit table (one company); the terms are the payment terms template the customer names.
 */
export function useCustomerSummary(
  bundle: RecordPageBundle | undefined,
): readonly RecordSummaryItem[] {
  const { t, i18n } = useTranslation();
  const debt = useForeignDebt(bundle ? textOf(bundle.record.id) : '');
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
  const items: RecordSummaryItem[] = [...debt];
  if (limit)
    items.push(
      moneyItem(
        t('catalogs.fields.creditLimit'),
        `${formatAmount(limit, i18n.language)} ${t('purchasingScreens.currency')}`,
      ),
    );
  if (terms)
    items.push({ label: t('catalogs.fields.paymentTerms'), value: terms });
  // The folded summary of a narrow drawer writes the `text` of a row.
  return items;
}
