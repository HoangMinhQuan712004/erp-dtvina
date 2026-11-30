import { useTranslation } from '@nocobase/i18n/client';
import {
  FileSpreadsheetIcon,
  HistoryIcon,
  LandmarkIcon,
  ScaleIcon,
  WavesIcon,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { Link, Outlet, useResolvedPath } from 'react-router';

import { useReportFormat } from '#components/accounting-report/format';
import { useReportExport } from '#components/accounting-report/report-hooks';
import { ReportPage, ReportState } from '#components/accounting-report/report-frame';
import { StatStrip, StatTile } from '#components/stat-tile';
import { Button } from '#components/ui/button';
import { usePageSearchParams } from '#hooks/use-page-search';

import { FinancialToolbar } from './financial-toolbar.js';
import { columnTitle, tt99Body } from './model.js';
import { TooLargeBox } from './run-queue.js';
import { useQueueRun } from './use-queue-run.js';
import { Tt99Checks, Tt99Table, ReviewNote, type Tt99Kind } from './tt99-view.js';
import { useFinancialRead, useFiscalYears } from './use-financial.js';
import { useFinancialScreen } from './use-financial-screen.js';
import type { TemplateResult } from './model.js';

const ICONS: Readonly<Record<Tt99Kind, LucideIcon>> = {
  b01: LandmarkIcon,
  b02: ScaleIcon,
  b03: WavesIcon,
};

/**
 * B01-DN, B02-DN and B03-DN of Thông tư 99/2025/TT-BTC (R5, R6, R7): the three statutory forms on the report template engine.
 * The server runs the template (`POST /financial/tt99/<b01|b02|b03>`); this screen lays it out as the form does and says,
 * above it, what the checks found. "Lưu thành lần chạy" keeps the figures as they stand, for filing and for comparing with
 * the next run.
 */
function Tt99Screen({
  kind,
  template,
}: {
  readonly kind: Tt99Kind;
  /** R16: the name of another template of the engine (laid out as the profit and loss form), run by `financial/statement`. */
  readonly template?: string;
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const { filters, update, clear } = useFinancialScreen('template');
  const [params, setParams] = usePageSearchParams();
  const method = kind === 'b03' && params.get('method') === 'direct' ? 'direct' : 'indirect';
  const { years, current } = useFiscalYears();
  const body = useMemo(() => tt99Body(filters, kind), [filters, kind]);
  // The body of a request is `{ method?, filters }`; the filters are the screen's.
  const wire = useMemo(
    () =>
      template
        ? { template, filters: body }
        : kind === 'b03'
          ? { method, filters: body }
          : { filters: body },
    [body, kind, method, template],
  );
  const read = useFinancialRead<TemplateResult>(
    template ? 'accounting/financial/statement' : `accounting/financial/tt99/${kind}`,
    wire,
  );
  const result = read.data;
  const queue = useQueueRun({
    report: 'financialStatement',
    template: result?.template.name ?? '',
    filters: body,
  });
  const [boxOpen, setBoxOpen] = useState(true);
  const here = useResolvedPath('.').pathname;
  const sibling = useCallback(
    (name: string) => here.replace(/\/[^/]+\/?$/u, `/${name}`),
    [here],
  );
  const failure = read.status === 'error' ? read.failure : undefined;
  const tooLarge = failure?.status === 413;
  const Icon = ICONS[kind];
  const onMethod = useCallback(
    (next: 'indirect' | 'direct') =>
      setParams((current) => {
        const out = new URLSearchParams(current);
        if (next === 'direct') out.set('method', 'direct');
        else out.delete('method');
        return out;
      }),
    [setParams],
  );

  // The ⋯ menu ("In", "Xuất", "In theo mẫu"). The gross and net profit page has no print template: its file is the table of its own.
  const exporter = useReportExport(
    template ? 'grossNet' : `tt99${kind}`,
    read.status === 'ready' ? body : null,
    t(template ? 'financial.grossNet.title' : `financial.tt99.${kind}.title`),
    {
      tree: true,
      ...(kind === 'b03' && !template ? { method } : {}),
      labels: Object.fromEntries(
        (result?.columns ?? []).map((column) => [
          `column:${column.key}`,
          columnTitle(column, { kind: kind === 'b01' ? 'asAt' : 'template', t }),
        ]),
      ),
      ...(template
        ? {}
        : {
            template: {
              target: {
                kind: 'report',
                report: `tt99.${kind}`,
                ...(kind === 'b03' ? { method } : {}),
                filters: body,
                fileName: `tt99-${kind}`,
                title: t(`financial.tt99.${kind}.title`),
              },
              title: t(`financial.tt99.${kind}.title`),
            },
          }),
    },
  );

  const save = (
    <div className='flex items-center gap-2'>
      <Button
        type='button'
        variant='secondary'
        disabled={!result || queue.busy}
        className='max-sm:size-11 max-sm:px-0'
        aria-label={t('financial.runs.save')}
        onClick={() => void queue.queue().then(queue.reset)}
      >
        <FileSpreadsheetIcon aria-hidden />
        <span className='max-sm:sr-only'>{t('financial.runs.save')}</span>
      </Button>
      <Button
        variant='ghost'
        size='icon'
        nativeButton={false}
        render={<Link to={sibling('report-runs')} />}
        className='pointer-coarse:size-11'
        aria-label={t('financial.runs.open')}
        title={t('financial.runs.open')}
      >
        <HistoryIcon aria-hidden />
      </Button>
    </div>
  );

  // R16: the lines of the table ARE the gross and the net profit; a strip above them would say the same figures twice.
  const strip =
    result && result.summary.length && !template ? (
      <StatStrip label={t(template ? 'financial.grossNet.title' : `financial.tt99.${kind}.title`)}>
        {result.summary.map((card) => (
          <StatTile
            key={card.code}
            size='compact'
            icon={Icon}
            tone='green'
            label={t(`financial.tt99.summary.${kind}.${card.code}`, { defaultValue: card.label })}
            value={format.money(card.value)}
          />
        ))}
      </StatStrip>
    ) : null;

  const empty = read.status === 'ready' && (result?.rows.length ?? 0) === 0;
  return (
    <ReportPage
      title={t(template ? 'financial.grossNet.title' : `financial.tt99.${kind}.title`)}
      description={t(template ? 'financial.grossNet.description' : `financial.tt99.${kind}.description`)}
      icon={Icon}
      readings={[
        ...(template ? [] : [{ term: t('financial.tt99.code'), meaning: t('financial.tt99.codeMeaning') }]),
        { term: t('financial.tt99.checksTerm'), meaning: t('financial.tt99.checksMeaning') },
        {
          term: t('financial.tt99.costCenterTerm'),
          meaning: t('financial.tt99.costCenterMeaning'),
        },
      ]}
      exporting={
        <>
          {template ? null : exporter.button}
          {save}
        </>
      }
      filterBar={
        <FinancialToolbar
          kind={kind}
          viewsId={`accounting.reports.tt99.${kind}.views`}
          filters={filters}
          update={update}
          clear={clear}
          years={years}
          current={current}
          method={method}
          onMethod={onMethod}
        />
      }
      strip={strip}
    >
      <div data-slot='tt99-body' className='flex min-w-0 flex-col gap-4'>
        {result ? (
          <Tt99Checks result={result} assignPath={sibling('assign-tt99')} />
        ) : null}
        {tooLarge && failure ? (
          <TooLargeBox
            failure={failure}
            request={{
              report: 'financialStatement',
              template: result?.template.name ?? templateOf(kind, method),
              filters: body,
            }}
            open={boxOpen}
            onClose={() => setBoxOpen(false)}
          />
        ) : (
          <ReportState
            report={read}
            empty={empty}
            emptyTitle={t('financial.states.emptyTitle')}
            summary={t('financial.states.emptyText')}
            onClearFilters={clear}
            showing={Boolean(result)}
          >
            {result ? (
              <div className='flex min-w-0 flex-col gap-3'>
                <Tt99Table
                  kind={kind}
                  result={result}
                  years={years}
                  plain={Boolean(template)}
                  tableId={template ? 'accounting.reports.grossNet' : `accounting.reports.tt99.${kind}${kind === 'b03' ? `.${method}` : ''}`}
                />
                {template ? null : <ReviewNote kind={kind} />}
              </div>
            ) : null}
          </ReportState>
        )}
      </div>
      {template ? null : exporter.dialog}
      <Outlet />
    </ReportPage>
  );
}

/** The names the server gave the four seeded templates (`tt99-templates.ts`), for a run asked before a result is known. */
function templateOf(kind: Tt99Kind, method: 'indirect' | 'direct'): string {
  if (kind === 'b01') return 'TT99 B01-DN Báo cáo tình hình tài chính';
  if (kind === 'b02') return 'TT99 B02-DN Báo cáo kết quả hoạt động kinh doanh';
  return method === 'direct'
    ? 'TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp trực tiếp)'
    : 'TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)';
}

export function Tt99B01Page(): ReactElement {
  return <Tt99Screen kind='b01' />;
}
export function Tt99B02Page(): ReactElement {
  return <Tt99Screen kind='b02' />;
}
export function Tt99B03Page(): ReactElement {
  return <Tt99Screen kind='b03' />;
}

/** R16, "Lãi gộp và lãi ròng": the seeded template of the profit and loss, laid out as B02 and run by name. */
export function GrossNetPage(): ReactElement {
  return <Tt99Screen kind='b02' template='Lãi gộp và lãi ròng' />;
}
