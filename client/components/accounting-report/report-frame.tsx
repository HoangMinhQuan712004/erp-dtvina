import { useTranslation } from '@nocobase/i18n/client';
import {
  AlertTriangleIcon,
  BookOpenTextIcon,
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
  children,
}: {
  readonly title: string;
  readonly description: string;
  readonly icon: ComponentType<{ readonly className?: string }>;
  /** Terms the screen uses and what they mean, under "Cách đọc báo cáo này". */
  readonly readings: readonly Reading[];
  readonly exporting: ReactNode;
  readonly filterBar: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <PageContainer data-slot='report-page'>
      <PageHeader
        title={title}
        description={
          <>
            {description}
            {/* Right under the description, a small link: it opens the terms of the report in place. */}
            <details
              data-slot='report-reading'
              className='group mt-1 block text-sm text-muted-foreground'
            >
              <summary className='inline-flex min-h-8 cursor-pointer list-none items-center gap-1.5 rounded-md font-medium text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden'>
                <BookOpenTextIcon className='size-4' aria-hidden />
                {t('accountingReports.reading.title')}
              </summary>
              <dl className='mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-2'>
                {readings.map((item) => (
                  <div key={item.term}>
                    <dt className='font-medium text-foreground'>{item.term}</dt>
                    <dd>{item.meaning}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </>
        }
        icon={icon}
        tone='green'
        actions={exporting}
      />
      {filterBar}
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
            <Button type='button' variant='outline' onClick={onExport}>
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
        <Button type='button' variant='outline' onClick={onRetry}>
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
  children,
}: {
  readonly report: ReportRead;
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
              <Button type='button' variant='outline' size='sm' onClick={report.stop}>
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
            <Button type='button' variant='outline' onClick={report.retry}>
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

