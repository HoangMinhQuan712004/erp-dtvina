import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';

import {
  downloadTaskFile,
  useExcelTypes,
  type ExcelTask,
} from '#components/excel/model';

/** The words a task is shown with: what it is, its status, its result. */
export function useTaskWords() {
  const { t, i18n } = useTranslation();
  const types = useExcelTypes().data;
  const number = new Intl.NumberFormat(i18n.language);
  const time = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const typeTitle = (
    task: Pick<ExcelTask, 'typeKey' | 'options'> & {
      readonly fileName?: string | null;
    },
  ) => {
    if (task.typeKey === '@audit') return t('excel.auditTrail');
    // An export of an accounting report: its screen's name in the viewer's language, never the raw `@report`. The
    // task keeps no report key of its own; the file is named `<report>-<day>-<time>.xlsx` (`startReportExport`).
    if (task.typeKey === '@report') {
      const key = /^([A-Za-z]+)-\d{8}-\d{4}\.xlsx$/u.exec(
        task.fileName ?? '',
      )?.[1];
      const given = (task.options as { typeTitle?: unknown }).typeTitle;
      return key
        ? t(`accountingReports.reportNames.${key}`, {
            defaultValue:
              typeof given === 'string' && given
                ? given
                : t('accountingReports.reportNames.report'),
          })
        : typeof given === 'string' && given
          ? given
          : t('accountingReports.reportNames.report');
    }
    const known = types?.find((item) => item.key === task.typeKey);
    if (known) return t(known.title);
    const given =
      task.options.typeTitle ??
      (task.options as { request?: { typeTitle?: string } }).request?.typeTitle;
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
      return task.status === 'completed'
        ? t('excel.task.rows', {
            count: task.counts.rows ?? 0,
            rows: count('rows'),
          })
        : '';
    const parts = [
      t('excel.task.created', { count: count('created') }),
      t('excel.task.updated', { count: count('updated') }),
      ...(task.counts.failed
        ? [t('excel.task.failed', { count: count('failed') })]
        : []),
    ];
    if (task.status === 'undone')
      parts.push(
        t('excel.task.undoneCounts', {
          undone: count('undone'),
          skipped: count('skipped'),
        }),
      );
    return parts.join(', ');
  };
  return {
    t,
    typeTitle,
    what,
    result,
    time: (value: string) => time.format(new Date(value)),
    number,
  };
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
