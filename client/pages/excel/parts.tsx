import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { STATUS_TONE, downloadTaskFile, useExcelTypes, type ExcelTask } from '#components/excel/model';
import { StatusBadge } from '#components/status-badge';

/** The words a task is shown with: what it is, its status, its result. */
export function useTaskWords() {
  const { t, i18n } = useTranslation();
  const types = useExcelTypes().data;
  const number = new Intl.NumberFormat(i18n.language);
  const time = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'short', timeStyle: 'short' });
  const typeTitle = (task: Pick<ExcelTask, 'typeKey' | 'options'>) => {
    if (task.typeKey === '@audit') return t('excel.auditTrail');
    const known = types?.find((item) => item.key === task.typeKey);
    if (known) return t(known.title);
    const given = task.options.typeTitle ?? (task.options as { request?: { typeTitle?: string } }).request?.typeTitle;
    return typeof given === 'string' && given ? given : task.typeKey;
  };
  const what = (task: ExcelTask) =>
    task.kind === 'import'
      ? task.seq
        ? t('excel.task.importNumbered', { seq: task.seq })
        : t('excel.task.import')
      : task.options.forEdit
        ? t('excel.task.exportForEdit')
        : t('excel.task.export');
  const result = (task: ExcelTask) => {
    const count = (name: string) => number.format(task.counts[name] ?? 0);
    if (task.kind === 'export')
      return task.status === 'completed' ? t('excel.task.rows', { count: task.counts.rows ?? 0, rows: count('rows') }) : '';
    const parts = [
      t('excel.task.created', { count: count('created') }),
      t('excel.task.updated', { count: count('updated') }),
      ...(task.counts.failed ? [t('excel.task.failed', { count: count('failed') })] : []),
    ];
    if (task.status === 'undone')
      parts.push(t('excel.task.undoneCounts', { undone: count('undone'), skipped: count('skipped') }));
    return parts.join(', ');
  };
  return { t, typeTitle, what, result, time: (value: string) => time.format(new Date(value)), number };
}

export function TaskStatus({ task, size }: { readonly task: ExcelTask; readonly size?: 'sm' }): ReactElement {
  const { t } = useTranslation();
  return (
    <StatusBadge tone={STATUS_TONE[task.status]} size={size}>
      {t(`excel.status.${task.status}`)}
    </StatusBadge>
  );
}

/** Downloads a task's file and says so when it fails (a file is kept for a week). */
export function useTaskDownload() {
  const api = useApiClient();
  const toaster = useToaster();
  const { t } = useTranslation();
  return (task: ExcelTask, which: 'file' | 'errors') =>
    void downloadTaskFile(api, task, which).catch(() =>
      toaster.show({ type: 'error', title: t('excel.errors.FILE_GONE') }),
    );
}
