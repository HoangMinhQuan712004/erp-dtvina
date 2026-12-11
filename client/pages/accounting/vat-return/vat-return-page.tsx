import { useTranslation } from '@nocobase/i18n/client';
import { AlertTriangleIcon, FileCheck2Icon, Landmark } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
} from 'react';
import { Link, Outlet, useResolvedPath } from 'react-router';

import { useReportFormat } from '#components/accounting-report/format';
import {
  ChipList,
  ChipPicker,
  SelectField,
  Segmented,
} from '#components/accounting-report/filters';
import {
  ReportPage,
  ReportState,
} from '#components/accounting-report/report-frame';
import { useReportExport } from '#components/accounting-report/report-hooks';
import { ReportToolbar } from '#components/accounting-report/report-toolbar';
import { StatStrip, StatTile } from '#components/stat-tile';
import { Alert, AlertDescription } from '#components/ui/alert';

import { useFinancialRead } from '../financial/use-financial.js';
import { FormTable } from './form-table.js';
import {
  WARNING_KEYS,
  periodChoices,
  periodKey,
  stripKeys,
  type FormRow,
  type Period,
  type VatIndicator,
  type VatReturnResult,
  unpaidImportsPath,
} from './model.js';
import { useVatScreen } from './use-vat-return.js';

/** Where the invoice list by VAT rate is, next to this page. */
const useSibling = (name: string): string => {
  const here = useResolvedPath('.').pathname;
  return here.replace(/\/[^/]+\/?$/u, `/${name}`);
};

const COST_CENTER_SOURCE = 'accounting/options/costCenter';

const indexOf = (
  indicators: readonly VatIndicator[] | undefined,
): ReadonlyMap<string, VatIndicator> =>
  new Map((indicators ?? []).map((indicator) => [indicator.key, indicator]));

function periodName(
  t: (key: string, options?: Record<string, unknown>) => string,
  period: Period,
): string {
  return t(`vatReturn.period.${period.kind}`, {
    period: period.period,
    year: period.year,
  });
}

/** The parameters row: the kind, the period and the cost centres. */
function Parameters({
  screen,
}: {
  readonly screen: ReturnType<typeof useVatScreen>;
}): ReactElement {
  const { t } = useTranslation();
  const { period, costCenters, update } = screen;
  const choices = useMemo(() => periodChoices(period.kind), [period.kind]);
  const options = choices.map((choice) => ({
    value: periodKey(choice),
    label: periodName(t, choice),
  }));
  return (
    <ReportToolbar
      reportKey='accounting.reports.vatReturn'
      main={
        <div className='flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center'>
          <Segmented
            label={t('vatReturn.filters.kind')}
            value={period.kind}
            options={[
              { value: 'month', label: t('vatReturn.kind.month') },
              { value: 'quarter', label: t('vatReturn.kind.quarter') },
            ]}
            onChange={(kind) =>
              update({ periodKind: kind as 'month' | 'quarter' })
            }
          />
          <SelectField
            label={t('vatReturn.filters.period')}
            value={periodKey(period)}
            options={options}
            onChange={(value) => update({ period: value })}
            className='sm:w-48'
          />
        </div>
      }
      filters={[
        {
          key: 'costCenters',
          label: t('accountingReports.filters.costCenters'),
          hint: t('vatReturn.filters.costCentersHint'),
          control: (
            <ChipPicker
              label={t('accountingReports.filters.costCenters')}
              noun={t('accountingReports.filters.costCenterNoun')}
              source={COST_CENTER_SOURCE}
              ids={costCenters}
              onChange={(ids) => update({ costCenters: [...ids] })}
              icon={Landmark}
              fill
              addText={t('accountingReports.filters.addCostCenter')}
            />
          ),
          on: costCenters.length > 0,
          chips: (
            <ChipList
              label={t('accountingReports.filters.costCenters')}
              named
              source={COST_CENTER_SOURCE}
              ids={costCenters}
              onChange={(ids) => update({ costCenters: [...ids] })}
              className='contents'
            />
          ),
        },
      ]}
      filtered={costCenters.length > 0}
      onClear={() => update({ costCenters: [] })}
    />
  );
}

function VatReturnScreen(): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  // The screen needs the figures to judge what is typed; the figures need the typing: the first read goes without them.
  const [known, setKnown] = useState<
    ReadonlyMap<string, VatIndicator> | undefined
  >();
  const screen = useVatScreen(known);
  const read = useFinancialRead<VatReturnResult>(
    'accounting/reports/vatReturn',
    screen.body,
  );
  const shown = read.data;
  const byKey = useMemo(() => indexOf(shown?.indicators), [shown]);
  useEffect(() => {
    // The figures judge what is typed and the typing shapes the request: a circle only an effect can close.
    // eslint-disable-next-line react-hooks/set-state-in-effect, @eslint-react/set-state-in-effect
    if (read.data) setKnown(indexOf(read.data.indicators));
  }, [read.data]);

  const taxList = useSibling('tax-statement');

  const drillOf = useCallback(
    (row: FormRow): string | null => {
      if (!row.drill || !shown) return null;
      const params = new URLSearchParams({
        kind: row.drill.kind,
        from: shown.from,
        to: shown.to,
        groups: row.drill.groups.join(','),
      });
      if (row.drill.deductibleOnly) params.set('deductibleOnly', '1');
      return `${taxList}?${params}`;
    },
    [shown, taxList],
  );

  const strip = shown ? (
    <StatStrip label={t('vatReturn.title')}>
      {stripKeys(byKey).map((key) => (
        <StatTile
          key={key}
          size='compact'
          icon={FileCheck2Icon}
          tone={key === '36' || key === '40' ? 'blue' : 'green'}
          label={`${t(`vatReturn.strip.${key}`)} [${key}]`}
          value={format.money(byKey.get(key)?.value ?? 0)}
        />
      ))}
    </StatStrip>
  ) : null;

  const warnings = shown?.warnings ?? [];
  // The ⋯ menu ("In", "Xuất"): the return as the books give it now, with the screen's own words for the indicators.
  const exporter = useReportExport(
    'vatReturn',
    read.status === 'ready' ? screen.body : null,
    t('vatReturn.title'),
    {
      refresh: read.retry,
      labels: {
        ...Object.fromEntries(
          (shown?.indicators ?? []).map((item) => [
            `vatLabel:${item.key}`,
            t(`vatReturn.label.${item.key}`, { defaultValue: item.label }),
          ]),
        ),
        ...Object.fromEntries(
          ['A', 'B', 'C', 'D', 'E'].map((section) => [
            `vatSection:${section}`,
            t(`vatReturn.section.${section}`),
          ]),
        ),
        ...Object.fromEntries(
          ['computed', 'manual', 'previous', 'derived'].map((source) => [
            `vatSource:${source}`,
            t(`vatReturn.source.${source}`),
          ]),
        ),
      },
    },
  );

  return (
    <ReportPage
      title={t('vatReturn.title')}
      icon={FileCheck2Icon}
      exporting={exporter.button}
      filterBar={<Parameters screen={screen} />}
      strip={strip}
    >
      <div data-slot='vat-body' className='flex min-w-0 flex-col gap-4'>
        <ReportState
  report={read}
  empty={false}
  emptyTitle=''
  showing={Boolean(shown)}
>
          {shown ? (
            <>
              {warnings
                .filter((w) => WARNING_KEYS[w.code])
                .map((w) => (
                  <Alert
                    key={`${w.code}:${JSON.stringify(w.metadata ?? {})}`}
                    data-slot='vat-warning'
                    data-code={w.code}
                  >
                    <AlertTriangleIcon aria-hidden />
                    <AlertDescription>
                      {w.code === 'ACCOUNTING_VAT_RETURN_IMPORT_UNPAID' ? (
                        <Link
                          to={unpaidImportsPath(
                            typeof w.metadata?.to === 'string'
                              ? w.metadata.to
                              : '',
                          )}
                          className='inline-flex min-h-6 items-center underline underline-offset-4 pointer-coarse:min-h-11'
                        >
                          {t('vatReturn.warning.importUnpaid', {
                            count: Number(w.metadata?.count ?? 0),
                          })}
                        </Link>
                      ) : (
                        t(`vatReturn.warning.${WARNING_KEYS[w.code]}`)
                      )}
                    </AlertDescription>
                  </Alert>
                ))}
              <div
                className={
                  read.status === 'loading'
                    ? 'opacity-60 transition-opacity'
                    : undefined
                }
              >
                <FormTable
                  byKey={byKey}
                  typed={screen.typed}
                  onType={screen.type}
                  drillOf={drillOf}
                />
              </div>
            </>
          ) : null}
        </ReportState>
      </div>
      <Outlet />
      {exporter.dialog}
    </ReportPage>
  );
}

export function VatReturnPage(): ReactElement {
  return <VatReturnScreen />;
}
