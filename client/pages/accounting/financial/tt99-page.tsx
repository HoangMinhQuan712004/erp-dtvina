import { useTranslation } from '@nocobase/i18n/client';
import {
  LandmarkIcon,
  ScaleIcon,
  WavesIcon,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useMemo, type ReactElement } from 'react';
import { Outlet } from 'react-router';

import { useReportFormat } from '#components/accounting-report/format';
import { useReportExport } from '#components/accounting-report/report-hooks';
import {
  ReportPage,
  ReportState,
} from '#components/accounting-report/report-frame';
import { StatStrip, StatTile } from '#components/stat-tile';
import { usePageSearchParams } from '#hooks/use-page-search';

import { FinancialToolbar } from './financial-toolbar.js';
import { columnTitle, tt99Body } from './model.js';
import {
  interimBody,
  interimFormOf,
  interimHeading,
  quarterOfToday,
} from './interim.js';
import { PreparedBox } from './prepared-box.js';
import { isPrepared } from './use-queue-run.js';
import { Tt99Table, type Tt99Kind } from './tt99-view.js';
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
 * The server runs the template (`POST /financial/tt99/<b01|b02|b03>`); this screen lays it out as the form does. A book too large
 * to read at once answers 413 and the box offers the background run (the Prepared Report of ERPNext, "Lần chạy báo cáo").
 */
function Tt99Screen({
  kind,
  framework = 'tt99',
  form = kind,
}: {
  readonly kind: Tt99Kind;
  /** The circular the statement is of (`tt133`: B01a-DNN, B01b-DNN, B02-DNN, B03-DNN); `kind` stays the layout of the form. */
  readonly framework?: 'tt99' | 'tt133';
  /** The statement as the server names it: `b01`, `b02`, `b03` and their `…klt` forms (Circular 99) or `b01a`, `b01b`, `b02`, `b03` (Circular 133). */
  readonly form?: string;
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const { filters, update, clear } = useFinancialScreen('template');
  const [params, setParams] = usePageSearchParams();
  const method =
    kind === 'b03' && params.get('method') === 'direct' ? 'direct' : 'indirect';
  const { years, current } = useFiscalYears();
  // An interim statement is of one quarter of one fiscal year, not of free dates.
  const interim = interimFormOf(framework, form);
  const quarter = Number(params.get('quarter')) || quarterOfToday();
  const fiscalYear = filters.fromFiscalYear || current?.id || '';
  const body = useMemo(
    () =>
      interim
        ? interimBody(filters, { form: interim, quarter, fiscalYear })
        : tt99Body(filters, kind),
    [filters, kind, interim, quarter, fiscalYear],
  );
  const onQuarter = useCallback(
    (next: number) =>
      setParams((current) => {
        const out = new URLSearchParams(current);
        out.set('quarter', String(next));
        return out;
      }),
    [setParams],
  );
  // The body of a request is `{ method?, filters }`; the filters are the screen's.
  const wire = useMemo(
    () => (kind === 'b03' ? { method, filters: body } : { filters: body }),
    [body, kind, method],
  );
  const read = useFinancialRead<TemplateResult>(
    `accounting/financial/${framework}/${form}`,
    // Nothing is asked before the fiscal year of an interim statement is known.
    interim && !fiscalYear ? null : wire,
  );
  const result = read.data;
  const failure = read.status === 'error' ? read.failure : undefined;
  const prepared = isPrepared(failure);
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

  // The ⋯ menu ("In", "Xuất", "In theo mẫu").
  const exporter = useReportExport(
    `${framework}${form}`,
    read.status === 'ready' ? body : null,
    t(`financial.${framework}.${form}.title`),
    {
      refresh: read.retry,
      tree: true,
      ...(kind === 'b03' ? { method } : {}),
      labels: Object.fromEntries(
        (result?.columns ?? []).map((column) => [
          `column:${column.key}`,
          result?.interim
            ? interimHeading(t, result.interim, column).text
            : columnTitle(column, {
                kind: kind === 'b01' ? 'asAt' : 'template',
                t,
              }),
        ]),
      ),
      template: {
        target: {
          kind: 'report',
          report: `${framework}.${form}` as 'tt99.b01' | 'tt133.b01a',
          ...(kind === 'b03' ? { method } : {}),
          filters: body,
          fileName: `${framework}-${form}`,
          title: t(`financial.${framework}.${form}.title`),
        },
        title: t(`financial.${framework}.${form}.title`),
      },
    },
  );

  const strip =
    result && result.summary.length ? (
      <StatStrip label={t(`financial.${framework}.${form}.title`)}>
        {result.summary.map((card) => (
          <StatTile
            key={card.code}
            size='compact'
            icon={Icon}
            tone='green'
            label={t(
              `financial.${framework}.summary.${interim ? kind : form}.${card.code}`,
              { defaultValue: card.label },
            )}
            value={format.money(card.value)}
          />
        ))}
      </StatStrip>
    ) : null;

  const empty = read.status === 'ready' && (result?.rows.length ?? 0) === 0;
  return (
    <ReportPage
      title={t(`financial.${framework}.${form}.title`)}
      icon={Icon}
      exporting={exporter.button}
      filterBar={
        <FinancialToolbar
          kind={kind}
          reportKey={`accounting.reports.${framework}.${form}`}
          filters={filters}
          update={update}
          clear={clear}
          years={years}
          current={current}
          method={method}
          // B03b prints one form: it has no choice of method.
          onMethod={form === 'b03b' ? undefined : onMethod}
          {...(interim ? { interim: { quarter, onQuarter } } : {})}
        />
      }
      strip={strip}
    >
      <div data-slot='tt99-body' className='flex min-w-0 flex-col gap-4'>
        {prepared ? (
          <PreparedBox
            request={{
              report: 'financialStatement',
              template:
                result?.template.name ??
                templateOf(kind, method, framework, form),
              filters: body,
            }}
          />
        ) : (
          <ReportState
            report={read}
            empty={empty}
            emptyTitle={t('financial.states.emptyTitle')}
            showing={Boolean(result)}
          >
            {result ? (
              <Tt99Table
                kind={kind}
                result={result}
                years={years}
                tableId={`accounting.reports.${framework}.${form}${kind === 'b03' ? `.${method}` : ''}`}
              />
            ) : null}
          </ReportState>
        )}
      </div>
      {exporter.dialog}
      <Outlet />
    </ReportPage>
  );
}

/** The names the server gave the four seeded templates (`tt99-templates.ts`), for a run asked before a result is known. */
function templateOf(
  kind: Tt99Kind,
  method: 'indirect' | 'direct',
  framework: 'tt99' | 'tt133',
  form: string,
): string {
  if (framework === 'tt133') {
    if (form === 'b01a' || form === 'b01b')
      return `TT133 ${form === 'b01a' ? 'B01a' : 'B01b'}-DNN Báo cáo tình hình tài chính`;
    if (form === 'b01klt')
      return 'TT133 B01-DNNKLT Báo cáo tình hình tài chính';
    if (form === 'b01sn') return 'TT133 B01-DNSN Báo cáo tình hình tài chính';
    if (form === 'b02sn')
      return 'TT133 B02-DNSN Báo cáo kết quả hoạt động kinh doanh';
    if (form === 'b02')
      return 'TT133 B02-DNN Báo cáo kết quả hoạt động kinh doanh';
    return method === 'direct'
      ? 'TT133 B03-DNN Báo cáo lưu chuyển tiền tệ (phương pháp trực tiếp)'
      : 'TT133 B03-DNN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)';
  }
  if (form === 'b01klt') return 'TT99 B01-DNKLT Báo cáo tình hình tài chính';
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

/** B01-DNKLT, B02-DNKLT and B03-DNKLT of an enterprise that is not a going concern. */
export function Tt99B01KltPage(): ReactElement {
  return <Tt99Screen kind='b01' form='b01klt' />;
}
export function Tt99B02KltPage(): ReactElement {
  return <Tt99Screen kind='b02' form='b02klt' />;
}
export function Tt99B03KltPage(): ReactElement {
  return <Tt99Screen kind='b03' form='b03klt' />;
}

/** B01a-DNN, B01b-DNN, B02-DNN and B03-DNN of Thông tư 133/2016/TT-BTC: the same screen on the Circular 133 templates. */
export function Tt133B01aPage(): ReactElement {
  return <Tt99Screen kind='b01' framework='tt133' form='b01a' />;
}
export function Tt133B01bPage(): ReactElement {
  return <Tt99Screen kind='b01' framework='tt133' form='b01b' />;
}
/** B01-DNNKLT (not going concern), B01-DNSN and B02-DNSN (micro enterprise): the same screen, the sets of the other bases. */
export function Tt133B01KltPage(): ReactElement {
  return <Tt99Screen kind='b01' framework='tt133' form='b01klt' />;
}
export function Tt133B01SnPage(): ReactElement {
  return <Tt99Screen kind='b01' framework='tt133' form='b01sn' />;
}
export function Tt133B02SnPage(): ReactElement {
  return <Tt99Screen kind='b02' framework='tt133' form='b02sn' />;
}
export function Tt133B02Page(): ReactElement {
  return <Tt99Screen kind='b02' framework='tt133' form='b02' />;
}
export function Tt133B03Page(): ReactElement {
  return <Tt99Screen kind='b03' framework='tt133' form='b03' />;
}

/** The interim statements (quarter and six months). */
export function Tt99B01aPage(): ReactElement {
  return <Tt99Screen kind='b01' form='b01a' />;
}
export function Tt99B02aPage(): ReactElement {
  return <Tt99Screen kind='b02' form='b02a' />;
}
export function Tt99B03aPage(): ReactElement {
  return <Tt99Screen kind='b03' form='b03a' />;
}
export function Tt99B01bPage(): ReactElement {
  return <Tt99Screen kind='b01' form='b01b' />;
}
export function Tt99B02bPage(): ReactElement {
  return <Tt99Screen kind='b02' form='b02b' />;
}
export function Tt99B03bPage(): ReactElement {
  return <Tt99Screen kind='b03' form='b03b' />;
}
