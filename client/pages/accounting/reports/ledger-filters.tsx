import { useDimensions } from '../dimensions/use-dimensions.js';
import { useDimensionFilters } from './dimension-filters.js';
import { useFinanceBookFilters } from './finance-book-filters.js';
import { useTranslation } from '@nocobase/i18n/client';
import { BookOpenTextIcon, Landmark, UsersIcon } from 'lucide-react';
import type { ReactElement } from 'react';

import {
  FilterChip,
  type ReportFilter,
} from '#components/accounting-report/filter-bar';
import {
  ReportToolbar,
  type ReportOption,
} from '#components/accounting-report/report-toolbar';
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

import { pathUnder, useReportsBase } from './reports-base.js';
import type { LedgerPatch, LedgerScreenKind } from './use-ledger-screen.js';
import {
  PARTY_SOURCE,
  type GroupBy,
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
  bookError,
}: {
  readonly kind: LedgerScreenKind;
  readonly filters: LedgerFilters;
  readonly onChange: (patch: LedgerPatch) => void;
  readonly onClear: () => void;
  /** The server's refusal of a book picked while the default book's entries are on (shown at the filter). */
  readonly bookError?: string;
}): ReactElement {
  const { t } = useTranslation();
  const presets = usePeriodPresets({ periodGroups: ['past', 'current'] });
  const dimensionFilters = useDimensionFilters(filters, onChange);
  const bookFilters = useFinanceBookFilters(filters, onChange, bookError);
  const { active: dimensionsInUse } = useDimensions();
  const base = useReportsBase();
  const sales = base === 'sales';
  const src = (path: string): string => pathUnder(base, path);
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
        source={src(PARTY_SOURCE[party])}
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
  // The accounts (the party ledger: the parties) are the first condition of the panel, as chips on the applied line.
  if (kind === 'generalLedger')
    secondary.push({
      key: 'accounts',
      label: t('accountingReports.filters.accounts'),
      control: (
        <ChipPicker
          label={t('accountingReports.filters.accounts')}
          noun={t('accountingReports.filters.accountNoun')}
          source={src('accounting/options/account')}
          ids={filters.accounts}
          onChange={(accounts) => onChange({ accounts })}
          icon={BookOpenTextIcon}
          fill
          addText={t('accountingReports.filters.addAccount')}
        />
      ),
      on: filters.accounts.length > 0,
      chips: (
        <ChipList
          label={t('accountingReports.filters.accounts')}
          named
          source={src('accounting/options/account')}
          ids={filters.accounts}
          onChange={(accounts) => onChange({ accounts })}
          className='contents'
        />
      ),
    });
  else
    secondary.push({
      key: 'parties',
      label: t('accountingReports.filters.parties'),
      control: partyPicker(true, false),
      on: filters.parties.length > 0,
      chips: (
        <ChipList
          label={t('accountingReports.filters.parties')}
          named
          source={src(PARTY_SOURCE[party || 'customer'])}
          ids={filters.parties}
          onChange={(parties) => onChange({ parties })}
          className='contents'
        />
      ),
    });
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
              {
                value: 'customer',
                label: t('accountingReports.filters.customer'),
              },
              {
                value: 'supplier',
                label: t('accountingReports.filters.supplier'),
              },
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
            source={party ? src(PARTY_SOURCE[party]) : ''}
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
          source={src('accounting/options/costCenter')}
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
          source={src('accounting/options/costCenter')}
          ids={filters.costCenters}
          onChange={(ids) => onChange({ costCenters: ids })}
          className='contents'
        />
      ),
    },
    {
      key: 'showCancelled',
      kind: 'switch',
      toggle: {
        label: t('accountingReports.filters.chipCancelled'),
        set: (showCancelled) => onChange({ showCancelled }),
      },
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
      toggle: {
        label: t('accountingReports.filters.chipOpening'),
        set: (showOpeningEntries) => onChange({ showOpeningEntries }),
      },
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
    // The period closing vouchers left out (U11-B16: the profit and loss opens a ledger that agrees with its own figures).
    {
      key: 'excludeClosing',
      kind: 'switch',
      toggle: {
        label: t('accountingReports.filters.chipExcludeClosing'),
        set: (excludeClosing) => onChange({ excludeClosing }),
        value: filters.excludeClosing,
      },
      label: t('accountingReports.filters.excludeClosingTitle'),
      hint: t('accountingReports.filters.excludeClosing'),
      control: (
        <SwitchFilter
          label={t('accountingReports.filters.excludeClosingTitle')}
          checked={filters.excludeClosing}
          onChange={(excludeClosing) => onChange({ excludeClosing })}
        />
      ),
      on: filters.excludeClosing,
      chips: (
        <FilterChip
          label=''
          text={t('accountingReports.filters.excludeClosingTitle')}
          onRemove={() => onChange({ excludeClosing: false })}
        />
      ),
    },
    // Reversal lines of cancelled vouchers (the immutable ledger): shown first; the chip shows while they are hidden.
    {
      key: 'showReversals',
      kind: 'switch',
      toggle: {
        label: t('accountingReports.filters.chipReversals'),
        set: (showReversals) => onChange({ showReversals }),
        value: filters.showReversals,
      },
      label: t('accountingReports.filters.showReversalsTitle'),
      hint: t('accountingReports.filters.showReversals'),
      control: (
        <SwitchFilter
          label={t('accountingReports.filters.showReversalsTitle')}
          checked={filters.showReversals}
          onChange={(showReversals) => onChange({ showReversals })}
        />
      ),
      on: !filters.showReversals,
      chips: (
        <FilterChip
          label=''
          text={t('accountingReports.filters.showReversalsOff')}
          onRemove={() => onChange({ showReversals: true })}
        />
      ),
    },
  );
  const costAt = secondary.findIndex((item) => item.key === 'costCenters');
  secondary.splice(costAt + 1, 0, ...dimensionFilters, ...bookFilters);
  // `include_dimensions` of the general ledger: the project and dimension columns, on while the company has dimensions in use.
  if (kind === 'generalLedger' && dimensionsInUse.length)
    secondary.push({
      key: 'includeDimensions',
      kind: 'switch',
      label: t('accountingReports.filters.includeDimensionsTitle'),
      hint: t('accountingReports.filters.includeDimensionsHelp'),
      control: (
        <SwitchFilter
          label={t('accountingReports.filters.includeDimensionsTitle')}
          checked={filters.includeDimensions}
          onChange={(includeDimensions) => onChange({ includeDimensions })}
        />
      ),
      on: !filters.includeDimensions,
      chips: (
        <FilterChip
          label=''
          text={t('accountingReports.filters.includeDimensionsOff')}
          onRemove={() => onChange({ includeDimensions: true })}
        />
      ),
    });
  const options: ReportOption[] = [];
  if (kind === 'partyLedger' && !sales)
    options.push({
      key: 'partyType',
      label: t('accountingReports.filters.partyType'),
      control: (
        <Segmented
          label={t('accountingReports.filters.partyType')}
          value={party}
          options={[
            {
              value: 'customer',
              label: t('accountingReports.filters.receivable'),
            },
            {
              value: 'supplier',
              label: t('accountingReports.filters.payable'),
            },
          ]}
          onChange={(value) =>
            onChange({ partyType: value as PartyType, parties: [] })
          }
        />
      ),
      on: party === 'supplier',
      chips: (
        <FilterChip
          label={t('accountingReports.filters.partyType')}
          text={t('accountingReports.filters.payable')}
          onRemove={() => onChange({ partyType: 'customer', parties: [] })}
        />
      ),
    });
  else
    options.push({
      key: 'groupBy',
      label: t('accountingReports.filters.groupBy'),
      control: (
        <SelectField
          label={t('accountingReports.filters.groupBy')}
          value={filters.groupBy}
          className='sm:w-auto sm:min-w-36'
          options={[
            { value: 'none', label: t('accountingReports.filters.groupNone') },
            {
              value: 'account',
              label: t('accountingReports.filters.groupAccount'),
            },
            {
              value: 'party',
              label: t('accountingReports.filters.groupParty'),
            },
            {
              value: 'voucher',
              label: t('accountingReports.filters.groupVoucher'),
            },
          ]}
          onChange={(value) => onChange({ groupBy: value as GroupBy })}
        />
      ),
      on: filters.groupBy !== 'none',
      chips: (
        <FilterChip
          label=''
          text={t(
            `accountingReports.filters.group${
              {
                account: 'Account',
                party: 'Party',
                voucher: 'Voucher',
                none: 'None',
              }[filters.groupBy]
            }`,
          )}
          onRemove={() => onChange({ groupBy: 'none' })}
        />
      ),
    });
  // Bán hàng's ledger has no account, cost centre, dimension, finance book or party type to choose.
  const BOOKS_ONLY = new Set([
    'accounts',
    'party',
    'costCenters',
    'partyType',
    'includeDimensions',
    ...dimensionFilters.map((item) => item.key),
    ...bookFilters.map((item) => item.key),
  ]);
  const shown = sales
    ? secondary.filter((item) => !BOOKS_ONLY.has(item.key))
    : secondary;
  const filtered =
    shown.some((item) => item.on) || options.some((option) => option.on);
  return (
    <ReportToolbar
      reportKey={`accounting.reports.${kind}`}
      main={
        <DateRangeField
          className='w-full sm:w-72 max-sm:[&_button>svg:first-child]:hidden'
          label={t('accountingReports.filters.range')}
          from={filters.from}
          to={filters.to}
          presets={presets}
          onChange={(from, to) => onChange({ from, to })}
        />
      }
      filters={shown}
      options={options}
      filtered={filtered}
      onClear={onClear}
    />
  );
}
