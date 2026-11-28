import { useTranslation } from '@nocobase/i18n/client';
import {
  AlertTriangleIcon,
  BookOpenTextIcon,
  CircleHelpIcon,
  FileSpreadsheetIcon,
  RefreshCwIcon,
} from 'lucide-react';
import {
  useEffect,
  useState,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';

import { EmptyState } from '#components/empty-state';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { Skeleton } from '#components/ui/skeleton';

import type { ReportFailure, ReportRead } from '../../pages/accounting/reports/use-report.js';

/**
 * The frame every accounting report screen stands in (docs/design/accounting-ui.md section 8, "Khung chung"): the
 * header with "Xuất Excel", a short "how to read it" for people who have not studied accounting, the filter bar the
 * page brings, and the states of the result: reading, taking long (with a way to stop), stopped, too large (413),
 * refused, failed, empty. The filters live on the URL, so a screen reads them from there and this frame only draws.
 */

interface Reading {
  readonly term: string;
  readonly meaning: string;
}

export function ReportPage({
  title,
  description,
  icon,
  readings,
  exporting,
  filterBar,
  strip,
  children,
}: {
  readonly title: string;
  /** What the report says: not under the title (the head is 40px) but at the top of the `?` box. */
  readonly description: string;
  readonly icon: ComponentType<{ readonly className?: string }>;
  /** Terms the screen uses and what they mean, in the `?` box. */
  readonly readings: readonly Reading[];
  readonly exporting: ReactNode;
  /** The parameter row (the report's filters). */
  readonly filterBar: ReactNode;
  /** The row of four figures that is the report's answer, under the parameters. */
  readonly strip?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <PageContainer data-slot='report-page'>
      <PageHeader
        compact
        inlineActions
        title={title}
        icon={icon}
        tone='green'
        actions={exporting}
        help={
          <Popover>
            <PopoverTrigger
              render={
                <Button
                  type='button'
                  variant='ghost'
                  size='icon'
                  className='pointer-coarse:size-11'
                  data-slot='report-help'
                  aria-label={t('accountingReports.reading.title')}
                  title={t('accountingReports.reading.title')}
                />
              }
            >
              <CircleHelpIcon aria-hidden />
            </PopoverTrigger>
            <PopoverContent
              align='start'
              data-slot='report-reading'
              className='max-h-[70dvh] w-[min(28rem,calc(100vw-2rem))] overflow-y-auto text-sm'
            >
              <p className='text-muted-foreground'>{description}</p>
              <dl className='mt-3 grid gap-2'>
                {readings.map((item) => (
                  <div key={item.term}>
                    <dt className='font-medium text-foreground'>{item.term}</dt>
                    <dd className='text-muted-foreground'>{item.meaning}</dd>
                  </div>
                ))}
              </dl>
            </PopoverContent>
          </Popover>
        }
      />
      {filterBar}
      {strip}
      {children}
    </PageContainer>
  );
}

/** Rows' worth of grey bars in the shape of the table that is coming. */
export function ReportSkeleton({
  rows = 8,
}: {
  readonly rows?: number;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-slot='report-skeleton'
      role='status'
      aria-label={t('accountingReports.states.loading')}
      className='flex flex-col gap-2'
    >
      <Skeleton className='h-[30px] w-full rounded-lg' />
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className='h-10 w-full' />
      ))}
    </div>
  );
}

/** How long a read may take before the screen says it is still working and offers to stop it. */
const SLOW_AFTER_MS = 2000;

function Failure({
  failure,
  onRetry,
  onExport,
}: {
  readonly failure: ReportFailure;
  readonly onRetry: () => void;
  readonly onExport?: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const number = new Intl.NumberFormat(i18n.language);
  if (failure.status === 413)
    return (
      <Alert data-slot='report-too-large'>
        <AlertTriangleIcon aria-hidden />
        <AlertTitle>{t('accountingReports.states.tooLargeTitle')}</AlertTitle>
        <AlertDescription className='flex flex-col items-start gap-3'>
          <span>
            {t('accountingReports.states.tooLarge', {
              rows: number.format(Number(failure.metadata.rows ?? 0)),
              max: number.format(Number(failure.metadata.max ?? 0)),
            })}
          </span>
          {onExport ? (
            <Button type='button' variant='secondary' onClick={onExport}>
              <FileSpreadsheetIcon aria-hidden />
              {t('accountingReports.export')}
            </Button>
          ) : null}
        </AlertDescription>
      </Alert>
    );
  if (failure.status === 403)
    return (
      <Alert variant='destructive' data-slot='report-forbidden'>
        <AlertTriangleIcon aria-hidden />
        <AlertTitle>{t('accountingReports.states.forbiddenTitle')}</AlertTitle>
        <AlertDescription>
          {t('accountingReports.states.forbidden')}
        </AlertDescription>
      </Alert>
    );
  const network = failure.reason === 'NETWORK' || failure.status === 0;
  return (
    <Alert variant='destructive' data-slot='report-failed'>
      <AlertTriangleIcon aria-hidden />
      <AlertTitle>{t('accountingReports.states.failedTitle')}</AlertTitle>
      <AlertDescription className='flex flex-col items-start gap-3'>
        <span>
          {network
            ? t('accountingReports.states.network')
            : t(`accounting.errors.${failure.reason}`, {
                defaultValue:
                  failure.message || t('accountingReports.states.failed'),
              })}
        </span>
        <Button type='button' variant='secondary' onClick={onRetry}>
          <RefreshCwIcon aria-hidden />
          {t('accountingReports.states.retry')}
        </Button>
      </AlertDescription>
    </Alert>
  );
}

/**
 * The result area: draws the state of `report` and, once it is ready and has something to show, `children`. `empty`
 * says the report is ready but holds nothing; `summary` names the filters on, so the empty text says what was asked.
 */
export function ReportState({
  report,
  empty,
  emptyTitle,
  summary,
  onClearFilters,
  onExport,
  waiting,
  showing = false,
  children,
}: {
  readonly report: ReportRead;
  /**
   * A page of this report is already on the screen: while the next one is read it stays (dimmed) instead of giving way to the
   * skeleton, so the tabs, the sort and the page buttons do not blink out from under the hand that pressed them.
   */
  readonly showing?: boolean;
  readonly empty: boolean;
  readonly emptyTitle: string;
  readonly summary: string;
  readonly onClearFilters: () => void;
  readonly onExport?: () => void;
  /** The screen cannot run yet because a choice is missing; says which. */
  readonly waiting?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const slow = useSlow(report.status === 'loading');
  if (waiting)
    return (
      <p data-slot='report-waiting' className='py-10 text-center text-sm text-muted-foreground'>
        {waiting}
      </p>
    );
  if (showing && report.status === 'loading')
    return (
      <div
        data-slot='report-refreshing'
        aria-busy
        className='min-w-0 opacity-60 transition-opacity'
      >
        {children}
      </div>
    );
  switch (report.status) {
    case 'loading':
    case 'idle':
      return (
        <div className='flex flex-col gap-3'>
          {slow ? (
            <div
              data-slot='report-slow'
              role='status'
              className='flex flex-wrap items-center gap-3 text-sm text-muted-foreground'
            >
              <span>{t('accountingReports.states.working')}</span>
              <Button type='button' variant='secondary' size='sm' onClick={report.stop}>
                {t('accountingReports.states.stop')}
              </Button>
            </div>
          ) : null}
          <ReportSkeleton />
        </div>
      );
    case 'stopped':
      return (
        <Alert data-slot='report-stopped'>
          <AlertTriangleIcon aria-hidden />
          <AlertTitle>{t('accountingReports.states.stoppedTitle')}</AlertTitle>
          <AlertDescription className='flex flex-col items-start gap-3'>
            <span>{t('accountingReports.states.stopped')}</span>
            <Button type='button' variant='secondary' onClick={report.retry}>
              <RefreshCwIcon aria-hidden />
              {t('accountingReports.states.again')}
            </Button>
          </AlertDescription>
        </Alert>
      );
    case 'error':
      return report.failure ? (
        <Failure
          failure={report.failure}
          onRetry={report.retry}
          {...(onExport ? { onExport } : {})}
        />
      ) : (
        <ReportSkeleton />
      );
    case 'ready':
      return empty ? (
        <EmptyState
          variant='filtered'
          icon={BookOpenTextIcon}
          tone='green'
          title={emptyTitle}
          description={summary}
          onClearFilters={onClearFilters}
          actionLabel={t('accountingReports.states.clearFilters')}
        />
      ) : (
        <>{children}</>
      );
  }
}

/** True once a read has gone on for `SLOW_AFTER_MS`. */
function useSlow(loading: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [loading]);
  return slow && loading;
}

