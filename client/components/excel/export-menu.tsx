import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { DownloadIcon, FileSpreadsheetIcon, FileUpIcon, PencilLineIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { TaskProgress, type TaskProgressStatus } from '#components/task-progress';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';

import { downloadTaskFile, refusalOf, useExcelTask, type ExcelTask } from './model.js';

/** What an export sends besides its mode: the list's own query and the columns as shown. */
export interface ExcelExportQuery {
  readonly filter?: readonly unknown[];
  readonly sort?: readonly string[];
  readonly q?: string;
  readonly offset?: number;
  readonly limit?: number;
  /** The visible columns in their order, with their titles. */
  readonly columns: readonly { readonly field: string; readonly title: string }[];
  /** The titles of every field, for the editable layout (`<line>.<field>` for lines). */
  readonly titles?: Readonly<Record<string, string>>;
}

export type ExcelExportBody = Readonly<Record<string, unknown>>;

/** Above this many rows the file is made in the background and the Inbox says when it is ready. */
export const BACKGROUND_ROWS = 1000;

/**
 * Starts an export and follows it in a dialog: the progress, then the file downloads by itself. A large export keeps
 * running when the dialog is closed; the Inbox and the Excel page have it afterwards.
 */
export function useExcelExport(): {
  readonly start: (path: string, body: ExcelExportBody, label: string) => Promise<void>;
  readonly dialog: ReactElement;
} {
  const api = useApiClient();
  const toaster = useToaster();
  const { t } = useTranslation();
  const [taskId, setTaskId] = useState<string>();
  const [label, setLabel] = useState('');
  const [open, setOpen] = useState(false);
  const { data: task } = useExcelTask(taskId);
  const downloaded = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!task || task.status !== 'completed' || downloaded.current === task.id || !open) return;
    downloaded.current = task.id;
    void downloadTaskFile(api, task, 'file')
      .then(() => {
        setOpen(false);
        toaster.show({ type: 'success', title: t('excel.export.downloaded', { name: task.fileName ?? '' }) });
      })
      .catch(() => toaster.show({ type: 'error', title: t('excel.errors.download') }));
  }, [api, open, t, task, toaster]);

  const start = async (path: string, body: ExcelExportBody, name: string) => {
    try {
      const result = await api.request<{ data: ExcelTask }>({ path, method: 'POST', json: body });
      downloaded.current = undefined;
      setLabel(name);
      setTaskId(result.data.id);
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
    task?.status === 'failed' ? 'failed' : task?.status === 'completed' ? 'completed' : task?.status === 'running' ? 'running' : 'queued';
  const big = (task?.total ?? 0) > BACKGROUND_ROWS || (task?.total === null && task?.status === 'running');
  const dialog = (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{t('excel.export.dialogTitle')}</DialogTitle>
          <DialogDescription>{t('excel.export.dialogDescription')}</DialogDescription>
        </DialogHeader>
        <TaskProgress
          status={status}
          label={label}
          statusLabel={task ? t(`excel.status.${task.status}`) : undefined}
          processed={task?.processed}
          total={task?.total}
          continuesInBackground={big}
          message={task?.status === 'failed' ? t('excel.export.failed') : big ? t('excel.export.background') : undefined}
        />
        <DialogFooter>
          <Button variant='outline' nativeButton={false} render={<Link to='/excel' />}>
            {t('excel.page.open')}
          </Button>
          <Button variant='outline' onClick={() => setOpen(false)}>
            {t('excel.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
  return { start, dialog };
}

/**
 * "Xuất Excel" on a list's toolbar (permissions.md, "Xuất Excel"): the page shown or every match of the filter, as the
 * table shows it; or the file to edit and import again. Rows picked go through the table's bulk actions
 * (`excelBulkExport`). Render it from `DataTable`'s `toolbar`.
 */
export function ExcelExportMenu({
  type,
  typeTitle,
  query,
  pageRows,
  totalRows,
  canImport,
  start,
}: {
  readonly type: string;
  readonly typeTitle: string;
  readonly query: ExcelExportQuery;
  readonly pageRows: number;
  /** Every match, when known. */
  readonly totalRows?: number;
  readonly canImport: boolean;
  readonly start: (path: string, body: ExcelExportBody, label: string) => Promise<void>;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const number = new Intl.NumberFormat(i18n.language);
  const path = `excel/types/${encodeURIComponent(type)}/exports`;
  const base = {
    ...(query.filter?.length ? { filter: query.filter } : {}),
    ...(query.sort?.length ? { sort: query.sort } : {}),
    ...(query.q ? { q: query.q } : {}),
    columns: query.columns,
    typeTitle,
    locale: i18n.language,
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant='outline' />}>
        <DownloadIcon />
        <span className='max-md:sr-only'>{t('excel.export.menu')}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='w-72'>
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('excel.export.asShown')}</DropdownMenuLabel>
          <DropdownMenuItem
            disabled={!pageRows}
            onClick={() =>
              void start(
                path,
                { ...base, mode: 'page', offset: query.offset ?? 0, limit: query.limit ?? pageRows },
                t('excel.export.pageLabel', { title: typeTitle }),
              )
            }
          >
            <FileSpreadsheetIcon />
            <span className='flex-1'>{t('excel.export.page')}</span>
            <span className='text-xs text-muted-foreground tabular-nums'>{number.format(pageRows)}</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!totalRows}
            onClick={() => void start(path, { ...base, mode: 'all' }, t('excel.export.allLabel', { title: typeTitle }))}
          >
            <FileSpreadsheetIcon />
            <span className='flex-1'>{t('excel.export.all')}</span>
            {totalRows ? (
              <span className='text-xs text-muted-foreground tabular-nums'>{number.format(totalRows)}</span>
            ) : null}
          </DropdownMenuItem>
        </DropdownMenuGroup>
        {canImport ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t('excel.export.forEditGroup')}</DropdownMenuLabel>
              <DropdownMenuItem
                disabled={!totalRows}
                onClick={() =>
                  void start(
                    path,
                    { ...base, mode: 'all', forEdit: true, ...(query.titles ? { titles: query.titles } : {}) },
                    t('excel.export.forEditLabel', { title: typeTitle }),
                  )
                }
              >
                <PencilLineIcon />
                <span className='flex flex-col'>
                  <span>{t('excel.export.forEdit')}</span>
                  <span className='text-xs text-muted-foreground'>{t('excel.export.forEditHint')}</span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem render={<Link to={`/excel/import/${encodeURIComponent(type)}`} />}>
                <FileUpIcon />
                {t('excel.import.open')}
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
