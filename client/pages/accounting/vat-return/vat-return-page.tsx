import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  FileCheck2Icon,
  Landmark,
  LockKeyholeIcon,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import { Link, Outlet, useResolvedPath } from 'react-router';

import { useReportFormat } from '#components/accounting-report/format';
import { ChipList, ChipPicker, SelectField, Segmented } from '#components/accounting-report/filters';
import {
  ReportPage,
  ReportState,
} from '#components/accounting-report/report-frame';
import { useReportExport } from '#components/accounting-report/report-hooks';
import { ReportToolbar } from '#components/accounting-report/report-toolbar';
import { StatStrip, StatTile } from '#components/stat-tile';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { usePageSearchParams } from '#hooks/use-page-search';

import { ledgerQuery } from '../financial/model.js';
import { useFinancialRead } from '../financial/use-financial.js';
import { usePagedReport } from '../reports/use-report.js';
import { useVoucherOpener } from '../reports/voucher.js';
import { AdjustDialog } from './adjust-dialog.js';
import { FinalizeDialog } from './finalize-dialog.js';
import { FormTable } from './form-table.js';
import {
  FORM_ROWS,
  RECONCILIATION_FIGURE,
  WARNING_KEYS,
  entryProblem,
  periodChoices,
  periodKey,
  stripKeys,
  type FormRow,
  type Period,
  type VatIndicator,
  type VatReconciliation,
  type VatReturnResult,
} from './model.js';
import { useFiledReturns, filedOfPeriod, useVatScreen, type FiledReturn } from './use-vat-return.js';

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

function periodName(t: (key: string, options?: Record<string, unknown>) => string, period: Period): string {
  return t(`vatReturn.period.${period.kind}`, { period: period.period, year: period.year });
}

/** The parameters row: the kind, the period, the filing and the cost centres (to look at; a filing is for the whole company). */
function Parameters({
  screen,
  filed,
}: {
  readonly screen: ReturnType<typeof useVatScreen>;
  readonly filed: readonly FiledReturn[] | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const { period, amendment, costCenters, update } = screen;
  const choices = useMemo(() => periodChoices(period.kind), [period.kind]);
  const options = choices.map((choice) => ({
    value: periodKey(choice),
    label: periodName(t, choice),
  }));
  const filedHere = filedOfPeriod(filed, period);
  const top = Math.max(amendment, (filedHere[0]?.amendment ?? -1) + 1);
  const amendments = Array.from({ length: Math.min(top, 20) + 1 }, (_, n) => ({
    value: String(n),
    label: n ? t('vatReturn.amendment.nth', { n }) : t('vatReturn.amendment.official'),
  }));
  return (
    <ReportToolbar
      viewsId='accounting.reports.vatReturn.views'
      main={
        <div className='flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center'>
          <Segmented
            label={t('vatReturn.filters.kind')}
            value={period.kind}
            options={[
              { value: 'month', label: t('vatReturn.kind.month') },
              { value: 'quarter', label: t('vatReturn.kind.quarter') },
            ]}
            onChange={(kind) => update({ periodKind: kind as 'month' | 'quarter' })}
          />
          <SelectField
            label={t('vatReturn.filters.period')}
            value={periodKey(period)}
            options={options}
            onChange={(value) => update({ period: value })}
            className='sm:w-48'
          />
          <SelectField
            label={t('vatReturn.filters.amendment')}
            value={String(amendment)}
            options={amendments}
            onChange={(value) => update({ amendment: Number(value) })}
            className='sm:w-44'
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

/** The three checks against the general ledger, and the tax the form leaves out of the deduction. */
function Reconciliation({
  rows,
  byKey,
  from,
  to,
}: {
  readonly rows: readonly VatReconciliation[];
  readonly byKey: ReadonlyMap<string, VatIndicator>;
  readonly from: string;
  readonly to: string;
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const ledger = useSibling('general-ledger');
  const notDeducted =
    (byKey.get('24')?.value ?? 0) - (byKey.get('25')?.value ?? 0);
  return (
    <section data-slot='vat-reconcile' aria-label={t('vatReturn.reconcile.title')} className='flex flex-col gap-2'>
      <h2 className='text-sm font-semibold'>{t('vatReturn.reconcile.title')}</h2>
      <p className='text-xs text-muted-foreground'>{t('vatReturn.reconcile.note')}</p>
      <ul className='flex flex-col divide-y rounded-lg border bg-card'>
        {rows.map((row) => {
          const figure = byKey.get(RECONCILIATION_FIGURE[row.key]);
          const different = row.difference !== 0;
          return (
            <li
              key={row.key}
              data-slot='vat-reconcile-row'
              data-check={row.key}
              className='grid grid-cols-1 gap-x-4 gap-y-1 p-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto_auto_auto_auto] sm:items-center'
            >
              <span className='flex min-w-0 flex-col'>
                <span className='font-medium'>{t(`vatReturn.reconcile.${row.key}`)}</span>
                <span className='text-xs text-muted-foreground'>
                  {t('vatReturn.reconcile.accounts', { accounts: row.accounts.join(', ') })}
                </span>
              </span>
              <span className='flex justify-between gap-2 sm:block sm:text-end'>
                <span className='text-xs text-muted-foreground sm:hidden'>{figure?.code}</span>
                <span className='tabular-nums whitespace-nowrap'>
                  <span className='me-1 text-xs text-muted-foreground'>{t('vatReturn.reconcile.form')}</span>
                  {format.money(row.report)}
                </span>
              </span>
              <span className='tabular-nums whitespace-nowrap sm:text-end'>
                <span className='me-1 text-xs text-muted-foreground'>{t('vatReturn.reconcile.ledger')}</span>
                {format.money(row.ledger)}
              </span>
              <span
                className={different ? 'font-semibold tabular-nums whitespace-nowrap text-destructive sm:text-end' : 'tabular-nums whitespace-nowrap text-muted-foreground sm:text-end'}
              >
                <span className='me-1 text-xs font-normal'>{t('vatReturn.reconcile.difference')}</span>
                {different ? format.money(row.difference) : t('vatReturn.reconcile.match')}
              </span>
              <Link
                to={`${ledger}?${ledgerQuery({ accounts: row.accountIds, from, to })}`}
                className='inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline sm:justify-end'
              >
                {t('vatReturn.reconcile.view')}
              </Link>
            </li>
          );
        })}
        <li
          data-slot='vat-reconcile-row'
          data-check='notDeducted'
          className='grid grid-cols-1 gap-x-4 gap-y-1 p-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto]'
        >
          <span className='flex min-w-0 flex-col'>
            <span className='font-medium'>{t('vatReturn.reconcile.notDeducted')}</span>
            <span className='text-xs text-muted-foreground'>{t('vatReturn.reconcile.notDeductedNote')}</span>
          </span>
          <span className='tabular-nums whitespace-nowrap sm:text-end'>{format.money(notDeducted)}</span>
        </li>
      </ul>
    </section>
  );
}

interface BlockedRow {
  readonly invoiceType: 'salesInvoice' | 'purchaseInvoice';
  readonly invoiceId: string;
  readonly invoiceNumber: string | null;
  readonly partyName: string | null;
  readonly invoiceDate: string;
}

/** Which invoices stop the filing: the ones at a rate the form cannot declare, each a link that opens it. */
function BlockedInvoices({ from, to }: { readonly from: string; readonly to: string }): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const opener = useVoucherOpener();
  const sales = usePagedReport<{ rows: readonly BlockedRow[] }>(
    'accounting/reports/taxStatement',
    { kind: 'sales', from, to, groups: 'other', limit: '50' },
    1,
  );
  const purchase = usePagedReport<{ rows: readonly BlockedRow[] }>(
    'accounting/reports/taxStatement',
    { kind: 'purchase', from, to, groups: 'other', limit: '50' },
    1,
  );
  const rows = [...(sales.pages[0]?.rows ?? []), ...(purchase.pages[0]?.rows ?? [])];
  return (
    <Alert variant='destructive' data-slot='vat-blocked'>
      <AlertTriangleIcon aria-hidden />
      <AlertTitle>{t('vatReturn.blocked.title')}</AlertTitle>
      <AlertDescription>
        <p>{t('vatReturn.blocked.text')}</p>
        <ul className='mt-2 flex flex-col'>
          {rows.map((row) => {
            const ref = { voucherType: row.invoiceType, voucherNo: row.invoiceId };
            const href = opener.hrefOf(ref);
            const label = `${opener.typeName(row.invoiceType)} ${row.invoiceNumber ?? ''}`.trim();
            return (
              <li key={`${row.invoiceType}:${row.invoiceId}`} data-slot='vat-blocked-row' className='flex flex-wrap items-baseline gap-x-2'>
                {href ? (
                  <Link to={href} className='inline-flex pointer-coarse:min-h-11 items-center font-medium underline underline-offset-4'>
                    {label}
                  </Link>
                ) : (
                  <span className='font-medium'>{label}</span>
                )}
                <span className='text-xs'>{format.date(row.invoiceDate)}</span>
                {row.partyName ? <span className='text-xs'>{row.partyName}</span> : null}
              </li>
            );
          })}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

/** What changed since the filing before, and the figure to put in [37] or [38]. */
function AmendmentPanel({
  result,
  byKey,
  onSuggest,
  readOnly,
}: {
  readonly result: VatReturnResult;
  readonly byKey: ReadonlyMap<string, VatIndicator>;
  readonly onSuggest: (key: '37' | '38', amount: number) => void;
  readonly readOnly: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const format = useReportFormat();
  const base = result.base;
  if (!base) return null;
  const changed = FORM_ROWS.flatMap((row) =>
    [row.value, row.tax].filter((key): key is string => Boolean(key)),
  )
    .map((key) => byKey.get(key))
    .filter(
      (item): item is VatIndicator =>
        Boolean(item) && (base.indicators[item!.key] ?? 0) !== item!.value,
    );
  const delta = base.delta43;
  const key = delta < 0 ? '37' : '38';
  return (
    <section data-slot='vat-amendment' aria-label={t('vatReturn.amend.title')} className='flex flex-col gap-2 rounded-lg border bg-card p-3'>
      <h2 className='text-sm font-semibold'>
        {t('vatReturn.amend.title', { n: base.amendment === 0 ? t('vatReturn.amendment.official') : t('vatReturn.amendment.nth', { n: base.amendment }) })}
      </h2>
      {changed.length === 0 ? (
        <p className='text-sm text-muted-foreground'>{t('vatReturn.amend.same')}</p>
      ) : (
        <ul className='flex flex-col divide-y text-sm'>
          {changed.map((item) => (
            <li key={item.key} className='flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-1.5'>
              <span className='min-w-0'>
                <span className='me-2 font-mono text-xs text-muted-foreground'>{item.code}</span>
                {t(`vatReturn.label.${item.key}`)}
              </span>
              <span className='tabular-nums whitespace-nowrap'>
                {format.money(base.indicators[item.key] ?? 0)} → <strong>{format.money(item.value)}</strong>
              </span>
            </li>
          ))}
        </ul>
      )}
      {delta !== 0 ? (
        <div className='flex flex-wrap items-center justify-between gap-2 text-sm'>
          <span>
            {t(delta < 0 ? 'vatReturn.amend.suggest37' : 'vatReturn.amend.suggest38', {
              amount: format.money(Math.abs(delta)),
            })}
          </span>
          {readOnly ? null : (
            <Button
              type='button'
              variant='outline'
              className='pointer-coarse:min-h-11'
              onClick={() => onSuggest(key, Math.abs(delta))}
            >
              {t('vatReturn.amend.apply', { code: `[${key}]` })}
            </Button>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** The returns filed: opening one shows what was filed, and the last of a period can be followed by a supplement. */
function History({
  filed,
  current,
}: {
  readonly filed: readonly FiledReturn[] | undefined;
  readonly current: { readonly period: Period; readonly amendment: number };
}): ReactElement | null {
  const { t } = useTranslation();
  const format = useReportFormat();
  const [, setParams] = usePageSearchParams();
  const open = useCallback(
    (item: FiledReturn, amendment = item.amendment) =>
      setParams((was) => {
        const next = new URLSearchParams(was);
        if (item.period.kind === 'quarter') next.set('periodKind', 'quarter');
        else next.delete('periodKind');
        next.set('period', periodKey(item.period));
        if (amendment > 0) next.set('amendment', String(amendment));
        else next.delete('amendment');
        return next;
      }),
    [setParams],
  );
  if (!filed || filed.length === 0) return null;
  const latest = new Map<string, number>();
  for (const item of filed)
    latest.set(periodKey(item.period), Math.max(latest.get(periodKey(item.period)) ?? -1, item.amendment));
  return (
    <section data-slot='vat-history' aria-label={t('vatReturn.history.title')} className='flex flex-col gap-2'>
      <h2 className='text-sm font-semibold'>{t('vatReturn.history.title')}</h2>
      <ul className='flex flex-col divide-y rounded-lg border bg-card'>
        {filed.map((item) => {
          const here = periodKey(item.period) === periodKey(current.period) && item.amendment === current.amendment;
          return (
            <li
              key={item.id}
              data-slot='vat-history-row'
              aria-current={here || undefined}
              className='grid grid-cols-1 gap-x-4 gap-y-1 p-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center'
            >
              <span className='flex min-w-0 flex-col'>
                <span className='font-medium'>{periodName(t, item.period)}</span>
                <span className='text-xs text-muted-foreground'>
                  {item.amendment ? t('vatReturn.amendment.nth', { n: item.amendment }) : t('vatReturn.amendment.official')}
                  {', '}
                  {t('vatReturn.history.filedOn', { date: format.date(item.filedOn) })}
                </span>
              </span>
              <Button
                type='button'
                variant={here ? 'secondary' : 'outline'}
                className='pointer-coarse:min-h-11'
                aria-label={t('vatReturn.history.openNamed', { name: periodName(t, item.period) })}
                onClick={() => open(item)}
              >
                {t('vatReturn.history.open')}
              </Button>
              {latest.get(periodKey(item.period)) === item.amendment ? (
                <Button
                  type='button'
                  variant='outline'
                  className='pointer-coarse:min-h-11'
                  onClick={() => open(item, item.amendment + 1)}
                >
                  {t('vatReturn.history.amend')}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function VatReturnScreen(): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const canFinalize = useCan({
    resource: { type: 'settings', id: 'accounting.reports' },
    action: 'finalizeTaxReturn',
  }).can;
  const { filed, reload } = useFiledReturns();
  // The screen needs the figures to judge what is typed; the figures need the typing: the first read goes without them.
  const [known, setKnown] = useState<ReadonlyMap<string, VatIndicator> | undefined>();
  const screen = useVatScreen(known);
  const live = useFinancialRead<VatReturnResult>('accounting/reports/vatReturn', screen.body);
  const finalizedId = live.data?.finalized?.id;
  // A return that is filed is shown as it was filed, not as the books would give it today.
  const stored = useFinancialRead<{ result: VatReturnResult; verified: boolean }>(
    finalizedId ? `accounting/reports/vatReturn/${finalizedId}` : 'accounting/reports/vatReturn/none',
    finalizedId ? {} : null,
    'GET',
  );
  const sealed = Boolean(finalizedId);
  const shown: VatReturnResult | undefined = sealed ? stored.data?.result : live.data;
  const read = sealed ? stored : live;
  const byKey = useMemo(() => indexOf(shown?.indicators), [shown]);
  useEffect(() => {
    // The figures judge what is typed and the typing shapes the request: a circle only an effect can close.
    // eslint-disable-next-line react-hooks/set-state-in-effect, @eslint-react/set-state-in-effect
    if (!sealed && live.data) setKnown(indexOf(live.data.indicators));
  }, [sealed, live.data]);

  const [adjusting, setAdjusting] = useState<readonly string[] | null>(null);
  const [finalizing, setFinalizing] = useState(false);
  const taxList = useSibling('tax-statement');
  const readOnly = sealed || !canFinalize;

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

  const problems = useMemo(
    () =>
      Object.entries(screen.typed).filter(([key, text]) =>
        entryProblem(key, Number(text || 0), byKey),
      ).length,
    [screen.typed, byKey],
  );
  const blockers = shown?.blockers ?? [];
  const finalizable =
    canFinalize &&
    !sealed &&
    Boolean(shown) &&
    blockers.length === 0 &&
    problems === 0 &&
    screen.costCenters.length === 0 &&
    screen.settled &&
    live.status === 'ready' &&
    (screen.amendment === 0 || Boolean(shown?.base));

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

  const adjustingItems = (adjusting ?? []).flatMap((key) => {
    const indicator = byKey.get(key);
    if (!indicator) return [];
    // A row of two figures names each by its column; a row of one needs no name.
    const caption = adjusting && adjusting.length > 1 ? t(key === adjusting[0] ? 'vatReturn.col.value' : 'vatReturn.col.tax') : null;
    return [{ indicator, caption }];
  });
  const warnings = shown?.warnings ?? [];
  // The ⋯ menu ("In", "Xuất"): the return as shown (a filed return is read as it was filed, the others as the books give it now),
  // with the screen's own words for the indicators.
  const exporter = useReportExport(
    'vatReturn',
    read.status === 'ready' ? { ...screen.body, ...(finalizedId ? { returnId: finalizedId } : {}) } : null,
    t('vatReturn.title'),
    {
      refresh: read.retry,
      labels: {
        ...Object.fromEntries(
          (shown?.indicators ?? []).map((item) => [`vatLabel:${item.key}`, t(`vatReturn.label.${item.key}`, { defaultValue: item.label })]),
        ),
        ...Object.fromEntries(['A', 'B', 'C', 'D', 'E'].map((section) => [`vatSection:${section}`, t(`vatReturn.section.${section}`)])),
        ...Object.fromEntries(
          ['computed', 'manual', 'previous', 'derived'].map((source) => [`vatSource:${source}`, t(`vatReturn.source.${source}`)]),
        ),
      },
    },
  );

  return (
    <ReportPage
      title={t('vatReturn.title')}
      description={t('vatReturn.description')}
      icon={FileCheck2Icon}
      readings={['form', 'adjust', 'seal', 'carry'].map((term) => ({
        term: t(`vatReturn.reading.${term}`),
        meaning: t(`vatReturn.reading.${term}Meaning`),
      }))}
      exporting={exporter.button}
      filterBar={<Parameters screen={screen} filed={filed} />}
      strip={strip}
    >
      <div data-slot='vat-body' className='flex min-w-0 flex-col gap-4'>
        <ReportState
          report={read}
          empty={false}
          emptyTitle=''
          summary=''
          onClearFilters={screen.clear}
          showing={Boolean(shown)}
        >
          {shown ? (
            <>
              {sealed ? (
                <Alert data-slot='vat-sealed'>
                  <LockKeyholeIcon aria-hidden />
                  <AlertTitle>{t('vatReturn.sealed.title')}</AlertTitle>
                  <AlertDescription>
                    <p>
                      {t('vatReturn.sealed.text', {
                        date: live.data?.finalized ? format.date(live.data.finalized.at.slice(0, 10)) : '',
                      })}
                    </p>
                    {stored.data && !stored.data.verified ? (
                      <p className='mt-1 font-medium text-destructive'>{t('vatReturn.sealed.unverified')}</p>
                    ) : null}
                    {canFinalize ? (
                      <Button
                        type='button'
                        variant='outline'
                        className='mt-2 pointer-coarse:min-h-11'
                        onClick={() =>
                          screen.update({ amendment: screen.amendment + 1 })
                        }
                      >
                        {t('vatReturn.sealed.amend')}
                      </Button>
                    ) : null}
                  </AlertDescription>
                </Alert>
              ) : null}
              {blockers.length > 0 ? <BlockedInvoices from={shown.from} to={shown.to} /> : null}
              {warnings
                .filter((w) => WARNING_KEYS[w.code])
                .map((w) => (
                  <Alert key={`${w.code}:${JSON.stringify(w.metadata ?? {})}`} data-slot='vat-warning' data-code={w.code}>
                    <AlertTriangleIcon aria-hidden />
                    <AlertDescription>
                      {t(`vatReturn.warning.${WARNING_KEYS[w.code]}`, {
                        difference: format.money(Number(w.metadata?.difference ?? 0)),
                        check: t(`vatReturn.reconcile.${String((w.metadata?.check as string | undefined) ?? 'outputTax')}`),
                      })}
                    </AlertDescription>
                  </Alert>
                ))}
              <div className={live.status === 'loading' && !sealed ? 'opacity-60 transition-opacity' : undefined}>
                <FormTable
                  byKey={byKey}
                  readOnly={readOnly}
                  typed={screen.typed}
                  onType={screen.type}
                  onAdjust={setAdjusting}
                  drillOf={drillOf}
                />
              </div>
              <AmendmentPanel
                result={shown}
                byKey={byKey}
                readOnly={readOnly}
                onSuggest={(key, amount) => {
                  screen.type(key, String(amount));
                  screen.type(key === '37' ? '38' : '37', '');
                }}
              />
              <Reconciliation rows={shown.reconciliation} byKey={byKey} from={shown.from} to={shown.to} />
              <section data-slot='vat-review' className='flex flex-col gap-1 rounded-lg border bg-muted/40 p-3 text-sm'>
                <p className='font-medium'>{t('vatReturn.review.note')}</p>
                <p className='text-muted-foreground'>{t('vatReturn.review.formula27')}</p>
              </section>
              {canFinalize && !sealed ? (
                <div className='flex flex-wrap items-center justify-between gap-3'>
                  <span className='text-sm text-muted-foreground'>
                    {screen.costCenters.length
                      ? t('vatReturn.finalize.needsAll')
                      : blockers.length
                        ? t('vatReturn.finalize.blocked')
                        : screen.amendment > 0 && !shown.base
                          ? t('vatReturn.finalize.noBase')
                          : t('vatReturn.finalize.hint')}
                  </span>
                  <Button
                    type='button'
                    className='pointer-coarse:min-h-11'
                    disabled={!finalizable}
                    onClick={() => setFinalizing(true)}
                  >
                    <CheckCircle2Icon aria-hidden />
                    {t('vatReturn.finalize.button')}
                  </Button>
                </div>
              ) : null}
            </>
          ) : null}
        </ReportState>
        <History filed={filed} current={{ period: screen.period, amendment: screen.amendment }} />
      </div>
      {adjustingItems.length ? (
        <AdjustDialog
          items={adjustingItems}
          onClose={() => setAdjusting(null)}
          onSave={(changes, reason) => {
            for (const change of changes) screen.setAdjustment(change.key, change.amount, reason);
            setAdjusting(null);
          }}
        />
      ) : null}
      {finalizing ? (
        <FinalizeDialog
          period={screen.period}
          amendment={screen.amendment}
          body={screen.latest}
          onClose={() => setFinalizing(false)}
          onDone={() => {
            setFinalizing(false);
            reload();
            live.retry();
          }}
        />
      ) : null}
      <Outlet />
      {exporter.dialog}
    </ReportPage>
  );
}

export function VatReturnPage(): ReactElement {
  return <VatReturnScreen />;
}
