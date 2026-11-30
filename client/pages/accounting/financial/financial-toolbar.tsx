import { useDimensions } from '../dimensions/use-dimensions.js';
import { useCurrencies } from '#hooks/use-currencies';
import { useFinanceBookFilters } from '../reports/finance-book-filters.js';
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Landmark } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';

import {
  ChipList,
  ChipPicker,
  Segmented,
  SelectField,
  SwitchFilter,
} from '#components/accounting-report/filters';
import {
  FilterChip,
  type ReportFilter,
} from '#components/accounting-report/filter-bar';
import {
  ReportToolbar,
  type ReportOption,
} from '#components/accounting-report/report-toolbar';
import { usePeriodPresets } from '#components/data-table';
import { DatePicker } from '#components/date-picker';
import { DateRangeField } from '#components/date-range-panel';

import {
  dimensionFilterCount,
  useDimensionFilters,
} from '../reports/dimension-filters.js';
import {
  ACCUMULATED_BY_DEFAULT,
  type CompareWith,
  type FinancialFilters,
  type Periodicity,
  type SelectedView,
  type StatementKind,
} from './model.js';
import type { FinancialPatch } from './use-financial-screen.js';
import type { FiscalYear } from './use-financial.js';

export type FinancialScreenKind = StatementKind | 'b01' | 'b02' | 'b03';

interface TemplateChoice {
  readonly id: string;
  readonly name: string;
  readonly reportType: string;
}

/** The templates of the catalog "Khuôn báo cáo", read once: ERPNext's `report_template` offers those of the report's own type. */
function useTemplateChoices(enabled: boolean): readonly TemplateChoice[] {
  const api = useApiClient();
  const [choices, setChoices] = useState<readonly TemplateChoice[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void api
      .request<{ data: { items: readonly Record<string, unknown>[] } }>({
        path: 'documents/financialReportTemplate/records?limit=200',
      })
      .then((answer) => {
        if (live)
          setChoices(
            answer.data.items.map((row) => ({
              id: String(row.id),
              name: typeof row.name === 'string' ? row.name : '',
              reportType:
                typeof row.reportType === 'string' ? row.reportType : '',
            })),
          );
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, enabled]);
  return choices;
}

/**
 * The parameters of a financial report, laid out as ERPNext's `financial_statements.js` offers them (Filter Based On, the
 * years or the days, Periodicity, Accumulated Values, Cost Center, Project, the dimensions, Show Zero Values, Select View)
 * in the frame every accounting report stands in (`ReportToolbar`): the period on the row, the conditions in the panel, the
 * presentation options ("Mỗi cột là", the view) at the right, a yes or no as a chip.
 */
export function FinancialToolbar({
  kind,
  reportKey,
  filters,
  update,
  clear,
  years,
  current,
  method,
  onMethod,
  bookError,
}: {
  readonly bookError?: string;
  readonly kind: FinancialScreenKind;
  readonly reportKey: string;
  readonly filters: FinancialFilters;
  readonly update: (patch: FinancialPatch) => void;
  readonly clear: () => void;
  readonly years: readonly FiscalYear[];
  readonly current: FiscalYear | undefined;
  /** B03 only: the method, indirect or direct. */
  readonly method?: 'indirect' | 'direct';
  readonly onMethod?: (method: 'indirect' | 'direct') => void;
}): ReactElement {
  const { t } = useTranslation();
  const presets = usePeriodPresets({ periodGroups: ['past', 'current'] });
  const statement =
    kind === 'balanceSheet' ||
    kind === 'profitAndLoss' ||
    kind === 'cashFlow' ||
    kind === 'grossNet';
  const dimensionFilters = useDimensionFilters(filters, update);
  const currencies = useCurrencies();
  const { active: activeDimensions } = useDimensions();
  const bookFilters = useFinanceBookFilters(filters, update, bookError);
  const templates = useTemplateChoices(statement);
  const ofKind = useMemo(
    () => templates.filter((choice) => choice.reportType === kind),
    [templates, kind],
  );
  const yearOptions = useMemo(
    () => years.map((year) => ({ value: year.id, label: year.name })),
    [years],
  );
  const fromYear = filters.fromFiscalYear || current?.id || '';
  const toYear = filters.toFiscalYear || fromYear;

  const yearSelect = (
    label: string,
    value: string,
    set: (id: string) => void,
  ): ReactElement => (
    <SelectField
      label={label}
      value={value}
      options={yearOptions}
      onChange={set}
      className='sm:w-44'
    />
  );

  const dateMode = filters.filterBasedOn === 'dateRange';
  const defaultFrom = current?.start ?? '';
  const defaultTo = current?.end ?? '';

  let main: ReactElement;
  if (kind === 'b01') {
    main = (
      <DatePicker
        label={t('financial.filters.asAt')}
        value={filters.asAt || defaultTo}
        onChange={(asAt) => update({ asAt })}
        className='w-full sm:w-48'
      />
    );
  } else if (dateMode) {
    main = (
      <DateRangeField
        className='w-full sm:w-72 max-sm:[&_button>svg:first-child]:hidden'
        label={t('accountingReports.filters.range')}
        from={filters.periodStartDate || defaultFrom}
        to={filters.periodEndDate || defaultTo}
        presets={presets}
        onChange={(from, to) =>
          update({ periodStartDate: from, periodEndDate: to })
        }
      />
    );
  } else {
    main = yearSelect(t('financial.filters.fiscalYear'), fromYear, (id) =>
      update({
        fromFiscalYear: id,
        // The last year may not come before the first: it follows.
        toFiscalYear:
          filters.toFiscalYear &&
          (years.find((year) => year.id === filters.toFiscalYear)?.start ??
            '') < (years.find((year) => year.id === id)?.start ?? '')
            ? ''
            : filters.toFiscalYear,
      }),
    );
  }

  const toggle = (
    key: string,
    title: string,
    hint: string,
    checked: boolean,
    first: boolean,
    apply: (next: boolean) => void,
    chipLabel: string,
  ): ReportFilter => ({
    key,
    kind: 'switch',
    toggle: { label: chipLabel, set: apply, value: checked },
    label: title,
    hint,
    control: <SwitchFilter label={title} checked={checked} onChange={apply} />,
    // "On" is away from the first value: the chip shows then, and its × puts the first value back.
    on: checked !== first,
    chips: (
      <FilterChip label='' text={chipLabel} onRemove={() => apply(first)} />
    ),
  });

  const secondary: ReportFilter[] = [];
  if (kind !== 'b01') {
    secondary.push({
      key: 'basedOn',
      label: t('financial.filters.basedOn'),
      control: (
        <SelectField
          label={t('financial.filters.basedOn')}
          value={filters.filterBasedOn}
          options={[
            { value: 'fiscalYear', label: t('financial.filters.byYear') },
            { value: 'dateRange', label: t('financial.filters.byDates') },
          ]}
          className='sm:w-full'
          onChange={(value) =>
            value === 'dateRange'
              ? update({
                  filterBasedOn: 'dateRange',
                  periodStartDate:
                    years.find((year) => year.id === fromYear)?.start ??
                    defaultFrom,
                  periodEndDate:
                    years.find((year) => year.id === toYear)?.end ?? defaultTo,
                  fromFiscalYear: '',
                  toFiscalYear: '',
                })
              : update({
                  filterBasedOn: 'fiscalYear',
                  periodStartDate: '',
                  periodEndDate: '',
                })
          }
        />
      ),
      on: dateMode,
      chips: (
        <FilterChip
          label=''
          text={t('financial.filters.byDates')}
          onRemove={() =>
            update({
              filterBasedOn: 'fiscalYear',
              periodStartDate: '',
              periodEndDate: '',
            })
          }
        />
      ),
    });
    // ERPNext's "End Year": a report of several years has its last year chosen apart from its first.
    if (!dateMode && statement)
      secondary.push({
        key: 'toYear',
        label: t('financial.filters.toYear'),
        control: yearSelect(t('financial.filters.toYear'), toYear, (id) =>
          update({ toFiscalYear: id === fromYear ? '' : id }),
        ),
        on: toYear !== fromYear,
        chips: (
          <FilterChip
            label={t('financial.filters.toYear')}
            text={years.find((year) => year.id === toYear)?.name ?? ''}
            onRemove={() => update({ toFiscalYear: '' })}
          />
        ),
      });
  }
  if (kind === 'b01' || kind === 'b02' || kind === 'b03') {
    const compareOptions =
      kind === 'b01'
        ? (['openingOfYear', 'priorYear', 'none'] as const)
        : (['priorYear', 'previousPeriod', 'none'] as const);
    const first: CompareWith = kind === 'b01' ? 'openingOfYear' : 'priorYear';
    secondary.push({
      key: 'compareWith',
      label: t('financial.filters.compareWith'),
      control: (
        <SelectField
          label={t('financial.filters.compareWith')}
          value={filters.compareWith || first}
          options={compareOptions.map((value) => ({
            value,
            label: t(
              `financial.compare.${kind === 'b01' ? 'asAt' : 'period'}.${value}`,
            ),
          }))}
          className='sm:w-full'
          onChange={(value) =>
            update({
              compareWith: value === first ? '' : (value as CompareWith),
            })
          }
        />
      ),
      on: Boolean(filters.compareWith) && filters.compareWith !== first,
      chips: (
        <FilterChip
          label=''
          text={t(
            `financial.compare.${kind === 'b01' ? 'asAt' : 'period'}.${filters.compareWith || first}`,
          )}
          onRemove={() => update({ compareWith: '' })}
        />
      ),
    });
  }
  secondary.push({
    key: 'costCenters',
    label: t('accountingReports.filters.costCenters'),
    control: (
      <ChipPicker
        label={t('accountingReports.filters.costCenters')}
        noun={t('accountingReports.filters.costCenterNoun')}
        source='accounting/options/costCenter'
        ids={filters.costCenters}
        onChange={(ids) => update({ costCenters: [...ids] })}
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
        onChange={(ids) => update({ costCenters: [...ids] })}
        className='contents'
      />
    ),
  });
  secondary.push(...dimensionFilters);
  // The B01 to B03 reports read the books without a book choice; the three statements of ERPNext have one.
  if (statement) secondary.push(...bookFilters);
  // ERPNext's "Report Template" (the templates of the report's own type) and, once one is chosen, "Account Detail Level".
  const template = ofKind.find(
    (choice) => choice.id === filters.reportTemplate,
  );
  if (statement && (ofKind.length > 0 || filters.reportTemplate)) {
    secondary.push({
      key: 'reportTemplate',
      label: t('addE2.filters.template'),
      control: (
        <SelectField
          label={t('addE2.filters.template')}
          value={template ? filters.reportTemplate : ''}
          options={[
            { value: '', label: t('addE2.filters.noTemplate') },
            ...ofKind.map((choice) => ({
              value: choice.id,
              label: choice.name,
            })),
          ]}
          className='sm:w-full'
          onChange={(id) => update({ reportTemplate: id })}
        />
      ),
      on: Boolean(filters.reportTemplate),
      chips: (
        <FilterChip
          label={t('addE2.filters.template')}
          text={template?.name ?? ''}
          onRemove={() =>
            update({ reportTemplate: '', showAccountDetails: 'summary' })
          }
        />
      ),
    });
    if (filters.reportTemplate)
      secondary.push({
        key: 'showAccountDetails',
        label: t('addE2.filters.detail'),
        control: (
          <SelectField
            label={t('addE2.filters.detail')}
            value={filters.showAccountDetails}
            options={(['summary', 'accountBreakdown'] as const).map(
              (value) => ({
                value,
                label: t(`addE2.filters.detailLevel.${value}`),
              }),
            )}
            className='sm:w-full'
            onChange={(value) =>
              update({
                showAccountDetails:
                  value as FinancialFilters['showAccountDetails'],
              })
            }
          />
        ),
        on: filters.showAccountDetails !== 'summary',
        chips: (
          <FilterChip
            label={t('addE2.filters.detail')}
            text={t(`addE2.filters.detailLevel.${filters.showAccountDetails}`)}
            onRemove={() => update({ showAccountDetails: 'summary' })}
          />
        ),
      });
  }
  if (statement) {
    secondary.push(
      toggle(
        'accumulated',
        t('financial.filters.accumulated'),
        t('financial.filters.accumulatedHint'),
        filters.accumulatedValues,
        ACCUMULATED_BY_DEFAULT[kind],
        (value) => update({ accumulatedValues: value }),
        t('financial.filters.accumulatedChip'),
      ),
    );
  }
  secondary.push(
    toggle(
      'zero',
      t('financial.filters.zero'),
      t('financial.filters.zeroHint'),
      filters.showZeroValues,
      false,
      (value) => update({ showZeroValues: value }),
      t('financial.filters.zeroChip'),
    ),
  );
  if (kind === 'cashFlow' && !filters.reportTemplate)
    secondary.push(
      toggle(
        'cash',
        t('financial.filters.cashBalances'),
        t('financial.filters.cashBalancesHint'),
        filters.showOpeningAndClosingBalance,
        false,
        (value) => update({ showOpeningAndClosingBalance: value }),
        t('financial.filters.cashBalancesChip'),
      ),
    );

  const options: ReportOption[] = [];
  // The template engine lays out its own columns, so the periodicity and the views of the account tree are not offered with one.
  if (statement && !filters.reportTemplate)
    options.push({
      key: 'periodicity',
      label: t('financial.filters.periodicity'),
      control: (
        <SelectField
          label={t('financial.filters.periodicity')}
          value={filters.periodicity}
          options={(
            ['yearly', 'halfYearly', 'quarterly', 'monthly'] as const
          ).map((value) => ({
            value,
            label: t(`financial.periodicity.${value}`),
          }))}
          onChange={(value) => update({ periodicity: value as Periodicity })}
          className='sm:w-40'
        />
      ),
      on: filters.periodicity !== 'yearly',
      chips: (
        <FilterChip
          label={t('financial.filters.periodicity')}
          text={t(`financial.periodicity.${filters.periodicity}`)}
          onRemove={() => update({ periodicity: 'yearly' })}
        />
      ),
    });
  if (
    (kind === 'balanceSheet' || kind === 'profitAndLoss') &&
    !filters.reportTemplate
  ) {
    const views: SelectedView[] =
      kind === 'profitAndLoss'
        ? ['report', 'growth', 'margin']
        : ['report', 'growth'];
    options.push({
      key: 'view',
      label: t('financial.filters.view'),
      control: (
        <Segmented
          label={t('financial.filters.view')}
          value={filters.selectedView}
          options={views.map((value) => ({
            value,
            label: t(`financial.view.${value}`),
          }))}
          onChange={(value) => update({ selectedView: value as SelectedView })}
        />
      ),
      on: filters.selectedView !== 'report',
      chips: (
        <FilterChip
          label={t('financial.filters.view')}
          text={t(`financial.view.${filters.selectedView}`)}
          onRemove={() => update({ selectedView: 'report' })}
        />
      ),
    });
  }
  // ERPNext `financial_statements.js`: "Currency" and "Group by Dimension" (the statements only, not a report made from a template).
  if (
    (kind === 'balanceSheet' ||
      kind === 'profitAndLoss' ||
      kind === 'cashFlow') &&
    !filters.reportTemplate
  ) {
    const groups: { value: string; label: string }[] = [
      { value: '', label: t('financial.filters.noGrouping') },
      {
        value: 'costCenter',
        label: t('accountingReports.filters.costCenters'),
      },
      { value: 'project', label: t('accounting.dimension.fields.project') },
      ...activeDimensions.map((item) => ({
        value: `dimension${item.slot}`,
        label: item.label,
      })),
    ];
    options.push(
      {
        key: 'presentationCurrency',
        label: t('financial.filters.presentationCurrency'),
        control: (
          <SelectField
            label={t('financial.filters.presentationCurrency')}
            value={filters.presentationCurrency}
            options={[
              { value: '', label: t('financial.filters.companyCurrency') },
              ...currencies.list
                .filter((item) => item.enabled)
                .map((item) => ({ value: item.code, label: item.code })),
            ]}
            onChange={(value) => update({ presentationCurrency: value })}
            className='sm:w-40'
          />
        ),
        on: Boolean(filters.presentationCurrency),
        chips: (
          <FilterChip
            label={t('financial.filters.presentationCurrency')}
            text={filters.presentationCurrency}
            onRemove={() => update({ presentationCurrency: '' })}
          />
        ),
      },
      {
        key: 'groupByDimension',
        label: t('financial.filters.groupByDimension'),
        control: (
          <SelectField
            label={t('financial.filters.groupByDimension')}
            value={filters.groupByDimension}
            options={groups}
            onChange={(value) =>
              update({
                groupByDimension: value as FinancialFilters['groupByDimension'],
              })
            }
            className='sm:w-48'
          />
        ),
        on: Boolean(filters.groupByDimension),
        chips: (
          <FilterChip
            label={t('financial.filters.groupByChip')}
            text={
              groups.find((item) => item.value === filters.groupByDimension)
                ?.label ?? ''
            }
            onRemove={() => update({ groupByDimension: '' })}
          />
        ),
      },
    );
  }
  if (kind === 'b03' && onMethod)
    options.push({
      key: 'method',
      label: t('financial.filters.method'),
      control: (
        <Segmented
          label={t('financial.filters.method')}
          value={method ?? 'indirect'}
          options={[
            { value: 'indirect', label: t('financial.method.indirect') },
            { value: 'direct', label: t('financial.method.direct') },
          ]}
          onChange={(value) => onMethod(value as 'indirect' | 'direct')}
        />
      ),
      on: method === 'direct',
      chips: (
        <FilterChip
          label=''
          text={t('financial.method.direct')}
          onRemove={() => onMethod('indirect')}
        />
      ),
    });

  const changed =
    dateMode ||
    Boolean(
      filters.toFiscalYear && filters.toFiscalYear !== filters.fromFiscalYear,
    ) ||
    filters.periodicity !== 'yearly' ||
    (statement && filters.accumulatedValues !== ACCUMULATED_BY_DEFAULT[kind]) ||
    filters.showZeroValues ||
    filters.showOpeningAndClosingBalance ||
    Boolean(filters.reportTemplate) ||
    filters.selectedView !== 'report' ||
    Boolean(filters.presentationCurrency) ||
    Boolean(filters.groupByDimension) ||
    Boolean(filters.compareWith) ||
    Boolean(filters.asAt) ||
    method === 'direct' ||
    filters.costCenters.length > 0 ||
    dimensionFilterCount(filters) > 0;

  return (
    <ReportToolbar
      reportKey={reportKey}
      main={main}
      filters={secondary}
      options={options}
      filtered={changed}
      onClear={clear}
    />
  );
}
