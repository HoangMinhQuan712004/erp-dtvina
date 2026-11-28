import { useTranslation } from '@nocobase/i18n/client';
import { BookOpenTextIcon, Landmark, UsersIcon } from 'lucide-react';
import type { ReactElement } from 'react';

import {
  FilterChip,
  ReportFilterBar,
  type ReportFilter,
} from '#components/accounting-report/filter-bar';
import {
  ChipList,
  ChipPicker,
  Segmented,
  SelectField,
  SwitchFilter,
  TextFilter,
} from '#components/accounting-report/filters';
import { usePeriodPresets } from '#components/data-table';
import { DateRangeField } from '#components/date-range-panel';

import type { LedgerPatch, LedgerScreenKind } from './use-ledger-screen.js';
import {
  PARTY_SOURCE,
  type LedgerFilters,
  type PartyType,
} from './model.js';

/**
 * The filter bar of the general ledger and the party ledger (docs/design/accounting-ui.md 8.1, 8.4, components.md "Khung
 * báo cáo"). On the line: the days and the accounts (the party ledger: receivable or payable, the days and the party).
 * Behind "Lọc (n)": the party kind, the voucher, the cost centres and the two switches, each on that line as a chip
 * while it is on. Each change applies at once and is a history entry, so Back undoes it.
 */
export function LedgerFilterBar({
  kind,
  filters,
  onChange,
  onClear,
}: {
  readonly kind: LedgerScreenKind;
  readonly filters: LedgerFilters;
  readonly onChange: (patch: LedgerPatch) => void;
  readonly onClear: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const presets = usePeriodPresets({ periodGroups: ['past', 'current'] });
  const party = filters.partyType || (kind === 'partyLedger' ? 'customer' : '');
  const partyNoun =
    party === 'supplier'
      ? t('accountingReports.filters.supplierNoun')
      : t('accountingReports.filters.customerNoun');
  const partyPicker = (fill: boolean, named: boolean) =>
    party ? (
      <ChipPicker
        label={t('accountingReports.filters.parties')}
        noun={partyNoun}
        source={PARTY_SOURCE[party]}
        ids={filters.parties}
        onChange={(parties) => onChange({ parties })}
        icon={UsersIcon}
        fill={fill}
        named={named}
        addText={
          party === 'supplier'
            ? t('accountingReports.filters.addSupplier')
            : t('accountingReports.filters.addCustomer')
        }
      />
    ) : null;

  const secondary: ReportFilter[] = [];
  if (kind === 'generalLedger')
    secondary.push({
      key: 'party',
      label: t('accountingReports.filters.party'),
      control: (
        <div className='flex flex-col gap-2'>
          <SelectField
            label={t('accountingReports.filters.partyType')}
            value={party || 'any'}
            className='sm:w-full'
            options={[
              { value: 'any', label: t('accountingReports.filters.partyAny') },
              { value: 'customer', label: t('accountingReports.filters.customer') },
              { value: 'supplier', label: t('accountingReports.filters.supplier') },
            ]}
            onChange={(value) =>
              onChange({
                partyType: value === 'any' ? '' : (value as PartyType),
                parties: [],
              })
            }
          />
          {partyPicker(true, false)}
        </div>
      ),
      on: Boolean(party),
      chips: (
        <>
          <FilterChip
            label={t('accountingReports.filters.partyType')}
            text={t(
              party === 'supplier'
                ? 'accountingReports.filters.supplier'
                : 'accountingReports.filters.customer',
            )}
            onRemove={() => onChange({ partyType: '', parties: [] })}
          />
          <ChipList
            label={t('accountingReports.filters.party')}
            named
            source={party ? PARTY_SOURCE[party] : ''}
            ids={filters.parties}
            onChange={(parties) => onChange({ parties })}
            className='contents'
          />
        </>
      ),
    });
  secondary.push(
    {
      key: 'voucher',
      label: t('accountingReports.filters.voucher'),
      control: (
        <TextFilter
          label={t('accountingReports.filters.voucher')}
          value={filters.voucher}
          placeholder={t('accountingReports.filters.voucherHint')}
          className='sm:w-full'
          onCommit={(voucherNo) => onChange({ voucher: voucherNo })}
        />
      ),
      on: Boolean(filters.voucher),
      chips: (
        <FilterChip
          label={t('accountingReports.filters.voucher')}
          text={filters.voucher}
          onRemove={() => onChange({ voucher: '' })}
        />
      ),
    },
    {
      key: 'againstVoucher',
      label: t('accountingReports.filters.againstVoucher'),
      hint: t('accountingReports.filters.againstVoucherHelp'),
      control: (
        <TextFilter
          label={t('accountingReports.filters.againstVoucher')}
          value={filters.againstVoucher}
          placeholder={t('accountingReports.filters.againstVoucherHint')}
          className='sm:w-full'
          onCommit={(againstVoucher) => onChange({ againstVoucher })}
        />
      ),
      on: Boolean(filters.againstVoucher),
      chips: (
        <FilterChip
          label={t('accountingReports.filters.againstVoucher')}
          text={filters.againstVoucher}
          onRemove={() => onChange({ againstVoucher: '' })}
        />
      ),
    },
    {
      key: 'costCenters',
      label: t('accountingReports.filters.costCenters'),
      control: (
        <ChipPicker
          label={t('accountingReports.filters.costCenters')}
          noun={t('accountingReports.filters.costCenterNoun')}
          source='accounting/options/costCenter'
          ids={filters.costCenters}
          onChange={(ids) => onChange({ costCenters: ids })}
          icon={Landmark}
          fill
          addText={t('accountingReports.filters.addCostCenter')}
        />
      ),
      on: filters.costCenters.length > 0,
      chips: (
        <ChipList
          label={t('accountingReports.filters.costCenters')}
          named
          source='accounting/options/costCenter'
          ids={filters.costCenters}
          onChange={(ids) => onChange({ costCenters: ids })}
          className='contents'
        />
      ),
    },
    {
      key: 'showCancelled',
      kind: 'switch',
      label: t('accountingReports.filters.showCancelledTitle'),
      hint: t('accountingReports.filters.showCancelled'),
      control: (
        <SwitchFilter
          label={t('accountingReports.filters.showCancelledTitle')}
          checked={filters.showCancelled}
          onChange={(showCancelled) => onChange({ showCancelled })}
        />
      ),
      on: filters.showCancelled,
      chips: (
        <FilterChip
          label=''
          text={t('accountingReports.filters.showCancelledTitle')}
          onRemove={() => onChange({ showCancelled: false })}
        />
      ),
    },
    {
      key: 'showOpening',
      kind: 'switch',
      label: t('accountingReports.filters.showOpeningTitle'),
      hint: t('accountingReports.filters.showOpening'),
      control: (
        <SwitchFilter
          label={t('accountingReports.filters.showOpeningTitle')}
          checked={filters.showOpeningEntries}
          onChange={(showOpeningEntries) => onChange({ showOpeningEntries })}
        />
      ),
      on: filters.showOpeningEntries,
      chips: (
        <FilterChip
          label=''
          text={t('accountingReports.filters.showOpeningTitle')}
          onRemove={() => onChange({ showOpeningEntries: false })}
        />
      ),
    },
  );
  const active = secondary.filter((item) => item.on).length;
  const filtered =
    active > 0 ||
    filters.accounts.length > 0 ||
    (kind === 'partyLedger' && filters.parties.length > 0) ||
    filters.groupBy !== 'none';
  return (
    <ReportFilterBar
      main={
        <>
          {kind === 'partyLedger' ? (
            <Segmented
              label={t('accountingReports.filters.partyType')}
              value={party}
              options={[
                { value: 'customer', label: t('accountingReports.filters.receivable') },
                { value: 'supplier', label: t('accountingReports.filters.payable') },
              ]}
              onChange={(value) =>
                onChange({ partyType: value as PartyType, parties: [] })
              }
            />
          ) : null}
          <DateRangeField
            className='w-full sm:w-72'
            label={t('accountingReports.filters.range')}
            from={filters.from}
            to={filters.to}
            presets={presets}
            onChange={(from, to) => onChange({ from, to })}
          />
          {kind === 'generalLedger' ? (
            <ChipPicker
              label={t('accountingReports.filters.accounts')}
              noun={t('accountingReports.filters.accountNoun')}
              source='accounting/options/account'
              ids={filters.accounts}
              onChange={(accounts) => onChange({ accounts })}
              icon={BookOpenTextIcon}
              addText={t('accountingReports.filters.addAccount')}
            />
          ) : (
            partyPicker(false, false)
          )}
        </>
      }
      filters={secondary}
      filtered={filtered}
      onClearSecondary={() =>
        onChange({
          parties: kind === 'generalLedger' ? [] : filters.parties,
          voucher: '',
          againstVoucher: '',
          costCenters: [],
          showCancelled: false,
          showOpeningEntries: false,
          ...(kind === 'generalLedger' ? { partyType: '' as const } : {}),
        })
      }
      onClear={onClear}
    />
  );
}
