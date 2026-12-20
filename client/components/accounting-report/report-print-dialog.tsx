import { ApiClientError, useApiClient } from '@nocobase/app-client';
import {
  pathUnder,
  useReportsBase,
} from '../../pages/accounting/reports/reports-base.js';
import { useTranslation } from '@nocobase/i18n/client';
import {
  DownloadIcon,
  FileTextIcon,
  PrinterIcon,
  RefreshCwIcon,
} from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';

import { saveBlob, newOperationKey } from '#components/print/model';
import { PdfPages } from '#components/print/pdf-pages';
import { Loading } from '#components/loading';
import { TouchSwitch } from '#components/touch-switch';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

type Orientation = 'portrait' | 'landscape';

interface Task {
  readonly id: string;
  readonly status: string;
  readonly processed?: number | null;
  readonly total?: number | null;
}

type View =
  | { readonly state: 'loading' }
  | { readonly state: 'ready'; readonly url: string; readonly blob: Blob }
  | { readonly state: 'failed'; readonly reason: string | undefined };

const POLL_MS = 700;

/**
 * The print view of a report (ERPNext's `report-print` page): the report as it will print, with "Hướng giấy" and "Gồm bộ lọc"
 * and "Chọn cột" on the side (here above), and "In", "PDF" and "Làm mới". The server reads every row for the screen's filters
 * and builds the PDF in the background; this screen follows the task and draws the file page by page (`PdfPages`).
 * `.agents/rules/print.md`, "Bản in của báo cáo".
 */
export function ReportPrintDialog({
  open,
  title,
  request,
  landscape = false,
  onClose,
}: {
  readonly open: boolean;
  readonly title: string;
  /** `report`, `filters`, `locale`, `labels`, `method` of the screen. */
  readonly request: Readonly<Record<string, unknown>>;
  /** Opens on a landscape page (a wide table). */
  readonly landscape?: boolean;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const [orientation, setOrientation] = useState<Orientation>(
    landscape ? 'landscape' : 'portrait',
  );
  const [includeFilters, setIncludeFilters] = useState(true);
  const [pick, setPick] = useState(false);
  const [columns, setColumns] = useState<
    readonly { key: string; label: string }[]
  >([]);
  const [chosen, setChosen] = useState<readonly string[] | undefined>();
  const [attempt, setAttempt] = useState(0);
  const [stored, setStored] = useState<{ forKey: string; view: View }>();

  const base = useReportsBase();
  const requestText = JSON.stringify(request);
  const picked = pick && chosen && chosen.length > 0 ? chosen : undefined;
  const runKey = JSON.stringify([
    requestText,
    orientation,
    includeFilters,
    picked,
    attempt,
  ]);
  const view: View =
    stored?.forKey === runKey ? stored.view : { state: 'loading' };

  // "Chọn cột": the columns of the table, asked once when the switch is first turned on.
  useEffect(() => {
    if (!open || !pick || columns.length > 0) return undefined;
    const abort = new AbortController();
    void api
      .request<{ data: { columns: { key: string; label: string }[] } }>({
        path: pathUnder(base, 'accounting/reports/columns'),
        method: 'POST',
        json: JSON.parse(requestText) as Record<string, unknown>,
        signal: abort.signal,
      })
      .then(({ data }) => {
        setColumns(data.columns);
        setChosen(data.columns.map((column) => column.key));
      })
      .catch(() => undefined);
    return () => abort.abort();
  }, [api, base, columns.length, open, pick, requestText]);

  useEffect(() => {
    if (!open) return undefined;
    const abort = new AbortController();
    let revoke: string | undefined;
    const show = (next: View): void =>
      setStored({ forKey: runKey, view: next });
    void (async () => {
      try {
        const queued = await api.request<{ data: Task }>({
          path: pathUnder(base, 'accounting/reports/export'),
          method: 'POST',
          json: {
            ...(JSON.parse(requestText) as Record<string, unknown>),
            format: 'pdf',
            orientation,
            includeFilters,
            ...(picked ? { pick: picked } : {}),
          },
          headers: { 'Idempotency-Key': newOperationKey() },
          signal: abort.signal,
        });
        let task = queued.data;
        while (task.status === 'queued' || task.status === 'running') {
          await new Promise<void>((resolve) => {
            const timer = window.setTimeout(resolve, POLL_MS);
            abort.signal.addEventListener(
              'abort',
              () => {
                window.clearTimeout(timer);
                resolve();
              },
              { once: true },
            );
          });
          if (abort.signal.aborted) return;
          task = (
            await api.request<{ data: Task }>({
              path: `excel/tasks/${encodeURIComponent(task.id)}`,
              signal: abort.signal,
            })
          ).data;
        }
        if (abort.signal.aborted) return;
        if (task.status !== 'completed') {
          show({ state: 'failed', reason: undefined });
          return;
        }
        const stream = await api.stream({
          path: `excel/tasks/${encodeURIComponent(task.id)}/file`,
          signal: abort.signal,
        });
        const blob = new Blob([await new Response(stream).blob()], {
          type: 'application/pdf',
        });
        if (abort.signal.aborted) return;
        revoke = URL.createObjectURL(blob);
        show({ state: 'ready', url: revoke, blob });
      } catch (error) {
        if (abort.signal.aborted) return;
        show({
          state: 'failed',
          reason:
            error instanceof ApiClientError
              ? (error.reason ?? undefined)
              : undefined,
        });
      }
    })();
    return () => {
      abort.abort();
      if (revoke) URL.revokeObjectURL(revoke);
    };
    // The request is read by its text: the same screen and filters print the same way.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, open, runKey]);

  const fileBase = title.replace(/[\\/:*?"<>|]+/gu, ' ').trim() || 'report';
  // As the print screen of a record: a tab of its own for the browser's print box, the file saved when the tab is refused.
  const printNow = (): void => {
    if (view.state !== 'ready') return;
    const tab = window.open(view.url, '_blank');
    if (!tab) void saveBlob(view.blob, `${fileBase}.pdf`);
  };
  const orientations = [
    { value: 'portrait', label: t('accountingReports.output.portrait') },
    { value: 'landscape', label: t('accountingReports.output.landscape') },
  ];
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent
        data-slot='report-print-dialog'
        // On a phone the preview takes the whole screen, as the record print does: a page of A4 needs every pixel.
        className='flex h-[92dvh] max-h-[92dvh] w-[calc(100vw-1rem)] max-w-5xl flex-col gap-3 sm:max-w-5xl max-sm:inset-0 max-sm:h-dvh max-sm:max-h-none max-sm:w-screen max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:ring-0'
      >
        <DialogHeader>
          <DialogTitle>
            {t('accountingReports.output.printTitle', { name: title })}
          </DialogTitle>
          <DialogDescription className='sr-only'>
            {t('accountingReports.output.printDescription')}
          </DialogDescription>
        </DialogHeader>
        <div
          data-slot='report-print-options'
          className='flex flex-wrap items-center gap-x-4 gap-y-2'
        >
          <Select
            items={orientations}
            value={orientation}
            onValueChange={(value) =>
              setOrientation(value === 'landscape' ? 'landscape' : 'portrait')
            }
          >
            <SelectTrigger
              aria-label={t('accountingReports.output.orientation')}
              data-slot='print-orientation'
              className='min-w-0 flex-1 pointer-coarse:min-h-11 sm:w-52 sm:flex-none'
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {orientations.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <TouchSwitch
            id='report-print-filters'
            checked={includeFilters}
            onCheckedChange={setIncludeFilters}
            label={t('accountingReports.output.includeFilters')}
          />
          <TouchSwitch
            id='report-print-pick'
            checked={pick}
            onCheckedChange={setPick}
            label={t('accountingReports.output.pickColumns')}
          />
        </div>
        {pick && columns.length > 0 ? (
          <div
            data-slot='report-print-columns'
            className='flex max-h-32 flex-wrap gap-x-4 gap-y-1 overflow-y-auto rounded-md border p-2'
          >
            {columns.map((column) => (
              <label
                key={column.key}
                className='flex min-h-9 cursor-pointer items-center gap-2 text-sm pointer-coarse:min-h-11'
              >
                <Checkbox
                  checked={chosen?.includes(column.key) ?? false}
                  onCheckedChange={(next) =>
                    setChosen((current) =>
                      next
                        ? [...(current ?? []), column.key]
                        : (current ?? []).filter((key) => key !== column.key),
                    )
                  }
                />
                {column.label}
              </label>
            ))}
          </div>
        ) : null}
        <div
          data-slot='report-print-view'
          className='bg-muted/40 relative min-h-0 flex-1 overflow-hidden rounded-md border'
        >
          {view.state === 'ready' ? <PdfPages blob={view.blob} /> : null}
          {view.state === 'loading' ? (
            <div className='flex h-full flex-col items-center justify-center gap-2'>
              <Loading />
              <p className='text-muted-foreground text-sm'>
                {t('accountingReports.output.preparing')}
              </p>
            </div>
          ) : null}
          {view.state === 'failed' ? (
            <div
              role='alert'
              className='flex h-full flex-col items-center justify-center gap-3 p-6 text-center'
            >
              <FileTextIcon
                className='text-muted-foreground size-8'
                aria-hidden
              />
              <p className='max-w-md text-sm'>
                {t('accountingReports.output.printFailed')}
              </p>
            </div>
          ) : null}
        </div>
        <div
          data-slot='report-print-actions'
          className='flex flex-wrap items-center justify-end gap-2'
        >
          <Button
            variant='outline'
            data-slot='print-refresh'
            className='pointer-coarse:min-h-11'
            onClick={() => setAttempt((count) => count + 1)}
          >
            <RefreshCwIcon aria-hidden />
            {t('accountingReports.output.refresh')}
          </Button>
          <Button
            variant='outline'
            data-slot='report-print-pdf'
            disabled={view.state !== 'ready'}
            className='pointer-coarse:min-h-11'
            onClick={() => {
              if (view.state === 'ready')
                void saveBlob(view.blob, `${fileBase}.pdf`);
            }}
          >
            <DownloadIcon aria-hidden />
            {t('accountingReports.output.pdf')}
          </Button>
          <Button
            data-slot='print-now'
            disabled={view.state !== 'ready'}
            className='pointer-coarse:min-h-11'
            onClick={printNow}
          >
            <PrinterIcon aria-hidden />
            {t('accountingReports.output.print')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
