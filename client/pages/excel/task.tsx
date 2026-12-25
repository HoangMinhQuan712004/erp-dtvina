import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { ConfirmDialog } from '#components/overlay';
import { useQueryClient } from '@tanstack/react-query';
import { Undo2Icon } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useParams } from 'react-router';

import {
  isActive,
  refusalOf,
  useExcelTask,
  type ExcelTask,
  type ImportRecord,
} from '#components/excel/model';
import { Loading } from '#components/loading';
import { RouteDrawer } from '#components/route-drawer';
import {
  TaskProgress,
  type TaskProgressStatus,
} from '#components/task-progress';
import { Button } from '#components/ui/button';
import { announceDataChange } from '#hooks/use-data-changes';
import { buildListPath, useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { SettingsError } from '../settings/shared.js';
import { useTaskDownload, useTaskWords } from './hooks.js';
import { TaskStatus } from './parts.js';

const progressStatus = (task: ExcelTask): TaskProgressStatus =>
  task.status === 'undoing' || task.status === 'running'
    ? 'running'
    : task.status === 'queued'
      ? 'queued'
      : task.status === 'failed'
        ? 'failed'
        : 'completed';

/**
 * One export or import (`tasks/:taskId` under the Excel page and under System settings): its progress while it runs,
 * what it did, its files, and for an import the records it added or changed and "Hoàn tác lần nhập". Undo leaves a
 * record someone edited since, and says why for each one.
 */
export default function ExcelTaskDrawer(): ReactElement {
  const { taskId = '' } = useParams();
  const words = useTaskWords();
  const { t } = words;
  const { data: task, error, refetch } = useExcelTask(taskId);
  return (
    <RouteDrawer
      title={
        task
          ? `${words.typeTitle(task)}: ${words.what(task)}`
          : t('excel.task.title')
      }
      className='sm:max-w-xl'
    >
      {error ? (
        <SettingsError error={error} retry={() => void refetch()} />
      ) : task ? (
        <TaskBody task={task} onChanged={() => void refetch()} />
      ) : (
        <Loading />
      )}
    </RouteDrawer>
  );
}

function TaskBody({
  task,
  onChanged,
}: {
  readonly task: ExcelTask;
  readonly onChanged: () => void;
}): ReactElement {
  const words = useTaskWords();
  const { t } = words;
  const download = useTaskDownload();
  const api = useApiClient();
  const toaster = useToaster();
  const queries = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [undoing, setUndoing] = useState(false);
  // Hoàn tác retried after a lost answer queues one undo (submission.md; import-export.md).
  const submission = useSubmission();
  const undo = async () => {
    setUndoing(true);
    try {
      const sent = await submission.run({ id: task.id }, (key, signal) =>
        api
          .request({
            path: `excel/imports/${encodeURIComponent(task.id)}/undo`,
            method: 'POST',
            json: {},
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!sent) return;
      setConfirming(false);
      // The history behind the drawer reads again, sees the undo queued and follows it to "Đã hoàn tác".
      announceDataChange({ scopes: ['excel/tasks'] });
      onChanged();
      void queries.invalidateQueries({ queryKey: ['excel-task', task.id] });
    } catch (error) {
      settleSubmission(submission, error);
      const { reason } = refusalOf(error);
      toaster.show({
        type: 'error',
        title: isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : t(`excel.errors.${reason ?? 'generic'}`, {
              defaultValue: t('excel.errors.generic'),
            }),
      });
    } finally {
      setUndoing(false);
    }
  };
  const showProgress = isActive(task);
  return (
    <div className='flex flex-col gap-5'>
      <dl className='grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm'>
        <dt className='text-muted-foreground'>{t('excel.task.status')}</dt>
        <dd>
          <TaskStatus task={task} />
        </dd>
        {words.result(task) ? (
          <>
            <dt className='text-muted-foreground'>{t('excel.task.result')}</dt>
            <dd className='tabular-nums'>{words.result(task)}</dd>
          </>
        ) : null}
        {task.fileName ? (
          <>
            <dt className='text-muted-foreground'>{t('excel.task.file')}</dt>
            <dd className='break-all'>{task.fileName}</dd>
          </>
        ) : null}
        <dt className='text-muted-foreground'>{t('excel.task.user')}</dt>
        <dd>{task.userName ?? task.userId}</dd>
        <dt className='text-muted-foreground'>{t('excel.task.createdAt')}</dt>
        <dd className='tabular-nums'>{words.time(task.createdAt)}</dd>
        {task.finishedAt ? (
          <>
            <dt className='text-muted-foreground'>
              {t('excel.task.finishedAt')}
            </dt>
            <dd className='tabular-nums'>{words.time(task.finishedAt)}</dd>
          </>
        ) : null}
      </dl>
      {showProgress || task.status === 'failed' ? (
        <TaskProgress
          status={progressStatus(task)}
          label={words.what(task)}
          statusLabel={t(`excel.status.${task.status}`)}
          processed={task.processed}
          total={task.total}
          continuesInBackground
          message={
            task.status === 'failed' ? t('excel.task.failedMessage') : undefined
          }
        />
      ) : null}
      <div className='flex flex-wrap gap-2'>
        {task.kind === 'export' &&
        task.hasFile &&
        task.status === 'completed' ? (
          <Button onClick={() => download(task, 'file')}>
            {t('excel.task.download')}
          </Button>
        ) : null}
        {task.kind === 'import' && task.hasFile ? (
          <Button variant='outline' onClick={() => download(task, 'file')}>
            {t('excel.task.downloadSource')}
          </Button>
        ) : null}
        {task.hasErrors ? (
          <Button variant='outline' onClick={() => download(task, 'errors')}>
            {t('excel.task.downloadErrors')}
          </Button>
        ) : null}
        {task.kind === 'import' && task.status === 'completed' ? (
          <Button variant='outline' onClick={() => setConfirming(true)}>
            <Undo2Icon />
            {t('excel.undo.action')}
          </Button>
        ) : null}
      </div>
      {task.kind === 'import' && task.status === 'completed' ? (
        <p className='rounded-md bg-muted p-3 text-sm'>
          {t('excel.undo.description')}
        </p>
      ) : null}
      {task.kind === 'import' && task.seq ? (
        <ImportRecords key={task.status} task={task} />
      ) : null}
      <ConfirmDialog
        open={confirming}
        onClose={() => !undoing && setConfirming(false)}
        tone='neutral'
        title={t('excel.undo.title', { seq: task.seq ?? '' })}
        description={t('excel.undo.description')}
        confirmLabel={t('excel.undo.confirm')}
        busy={undoing}
        onConfirm={() => void undo()}
      />
    </div>
  );
}

/** What the import did to each record, and once undone, whether each was undone or why it was left. */
function ImportRecords({
  task,
}: {
  readonly task: ExcelTask;
}): ReactElement | null {
  const { t } = useTaskWords();
  const [filter, setFilter] = useState<'all' | 'skipped'>('all');
  const path = buildListPath(
    `excel/imports/${encodeURIComponent(task.id)}/records`,
    {
      limit: 200,
      undo: filter === 'skipped' ? 'skipped' : undefined,
    },
  );
  const list = useListData<{ data: ImportRecord[]; meta: { total: number } }>(
    path,
    { keepPreviousData: true },
  );
  const rows = list.data?.data ?? [];
  return (
    <section className='flex flex-col gap-2'>
      <div className='flex items-center justify-between gap-2'>
        <h3 className='text-sm font-semibold'>
          {t('excel.records.title', { count: list.data?.meta.total ?? 0 })}
        </h3>
        {task.status === 'undone' && task.counts.skipped ? (
          <Button
            variant='ghost'
            size='sm'
            aria-pressed={filter === 'skipped'}
            onClick={() => setFilter(filter === 'skipped' ? 'all' : 'skipped')}
          >
            {filter === 'skipped'
              ? t('excel.records.showAll')
              : t('excel.records.showSkipped')}
          </Button>
        ) : null}
      </div>
      {list.loading && !list.data ? <Loading /> : null}
      {list.error && !list.data ? (
        <SettingsError error={list.error} retry={list.reload} />
      ) : null}
      {list.data && rows.length === 0 ? (
        <p className='text-sm text-muted-foreground'>
          {t('chungTu.excelRecords.none')}
        </p>
      ) : null}
      <ul className='flex flex-col divide-y divide-border rounded-lg border border-border'>
        {rows.map((record) => (
          <li
            key={record.recordId}
            className='flex flex-col gap-0.5 px-3 py-2 text-sm'
          >
            <span className='flex items-center justify-between gap-2'>
              <span className='truncate font-medium'>
                {record.label ?? record.recordId}
              </span>
              <span className='shrink-0 text-xs text-muted-foreground'>
                {t(`excel.records.${record.action}`)}
              </span>
            </span>
            {record.undo ? (
              <span
                className={
                  record.undo === 'skipped'
                    ? 'text-xs text-(--status-warning)'
                    : 'text-xs text-muted-foreground'
                }
              >
                {record.undo === 'done'
                  ? t('excel.records.undone')
                  : t(
                      `excel.records.skipped.${record.undoReason ?? 'REJECTED'}`,
                    )}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
