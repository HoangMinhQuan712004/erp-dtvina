import { useTranslation } from '@nocobase/i18n/client';
import { BookOpenTextIcon, Landmark, UsersIcon } from 'lucide-react';
import type { ReactElement } from 'react';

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
import { FoldingFilterBar } from '#components/list-detail/filter-bar';

import type { LedgerPatch, LedgerScreenKind } from './use-ledger-screen.js';
import {
  PARTY_SOURCE,
  type LedgerFilters,
  type PartyType,
} from './model.js';

/**
 * The filter bar of the general ledger and the party ledger (docs/design/accounting-ui.md 8.1, 8.4). The days and the
 * accounts are always on the line (the party ledger puts its receivable/payable choice there too); the rest stand on
 * the line while it is wide and fold behind "Lọc (n)" when it is not, a bottom sheet on a phone. Each change applies at
 * once and is a history entry, so Back undoes it.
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

  const partyFilter = (
    <span className='flex min-w-0 flex-wrap items-center gap-2'>
      {kind === 'generalLedger' ? (
        <SelectField
          label={t('accountingReports.filters.partyType')}
          value={party || 'any'}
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
      ) : null}
      {party ? (
        <ChipPicker
          label={t('accountingReports.filters.parties')}
          noun={partyNoun}
          source={PARTY_SOURCE[party]}
          ids={filters.parties}
          onChange={(parties) => onChange({ parties })}
          icon={UsersIcon}
          addText={
            party === 'supplier'
              ? t('accountingReports.filters.addSupplier')
              : t('accountingReports.filters.addCustomer')
          }
        />
      ) : null}
    </span>
  );
  const voucher = (
    <TextFilter
      label={t('accountingReports.filters.voucher')}
      value={filters.voucher}
      placeholder={t('accountingReports.filters.voucherHint')}
      onCommit={(voucherNo) => onChange({ voucher: voucherNo })}
    />
  );
  const costCenters = (
    <ChipPicker
      label={t('accountingReports.filters.costCenters')}
      noun={t('accountingReports.filters.costCenterNoun')}
      source='accounting/options/costCenter'
      ids={filters.costCenters}
      onChange={(ids) => onChange({ costCenters: ids })}
      icon={Landmark}
      addText={t('accountingReports.filters.addCostCenter')}
    />
  );
  const cancelled = (
    <SwitchFilter
      label={t('accountingReports.filters.showCancelled')}
      checked={filters.showCancelled}
      onChange={(showCancelled) => onChange({ showCancelled })}
    />
  );
  const opening = (
    <SwitchFilter
      label={t('accountingReports.filters.showOpening')}
      checked={filters.showOpeningEntries}
      onChange={(showOpeningEntries) => onChange({ showOpeningEntries })}
    />
  );
  const folded = [
    ...(kind === 'generalLedger' || party
      ? [
          {
            key: 'party',
            label: t('accountingReports.filters.party'),
            inline: partyFilter,
            panel: partyFilter,
            on: filters.parties.length > 0 || (kind === 'generalLedger' && Boolean(party)),
          },
        ]
      : []),
    { key: 'voucher', label: t('accountingReports.filters.voucher'), inline: voucher, panel: voucher, on: Boolean(filters.voucher) },
    { key: 'costCenters', label: t('accountingReports.filters.costCenters'), inline: costCenters, panel: costCenters, on: filters.costCenters.length > 0 },
    { key: 'showCancelled', label: t('accountingReports.filters.showCancelledTitle'), inline: cancelled, panel: cancelled, on: filters.showCancelled },
    { key: 'showOpening', label: t('accountingReports.filters.showOpeningTitle'), inline: opening, panel: opening, on: filters.showOpeningEntries },
  ];
  const active = folded.filter((item) => item.on).length;
  const filtered =
    active > 0 || filters.accounts.length > 0 || filters.groupBy !== 'none';
  return (
    <FoldingFilterBar
      unfoldAt='lg'
      range={
        <span className='flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:flex-1'>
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
          ) : null}
          {/* While the other filters are folded behind "Lọc", what they hold stays in view as chips. */}
          {(party && filters.parties.length) || filters.costCenters.length ? (
            <span
              data-slot='report-folded-chips'
              className='flex w-full flex-wrap gap-1.5 @min-[66rem]/log:hidden'
            >
              {party ? (
                <ChipList
                  label={t('accountingReports.filters.parties')}
                  source={PARTY_SOURCE[party]}
                  ids={filters.parties}
                  onChange={(parties) => onChange({ parties })}
                />
              ) : null}
              <ChipList
                label={t('accountingReports.filters.costCenters')}
                source='accounting/options/costCenter'
                ids={filters.costCenters}
                onChange={(ids) => onChange({ costCenters: ids })}
              />
            </span>
          ) : null}
        </span>
      }
      filters={folded.map(({ key, label, inline, panel }) => ({ key, label, inline, panel }))}
      active={active}
      filtered={filtered}
      onClearFolded={() =>
        onChange({
          parties: [],
          voucher: '',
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
