import { useTranslation } from '@nocobase/i18n/client';
import { Banknote, Landmark } from 'lucide-react';
import type { ReactElement } from 'react';

import {
  FilterChip,
  ReportFilterBar,
  type ReportFilter,
} from '#components/accounting-report/filter-bar';
import {
  PickChip,
  PickField,
  TextFilter,
} from '#components/accounting-report/filters';
import { DatePicker } from '#components/date-picker';

import { NO_EXTRA, type ExtraFilters } from './filters-model.js';

/**
 * The filters of the reconciliation tool beyond the party and its account (`payment_reconciliation.json`, "Filter on
 * Invoice" and "Filter on Payment"): the two dates on the line, the rest behind "Lọc" and as chips while they are on, as the
 * reports do (components.md, "The report filter frame"). Nothing runs until "Lấy chứng từ" is pressed.
 */
export function ReconciliationFilterBar({
  from,
  to,
  onFrom,
  onTo,
  extra,
  onExtra,
}: {
  readonly from: string;
  readonly to: string;
  readonly onFrom: (value: string) => void;
  readonly onTo: (value: string) => void;
  readonly extra: ExtraFilters;
  readonly onExtra: (patch: Partial<ExtraFilters>) => void;
}): ReactElement {
  const { t } = useTranslation();
  const k = (name: string) => t(`accountingReconciliation.filters.${name}`);
  const text = (
    key: keyof ExtraFilters,
    label: string,
    options: { readonly hint?: string; readonly numeric?: boolean } = {},
  ): ReportFilter => ({
    key,
    label,
    ...(options.hint ? { hint: options.hint } : {}),
    control: (
      <TextFilter
        label={label}
        value={extra[key]}
        placeholder={options.hint ?? label}
        className='sm:w-full'
        {...(options.numeric ? { inputMode: 'decimal' as const } : {})}
        onCommit={(next) => onExtra({ [key]: next })}
      />
    ),
    on: extra[key] !== '',
    chips: (
      <FilterChip
        label={label}
        text={extra[key]}
        onRemove={() => onExtra({ [key]: '' })}
      />
    ),
  });
  const pick = (
    key: 'costCenter' | 'bankCash',
    label: string,
    noun: string,
    source: string,
    query: Record<string, string> | undefined,
    Icon: typeof Landmark,
    emptyText: string,
  ): ReportFilter => ({
    key,
    label,
    control: (
      <PickField
        label={label}
        noun={noun}
        source={source}
        {...(query ? { query } : {})}
        value={extra[key]}
        className='sm:w-full'
        onChange={(id) => onExtra({ [key]: id })}
        icon={Icon}
        emptyText={emptyText}
      />
    ),
    on: extra[key] !== '',
    chips: (
      <PickChip
        label={label}
        source={source}
        id={extra[key]}
        onRemove={() => onExtra({ [key]: '' })}
      />
    ),
  });
  const filters: ReportFilter[] = [
    pick(
      'costCenter',
      k('costCenter'),
      k('costCenterNoun'),
      'accounting/options/costCenter',
      undefined,
      Landmark,
      k('anyCostCenter'),
    ),
    pick(
      'bankCash',
      k('bankCash'),
      k('bankCashNoun'),
      'accounting/options/account',
      { accountType: 'bank,cash' },
      Banknote,
      k('anyBankCash'),
    ),
    text('invoiceName', k('invoiceName')),
    text('invoiceAbove', k('invoiceAbove'), { numeric: true }),
    text('invoiceBelow', k('invoiceBelow'), { numeric: true }),
    text('invoiceLimit', k('invoiceLimit'), {
      hint: k('limitHint'),
      numeric: true,
    }),
    text('paymentName', k('paymentName')),
    text('paymentAbove', k('paymentAbove'), { numeric: true }),
    text('paymentBelow', k('paymentBelow'), { numeric: true }),
    text('paymentLimit', k('paymentLimit'), {
      hint: k('limitHint'),
      numeric: true,
    }),
  ];
  const main = (
    <>
      <DatePicker
        id='recon-from'
        value={from}
        onChange={onFrom}
        label={t('accountingReconciliation.from')}
      />
      <DatePicker
        id='recon-to'
        value={to}
        onChange={onTo}
        label={t('accountingReconciliation.to')}
      />
    </>
  );
  return (
    <ReportFilterBar
      main={main}
      filters={filters}
      filtered={from !== '' || to !== '' || filters.some((f) => f.on)}
      onClearSecondary={() => onExtra(NO_EXTRA)}
      onClear={() => {
        onFrom('');
        onTo('');
        onExtra(NO_EXTRA);
      }}
    />
  );
}
