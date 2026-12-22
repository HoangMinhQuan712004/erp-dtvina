import { useDimensionFilters } from './dimension-filters.js';
import { useFeatureOff, useTypeClosed } from '#lib/features';
import { useFinanceBookFilters } from './finance-book-filters.js';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowLeftIcon,
  Landmark,
  MapPinIcon,
  UsersIcon,
  UsersRoundIcon,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { cn } from 'cn';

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
  PickChip,
  PickField,
  Segmented,
  SelectField,
  SwitchFilter,
} from '#components/accounting-report/filters';
import { DatePicker } from '#components/date-picker';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';

import { foldedCount, parseRanges, type AgingFilters } from './aging-model.js';
import { PARTY_SOURCE } from './model.js';
import { pathUnder, useReportsBase } from './reports-base.js';
import type { AgingPatch } from './use-aging-screen.js';

/** "30, 60, 90, 120" as typed, applied on Enter and when the box is left; a text that is not whole days says so. */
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
        className={cn('w-full', bad && 'border-destructive')}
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
 * age counts from are on the line; the rest are behind "Lọc (n)", each on the line as a chip while it is on (components.md,
 * "Khung báo cáo"). Each change applies at once and is a history entry, so Back undoes it.
 */
export function AgingFilterBar({
  filters,
  onChange,
  onClear,
  onBack,
  onModeChange,
  bookError,
}: {
  readonly bookError?: string;
  readonly filters: AgingFilters;
  readonly onChange: (patch: AgingPatch) => void;
  readonly onClear: () => void;
  /** Back to the summary the detail was opened from; the button shows only when this is given. */
  readonly onBack?: () => void;
  readonly onModeChange: (mode: AgingFilters['mode']) => void;
}): ReactElement {
  const { t } = useTranslation();
  const base = useReportsBase();
  const sales = base === 'sales';
  const src = (path: string): string => pathUnder(base, path);
  const receivable = filters.kind === 'receivable';
  const partyType = receivable ? 'customer' : 'supplier';
  const bases = [
    { value: 'dueDate', label: t('accountingReports.aging.filters.byDueDate') },
    {
      value: 'postingDate',
      label: t('accountingReports.aging.filters.byPostingDate'),
    },
    ...(receivable
      ? []
      : [
          {
            value: 'supplierInvoiceDate',
            label: t('accountingReports.aging.filters.bySupplierInvoiceDate'),
          },
        ]),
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
  const dimensionFilters = useDimensionFilters(filters, onChange);
  const bookFilters = useFinanceBookFilters(
    filters,
    onChange,
    bookError,
    false,
  );
  const costCenters = (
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
  );
  const group = (
    <PickField
      label={groupLabel}
      noun={t(
        receivable
          ? 'accountingReports.aging.filters.customerGroupNoun'
          : 'accountingReports.aging.filters.supplierGroupNoun',
      )}
      source={src(
        `accounting/options/${receivable ? 'customerGroup' : 'supplierGroup'}`,
      )}
      value={filters.group}
      className='sm:w-full'
      onChange={(next) => onChange({ group: next })}
      icon={UsersRoundIcon}
      emptyText={t('accountingReports.aging.filters.anyGroup')}
    />
  );
  const territory = (
    <PickField
      label={t('accountingReports.aging.filters.territory')}
      noun={t('accountingReports.aging.filters.territoryNoun')}
      source={src('accounting/options/territory')}
      value={filters.territory}
      className='sm:w-full'
      onChange={(next) => onChange({ territory: next })}
      icon={MapPinIcon}
      emptyText={t('accountingReports.aging.filters.anyTerritory')}
    />
  );
  const terms = (
    <PickField
      label={t('accountingReports.aging.filters.terms')}
      noun={t('accountingReports.aging.filters.termsNoun')}
      source={src('accounting/options/paymentTermsTemplate')}
      value={filters.paymentTermsTemplate}
      className='sm:w-full'
      onChange={(next) => onChange({ paymentTermsTemplate: next })}
      icon={Landmark}
      emptyText={t('accountingReports.aging.filters.anyTerms')}
    />
  );
  const account = (
    <PickField
      label={accountLabel}
      noun={t('accountingReports.filters.accountNoun')}
      source={src('accounting/options/account')}
      query={{ accountType: receivable ? 'receivable' : 'payable' }}
      value={filters.partyAccount}
      className='sm:w-full'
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
  const switchFilter = (
    key: string,
    title: string,
    hint: string,
    checked: boolean,
    apply: (next: boolean) => void,
  ): ReportFilter => ({
    key,
    kind: 'switch',
    toggle: { label: title, set: apply },
    label: title,
    hint,
    control: <SwitchFilter label={title} checked={checked} onChange={apply} />,
    on: checked,
    chips: <FilterChip label='' text={title} onRemove={() => apply(false)} />,
  });
  const pickFilter = (
    key: string,
    label: string,
    source: string,
    id: string,
    control: ReactElement,
    clear: AgingPatch,
  ): ReportFilter => ({
    key,
    label,
    control,
    on: id !== '',
    chips: (
      <PickChip
        label={label}
        source={source}
        id={id}
        onRemove={() => onChange(clear)}
      />
    ),
  });
  const noForeign = useFeatureOff('foreignCurrency');
  const noTerritory = useTypeClosed('territory');
  const secondary: ReportFilter[] = [
    {
      key: 'parties',
      label: t('accountingReports.filters.parties'),
      control: (
        <ChipPicker
          label={t('accountingReports.filters.parties')}
          noun={t(
            receivable
              ? 'accountingReports.filters.customerNoun'
              : 'accountingReports.filters.supplierNoun',
          )}
          source={src(PARTY_SOURCE[partyType])}
          ids={filters.parties}
          onChange={(parties) => onChange({ parties })}
          icon={UsersIcon}
          fill
          addText={t(
            receivable
              ? 'accountingReports.filters.addCustomer'
              : 'accountingReports.filters.addSupplier',
          )}
        />
      ),
      on: filters.parties.length > 0,
      chips: (
        <ChipList
          label={t('accountingReports.filters.parties')}
          named
          source={src(PARTY_SOURCE[partyType])}
          ids={filters.parties}
          onChange={(parties) => onChange({ parties })}
          className='contents'
        />
      ),
    },
    {
      key: 'ageAsOn',
      label: t('accountingReports.aging.filters.ageAsOn'),
      hint: t('accountingReports.aging.filters.ageAsOnHelp'),
      control: (
        <SelectField
          label={t('accountingReports.aging.filters.ageAsOn')}
          value={filters.ageAsOn}
          options={[
            {
              value: 'reportDate',
              label: t('accountingReports.aging.filters.ageAsOnReport'),
            },
            {
              value: 'today',
              label: t('accountingReports.aging.filters.ageAsOnToday'),
            },
          ]}
          onChange={(ageAsOn) =>
            onChange({ ageAsOn: ageAsOn as AgingFilters['ageAsOn'] })
          }
        />
      ),
      on: filters.ageAsOn === 'today',
      chips: (
        <FilterChip
          label={t('accountingReports.aging.filters.ageAsOn')}
          text={t('accountingReports.aging.filters.ageAsOnToday')}
          onRemove={() => onChange({ ageAsOn: 'reportDate' })}
        />
      ),
    },
    {
      key: 'ranges',
      label: t('accountingReports.aging.filters.ranges'),
      hint: t('accountingReports.aging.filters.rangesHelp'),
      control: ranges,
      on: filters.ranges.length > 0,
      chips: (
        <FilterChip
          label={t('accountingReports.aging.filters.rangesShort')}
          text={filters.ranges.join(', ')}
          onRemove={() => onChange({ ranges: [] })}
        />
      ),
    },
    {
      key: 'costCenters',
      label: t('accountingReports.filters.costCenters'),
      control: costCenters,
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
    pickFilter(
      'group',
      groupLabel,
      src(
        `accounting/options/${receivable ? 'customerGroup' : 'supplierGroup'}`,
      ),
      filters.group,
      group,
      { group: '' },
    ),
    ...(receivable && !noTerritory
      ? [
          pickFilter(
            'territory',
            t('accountingReports.aging.filters.territory'),
            src('accounting/options/territory'),
            filters.territory,
            territory,
            { territory: '' },
          ),
        ]
      : []),
    pickFilter(
      'terms',
      t('accountingReports.aging.filters.terms'),
      src('accounting/options/paymentTermsTemplate'),
      filters.paymentTermsTemplate,
      terms,
      { paymentTermsTemplate: '' },
    ),
    pickFilter(
      'account',
      accountLabel,
      src('accounting/options/account'),
      filters.partyAccount,
      account,
      { partyAccount: '' },
    ),
    ...(detail
      ? [
          switchFilter(
            'groupByParty',
            t('accountingReports.aging.filters.groupByPartyTitle'),
            t('accountingReports.aging.filters.groupByParty'),
            filters.groupByParty,
            (groupByParty) => onChange({ groupByParty }),
          ),
          switchFilter(
            'showRemarks',
            t('accountingReports.aging.filters.showRemarksTitle'),
            t('accountingReports.aging.filters.showRemarks'),
            filters.showRemarks,
            (showRemarks) => onChange({ showRemarks }),
          ),
          switchFilter(
            'ignoreAccounts',
            t('addE2.aging.groupByVoucherTitle'),
            t('addE2.aging.groupByVoucher'),
            filters.ignoreAccounts,
            (ignoreAccounts) => onChange({ ignoreAccounts }),
          ),
        ]
      : [
          switchFilter(
            'showGlBalance',
            t('accountingReports.aging.filters.showGlTitle'),
            t('accountingReports.aging.filters.showGl'),
            filters.showGlBalance,
            (showGlBalance) => onChange({ showGlBalance }),
          ),
        ]),
    switchFilter(
      'showFuturePayments',
      t('addE2.aging.futureTitle'),
      t('addE2.aging.future'),
      filters.showFuturePayments,
      (showFuturePayments) => onChange({ showFuturePayments }),
    ),
    switchFilter(
      'forRevaluationJournals',
      t('addE2.aging.revaluationTitle'),
      t('addE2.aging.revaluation'),
      filters.forRevaluationJournals,
      (forRevaluationJournals) => onChange({ forRevaluationJournals }),
    ),
    ...(noForeign
      ? []
      : [
          switchFilter(
            'inPartyCurrency',
            t('addE2.aging.partyCurrencyTitle'),
            t('addE2.aging.partyCurrency'),
            filters.inPartyCurrency,
            (inPartyCurrency) => onChange({ inPartyCurrency }),
          ),
        ]),
  ];
  const options: ReportOption[] = [
    {
      key: 'mode',
      label: t('accountingReports.aging.mode'),
      control: <ModeSwitch mode={filters.mode} onChange={onModeChange} />,
    },
    {
      key: 'basis',
      label: t('accountingReports.aging.filters.basis'),
      control: (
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
      ),
      on: filters.ageingBasedOn !== 'dueDate',
      chips: (
        <FilterChip
          label={t('accountingReports.aging.filters.basis')}
          text={
            bases.find((base) => base.value === filters.ageingBasedOn)?.label ??
            ''
          }
          onRemove={() => onChange({ ageingBasedOn: 'dueDate' })}
        />
      ),
    },
  ];
  const costAt = secondary.findIndex((item) => item.key === 'costCenters');
  secondary.splice(costAt + 1, 0, ...dimensionFilters, ...bookFilters);
  // Bán hàng's own screen (`/api/sales/…`) has no account, cost centre, dimension or book to filter by.
  const BOOKS = new Set([
    'costCenters',
    'account',
    'ignoreAccounts',
    'forRevaluationJournals',
    'showGlBalance',
  ]);
  const shown = sales
    ? secondary.filter(
        (item) =>
          !BOOKS.has(item.key) &&
          !dimensionFilters.includes(item) &&
          !bookFilters.includes(item),
      )
    : secondary;
  // What is applied counts as a filter only when it is not its first value.
  const filtered =
    foldedCount(filters) > 0 ||
    filters.parties.length > 0 ||
    filters.ageingBasedOn !== 'dueDate' ||
    filters.slice !== null;
  return (
    <ReportToolbar
      reportKey={`accounting.reports.aging.${filters.kind}`}
      main={
        <>
          <DatePicker
            className='w-full sm:w-44'
            label={t('accountingReports.aging.filters.reportDate')}
            value={filters.reportDate}
            clearable={false}
            onChange={(reportDate) => {
              if (reportDate) onChange({ reportDate });
            }}
          />
          {onBack && filters.mode === 'detail' ? (
            <Button
              type='button'
              variant='ghost'
              data-slot='aging-back'
              className='pointer-coarse:min-h-11'
              onClick={onBack}
            >
              <ArrowLeftIcon aria-hidden />
              {t('accountingReports.aging.backToSummary')}
            </Button>
          ) : null}
        </>
      }
      filters={shown}
      options={options}
      filtered={filtered}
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
