import { useTranslation } from '@nocobase/i18n/client';
import { AlertTriangleIcon, BookOpenTextIcon } from 'lucide-react';
import type { ComponentType, ReactElement, ReactNode } from 'react';

import { IconTile } from '#components/icon-tile';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Empty, EmptyHeader, EmptyTitle } from '#components/ui/empty';
import { Skeleton } from '#components/ui/skeleton';

import type {
  ReportFailure,
  ReportRead,
} from '../../pages/accounting/reports/use-report.js';

/**
 * The frame every accounting report screen stands in (docs/design/accounting-ui.md section 8, "Khung chung"): the
 * header with "Xuất Excel", the filter bar the
 * page brings, and the states of the result as `query_report.js` has them: loading, failed, nothing to show. The filters live
 * on the URL, so a screen reads them from there and this frame only draws.
 */

export function ReportPage({
  title,
  icon,
  exporting,
  filterBar,
  strip,
  children,
}: {
  readonly title: string;
  readonly icon: ComponentType<{ readonly className?: string }>;
  readonly exporting: ReactNode;
  /** The parameter row (the report's filters). */
  readonly filterBar: ReactNode;
  /** The row of four figures that is the report's answer, under the parameters. */
  readonly strip?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <PageContainer data-slot='report-page'>
      {/* From 1536px the name and the parameters stand on one row, so the table gets the height of the row that was
          spent on the name (wave 5b, measured at 1440x900 and 1166x762). Below that the head keeps its own row. */}
      <div className='flex min-w-0 flex-col gap-3 2xl:flex-row 2xl:items-start 2xl:gap-4'>
        <div className='2xl:shrink-0 2xl:pt-1'>
          <PageHeader
            compact
            inlineActions
            title={title}
            icon={icon}
            tone='green'
            actions={exporting}
          />
        </div>
        <div className='min-w-0 flex-1'>{filterBar}</div>
      </div>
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

/**
 * The failure of a read. ERPNext (`query_report.js`) draws no state of its own for a refused or failed run: the server's
 * message is a dialog (`frappe.msgprint`) and the screen keeps what it had. Here the message sits in the result area.
 */
function Failure({
  failure,
}: {
  readonly failure: ReportFailure;
}): ReactElement {
  const { t } = useTranslation();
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
      <AlertDescription>
        {network
          ? t('accountingReports.states.network')
          : t(`accounting.errors.${failure.reason}`, {
              defaultValue:
                failure.message || t('accountingReports.states.failed'),
            })}
      </AlertDescription>
    </Alert>
  );
}

/**
 * The result area (`query_report.js`): "Loading..." while the run is read, the failure when it is refused or fails, "Nothing to
 * show" (`get_no_result_message`) when it returns no rows, else `children`. `empty` says the report is ready but holds nothing.
 */
export function ReportState({
  report,
  empty,
  emptyTitle,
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
  /** The screen cannot run yet because a choice is missing; says which. */
  readonly waiting?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  if (waiting)
    return (
      <p
        data-slot='report-waiting'
        className='py-10 text-center text-sm text-muted-foreground'
      >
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
      return <ReportSkeleton />;
    case 'error':
      return report.failure ? (
        <Failure failure={report.failure} />
      ) : (
        <ReportSkeleton />
      );
    case 'ready':
      return empty ? (
        <Empty
          data-slot='report-empty'
          className='gap-5 rounded-none border-0 px-4 py-10'
        >
          <EmptyHeader className='gap-3'>
            <IconTile icon={BookOpenTextIcon} tone='green' size={48} />
            <EmptyTitle className='text-16 font-semibold'>
              {emptyTitle}
            </EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <>{children}</>
      );
  }
}
