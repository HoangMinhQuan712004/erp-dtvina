import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { FileSpreadsheet } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import {
  TaskProgress,
  type TaskProgressStatus,
} from '#components/task-progress';
import { ConfirmDialog, TileLead } from '#components/overlay';
import { Button } from '#components/ui/button';
import { useSubmissions } from '#hooks/use-submissions';

import type { ExcelExportBody } from './export-menu.js';
import {
  downloadTaskFile,
  refusalOf,
  useExcelTask,
  type ExcelTask,
} from './model.js';

/** Above this many rows the file is made in the background and the Inbox says when it is ready. */
export const BACKGROUND_ROWS = 1000;

/**
 * Starts an export and follows it in a dialog: the progress, then the file downloads by itself. A large export keeps
 * running when the dialog is closed; the Inbox and the Excel page have it afterwards.
 */
export function useExcelExport(): {
  readonly start: (
    path: string,
    body: ExcelExportBody,
    label: string,
    /** "Export in the background" (ERPNext's checkbox): no dialog, this message says where the file will be. */
    background?: string,
  ) => Promise<void>;
  readonly dialog: ReactElement;
} {
  const api = useApiClient();
  const toaster = useToaster();
  const { t } = useTranslation();
  const [taskId, setTaskId] = useState<string>();
  const [label, setLabel] = useState('');
  const [open, setOpen] = useState(false);
  const { data: task } = useExcelTask(taskId);
  const downloadedRef = useRef<string | undefined>(undefined);
  // Xuất Excel retried after a lost answer queues one export (submission.md; import-export.md). One controller per
  // request: a lost answer for one export never holds back an export of another list or filter.
  const submissions = useSubmissions();

  useEffect(() => {
    if (
      !task ||
      // A second export in the same page (Excel, then CSV) must not download the first one again: only the task being
      // followed is downloaded.
      task.id !== taskId ||
      task.status !== 'completed' ||
      downloadedRef.current === task.id ||
      !open
    )
      return;
    downloadedRef.current = task.id;
    void downloadTaskFile(api, task, 'file')
      .then(() => {
        setOpen(false);
        toaster.show({
          type: 'success',
          title: t('excel.export.downloaded', { name: task.fileName ?? '' }),
        });
      })
      .catch(() =>
        toaster.show({ type: 'error', title: t('excel.errors.download') }),
      );
  }, [api, open, t, task, taskId, toaster]);

  const start = async (
    path: string,
    body: ExcelExportBody,
    name: string,
    background?: string,
  ) => {
    try {
      const request = { path, body };
      const queued = await submissions.run(
        JSON.stringify(request),
        '',
        request,
        (key, signal) =>
          api
            .request<{ data: ExcelTask }>({
              path,
              method: 'POST',
              json: body,
              headers: { 'Idempotency-Key': key },
              signal,
            })
            .then(({ data }) => data),
      );
      if (!queued) return;
      downloadedRef.current = undefined;
      if (background) {
        toaster.show({ type: 'success', title: background });
        return;
      }
      setLabel(name);
      setTaskId(queued.id);
      setOpen(true);
    } catch (error) {
      const { reason } = refusalOf(error);
      toaster.show({
        type: 'error',
        title: t(reason ? `excel.errors.${reason}` : 'excel.errors.generic', {
          defaultValue: t('excel.errors.generic'),
        }),
      });
    }
  };

  const status: TaskProgressStatus =
    task?.status === 'failed'
      ? 'failed'
      : task?.status === 'completed'
        ? 'completed'
        : task?.status === 'running'
          ? 'running'
          : 'queued';
  const big =
    (task?.total ?? 0) > BACKGROUND_ROWS ||
    (task?.total === null && task?.status === 'running');
  const dialog = (
    <ConfirmDialog
      open={open}
      onClose={() => setOpen(false)}
      informational
      lead={<TileLead icon={FileSpreadsheet} tone='green' />}
      title={t('excel.export.dialogTitle')}
      description={t('excel.export.dialogDescription')}
      confirmLabel=''
      onConfirm={() => undefined}
      extra={
        <Button
          variant='link'
          className='h-auto justify-self-start px-0'
          nativeButton={false}
          render={<Link to='/excel' />}
        >
          {t('excel.page.open')}
        </Button>
      }
    >
      <TaskProgress
        status={status}
        label={label}
        statusLabel={task ? t(`excel.status.${task.status}`) : undefined}
        processed={task?.processed}
        total={task?.total}
        continuesInBackground={big}
        message={
          task?.status === 'failed'
            ? t('excel.export.failed')
            : big
              ? t('excel.export.background')
              : undefined
        }
      />
    </ConfirmDialog>
  );
  return { start, dialog };
}
