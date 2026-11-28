import { useTranslation } from '@nocobase/i18n/client';
import { Landmark, MapPinIcon, UsersIcon, UsersRoundIcon } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { cn } from 'cn';

import {
  ChipList,
  ChipPicker,
  PickField,
  Segmented,
  SelectField,
  SwitchFilter,
} from '#components/accounting-report/filters';
import { DatePicker } from '#components/date-picker';
import { FoldingFilterBar } from '#components/list-detail/filter-bar';
import { Input } from '#components/ui/input';

import { foldedCount, parseRanges, type AgingFilters } from './aging-model.js';
import { PARTY_SOURCE } from './model.js';
import type { AgingPatch } from './use-aging-screen.js';

/** "30, 60, 90, 120" as typed, applied on Enter and when the box is left; a text that is not days that grow says so. */
function RangesField({
  ranges,
  onCommit,
}: {
  readonly ranges: readonly number[];
  readonly onCommit: (ranges: readonly number[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  const shown = ranges.join(', ');
  const [draft, setDraft] = useState(shown);
  const [seen, setSeen] = useState(shown);
  const [bad, setBad] = useState(false);
  if (seen !== shown) {
    setSeen(shown);
    setDraft(shown);
    setBad(false);
  }
  const commit = () => {
    const text = draft.trim();
    if (text === shown) {
      setBad(false);
      return;
    }
    if (!text) {
      setBad(false);
      onCommit([]);
      return;
    }
    const parsed = parseRanges(text);
    if (!parsed.length) {
      setBad(true);
      return;
    }
    setBad(false);
    onCommit(parsed);
  };
  return (
    <span className='flex min-w-0 flex-col gap-1'>
      <Input
        aria-label={t('accountingReports.aging.filters.ranges')}
        aria-invalid={bad || undefined}
        value={draft}
        inputMode='numeric'
        placeholder={t('accountingReports.aging.filters.rangesHint')}
        className={cn('w-full sm:w-48', bad && 'border-destructive')}
        onChange={(event) => {
          setDraft(event.target.value);
          setBad(false);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit();
        }}
      />
      {bad ? (
        <span role='alert' className='text-xs text-destructive'>
          {t('accountingReports.aging.filters.rangesBad')}
        </span>
      ) : null}
    </span>
  );
}

/**
 * The filter bar of the two ageing reports (docs/design/accounting-ui.md 8.3). The report day, the parties and the date the
 * age counts from are always on the line; the rest stand on the line while it is wide and fold behind "Lọc (n)" when it is
 * not, a bottom sheet on a phone. Each change applies at once and is a history entry, so Back undoes it.
 */
export function AgingFilterBar({
  filters,
  onChange,
  onClear,
}: {
  readonly filters: AgingFilters;
  readonly onChange: (patch: AgingPatch) => void;
  readonly onClear: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const receivable = filters.kind === 'receivable';
  const partyType = receivable ? 'customer' : 'supplier';
  const bases = [
    { value: 'dueDate', label: t('accountingReports.aging.filters.byDueDate') },
    { value: 'postingDate', label: t('accountingReports.aging.filters.byPostingDate') },
    ...(receivable
      ? []
      : [{ value: 'supplierInvoiceDate', label: t('accountingReports.aging.filters.bySupplierInvoiceDate') }]),
  ];
  const groupLabel = t(
    receivable
      ? 'accountingReports.aging.filters.customerGroup'
      : 'accountingReports.aging.filters.supplierGroup',
  );
  const accountLabel = t(
    receivable
      ? 'accountingReports.aging.filters.receivableAccount'
      : 'accountingReports.aging.filters.payableAccount',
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
  const group = (
    <PickField
      label={groupLabel}
      noun={t(
        receivable
          ? 'accountingReports.aging.filters.customerGroupNoun'
          : 'accountingReports.aging.filters.supplierGroupNoun',
      )}
      source={`accounting/options/${receivable ? 'customerGroup' : 'supplierGroup'}`}
      value={filters.group}
      onChange={(next) => onChange({ group: next })}
      icon={UsersRoundIcon}
      emptyText={t('accountingReports.aging.filters.anyGroup')}
    />
  );
  const territory = (
    <PickField
      label={t('accountingReports.aging.filters.territory')}
      noun={t('accountingReports.aging.filters.territoryNoun')}
      source='accounting/options/territory'
      value={filters.territory}
      onChange={(next) => onChange({ territory: next })}
      icon={MapPinIcon}
      emptyText={t('accountingReports.aging.filters.anyTerritory')}
    />
  );
  const terms = (
    <PickField
      label={t('accountingReports.aging.filters.terms')}
      noun={t('accountingReports.aging.filters.termsNoun')}
      source='accounting/options/paymentTermsTemplate'
      value={filters.paymentTermsTemplate}
      onChange={(next) => onChange({ paymentTermsTemplate: next })}
      icon={Landmark}
      emptyText={t('accountingReports.aging.filters.anyTerms')}
    />
  );
  const account = (
    <PickField
      label={accountLabel}
      noun={t('accountingReports.filters.accountNoun')}
      source='accounting/options/account'
      query={{ accountType: receivable ? 'receivable' : 'payable' }}
      value={filters.partyAccount}
      onChange={(next) => onChange({ partyAccount: next })}
      icon={Landmark}
      emptyText={t('accountingReports.aging.filters.anyAccount')}
    />
  );
  const ranges = (
    <RangesField
      ranges={filters.ranges}
      onCommit={(next) => onChange({ ranges: next })}
    />
  );
  const detail = filters.mode === 'detail';
  const folded = [
    {
      key: 'ranges',
      label: t('accountingReports.aging.filters.ranges'),
      control: ranges,
      on: filters.ranges.length > 0,
    },
    {
      key: 'costCenters',
      label: t('accountingReports.filters.costCenters'),
      control: costCenters,
      on: filters.costCenters.length > 0,
    },
    { key: 'group', label: groupLabel, control: group, on: filters.group !== '' },
    ...(receivable
      ? [
          {
            key: 'territory',
            label: t('accountingReports.aging.filters.territory'),
            control: territory,
            on: filters.territory !== '',
          },
        ]
      : []),
    {
      key: 'terms',
      label: t('accountingReports.aging.filters.terms'),
      control: terms,
      on: filters.paymentTermsTemplate !== '',
    },
    {
      key: 'account',
      label: accountLabel,
      control: account,
      on: filters.partyAccount !== '',
    },
    ...(detail
      ? [
          {
            key: 'groupByParty',
            label: t('accountingReports.aging.filters.groupByPartyTitle'),
            control: (
              <SwitchFilter
                label={t('accountingReports.aging.filters.groupByParty')}
                checked={filters.groupByParty}
                onChange={(groupByParty) => onChange({ groupByParty })}
              />
            ),
            on: filters.groupByParty,
          },
          {
            key: 'showRemarks',
            label: t('accountingReports.aging.filters.showRemarksTitle'),
            control: (
              <SwitchFilter
                label={t('accountingReports.aging.filters.showRemarks')}
                checked={filters.showRemarks}
                onChange={(showRemarks) => onChange({ showRemarks })}
              />
            ),
            on: filters.showRemarks,
          },
        ]
      : [
          {
            key: 'showGlBalance',
            label: t('accountingReports.aging.filters.showGlTitle'),
            control: (
              <SwitchFilter
                label={t('accountingReports.aging.filters.showGl')}
                checked={filters.showGlBalance}
                onChange={(showGlBalance) => onChange({ showGlBalance })}
              />
            ),
            on: filters.showGlBalance,
          },
        ]),
  ];
  // What is on the line counts as a filter only when it is not its first value.
  const filtered =
    foldedCount(filters) > 0 ||
    filters.parties.length > 0 ||
    filters.ageingBasedOn !== 'dueDate' ||
    filters.slice !== null;
  return (
    <FoldingFilterBar
      unfoldAt='lg'
      range={
        <span className='flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:flex-1'>
          <DatePicker
            className='w-full sm:w-44'
            label={t('accountingReports.aging.filters.reportDate')}
            value={filters.reportDate}
            clearable={false}
            onChange={(reportDate) => {
              if (reportDate) onChange({ reportDate });
            }}
          />
          <ChipPicker
            label={t('accountingReports.filters.parties')}
            noun={t(
              receivable
                ? 'accountingReports.filters.customerNoun'
                : 'accountingReports.filters.supplierNoun',
            )}
            source={PARTY_SOURCE[partyType]}
            ids={filters.parties}
            onChange={(parties) => onChange({ parties })}
            icon={UsersIcon}
            addText={t(
              receivable
                ? 'accountingReports.filters.addCustomer'
                : 'accountingReports.filters.addSupplier',
            )}
          />
          <SelectField
            label={t('accountingReports.aging.filters.basis')}
            value={filters.ageingBasedOn}
            options={bases}
            onChange={(ageingBasedOn) =>
              onChange({
                ageingBasedOn: ageingBasedOn as AgingFilters['ageingBasedOn'],
              })
            }
          />
          {/* While the other filters are folded behind "Lọc", what the cost centres hold stays in view as chips. */}
          {filters.costCenters.length ? (
            <span
              data-slot='report-folded-chips'
              className='flex w-full flex-wrap gap-1.5 @min-[66rem]/log:hidden'
            >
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
      filters={folded.map(({ key, label, control }) => ({
        key,
        label,
        inline: control,
        panel: control,
      }))}
      active={folded.filter((item) => item.on).length}
      filtered={filtered}
      onClearFolded={() =>
        onChange({
          ranges: [],
          costCenters: [],
          group: '',
          territory: '',
          paymentTermsTemplate: '',
          partyAccount: '',
          groupByParty: false,
          showRemarks: false,
          showGlBalance: false,
        })
      }
      onClear={onClear}
    />
  );
}

/** Chi tiết or Tổng hợp, at the head of the report. */
export function ModeSwitch({
  mode,
  onChange,
}: {
  readonly mode: AgingFilters['mode'];
  readonly onChange: (mode: AgingFilters['mode']) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Segmented
      label={t('accountingReports.aging.mode')}
      value={mode}
      options={[
        { value: 'detail', label: t('accountingReports.aging.modeDetail') },
        { value: 'summary', label: t('accountingReports.aging.modeSummary') },
      ]}
      onChange={(value) => onChange(value as AgingFilters['mode'])}
    />
  );
}
