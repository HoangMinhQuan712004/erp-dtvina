import { useTranslation } from '@nocobase/i18n/client';
import { AlertTriangleIcon, HistoryIcon, ServerCogIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { ConfirmDialog, TileLead } from '#components/overlay';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';

import type { ReportFailure } from '../reports/use-report.js';

import { useQueueRun, useRunsPath, type RunRequest } from './use-queue-run.js';

/**
 * The 413 of a statement: the books hold more lines than a screen reads at once. The box says how many and what to do, and
 * its button "Chạy nền" makes the run that the server does in the background and keeps; "Lần chạy báo cáo" is where it
 * shows when done. Closing the box leaves the alert under the filters, with the same button.
 */
export function TooLargeBox({
  failure,
  request,
  open,
  onClose,
}: {
  readonly failure: ReportFailure;
  readonly request: RunRequest;
  readonly open: boolean;
  readonly onClose: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const runs = useRunsPath();
  const run = useQueueRun(request);
  const number = new Intl.NumberFormat(i18n.language);
  const rows = Number(failure.metadata.rows ?? 0);
  const max = Number(failure.metadata.max ?? 0);
  const error = run.failure
    ? t(`accounting.errors.${run.failure.reason}`, {
        defaultValue: run.failure.message || t('financial.runs.queueFailed'),
      })
    : undefined;
  return (
    <>
      <Alert data-slot='report-too-large'>
        <AlertTriangleIcon aria-hidden />
        <AlertTitle>{t('financial.tooLarge.title')}</AlertTitle>
        <AlertDescription className='flex flex-col items-start gap-3'>
          <span>
            {rows > 0 && max > 0
              ? t('financial.tooLarge.text', {
                  rows: number.format(rows),
                  max: number.format(max),
                })
              : t('financial.tooLarge.textShort')}
          </span>
          {run.queued ? (
            <Button
              variant='secondary'
              nativeButton={false}
              render={<Link to={runs} />}
              className='pointer-coarse:min-h-11'
            >
              <HistoryIcon aria-hidden />
              {t('financial.runs.open')}
            </Button>
          ) : (
            <Button
              type='button'
              variant='secondary'
              disabled={run.busy}
              className='pointer-coarse:min-h-11'
              onClick={() => void run.queue()}
            >
              <ServerCogIcon aria-hidden />
              {t('financial.tooLarge.run')}
            </Button>
          )}
        </AlertDescription>
      </Alert>
      <ConfirmDialog
        open={open && !run.queued}
        onClose={onClose}
        tone='neutral'
        lead={<TileLead icon={ServerCogIcon} tone='green' />}
        title={t('financial.tooLarge.dialogTitle')}
        description={
          rows > 0 && max > 0
            ? t('financial.tooLarge.dialogText', {
                rows: number.format(rows),
                max: number.format(max),
              })
            : t('financial.tooLarge.dialogTextShort')
        }
        confirmLabel={t('financial.tooLarge.run')}
        pendingLabel={t('financial.tooLarge.running')}
        busy={run.busy}
        error={error}
        onConfirm={() => void run.queue()}
      >
        <p className='text-sm text-muted-foreground'>
          {t('financial.tooLarge.dialogWhere')}
        </p>
      </ConfirmDialog>
    </>
  );
}
