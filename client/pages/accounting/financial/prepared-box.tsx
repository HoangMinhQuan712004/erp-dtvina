import { useTranslation } from '@nocobase/i18n/client';
import { ClockIcon, HistoryIcon, ServerCogIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { IconTile } from '#components/icon-tile';
import { Button } from '#components/ui/button';
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
} from '#components/ui/empty';

import { useQueueRun, useRunsPath, type RunRequest } from './use-queue-run.js';

/**
 * A prepared report (`query_report.js`, `get_background_report_message`): a report that once took over fifteen seconds is not run
 * when it is opened any more, the server answers 409 `ACCOUNTING_REPORT_PREPARED` and the screen says "This is a background
 * report. Set the filters and generate a new one." Its button makes the run the server does in the background and keeps
 * (`make_prepared_report`); "Báo cáo đã chuẩn bị" is the list where the result is opened when it is done.
 */
export function PreparedBox({
  request,
}: {
  readonly request: RunRequest;
}): ReactElement {
  const { t } = useTranslation();
  const runs = useRunsPath();
  const run = useQueueRun(request);
  const error = run.failure
    ? t(`accounting.errors.${run.failure.reason}`, {
        defaultValue: run.failure.message || t('financial.runs.queueFailed'),
      })
    : undefined;
  return (
    <Empty
      data-slot='report-prepared'
      className='gap-5 rounded-none border-0 px-4 py-10'
    >
      <EmptyHeader className='gap-3'>
        <IconTile icon={ClockIcon} tone='green' size={48} />
        <EmptyTitle className='text-base font-semibold'>
          {t('financial.prepared.title')}
        </EmptyTitle>
        <EmptyDescription className='max-w-sm'>
          {error ?? t('financial.prepared.text')}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className='flex-row flex-wrap justify-center'>
        <Button
          type='button'
          disabled={run.busy || run.queued}
          className='pointer-coarse:min-h-11'
          onClick={() => void run.queue()}
        >
          <ServerCogIcon aria-hidden />
          {t('financial.prepared.generate')}
        </Button>
        <Button
          variant='secondary'
          nativeButton={false}
          render={<Link to={runs} />}
          className='pointer-coarse:min-h-11'
        >
          <HistoryIcon aria-hidden />
          {t('financial.runs.open')}
        </Button>
      </EmptyContent>
    </Empty>
  );
}
