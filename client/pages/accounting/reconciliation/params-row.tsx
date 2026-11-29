import { useTranslation } from '@nocobase/i18n/client';
import { Banknote, BookOpenText, Landmark, UserRound } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

import {
  PickChip,
  PickField,
  Segmented,
  TextFilter,
} from '#components/accounting-report/filters';
import { FilterChip } from '#components/accounting-report/filter-chip';
import { ReportToolbar } from '#components/accounting-report/report-toolbar';
import type { ReportFilter } from '#components/accounting-report/filter-bar';
import { CatalogPicker, type CatalogOption } from '#components/catalog-picker';
import { useNarrow } from '#components/list-toolbar';
import { DatePicker } from '#components/date-picker';

import { AmountFilter } from './amount-filter.js';
import { isFiltered, NO_FILTERS, type ReconFilters } from './filters-model.js';
import { dateOf, PARTY_SOURCE, type PartyType } from './model.js';

/**
 * The parameters of the tool on one row (docs/design/accounting-ui.md, "Làm lại 3", "Đối trừ công nợ"): who (the kind
 * of party in one switch, the party in one box, its receivable or payable account), then the toolbar of the reports:
 * "Lọc", "Bộ lọc đã lưu", "Về mặc định". The days, the amounts, the cost centre, the money account, the two numbers and the
 * two limits are conditions behind "Lọc" and chips under the row while they are on; nothing runs by a button, the lists read
 * again by themselves. Under 640px the three boxes stack above a row that holds "Lọc" and "⋯".
 */
export function ParamsRow({
  partyType,
  onPartyType,
  party,
  onParty,
  account,
  onAccount,
  advance,
  onAdvance,
  filters,
  onFilters,
}: {
  readonly partyType: PartyType;
  readonly onPartyType: (next: PartyType) => void;
  readonly party: CatalogOption | null;
  readonly onParty: (id: string | null, option?: CatalogOption) => void;
  readonly account: CatalogOption | null;
  readonly onAccount: (id: string | null, option?: CatalogOption) => void;
  readonly advance: CatalogOption | null;
  readonly onAdvance: (id: string | null, option?: CatalogOption) => void;
  readonly filters: ReconFilters;
  readonly onFilters: (patch: Partial<ReconFilters>) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const narrow = useNarrow();
  const k = (name: string) => t(`accountingReconciliation.filters.${name}`);
  const day = (value: string) => dateOf(value, i18n.language);
  const money = (digits: string) =>
    `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0 }).format(Number(digits))} ₫`;

  const text = (
    key: keyof ReconFilters,
    label: string,
    options: { readonly hint?: string; readonly numeric?: boolean } = {},
  ): ReportFilter => ({
    key,
    label,
    ...(options.hint ? { hint: options.hint } : {}),
    control: (
      <TextFilter
        label={label}
        value={filters[key]}
        placeholder={options.hint ?? label}
        className='sm:w-full'
        {...(options.numeric ? { inputMode: 'numeric' as const } : {})}
        onCommit={(next) => onFilters({ [key]: next })}
      />
    ),
    on: filters[key] !== '',
    chips: (
      <FilterChip
        label={label}
        text={filters[key]}
        onRemove={() => onFilters({ [key]: '' })}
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
        value={filters[key]}
        className='sm:w-full'
        onChange={(id) => onFilters({ [key]: id })}
        icon={Icon}
        emptyText={emptyText}
      />
    ),
    on: filters[key] !== '',
    chips: (
      <PickChip
        label={label}
        source={source}
        id={filters[key]}
        onRemove={() => onFilters({ [key]: '' })}
      />
    ),
  });
  const range = (
    fromKey: 'from' | 'invoiceFrom' | 'paymentFrom',
    toKey: 'to' | 'invoiceTo' | 'paymentTo',
    label: string,
  ): ReportFilter => {
    const from = filters[fromKey];
    const to = filters[toKey];
    const shown =
      from && to
        ? `${day(from)} – ${day(to)}`
        : from
          ? t('accountingReconciliation.filters.since', { date: day(from) })
          : t('accountingReconciliation.filters.until', { date: day(to) });
    return {
      key: fromKey,
      label,
      control: (
        <div className='grid grid-cols-2 gap-2'>
          <DatePicker
            id={`recon-${fromKey}`}
            value={from}
            onChange={(value) => onFilters({ [fromKey]: value })}
            label={`${label}: ${k('from')}`}
            placeholder={k('from')}
          />
          <DatePicker
            id={`recon-${toKey}`}
            value={to}
            onChange={(value) => onFilters({ [toKey]: value })}
            label={`${label}: ${k('to')}`}
            placeholder={k('to')}
          />
        </div>
      ),
      on: from !== '' || to !== '',
      chips: (
        <FilterChip
          label={label}
          text={shown}
          onRemove={() => onFilters({ [fromKey]: '', [toKey]: '' })}
        />
      ),
    };
  };
  const amount = (
    aboveKey: 'invoiceAbove' | 'paymentAbove',
    belowKey: 'invoiceBelow' | 'paymentBelow',
    label: string,
  ): ReportFilter => {
    const above = filters[aboveKey];
    const below = filters[belowKey];
    const shown = [
      above
        ? t('accountingReconciliation.filters.above', { amount: money(above) })
        : '',
      below
        ? t('accountingReconciliation.filters.below', { amount: money(below) })
        : '',
    ]
      .filter(Boolean)
      .join(' ');
    return {
      key: aboveKey,
      label,
      control: (
        <div className='grid grid-cols-2 gap-2'>
          <AmountFilter
            label={`${label}: ${k('from')}`}
            placeholder={k('from')}
            value={above}
            onCommit={(next) => onFilters({ [aboveKey]: next })}
            className='sm:w-full'
          />
          <AmountFilter
            label={`${label}: ${k('to')}`}
            placeholder={k('to')}
            value={below}
            onCommit={(next) => onFilters({ [belowKey]: next })}
            className='sm:w-full'
          />
        </div>
      ),
      on: above !== '' || below !== '',
      chips: (
        <FilterChip
          label={label}
          text={shown}
          onRemove={() => onFilters({ [aboveKey]: '', [belowKey]: '' })}
        />
      ),
    };
  };
  const list: ReportFilter[] = [
    range('from', 'to', k('range')),
    amount('invoiceAbove', 'invoiceBelow', k('invoiceAmount')),
    amount('paymentAbove', 'paymentBelow', k('paymentAmount')),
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
    text('paymentName', k('paymentName')),
    range('invoiceFrom', 'invoiceTo', k('invoiceRange')),
    range('paymentFrom', 'paymentTo', k('paymentRange')),
    text('invoiceLimit', k('invoiceLimit'), {
      hint: k('limitHint'),
      numeric: true,
    }),
    text('paymentLimit', k('paymentLimit'), {
      hint: k('limitHint'),
      numeric: true,
    }),
  ];

  const kind = (
    <Segmented
      label={t('accountingReconciliation.partyType')}
      value={partyType}
      options={(['customer', 'supplier'] as const).map((type) => ({
        value: type,
        label: t(`accountingReconciliation.partyTypes.${type}`),
      }))}
      onChange={(next) => onPartyType(next as PartyType)}
    />
  );
  const partyBox = (
    <CatalogPicker
      key={partyType}
      id='recon-party'
      label={t('accountingReconciliation.party')}
      noun={t(`accountingReconciliation.partyNoun.${partyType}`)}
      source={PARTY_SOURCE[partyType]}
      value={party?.id ?? null}
      selected={party ?? undefined}
      onChange={onParty}
      icon={UserRound}
      tone='green'
      clearable
      clamp={1}
      emptyText={t(`accountingReconciliation.chooseParty.${partyType}`)}
      className='min-w-0 sm:w-72'
      triggerClassName='w-full'
    />
  );
  const accountBox = (
    <CatalogPicker
      key={`${partyType}-account`}
      id='recon-account'
      label={t(
        partyType === 'customer'
          ? 'accountingReconciliation.receivable'
          : 'accountingReconciliation.payable',
      )}
      noun={t('accountingReconciliation.accountNoun')}
      source='accounting/options/account'
      value={account?.id ?? null}
      selected={account ?? undefined}
      onChange={onAccount}
      icon={BookOpenText}
      tone='green'
      clamp={1}
      className='min-w-0 sm:w-64'
      triggerClassName='w-full'
    />
  );
  // `default_advance_account`: shown once the party is chosen and required (`depends_on: doc.party`, `mandatory_depends_on: doc.party_type`);
  // a leaf receivable (customer, liability) or payable (supplier, asset) account, as the tool's `set_query` filters it.
  const advanceBox = party ? (
    <CatalogPicker
      key={`${partyType}-advance`}
      id='recon-advance'
      label={`${t('accountingReconciliation.advanceAccount')} *`}
      noun={t('accountingReconciliation.accountNoun')}
      source='accounting/options/account'
      query={{
        accountType: partyType === 'customer' ? 'receivable' : 'payable',
        rootType: partyType === 'customer' ? 'liability' : 'asset',
      }}
      value={advance?.id ?? null}
      selected={advance ?? undefined}
      onChange={onAdvance}
      invalid={!advance}
      icon={BookOpenText}
      tone='green'
      clamp={1}
      className='min-w-0 sm:w-64'
      triggerClassName='w-full'
    />
  ) : null;
  const boxes: ReactNode = (
    <>
      {kind}
      {partyBox}
      {accountBox}
      {advanceBox}
    </>
  );
  return (
    <div
      data-slot='reconciliation-params'
      className='flex min-w-0 flex-col gap-2'
    >
      {narrow ? (
        <div className='flex min-w-0 flex-col gap-2'>{boxes}</div>
      ) : null}
      <ReportToolbar
        viewsId='accounting.reconciliation.views'
        main={narrow ? null : boxes}
        filters={list}
        filtered={isFiltered(filters)}
        onClear={() => onFilters(NO_FILTERS)}
      />
    </div>
  );
}
